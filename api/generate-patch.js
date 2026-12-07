/*
CARA PASANG di api/generate.js:

1. Import (paling atas):
import { checkAccess, trialConsume } from '../lib/access.js';

2. Di awal handler, sebelum engine sinyal:
const acc = await checkAccess(email, isBot);
if (!acc.ok) return res.status(200).json({ ok: false, reason: acc.reason || acc.key });

3. SETELAH sinyal benar-benar TRIGGER (bukan STANDBY/batal), sebelum return:
if (out?.signal?.status !== 'STANDBY' && acc.client?.status === 'trial') {
await trialConsume(email);
}
// Sinyal batal/STANDBY → kuota TIDAK terpotong ✔
*/
