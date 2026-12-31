// Public atelier contact, shared with the existing Memoria completion flow.
export const ATELIER_WHATSAPP = '6281936109076';
const line = value => String(value ?? '').replace(/[\x00-\x1f\x7f]+/g, ' ').trim();
export function completionWhatsAppUrl({ receipt, answers = {}, locale = 'id' } = {}) {
  if (!line(receipt?.orderId) || !receipt?.submittedAt || !Number.isFinite(Date.parse(receipt.submittedAt))) return null;
  const en = locale === 'en', people = answers.people || {}, parts = [
    en ? 'Hello For you, Always.!' : 'Halo For you, Always.!', '',
    en ? 'I have finished filling out the Confession Page form.' : 'Saya sudah selesai mengisi form Confession Page.', '',
    en ? '*Order Details:*' : '*Detail Pesanan:*',
    'Order ID: ' + line(receipt.orderId),
    ...(line(people.sender) ? [(en ? 'From: ' : 'Dari: ') + line(people.sender)] : []),
    ...(line(people.recipient) ? [(en ? 'To: ' : 'Untuk: ') + line(people.recipient)] : [])
  ];
  if (answers.deadline) {
    const date = new Date(answers.deadline + '+07:00');
    if (Number.isFinite(+date)) parts.push('Deadline: ' + new Intl.DateTimeFormat(en ? 'en-GB' : 'id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(date) + ' WIB');
  }
  parts.push('', en ? 'Please process my digital gift soon. Thank you!' : 'Mohon kado digital saya segera diproses ya. Terima kasih!');
  const url = new URL('https://wa.me/' + ATELIER_WHATSAPP); url.searchParams.set('text', parts.join('\n')); return url.href;
}
