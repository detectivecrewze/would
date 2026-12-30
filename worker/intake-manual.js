import { emptyAnswers } from '../src/form/contract.js';
import { FormError, UUID } from '../src/form/schema.js';
import { intakeEnabled, intakeAccess } from './intake-admin.js';
import { kvGet, put, digest, json, only, locked, formToken } from './form.js';

function blankProject(id) {
  return {
    id, locale: 'id', theme: 'classic', sender: '', recipient: '',
    puzzle: { photo: '' },
    cover: { kicker: '', title: '', hint: '', photo: '' },
    memory: { label: '', title: '', body: '', caption: '', photo: '' },
    reasons: { label: '', title: '', items: ['', '', ''], note: '', photo: '' },
    letter: { label: '', title: '', body: '', signoff: '' },
    question: { label: '', title: '', yes: '', no: '', yesBody: '', noBody: '' },
    music: { title: '', artist: '', coverUrl: '', url: '', source: 'library' },
  };
}

export async function handleManualIntake(request, env, cors = {}) {
  if (new URL(request.url).pathname !== '/api/admin/orders/manual') return null;
  const reply = (value, status = 200) => Response.json(value, {
    status, headers: { ...cors, 'cache-control': 'no-store' },
  });
  if (!intakeEnabled(request, env)) return reply({ error: 'Endpoint tidak ditemukan.' }, 404);
  try {
    await intakeAccess(request, env, '', true);
    if (request.method !== 'POST') throw new FormError(405, 'invalid_method', 'Metode tidak didukung.');
    const origin = request.headers.get('origin');
    if (origin && !(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).includes(origin)) {
      throw new FormError(403, 'invalid_origin', 'Origin tidak diizinkan.');
    }
    if (!env.CRUSH_NOTE_KV || !env.FORM_ACCESS_SECRET) {
      throw new FormError(503, 'not_configured', 'Penyimpanan atau akses form belum tersedia.');
    }
    const body = await json(request, 8192);
    only(body, ['requestId', 'customerName', 'customerWhatsapp']);
    if (!UUID.test(body.requestId || '')) throw new FormError(400, 'invalid_request', 'Identitas pembuatan pesanan tidak valid.');
    const name = typeof body.customerName === 'string' ? body.customerName.trim() : '';
    const whatsapp = typeof body.customerWhatsapp === 'string' ? body.customerWhatsapp.trim() : '';
    if (!name || name.length > 80 || /[\x00-\x1f\x7f]/.test(name)) {
      throw new FormError(400, 'invalid_customer', 'Isi nama customer, maksimal 80 karakter.');
    }
    if (whatsapp.length > 40 || !/^\+?[0-9 ()-]+$/.test(whatsapp) || !/^[0-9]{7,15}$/.test(whatsapp.replace(/\D/g, ''))) {
      throw new FormError(400, 'invalid_customer', 'Isi nomor WhatsApp yang valid, termasuk kode negara bila diperlukan.');
    }
    const requestId = body.requestId.toLowerCase();
    const id = 'crush-note-' + (await digest('confession/manual/v1/' + requestId)).slice(0, 24);
    const orderId = 'MANUAL-CONFESS-' + requestId.replaceAll('-', '').toUpperCase();
    const fingerprint = await digest(JSON.stringify({ name, whatsapp }));
    return await locked('manual:' + requestId, async () => {
      const key = 'manual-order:' + requestId, intent = await kvGet(env, key);
      if (intent && (intent.fingerprint !== fingerprint || intent.projectId !== id || intent.orderId !== orderId)) {
        throw new FormError(409, 'manual_conflict', 'Percobaan ini sudah dipakai untuk detail customer berbeda.');
      }
      const keys = ['project-meta:' + id, 'project-draft:' + id, 'studio-token:' + id,
        'form-draft:' + id, 'form-access:' + id, 'dfy-order:' + orderId];
      const values = await Promise.all(keys.map((k, index) => index === 2 ? env.CRUSH_NOTE_KV.get(k) : kvGet(env, k)));
      if (!intent && (values.some(Boolean) || await kvGet(env, 'project-published:' + id))) {
        throw new FormError(409, 'manual_conflict', 'Identitas pesanan sudah digunakan. Tidak ada gift yang diubah.');
      }
      if ((values[0] && values[0].orderId !== orderId) ||
          (values[4] && values[4].orderId !== orderId) ||
          (values[5] && values[5].projectId !== id)) {
        throw new FormError(409, 'manual_conflict', 'Hubungan order dan project tidak cocok.');
      }
      const createdAt = intent?.createdAt || new Date().toISOString();
      const token = await formToken(id, env);
      if (!intent) await put(env, key, { fingerprint, projectId: id, orderId, createdAt });
      // Initialize only missing records. A retry must not reset submitted materials,
      // Studio edits/tokens, production status, or a published gift. KV is not a
      // distributed transaction; the existing one-isolate mutex remains the limit.
      if (!values[0]) await put(env, keys[0], { id, orderId, status: 'draft', createdAt,
        updatedAt: createdAt, publishedAt: null, fulfillmentMode: 'done_for_you', source: 'manual' });
      if (!values[1]) await put(env, keys[1], blankProject(id));
      if (!values[2]) await env.CRUSH_NOTE_KV.put(keys[2], await digest(crypto.randomUUID() + crypto.randomUUID()));
      if (!values[3]) {
        const answers = emptyAnswers();
        answers.photos = { puzzle: null, cover: null, memory: null, reasons: null };
        answers.music.assetId = null;
        answers.people.whatsapp = whatsapp;
        await put(env, keys[3], { revision: 0, answers, updatedAt: null, lastSaveId: null });
      }
      if (!values[4]) await put(env, keys[4], { orderId, tokenHash: await digest(token), status: 'open', activeRevision: 1 });
      if (!values[5]) await put(env, keys[5], { orderId, projectId: id, source: 'manual',
        customerName: name, customerWhatsapp: whatsapp, status: 'awaiting_materials', createdAt });
      return reply({ projectId: id, orderId, source: 'manual', customerName: name,
        formUrl: new URL('/form/' + id + '#token=' + token, env.PUBLIC_APP_URL || request.url).href,
        idempotent: Boolean(intent) }, intent ? 200 : 201);
    });
  } catch (e) {
    return reply({ error: e instanceof FormError ? e.message : 'Pesanan belum terkonfirmasi. Coba lagi untuk melanjutkan pesanan yang sama.',
      code: e.code || 'temporary_failure' }, e.status || 503);
  }
}
