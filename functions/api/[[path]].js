export async function onRequest({ request, env }) {
  const base = (env.WORKER_API_URL || "").replace(/\/+$/, "");
  if (!base) {
    return new Response(JSON.stringify({ error: "WORKER_API_URL belum diisi" }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
  const url = new URL(request.url);
  const target = base + url.pathname + url.search;
  const headers = new Headers(request.headers);
  headers.delete("host");
  const upstream = await fetch(target, {
    method: request.method,
    headers,
    body: ["GET", "HEAD"].includes(request.method) ? undefined : request.body,
    redirect: "manual",
  });
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: upstream.headers,
  });
}