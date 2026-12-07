// Revelation Republic HYROX KL Squad Tracker — Cloudflare Worker API
//
// Two endpoints, both JSON:
//   GET  /athletes   -> returns the current array of registered athletes
//   POST /athletes   -> appends one athlete entry (no auth — see README)
//
// Data lives in a Workers KV namespace bound as ATHLETES_KV (one key: "athletes",
// a JSON array). This is intentionally the simplest possible storage model —
// fine for a few hundred/thousand race-weekend entries.

const ALLOWED_ORIGIN = "*";
// ^ Once your GitHub Pages site is live, tighten this to that exact origin,
//   e.g. "https://yourusername.github.io" — see README step 6.

function withCors(resp) {
  resp.headers.set("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
  resp.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  resp.headers.set("Access-Control-Allow-Headers", "Content-Type");
  return resp;
}

async function getAthletes(env) {
  const raw = await env.ATHLETES_KV.get("athletes");
  return raw ? JSON.parse(raw) : [];
}

async function saveAthletes(env, list) {
  await env.ATHLETES_KV.put("athletes", JSON.stringify(list));
}

function json(data, init = {}) {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: { "Content-Type": "application/json", ...(init.headers || {}) },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return withCors(new Response(null, { status: 204 }));
    }

    if (url.pathname === "/athletes" && request.method === "GET") {
      const list = await getAthletes(env);
      return withCors(json(list));
    }

    if (url.pathname === "/athletes" && request.method === "POST") {
      let entry;
      try {
        entry = await request.json();
      } catch {
        return withCors(json({ error: "Invalid JSON body" }, { status: 400 }));
      }

      // Minimal required-field validation
      if (!entry || !entry.name || !entry.day || !entry.time || !entry.category) {
        return withCors(
          json({ error: "name, day, time and category are required" }, { status: 400 })
        );
      }

      // Basic sanitisation / size limits so KV doesn't fill up with junk
      entry.name = String(entry.name).slice(0, 80);
      entry.category = String(entry.category).slice(0, 40);
      entry.day = String(entry.day).slice(0, 20);
      entry.time = String(entry.time).slice(0, 10);
      entry.partner = entry.partner ? String(entry.partner).slice(0, 80) : null;
      entry.team = entry.team ? String(entry.team).slice(0, 80) : null;
      entry.teammates = Array.isArray(entry.teammates)
        ? entry.teammates.slice(0, 10).map((n) => String(n).slice(0, 80))
        : null;
      entry.id = entry.id ? String(entry.id).slice(0, 60) : "u" + Date.now();
      entry.followed = false;

      const list = await getAthletes(env);

      if (list.length >= 2000) {
        return withCors(json({ error: "Registration list is full" }, { status: 429 }));
      }

      list.push(entry);
      await saveAthletes(env, list);

      return withCors(json(entry, { status: 201 }));
    }

    return withCors(json({ error: "Not found" }, { status: 404 }));
  },
};
