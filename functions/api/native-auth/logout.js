import { readBearerToken, revokeSession } from "../../lib/native-auth.mjs";

// Idempotent: always 204, never sets or clears browser cookies.
export async function onRequestPost({ request, env }) {
  const token = readBearerToken(request);
  if (token && env.AEGIS_DB && typeof env.AEGIS_DB.prepare === "function") {
    await revokeSession(env.AEGIS_DB, token);
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
