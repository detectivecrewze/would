import { el, button, modal, showAnswers, compareDialog } from './intake-ui.js';
import { stateLabels, photoLabels, niceDate, photoSummary } from './intake-view.js';
import { downloadIntakeZip } from './intake-zip.js';
import { openManualOrder } from './admin-manual.js';

export async function mountIntake({ host, request, openStudio, apiBase, notify, onCreated }) {
  let first;
  try { first = await request('/api/admin/orders'); } catch { return null; }
  let rows = first.orders, cursor = first.cursor, filter = 'active', query = '';
  const panel = el('section', undefined, 'intake-panel'); panel.id = 'intake-panel';
  const heading = el('div', undefined, 'intake-heading'), title = el('div');
  title.append(el('small', 'SETIAP CERITA PUNYA TEMPAT', 'intake-eyebrow'), el('h2', 'Meja cerita.'), el('p', 'Baca bahan, susun di Studio, lalu bagikan hasilnya.'));
  const create = button('Buat pesanan manual', () => openManualOrder({ request, openStudio, notify, onCreated: async () => onCreated ? onCreated() : refresh() }));
  create.className = 'manual-order-primary'; heading.append(title, create);
  const stats = el('div', undefined, 'intake-stats');
  const tools = el('div', undefined, 'intake-tools'), search = el('input'), select = el('select');
  search.type = 'search'; search.placeholder = 'Cari nama atau nomor pesanan…'; search.setAttribute('aria-label', 'Cari pesanan');
  for (const [key, label] of [['active', 'Pesanan aktif'], ['all', 'Semua pesanan'], ...Object.entries(stateLabels)]) { const option = el('option', label); option.value = key; select.append(option); }
  select.setAttribute('aria-label', 'Filter status pesanan'); select.value = filter;
  search.addEventListener('input', () => { query = search.value.toLocaleLowerCase().trim(); render(); });
  select.addEventListener('change', () => { filter = select.value; render(); });
  const refreshButton = button('Refresh', async () => { refreshButton.disabled = true; try { await refresh(); } catch (e) { notify(e.message); } finally { refreshButton.disabled = false; } });
  tools.append(search, select, refreshButton);
  const list = el('div', undefined, 'intake-order-list'); list.id = 'intake-order-list'; list.setAttribute('aria-live', 'polite');
  const more = button('Muat pesanan lainnya', async () => { more.disabled = true; try { const page = await request('/api/admin/orders?cursor=' + encodeURIComponent(cursor)); rows = [...new Map([...rows, ...page.orders].map(o => [o.projectId, o])).values()]; cursor = page.cursor; render(); } catch (e) { notify(e.message); } finally { more.disabled = false; } });
  const counter = el('p', '', 'intake-list-caption');
  panel.append(heading, stats, tools, counter, list, more); host.prepend(panel);
  if (!document.querySelector('link[data-intake-style]')) { const css = el('link'); css.rel = 'stylesheet'; css.href = '/src/intake.css'; css.dataset.intakeStyle = 'true'; document.head.append(css); }
  async function refresh() { const r = await request('/api/admin/orders'); rows = r.orders; cursor = r.cursor; render(); }
  function render() {
    stats.replaceChildren();
    for (const [key, label] of [['submitted', 'Bahan masuk'], ['in_progress', 'Dikerjakan'], ['completed', 'Riwayat selesai']]) {
      const card = button('', () => { filter = key; select.value = key; render(); }); card.className = 'intake-stat'; card.setAttribute('aria-pressed', String(filter === key));
      card.append(el('strong', String(rows.filter(o => o.status === key).length)), el('span', label)); stats.append(card);
    }
    const selected = rows.filter(o => (filter === 'all' || (filter === 'active' ? o.status !== 'completed' : o.status === filter)) && [o.orderId, o.projectId, o.customerName, o.summary?.sender, o.summary?.recipient].filter(Boolean).join(' ').toLocaleLowerCase().includes(query));
    list.replaceChildren(); more.hidden = !cursor;
    counter.textContent = `${selected.length} pesanan ditampilkan${cursor ? ' · muat lainnya untuk melihat lebih banyak' : ''}`;
    if (!selected.length) { const empty = el('div', undefined, 'intake-empty'); empty.append(el('h3', 'Belum ada cerita di sini.'), el('p', query ? 'Coba nama atau nomor pesanan lain.' : 'Pesanan akan muncul sesuai status yang kamu pilih.')); list.append(empty); }
    for (const order of selected) {
      const s = order.summary || {}, card = el('article', undefined, 'intake-order'), info = el('div', undefined, 'intake-order-info');
      const status = el('span', stateLabels[order.status] || order.status, 'intake-status'); status.dataset.state = order.status;
      info.append(status, el('h3', s.sender && s.recipient ? `${s.sender} → ${s.recipient}` : order.customerName || 'Menunggu nama customer'));
      const meta = el('p', `${order.source === 'manual' ? 'Pesanan manual' : 'Website'} · ${s.submittedAt ? 'Bahan masuk ' + niceDate(s.submittedAt) : 'Dibuat ' + niceDate(order.createdAt)}`, 'intake-meta');
      info.append(meta);
      if (s.photoLabel) info.append(el('p', s.photoLabel + (s.hasAudio ? ' · MP3 terlampir' : ''), 'intake-meta'));
      if (s.deadline) info.append(el('p', 'Deadline ' + niceDate(s.deadline), 'intake-deadline'));
      info.append(el('small', order.orderId, 'intake-reference'));
      const open = button('Detail pesanan →', async () => { open.disabled = true; try { await detail(order.projectId); } catch (e) { notify(e.message); } finally { open.disabled = false; } });
      card.append(info, open); list.append(card);
    }
  }
  function mediaSection(body, data) {
    const a = data.submission.answers, ids = new Set([...Object.values(a.photos), a.music.assetId].filter(Boolean));
    const head = el('div', undefined, 'intake-section-heading'); head.append(el('h3', 'Foto & lagu'), el('p', photoSummary(a.photos).label)); body.append(head);
    const media = el('section', undefined, 'intake-media');
    const assets = new Map(data.assets.map(asset => [asset.id, asset]));
    for (const asset of [...ids].map(id => assets.get(id)).filter(Boolean)) {
      const card = el('figure', undefined, 'intake-asset');
      if (asset.type === 'image') { const img = el('img'); img.src = asset.url; img.alt = asset.name; img.loading = 'lazy'; card.append(img); }
      else { const audio = el('audio'); audio.src = asset.url; audio.controls = true; audio.preload = 'none'; card.classList.add('is-audio'); card.append(el('strong', a.music.title || 'MP3 customer'), audio); }
      const caption = el('figcaption'); caption.append(el('span', asset.name, 'intake-filename'));
      if (asset.type === 'image') { const tags = el('div', undefined, 'intake-photo-tags'); for (const [role, id] of Object.entries(a.photos)) if (id === asset.id) tags.append(el('span', photoLabels[role])); caption.append(tags); }
      card.append(caption); media.append(card);
    }
    if (!ids.size) media.append(el('p', 'Tidak ada foto atau MP3 terlampir.'));
    body.append(media);
  }
  async function detail(id) {
    const data = await request('/api/admin/orders/' + id), { dialog, body } = modal('Detail pesanan'), base = '/api/admin/orders/' + id;
    const run = fn => async event => { const target = event?.currentTarget; if (target) target.disabled = true; try { await fn(); } catch (e) { notify(e.message); } finally { if (target) target.disabled = false; } };
    const a = data.submission?.answers, summary = el('section', undefined, 'intake-detail-summary');
    const status = el('span', stateLabels[data.order.status], 'intake-status'); status.dataset.state = data.order.status;
    summary.append(status, el('h3', a ? `${a.people.sender} → ${a.people.recipient}` : data.order.customerName || 'Bahan belum dikirim'), el('p', data.order.orderId, 'intake-reference'));
    if (data.order.source === 'manual') summary.append(el('p', 'Pemesan: ' + data.order.customerName + (data.order.customerWhatsapp ? ' · ' + data.order.customerWhatsapp : ''), 'intake-meta'));
    summary.append(el('p', data.submission ? 'Bahan versi ' + data.activeRevision + ' · ' + niceDate(data.submission.submittedAt) : 'Menunggu bahan customer', 'intake-meta')); body.append(summary);
    const actions = el('div', undefined, 'intake-actions');
    if (data.submission) {
      const apply = button('Terapkan bahan & buka Studio', run(() => compareDialog({ base, request, afterApply: async () => { await openStudio(id, { sameTab: true }); } })));
      apply.className = 'manual-order-primary'; actions.append(apply);
    }
    actions.append(button('Buka Studio', run(() => openStudio(id))), button('Salin link form', run(async () => { const r = await request('/api/admin/projects/' + id + '/intake-access', { method: 'POST', body: { orderId: data.order.orderId } }); await navigator.clipboard.writeText(r.formUrl); notify('Link form disalin.'); })));
    if (data.submission) actions.append(button('Unduh bahan ZIP', run(() => downloadIntakeZip({ id, request, apiBase }))));
    if (data.giftUrl) { const link = el('a', 'Lihat gift'); link.href = data.giftUrl; link.target = '_blank'; link.rel = 'noopener'; actions.append(link); }
    body.append(actions);
    if (data.submission) {
      body.append(el('p', 'Baca bahan di bawah, lalu terapkan ke draft Studio. Penerapan tidak memublikasikan gift.', 'intake-notice'));
      if (a.letterMode === 'assist') body.append(el('p', 'Customer meminta bantuan menulis. Inti pesan disimpan sebagai bahan; suratnya tetap perlu disusun tim di Studio.', 'intake-notice'));
      showAnswers(body, a); mediaSection(body, data);
    } else body.append(el('p', 'Form masih terbuka. Bahan yang sudah pernah dikirim bisa dilihat di riwayat. Draft Studio tetap tersimpan.', 'intake-notice'));
    const history = el('details', undefined, 'intake-history'); history.append(el('summary', 'Riwayat bahan & revisi · ' + data.history.length));
    for (const item of [...data.history].reverse()) { const row = el('div', undefined, 'intake-history-row'); row.append(el('p', 'Versi ' + item.revision + ' · ' + niceDate(item.submittedAt)), button('Lihat bahan', run(async () => { const old = await request(base + '?revision=' + item.revision), view = modal('Bahan versi ' + item.revision); if (old.submission) { showAnswers(view.body, old.submission.answers); mediaSection(view.body, old); } }))); history.append(row); }
    if (data.submission) history.append(button('Buka form untuk revisi', run(async () => { if (!confirm('Buka versi baru untuk customer? Bahan sebelumnya dan edit Studio tetap disimpan.')) return; await request(base + '/reopen', { method: 'POST', body: { revision: data.activeRevision, reopenId: crypto.randomUUID() } }); dialog.close(); await refresh(); await detail(id); })));
    body.append(history);
    const section = el('section', undefined, 'intake-answer-section'); section.append(el('h3', 'Untuk tim'), el('p', 'Status dan catatan ini hanya terlihat oleh admin.', 'intake-meta'));
    const select = el('select'); select.id = 'intake-status'; select.setAttribute('aria-label', 'Status pengerjaan');
    for (const [key, label] of Object.entries(stateLabels)) { const option = el('option', label); option.value = key; select.append(option); } select.value = data.order.status;
    const notes = el('textarea'); notes.id = 'intake-notes'; notes.setAttribute('aria-label', 'Catatan internal'); notes.placeholder = 'Catatan pengerjaan atau revisi…'; notes.value = data.order.internalNotes || '';
    section.append(select, notes, button('Simpan status & catatan', run(async () => { await request(base + '/status', { method: 'PUT', body: { status: select.value, notes: notes.value, baseVersion: data.order.version || 0 } }); dialog.close(); await refresh(); notify('Status dan catatan tersimpan.'); })));
    section.append(button('Salin konfirmasi WhatsApp', run(async () => { await navigator.clipboard.writeText('Halo kak, bahan Confession untuk pesanan ' + data.order.orderId + ' sudah kami terima. Tim akan meninjau dan mengabarkan preview pertama melalui WhatsApp setelah bahan lengkap.'); notify('Template pesan disalin. Belum dikirim.'); })));
    body.append(section);
  }
  render(); return { refresh };
}
