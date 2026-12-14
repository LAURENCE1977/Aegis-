import {
  authConfigAvailable,
  constantTimeEqual,
  createSessionToken,
  isAuthorized,
  isSameOriginRequest,
  sessionCookie,
  clearSessionCookie,
} from "../lib/auth.mjs";

// Names only, never values, so a misconfigured deployment can see exactly what is wrong.
function configProblems(env) {
  const problems = [];
  if (typeof env?.AEGIS_PASSWORD !== "string" || env.AEGIS_PASSWORD.length < 12) problems.push("AEGIS_PASSWORD (missing or under 12 characters)");
  if (typeof env?.AEGIS_SESSION_SECRET !== "string" || env.AEGIS_SESSION_SECRET.length < 32) problems.push("AEGIS_SESSION_SECRET (missing or under 32 characters)");
  return problems;
}

const notConfigured = env => json({
  error: "Authentication is not configured. Set AEGIS_PASSWORD and AEGIS_SESSION_SECRET.",
  problems: configProblems(env),
}, 503);

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    ...headers,
  },
});

export async function onRequestGet({ request, env }) {
  if (!authConfigAvailable(env)) {
    return notConfigured(env);
  }
  return json({ authenticated: await isAuthorized(request, env) });
}

export async function onRequestPost({ request, env }) {
  if (!authConfigAvailable(env)) {
    return notConfigured(env);
  }
  if (!isSameOriginRequest(request)) return json({ error: "Invalid request origin." }, 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  if (!constantTimeEqual(body?.password, env.AEGIS_PASSWORD)) {
    return json({ error: "Incorrect password." }, 401);
  }

  const token = await createSessionToken(env.AEGIS_SESSION_SECRET);
  return json({ authenticated: true }, 200, { "Set-Cookie": sessionCookie(token) });
}

export async function onRequestDelete({ request }) {
  if (!isSameOriginRequest(request)) return json({ error: "Invalid request origin." }, 403);
  return json({ authenticated: false }, 200, { "Set-Cookie": clearSessionCookie() });
}
