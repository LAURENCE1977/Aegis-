import { NATIVE_PRINCIPAL_ID, readBearerToken, verifyBearerToken } from "./native-auth.mjs";
import {
  ROOT_PRINCIPAL_ID,
  authConfigAvailable,
  resolveSessionPrincipal,
  isSameOriginRequest,
} from "./auth.mjs";

export const jsonResponse = (body, status = 200, extraHeaders = {}) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    ...extraHeaders,
  },
});

const TENANT_HEADER = "X-Aegis-Tenant";
const principals = new WeakMap();

const hasD1 = env => Boolean(env?.AEGIS_DB && typeof env.AEGIS_DB.prepare === "function");
const hasBearerCredential = request => readBearerToken(request) !== null;

// Server-derived principal for the request, else null.
export function nativePrincipalFor(request) {
  return principals.get(request)?.principalId ?? null;
}

// The native client authenticates as the single deployment owner. Its tenant is always
// derived from active D1 memberships; an optional requested tenant can only select among them.
// Ambiguous, missing or inactive memberships fail closed.
export async function resolveOwnerMembership(db, requestedTenantId = null) {
  try {
    const { results } = await db.prepare(`
      SELECT m.tenant_id, m.role
      FROM aegis_tenant_memberships m
      INNER JOIN aegis_principals p ON p.id = m.principal_id AND p.status = 'active'
      INNER JOIN aegis_tenants t ON t.id = m.tenant_id AND t.status = 'active'
      WHERE m.principal_id = ? AND m.status = 'active'
      ORDER BY m.tenant_id
    `).bind(ROOT_PRINCIPAL_ID).all();
    const matches = (results || []).filter(row =>
      typeof requestedTenantId !== "string" || row.tenant_id === requestedTenantId
    );
    if (matches.length !== 1) return null;
    if (!["owner", "admin", "member"].includes(matches[0].role)) return null;
    return { tenantId: matches[0].tenant_id, role: matches[0].role };
  } catch {
    return null;
  }
}

async function resolveBearerPrincipal(request, env) {
  if (!hasD1(env)) return null;
  let session;
  try {
    session = await verifyBearerToken(env.AEGIS_DB, readBearerToken(request));
  } catch {
    return null;
  }
  if (!session || session.principalId !== NATIVE_PRINCIPAL_ID) return null;
  const requested = request.headers.get(TENANT_HEADER)?.trim() || null;
  const membership = await resolveOwnerMembership(env.AEGIS_DB, requested);
  if (!membership) return null;
  return Object.freeze({
    sid: session.sessionId,
    principalId: ROOT_PRINCIPAL_ID,
    tenantId: membership.tenantId,
    roles: Object.freeze([membership.role]),
  });
}

// Single entry point: a native bearer token (cookies ignored) or the D1-backed cookie session.
export async function resolvePrincipal(request, env) {
  const principal = hasBearerCredential(request)
    ? await resolveBearerPrincipal(request, env)
    : await resolveSessionPrincipal(request, env);
  if (principal) principals.set(request, principal);
  return principal;
}

export async function isOwnerAuthorized(request, env) {
  return Boolean(await resolvePrincipal(request, env));
}

export async function authorizeOwner(request, env) {
  const result = await authorizePrincipal(request, env);
  return result.response ?? null;
}

// Bearer requests carry no ambient browser credentials, so the same-origin (CSRF) rule does
// not apply to them. Cookie requests always require a same-origin Origin header.
export function isOwnerWriteRequest(request) {
  if (hasBearerCredential(request)) return true;
  return isSameOriginRequest(request);
}

export async function readJsonRequest(request, maxBytes) {
  const contentType = (request.headers.get("Content-Type") || "")
    .toLowerCase().split(";")[0].trim();
  if (contentType !== "application/json") {
    return { ok: false, status: 415, error: "JSON content type required." };
  }

  const declaredLength = Number(request.headers.get("Content-Length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return { ok: false, status: 413, error: "Request body is too large." };
  }

  if (!request.body) {
    return { ok: false, status: 400, error: "Invalid JSON request." };
  }

  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return { ok: false, status: 413, error: "Request body is too large." };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: "Invalid request body." };
  }

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return { ok: true, body: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON request." };
  }
}


export async function authorizePrincipal(request, env) {
  if (hasBearerCredential(request)) {
    if (!hasD1(env)) return { response: jsonResponse({ error: "Authentication is not configured." }, 503) };
  } else if (!authConfigAvailable(env)) {
    return { response: jsonResponse({ error: "Authentication is not configured." }, 503) };
  }
  const principal = await resolvePrincipal(request, env);
  if (!principal) {
    return { response: jsonResponse({ error: "Authentication required." }, 401) };
  }
  return { principal };
}
