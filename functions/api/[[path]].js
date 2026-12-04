function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export async function onRequest({ request, env }) {
  const base = (env.WORKER_API_URL || '').trim().replace(/\/+$/, '');
  if (!base || !/^https?:\/\//i.test(base)) {
    return json({ ok: false, msg: 'WORKER_API_URL belum diisi / tidak valid: ' + (env.WORKER_API_URL || '(kosong)') }, 500);
  }
  const url = new URL(request.url);
  const target = base + url.pathname + url.search;
  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.delete('content-length');
  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
      redirect: 'manual',
    });
    const out = new Headers(upstream.headers);
    out.delete('content-encoding');
    out.delete('content-length');
    out.delete('transfer-encoding');
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: out,
    });
  } catch (e) {
    return json({ ok: false, msg: 'Proxy gagal menghubungi Worker: ' + (e && e.message || e) + ' | target=' + target }, 502);
  }
}