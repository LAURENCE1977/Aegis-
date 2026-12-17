-- Purging a memory deletes its live row. The append-only audit events must survive
-- as a minimal tombstone, so they cannot keep a foreign key to aegis_memories.
-- Tenant-aware port of migrations/memory/0004: it preserves principal_id/tenant_id.
DROP TRIGGER IF EXISTS trg_aegis_memory_created;
DROP TRIGGER IF EXISTS trg_aegis_memory_status_changed;
DROP TRIGGER IF EXISTS trg_aegis_memory_events_no_update;
DROP TRIGGER IF EXISTS trg_aegis_memory_events_no_delete;
DROP TRIGGER IF EXISTS trg_aegis_memory_events_identity_insert;

CREATE TABLE aegis_memory_events_new (
  id TEXT PRIMARY KEY NOT NULL,
  memory_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  project_id TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN ('created', 'status_changed')),
  from_status TEXT CHECK (from_status IS NULL OR from_status IN ('candidate', 'accepted', 'superseded', 'retracted')),
  to_status TEXT NOT NULL CHECK (to_status IN ('candidate', 'accepted', 'superseded', 'retracted')),
  occurred_at TEXT NOT NULL,
  principal_id TEXT,
  tenant_id TEXT
);

INSERT INTO aegis_memory_events_new
  (id, memory_id, owner_id, project_id, event_type, from_status, to_status, occurred_at, principal_id, tenant_id)
SELECT id, memory_id, owner_id, project_id, event_type, from_status, to_status, occurred_at, principal_id, tenant_id
FROM aegis_memory_events;

DROP TABLE aegis_memory_events;

ALTER TABLE aegis_memory_events_new RENAME TO aegis_memory_events;

CREATE INDEX IF NOT EXISTS idx_aegis_memory_events_scope_time
  ON aegis_memory_events (owner_id, project_id, memory_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_aegis_memory_events_tenant_principal_timeline
  ON aegis_memory_events (tenant_id, principal_id, project_id, memory_id, occurred_at DESC);

CREATE TRIGGER trg_aegis_memory_events_no_update
BEFORE UPDATE ON aegis_memory_events
BEGIN
  SELECT RAISE(ABORT, 'AEGIS memory events are append-only');
END;

CREATE TRIGGER trg_aegis_memory_events_no_delete
BEFORE DELETE ON aegis_memory_events
BEGIN
  SELECT RAISE(ABORT, 'AEGIS memory events are append-only');
END;

CREATE TRIGGER trg_aegis_memory_events_identity_insert
BEFORE INSERT ON aegis_memory_events
WHEN NEW.principal_id IS NULL OR NEW.tenant_id IS NULL
  OR NOT EXISTS (
    SELECT 1 FROM aegis_memories m
    WHERE m.id = NEW.memory_id
      AND m.owner_id = NEW.owner_id
      AND m.principal_id = NEW.principal_id
      AND m.tenant_id = NEW.tenant_id
  )
BEGIN SELECT RAISE(ABORT, 'AEGIS memory event tenant scope required'); END;

CREATE TRIGGER trg_aegis_memory_created
AFTER INSERT ON aegis_memories
BEGIN
  INSERT INTO aegis_memory_events (
    id, memory_id, owner_id, project_id, event_type,
    from_status, to_status, occurred_at, principal_id, tenant_id
  ) VALUES (
    lower(hex(randomblob(16))), NEW.id, NEW.owner_id, NEW.project_id,
    'created', NULL, NEW.status, NEW.created_at, NEW.principal_id, NEW.tenant_id
  );
END;

CREATE TRIGGER trg_aegis_memory_status_changed
AFTER UPDATE OF status ON aegis_memories
WHEN OLD.status <> NEW.status
BEGIN
  INSERT INTO aegis_memory_events (
    id, memory_id, owner_id, project_id, event_type,
    from_status, to_status, occurred_at, principal_id, tenant_id
  ) VALUES (
    lower(hex(randomblob(16))), NEW.id, NEW.owner_id, NEW.project_id,
    'status_changed', OLD.status, NEW.status, NEW.updated_at, NEW.principal_id, NEW.tenant_id
  );
END;
