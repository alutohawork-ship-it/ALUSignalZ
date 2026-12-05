// Pages Function: meneruskan semua /api/* ke Worker, sehingga frontend (relative '/api/...') tidak perlu diubah.
// Isi WORKER_ORIGIN di Pages > Settings > Environment variables (contoh: https://alusignalz.<akun>.workers.dev)
export async function onRequest(context) {
  const { request, env } = context;
  const origin = (env.WORKER_ORIGIN || '').replace(/\/+$/, '');
  if (!origin) {
    return new Response(JSON.stringify({ ok: false, error: 'WORKER_ORIGIN belum diisi' }), {
      status: 500, headers: { 'content-type': 'application/json' },
    });
  }
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  headers.delete('host');
  const init = { method: request.method, headers, redirect: 'manual' };
  if (request.method !== 'GET' && request.method !== 'HEAD') init.body = await request.arrayBuffer();
  return fetch(origin + url.pathname + url.search, init);
}
