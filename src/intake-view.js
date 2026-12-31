export const stateLabels = { awaiting_materials: 'Menunggu bahan', submitted: 'Bahan masuk', in_progress: 'Dikerjakan', needs_clarification: 'Perlu konfirmasi', completed: 'Selesai' };
export const photoLabels = { puzzle: 'Puzzle pembuka', cover: 'Sampul cerita', memory: 'Awal cerita', reasons: 'Alasan suka' };
export function niceDate(value) {
  if (!value) return 'Belum ditentukan';
  const date = new Date(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) ? value + '+07:00' : value);
  return Number.isNaN(+date) ? value : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(date) + ' WIB';
}
export function photoSummary(photos = {}) {
  const values = Object.values(photos).filter(Boolean), count = new Set(values).size;
  return { count, placements: values.length, label: !count ? 'Tanpa foto' : count === 1 && values.length > 1 ? `1 foto · dipakai di ${values.length} bagian` : `${count} foto berbeda · ${values.length}/4 bagian` };
}
export function materialPaths(rows) {
  const hasMusic = rows.some(r => r.path === 'music.url' && r.after);
  return rows.filter(r => !r.same && !r.applied && (
    (hasMusic && r.path.startsWith('music.')) ||
    (Array.isArray(r.after) ? r.after.some(v => typeof v === 'string' && v.trim()) && (!Array.isArray(r.before) || !r.before.some(v => typeof v === 'string' && v.trim()) || r.after.every(v => typeof v === 'string' && v.trim())) : typeof r.after === 'string' ? r.after.trim() !== '' : r.after != null)
  )).map(r => r.path);
}
const attempts = new Map();
function pending(base) {
  if (attempts.has(base)) return attempts.get(base);
  try { const p = JSON.parse(sessionStorage.getItem('confession:apply:' + base)); if (p?.applyId && p?.draftHash && Array.isArray(p.paths)) return p; } catch {}
  return null;
}
function remember(base, body) {
  if (body) attempts.set(base, body); else attempts.delete(base);
  try { if (body) sessionStorage.setItem('confession:apply:' + base, JSON.stringify(body)); else sessionStorage.removeItem('confession:apply:' + base); } catch {}
}
export async function applyMaterials({ base, request, beforeApply = async () => {}, afterApply = async () => {}, confirmApply = message => window.confirm(message) }) {
  let body = pending(base);
  if (body) {
    if (!confirmApply('Lanjutkan penerapan bahan yang sebelumnya belum terkonfirmasi? Percobaan ulang memakai permintaan yang sama.')) return false;
  } else {
    await beforeApply();
    const comparison = await request(base + '/compare'), paths = materialPaths(comparison.rows);
    if (!paths.length) { await afterApply({ unchanged: true }); return true; }
    const writing = comparison.warnings?.includes('letter_needs_writing') ? '\nSurat masih perlu disusun tim dari inti pesan customer.' : '';
    if (!confirmApply('Terapkan bahan customer ke draft Studio?\nBagian yang diisi customer akan mengganti bagian terkait di draft. Bahan kosong dan bagian yang sudah pernah diterapkan tidak menimpa edit manual. Gift terbit tetap sama.' + writing)) return false;
    body = { revision: comparison.revision, draftHash: comparison.draftHash, paths, applyId: crypto.randomUUID(), reapply: false };
    remember(base, body);
  }
  try { await request(base + '/apply', { method: 'POST', body }); }
  catch (error) { if (error.status >= 400 && error.status < 500) remember(base, null); throw error; }
  remember(base, null);
  await afterApply({ unchanged: false });
  return true;
}
