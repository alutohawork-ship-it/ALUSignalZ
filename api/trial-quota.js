import { trialQuotaInfo } from '../lib/access.js';

export default async function handler(req, res) {
const email = req.query.email || req.body?.email;
if (!email) return res.status(200).json({ ok: false, reason: 'noEmail' });
const info = await trialQuotaInfo(email);
if (!info) return res.status(200).json({ ok: false, reason: 'notTrial' });
return res.status(200).json({ ok: true, ...info }); // { day, limit, used, remaining, label }
}
