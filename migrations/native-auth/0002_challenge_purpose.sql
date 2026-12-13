ALTER TABLE native_auth_challenges
  ADD COLUMN purpose TEXT NOT NULL DEFAULT 'authenticate' CHECK (purpose IN ('authenticate', 'register'));
