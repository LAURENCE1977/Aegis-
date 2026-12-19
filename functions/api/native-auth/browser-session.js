import { ROOT_PRINCIPAL_ID, authConfigAvailable, createRevocableSessionToken, isSameOriginRequest, sessionCookie } from "../../lib/auth.mjs";
import { jsonResponse, readJsonRequest, resolveOwnerMembership } from "../../lib/owner-api.mjs";
import { consumeOneTimeCode } from "../../lib/native-auth.mjs";

// Browser passkey sign-in: trades a verified one-time code for a D1-backed, tenant-scoped cookie session.
export async function onRequestPost({ request, env }) {
  if (!authConfigAvailable(env)) return jsonResponse({ error: "Authentication is not configured." }, 503);
  if (!isSameOriginRequest(request)) return jsonResponse({ error: "Invalid request origin." }, 403);
  if (!env.AEGIS_DB || typeof env.AEGIS_DB.prepare !== "function") {
    return jsonResponse({ error: "Passkey sign-in is not configured." }, 503);
  }
  const parsed = await readJsonRequest(request, 2048);
  if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status);
  try {
    const consumed = await consumeOneTimeCode(env.AEGIS_DB, parsed.body?.code);
    if (!consumed) {
      return jsonResponse({ error: "Invalid or expired code." }, 401);
    }
    const requestedTenant = typeof parsed.body?.tenantId === "string" ? parsed.body.tenantId : null;
    const membership = await resolveOwnerMembership(env.AEGIS_DB, requestedTenant);
    if (!membership) return jsonResponse({ error: "Select an active tenant." }, 409);
    const { token, sessionId, expiresAt } = await createRevocableSessionToken(env.AEGIS_SESSION_SECRET);
    const inserted = await env.AEGIS_DB.prepare(
      `INSERT INTO auth_sessions (session_id, created_at, expires_at, revoked_at, principal_id, tenant_id, roles_json) SELECT ?, ?, ?, NULL, ?, ?, ?
       FROM native_passkey_credentials WHERE id = ? AND principal_id = ? AND revoked_at IS NULL
       RETURNING session_id`
    ).bind(sessionId, new Date().toISOString(), expiresAt, ROOT_PRINCIPAL_ID, membership.tenantId, JSON.stringify([membership.role]),
      consumed.credential_id, consumed.principal_id).first();
    if (!inserted) return jsonResponse({ error: "Invalid or expired code." }, 401);
    return jsonResponse({ authenticated: true, tenantId: membership.tenantId, role: membership.role }, 200, { "Set-Cookie": sessionCookie(token) });
  } catch {
    return jsonResponse({ error: "Unable to create an authenticated session." }, 503);
  }
}
