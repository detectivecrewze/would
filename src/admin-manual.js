import { el, button, modal } from './intake-ui.js';

const PENDING_KEY = 'confession:manual-order:pending:v1';
function storedAttempt() {
  try {
    const value = JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null');
    return value && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value.requestId || '') &&
      typeof value.customerName === 'string' && typeof value.customerWhatsapp === 'string' ?
      { requestId: value.requestId, customerName: value.customerName, customerWhatsapp: value.customerWhatsapp } : null;
  } catch { return null; }
}

export function openManualOrder({ request, openStudio, onCreated, notify }) {
  const { dialog, body } = modal('Buat Pesanan Terima Jadi');
  dialog.classList.add('manual-order-dialog');
  body.append(el('p', 'Untuk customer yang membeli lewat WhatsApp atau transfer manual. Setelah pembayaran kamu konfirmasi, kirim link form kepada customer.', 'manual-order-intro'));
  const form = el('form', undefined, 'manual-order-form');
  const field = (title, name, type, maxLength, placeholder) => {
    const label = el('label', title), input = el('input');
    input.name = name; input.type = type; input.required = true; input.maxLength = maxLength;
    input.placeholder = placeholder; input.autocomplete = 'off';
    label.append(input); form.append(label); return input;
  };
  const name = field('Nama customer', 'customerName', 'text', 80, 'Nama pemesan / panggilan');
  const whatsapp = field('WhatsApp customer', 'customerWhatsapp', 'tel', 40, '08123456789 atau +60123456789');
  form.append(el('p', 'Nama ini hanya untuk antrean admin. Nama pengirim dan penerima gift diisi sendiri oleh customer di form.', 'manual-order-help'));
  const error = el('p', '', 'intake-error'); error.setAttribute('role', 'status');
  const submit = el('button', 'Buat & dapatkan link form', 'manual-order-primary'); submit.type = 'submit';
  form.append(error, submit); body.append(form);
  let attempt = storedAttempt(), busy = false;
  form.addEventListener('input', () => { if (!attempt) error.textContent = ''; });
  const lock = () => { name.readOnly = whatsapp.readOnly = Boolean(attempt); };
  if (attempt) {
    name.value = attempt.customerName; whatsapp.value = attempt.customerWhatsapp; lock();
    error.textContent = 'Ada pembuatan pesanan yang belum terkonfirmasi. Coba lagi untuk melanjutkan pesanan yang sama.';
    submit.textContent = 'Coba lagi untuk pesanan yang sama';
  }
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !form.reportValidity()) return;
    if (!attempt) {
      const customerName = name.value.trim(), customerWhatsapp = whatsapp.value.trim();
      if (!customerName || /[\x00-\x1f\x7f]/.test(customerName) || !/^\+?[0-9 ()-]+$/.test(customerWhatsapp) || !/^[0-9]{7,15}$/.test(customerWhatsapp.replace(/\D/g, ''))) {
        error.textContent = 'Isi nama customer dan nomor WhatsApp yang valid.'; return;
      }
      attempt = { requestId: crypto.randomUUID(), customerName, customerWhatsapp };
      try { sessionStorage.setItem(PENDING_KEY, JSON.stringify(attempt)); }
      catch { attempt = null; error.textContent = 'Penyimpanan tab tidak tersedia. Aktifkan penyimpanan browser lalu coba lagi agar percobaan ulang tidak membuat pesanan ganda.'; return; }
    }
    busy = true; submit.disabled = true; lock(); error.textContent = '';
    const close = dialog.querySelector('header button'); close.disabled = true;
    submit.textContent = 'Menyiapkan form…';
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 25000);
    let result;
    try {
      result = await request('/api/admin/orders/manual', { method: 'POST', body: attempt, signal: controller.signal });
      const url = new URL(result.formUrl);
      const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname) && url.origin === location.origin;
      if ((!local && (url.protocol !== 'https:' || url.hostname !== 'would.for-you-always.my.id' || url.port)) ||
          url.username || url.password || url.search || url.pathname !== '/form/' + result.projectId || !/^#token=[a-f0-9]{64}$/.test(url.hash)) {
        throw Error('Alamat form belum dapat dikonfirmasi.');
      }
      try { sessionStorage.removeItem(PENDING_KEY); } catch {} attempt = null;
      body.replaceChildren(el('p', 'Form customer sudah siap.', 'manual-order-success'),
        el('p', result.customerName), el('p', result.orderId, 'manual-order-reference'),
        el('p', 'Kirim link form ini kepada customer. Setelah bahan dikirim, buka Detail Order untuk meninjau dan menerapkannya ke Studio.'));
      const label = el('label', 'Link form customer', 'manual-order-link-label'), link = el('input');
      link.readOnly = true; link.value = url.href; link.dataset.manualLink = 'true';
      link.addEventListener('focus', () => link.select()); label.append(link); body.append(label);
      const actions = el('div', undefined, 'intake-actions');
      actions.append(button('Salin link form', async () => {
        try { await navigator.clipboard.writeText(url.href); notify('Link form disalin. Kirim kepada customer lewat chat.'); }
        catch { link.focus(); link.select(); notify('Pilih dan salin link pada kolom form.'); }
      }));
      const preview = el('a', 'Buka form'); preview.href = url.href; preview.target = '_blank'; preview.rel = 'noopener noreferrer';
      actions.append(preview, button('Buka Studio', () => openStudio(result.projectId).catch(e => notify(e.message))));
      body.append(actions, el('p', 'Link Studio hanya untuk admin. Tidak ada pesan WhatsApp atau email yang dikirim otomatis.', 'manual-order-help'));
    } catch (e) {
      error.textContent = (e.name === 'AbortError' ? 'Koneksi terlalu lama. ' : '') + 'Pesanan belum terkonfirmasi. Coba lagi untuk pesanan yang sama; jangan membuat pesanan baru.';
      submit.textContent = 'Coba lagi untuk pesanan yang sama';
    } finally {
      clearTimeout(timer); busy = false; submit.disabled = false; close.disabled = false;
    }
    if (result && !attempt) {
      try { await onCreated(); }
      catch { notify('Form sudah dibuat. Refresh antrean untuk melihat pesanan.'); }
    }
  });
  if (!attempt) name.focus();
}
