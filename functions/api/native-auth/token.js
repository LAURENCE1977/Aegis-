import { jsonResponse, readJsonRequest } from "../../lib/owner-api.mjs";
import { exchangeCodeForToken } from "../../lib/native-auth.mjs";

export async function onRequestPost({ request, env }) {
  // Browser signals are denial criteria only. Their absence never authenticates a caller.
  if (["Origin", "Referer", "Cookie", "Authorization", "Sec-Fetch-Mode", "Sec-Fetch-Site", "Sec-Fetch-Dest"]
    .some(name => request.headers.has(name))) {
    return jsonResponse({ error: "Native exchange unavailable." }, 403);
  }
  if (!env.AEGIS_DB || typeof env.AEGIS_DB.prepare !== "function") {
    return jsonResponse({ error: "Native authentication storage is not configured." }, 503);
  }
  const parsed = await readJsonRequest(request, 2048);
  if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status);
  if (parsed.body && typeof parsed.body === "object" && ("principalId" in parsed.body || "tenantId" in parsed.body)) {
    return jsonResponse({ error: "Invalid request." }, 400);
  }
  let session;
  try {
    session = await exchangeCodeForToken(env.AEGIS_DB, parsed.body?.code);
  } catch {
    return jsonResponse({ error: "Native exchange unavailable." }, 503);
  }
  if (!session) return jsonResponse({ error: "Invalid or expired code." }, 401);
  return jsonResponse({
    accessToken: session.accessToken, tokenType: session.tokenType, expiresIn: session.expiresIn,
  });
}
