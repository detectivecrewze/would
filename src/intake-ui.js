import { niceDate, applyMaterials } from './intake-view.js';
import { giftThemes } from './themes.js';
export function el(tag, text, cls) { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (cls) node.className = cls; return node; }
export function button(text, fn) { const b = el('button', text); b.type = 'button'; b.addEventListener('click', fn); return b; }
export function modal(title) {
  if (!document.querySelector('link[data-intake-style]')) { const css = el('link'); css.rel = 'stylesheet'; css.href = '/src/intake.css'; css.dataset.intakeStyle = 'true'; document.head.append(css); }
  const dialog = el('dialog', undefined, 'intake-dialog'); dialog.setAttribute('aria-label', title);
  const head = el('header'), heading = el('div'); heading.append(el('small', 'CONFESSION · MEJA CERITA', 'intake-eyebrow'), el('h2', title));
  head.append(heading, button('Tutup', () => dialog.close())); const body = el('div', undefined, 'intake-body');
  dialog.append(head, body); dialog.addEventListener('close', () => dialog.remove()); document.body.append(dialog); dialog.showModal(); return { dialog, body };
}
export function displayValue(value) { return Array.isArray(value) ? value.filter(v => String(v).trim()).join('\n\n') : typeof value === 'boolean' ? (value ? 'Ya' : 'Tidak') : value == null || value === '' ? 'Belum diisi' : String(value); }
const choices = {
  relationship: { new: 'Baru kenal', friends: 'Teman', 'getting-close': 'Lagi dekat', partners: 'Sudah pasangan', other: 'Lainnya' },
  intent: { like: 'Bilang suka', closer: 'Ajak lebih dekat', date: 'Ajak pacaran', custom: 'Ajakan sendiri' },
  language: { id: 'Bahasa Indonesia', en: 'English', 'id-en': 'Indonesia + English' },
  tone: { casual: 'Santai', sweet: 'Manis', playful: 'Playful', romantic: 'Romantis' },
  theme: Object.fromEntries(Object.entries(giftThemes).map(([key, theme]) => [key, theme.name.id]))
};
export function showAnswers(container, a) {
  const section = (title, rows) => {
    const card = el('section', undefined, 'intake-answer-section'); card.append(el('h3', title));
    const grid = el('dl', undefined, 'intake-answer-grid');
    for (const [label, value, long = false] of rows) {
      if (value == null || value === '' || (Array.isArray(value) && !value.some(v => v.trim()))) continue;
      const row = el('div', undefined, 'intake-answer' + (long ? ' is-wide' : ''));
      row.append(el('dt', label), el('dd', displayValue(value))); grid.append(row);
    }
    if (grid.childElementCount) { card.append(grid); container.append(card); }
  };
  const p = a.people || {}, s = a.story || {}, ending = a.ending || {};
  section('01 · Tentang kalian', [['Dari', p.sender], ['Untuk', p.recipient], ['Panggilan', p.nickname], ['Hubungan', choices.relationship[p.relationship] || p.relationship], ['Tujuan', choices.intent[a.intent] || a.intent], ['Bahasa isi', choices.language[a.contentLanguage]], ['Tema', choices.theme[a.theme]], ['Gaya tulisan', choices.tone[a.tone]], ['WhatsApp', p.whatsapp]]);
  section('02 · Isi hati', [['Cara menulis', a.letterMode === 'own' ? 'Tulisan sendiri' : 'Dibantu tim'], ...(a.letterMode === 'own' ? [['Boleh dirapikan', s.allowPolish ? 'Ya, tanpa mengubah maksud' : 'Pertahankan tulisan asli'], ['Surat customer', s.ownText, true]] : [['Inti pesan untuk tim', s.brief, true]]), ['Awal cerita', s.beginning, true], ['Hal yang disukai', s.reasons, true]]);
  const other = a.letterMode === 'own' ? s.brief : s.ownText;
  if (other?.trim()) { const details = el('details', undefined, 'intake-history'); details.append(el('summary', 'Tulisan lain yang tetap disimpan'), el('p', other, 'intake-original')); container.append(details); }
  section('03 · Pertanyaan & balasan', [['Pertanyaan', ending.question || 'Mengikuti pilihan tujuan', true], ['Tombol iya', ending.yes || 'Gunakan saran tim'], ['Tombol tidak', ending.no || 'Gunakan saran tim'], ['Balasan iya', ending.yesBody, true], ['Balasan tidak', ending.noBody, true]]);
  section('04 · Catatan pesanan', [['Deadline', a.deadline ? niceDate(a.deadline) : 'Tidak ada tanggal khusus'], ['Catatan customer', a.notes, true], ['Judul lagu', a.music?.title], ['Penyanyi', a.music?.artist]]);
}
export const compareDialog = applyMaterials;
