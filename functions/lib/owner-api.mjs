import { readBearerToken, verifyBearerToken } from "./native-auth.mjs";
import {
  authConfigAvailable,
  isAuthorized,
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

const nativePrincipals = new WeakMap();

// Server-derived principal for a request authorised by a native bearer token, else null.
export function nativePrincipalFor(request) {
  return nativePrincipals.get(request) ?? null;
}

const hasBearerCredential = request => readBearerToken(request) !== null;

// Boolean owner check for routes that build their own responses: native bearer when an
// aegis_nat_ Authorization header is present (cookies ignored), otherwise the cookie session.
export async function isOwnerAuthorized(request, env) {
  if (!hasBearerCredential(request)) return isAuthorized(request, env);
  if (!env?.AEGIS_DB || typeof env.AEGIS_DB.prepare !== "function") return false;
  const session = await verifyBearerToken(env.AEGIS_DB, readBearerToken(request));
  if (!session) return false;
  nativePrincipals.set(request, session.principalId);
  return true;
}

export async function authorizeOwner(request, env) {
  // Bearer requests are authenticated by bearer alone; cookies are ignored for them.
  if (hasBearerCredential(request)) {
    if (!env?.AEGIS_DB || typeof env.AEGIS_DB.prepare !== "function") {
      return jsonResponse({ error: "Authentication is not configured." }, 503);
    }
    if (!(await isOwnerAuthorized(request, env))) return jsonResponse({ error: "Authentication required." }, 401);
    return null;
  }
  if (!authConfigAvailable(env)) {
    return jsonResponse({ error: "Authentication is not configured." }, 503);
  }
  if (!(await isAuthorized(request, env))) {
    return jsonResponse({ error: "Authentication required." }, 401);
  }
  return null;
}

// Bearer requests carry no ambient browser credentials, so the same-origin (CSRF) rule does not apply.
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
