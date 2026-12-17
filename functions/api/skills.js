import { authConfigAvailable } from "../lib/auth.mjs";
import { isOwnerAuthorized } from "../lib/owner-api.mjs";
import { listSkills } from "../lib/skills.mjs";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});

export async function onRequestGet({ request, env }) {
  if (!authConfigAvailable(env)) return json({ error: "Authentication is not configured." }, 503);
  if (!(await isOwnerAuthorized(request, env))) return json({ error: "Authentication required." }, 401);
  const skills = listSkills();
  return json({ skills, total: skills.length });
}
