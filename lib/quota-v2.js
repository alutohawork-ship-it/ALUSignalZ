// SEBELUM (race-prone):
// const key = 'quota:used:' + email;
// const cur = Number(await kvCmd(['GET', key])) || 0;
// await kvCmd(['SET', key, String(cur + 1)]);

// SESUDAH (atomik, aman untuk Cloudflare multi-isolate):
export async function quotaConsume(email) {
  const key = 'quota:used:' + String(email || '').toLowerCase();
  // INCR mengembalikan nilai baru setelah increment — atomik di Redis/Upstash
  const used = Number(await kvCmd(['INCR', key])) || 0;
  return used;
}
