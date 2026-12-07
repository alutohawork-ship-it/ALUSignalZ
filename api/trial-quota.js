// api/trial-quota.js — endpoint badge kuota trial untuk header UI
// Deploy: Netlify Function / Worker — return JSON { ok, label, used, limit, day }
import { trialQuotaInfo } from '../lib/access.js';

export default async function handler(req) {
const url = new URL(req.url);
const email = url.searchParams.get('email');
if (!email) return Response.json({ ok: false, msg: 'email wajib' }, { status: 400 });
try {
const info = await trialQuotaInfo(email);
if (!info) return Response.json({ ok: false, msg: 'bukan trial' });
return Response.json({ ok: true, ...info });
} catch (e) {
return Response.json({ ok: false, msg: e.message }, { status: 500 });
}
}

// Jika pakai Netlify Functions (CommonJS), bungkus:
// exports.handler = async (event) => { ... panggil trialQuotaInfo(event.queryStringParameters.email) ... }
