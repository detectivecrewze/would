import { completionWhatsAppUrl } from './whatsapp.js';
import { API_BASE } from '../config.js';
import { FormSession, payloadFor, photoForUpload } from './api-client.js';
import { giftThemes } from '../themes.js';
import { mp3FileProblem } from '../mp3.js';
import { emptyAnswers, restoreAnswers, validateStep, suggestedQuestion, hasUrgentDeadline, exampleUrl, PROTOTYPE_KEY, PHOTO_ROLES, LIMITS } from './contract.js';

const root = document.querySelector('#form-app');
const review = document.querySelector('#review-dialog');
const preview = document.querySelector('#preview-dialog');
const local = ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
const liveId = location.pathname.match(/^\/form\/([a-z0-9][a-z0-9-]{2,63})$/)?.[1];
const liveMode = (local || location.hostname==='would.for-you-always.my.id') && liveId && liveId !== 'prototype';
let session = null;
const uploadFailures = new Map(), uploadProgress = new Map();
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${{ arrow:'<path d="M4 12h16m-5-5 5 5-5 5"/>', back:'<path d="M20 12H4m5-5-5 5 5 5"/>', heart:'<path d="m12 21-8-8C-3 6 7-1 12 6c5-7 15 0 8 7Z"/>', image:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 16 5-5 5 5 3-3 5 5"/>', music:'<path d="M9 18V5l11-2v13M9 9l11-2"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>', close:'<path d="m6 6 12 12M18 6 6 18"/>', check:'<path d="m5 12 4 4L19 6"/>', eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>', lock:'<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>', leaf:'<path d="M20 4C8 1 1 9 7 16s16 0 13-12Z"/><path d="m4 21 12-12"/>' }[name] || ''}</svg>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let answers = emptyAnswers(), step = 1, completed = 0, success = false, saveTimer, storageWorks = true, restoredFiles = false;
try { const stored = JSON.parse((liveMode ? null : localStorage.getItem(PROTOTYPE_KEY)) || 'null'); answers = restoreAnswers(stored); restoredFiles = stored?.filesNeedReselect === true; } catch { storageWorks = false; }
let photos = Object.fromEntries(PHOTO_ROLES.map(r => [r, null])), audio = null;
const selectionVersion = {}; const pending = new Set();
const en = () => answers.interfaceLocale === 'en';
const t = (id, english) => en() ? english : id;
const get = path => path.split('.').reduce((value, key) => value?.[key], answers);
const set = (path, value) => { const keys = path.split('.'); const final = keys.pop(); keys.reduce((v,k) => v[k], answers)[final] = value; };
const labels = () => [t('Tentang kalian','About you'),t('Isi hati','Your story'),t('Foto & suasana','Photos & mood'),t('Periksa','Review')];
const roleName = role => ({ puzzle:t('Puzzle pembuka','Opening puzzle'), cover:t('Sampul cerita','Story cover'), memory:t('Awal cerita','The beginning'), reasons:t('Alasan suka','Little reasons') })[role];
const themeName = id => giftThemes[id].name[en() ? 'en' : 'id'];
const relationshipName = value => ({ new:t('Baru kenal','Just met'), friends:t('Teman','Friends'), 'getting-close':t('Lagi dekat','Getting closer'), partners:t('Sudah pasangan','Already a couple'), other:t('Lainnya','Other') })[value] || t('Lainnya','Other');
const toneName = value => ({casual:t('Santai','Casual'),sweet:t('Manis','Sweet'),playful:'Playful',romantic:t('Romantis','Romantic')})[value] || '';
const fileSize = size => size >= 1024*1024 ? (size/1024/1024).toFixed(1)+' MiB' : Math.max(1,Math.round(size/1024))+' KiB';
const prototypeSavedLabel = () => storageWorks ? t('Tersimpan di perangkat ini','Saved on this device') : t('Isian hanya tersimpan di tab ini','Entries stay in this tab only');

function save() {
  if (session) { if (!session.submitted && !session.uncertain) session.queue(payloadFor(answers, photos, audio)); return; }
  clearTimeout(saveTimer);
  const label = root.querySelector('#save-state');
  if (label) label.textContent = t('Menyimpan di perangkat…','Saving on this device…');
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(PROTOTYPE_KEY, JSON.stringify({ ...answers, filesNeedReselect: Boolean(audio || Object.values(photos).some(Boolean) || restoredFiles) })); } catch { storageWorks = false; }
    const current = root.querySelector('#save-state'); if (current) current.textContent = savedLabel();
  }, 180);
}
function field(path, title, { hint = '', placeholder = '', type = 'text', optional = false, long = false, rows = 5 } = {}) {
  const id = path.replaceAll('.', '-');
  const attrs = `id="${id}" name="${esc(path)}" data-field="${esc(path)}" aria-describedby="${id}-hint" autocomplete="off"`;
  const input = type === 'textarea' ? `<textarea ${attrs} rows="${rows}" class="${long ? 'long' : ''}" placeholder="${esc(placeholder)}">${esc(get(path))}</textarea>` : `<input ${attrs} type="${type}" value="${esc(get(path))}" placeholder="${esc(placeholder)}" />`;
  return `<label class="field"><span class="label"><span>${esc(title)}${optional ? '' : ' <span class="required-mark">*</span>'}</span>${optional ? `<span class="optional">${t('Opsional','Optional')}</span>` : ''}</span>${input}<span class="hint" id="${id}-hint">${esc(hint)}</span></label>`;
}
function select(path, title, options, optional = false) {
  return `<label class="field"><span class="label">${title}${optional ? `<span class="optional">${t('Opsional','Optional')}</span>` : ''}</span><select name="${path}" data-field="${path}">${options.map(([v,l]) => `<option value="${v}" ${get(path) === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
}
function chips(path, title, options) {
  return `<fieldset><legend class="label">${title}</legend><div class="chips">${options.map(([v,l]) => `<label class="chip"><input type="radio" name="${path}" data-field="${path}" value="${v}" ${get(path) === v ? 'checked' : ''}/><span>${esc(l)}</span></label>`).join('')}</div></fieldset>`;
}
const previewButton = (section, text) => `<button type="button" class="text-button" data-preview="${section}">${icon('eye')}${esc(text || t('Lihat contoh','View example'))}</button>`;
const photoPicker = (role, text) => `<label class="file-button">${icon('image')}${esc(text || t('Pilih foto','Choose photo'))}<input type="file" data-photo="${role}" aria-label="${esc(t('Pilih foto: ','Choose photo: ') + roleName(role))}" accept="image/jpeg,image/png,image/webp" ${pending.has(role) ? 'disabled' : ''}/></label>`;
function head(index, title, desc, section) {
  return `<div class="section-head"><div><span class="section-index">${t('LANGKAH','STEP')} 0${index}</span><h2 id="step-title" tabindex="-1">${esc(title)}</h2><p>${esc(desc)}</p></div>${section ? previewButton(section) : ''}</div><div id="form-error" class="error-box" role="alert"></div><div id="sync-panel">${syncBanner()}</div>`;
}
function stepOne() {
  return `${head(1,t('Kenalan dulu, yuk.','Let’s meet the two of you.'),t('Nama yang kamu isi akan muncul di gift. Boleh pakai nama panggilan yang terasa paling dekat.','These names will appear in the gift. A nickname is perfectly fine.'))}
  <div class="fields"><div class="two-cols">${field('people.sender',t('Dari siapa?','From whom?'),{placeholder:t('Nama kamu','Your name')})}${field('people.recipient',t('Untuk siapa?','For whom?'),{placeholder:t('Nama dia','Their name')})}</div>
  ${field('people.nickname',t('Biasanya kamu panggil dia apa?','What do you usually call them?'),{optional:true,placeholder:t('Misalnya: Nay, sayang, atau nama lucunya','Their nickname or a little pet name'),hint:t('Tim bisa memakai panggilan ini agar tulisannya terasa lebih personal.','We can use this to make the writing feel more personal.')})}
  ${select('people.relationship',t('Sekarang kalian…','Right now, you’re…'),[['new',t('Baru kenal','Just getting to know each other')],['friends',t('Teman','Friends')],['getting-close',t('Lagi dekat','Getting closer')],['partners',t('Sudah pasangan','Already a couple')],['other',t('Lainnya','Something else')]])}
  ${chips('intent',t('Lewat gift ini, kamu ingin…','With this gift, you’d like to…'),[['like',t('Bilang suka','Say I like you')],['closer',t('Ajak lebih dekat','Get closer')],['date',t('Ajak pacaran','Ask to be together')],['custom',t('Tulis ajakan sendiri','Write my own question')]])}
  ${select('contentLanguage',t('Bahasa isi gift','Gift language'),[['id','Bahasa Indonesia'],['id-en',t('Indonesia + English','Indonesian + English')],['en','English']])}
  <details class="details"><summary>${t('Kontak untuk kabar & revisi','Contact for updates & revisions')}</summary><div class="details-body">${field('people.whatsapp','WhatsApp',{type:'tel',optional:true,placeholder:'08… / +62… / +60…',hint:t('Pada form pesanan nanti, nomor dari checkout sudah terisi. Nomor ini tidak tampil di gift.','Your checkout number will be prefilled in the order form. It will not appear in the gift.')})}</div></details></div>`;
}
function stepTwo() {
  const own = answers.letterMode === 'own';
  return `${head(2,t('Tulis senyamannya kamu.','Tell it in your own words.'),t('Nggak perlu kalimat sempurna. Yang penting, rasanya datang dari kamu.','It doesn’t need to be perfect. It only needs to sound like you.'),'letter')}
  <div class="fields"><fieldset><legend class="sr-only">${t('Cara menulis','Writing mode')}</legend><div class="choice-grid">${[['assist',t('Bantu aku susunkan','Help me write it'),t('Aku cerita intinya, tim bantu merangkai.','I’ll share the feeling; the team will shape it.')],['own',t('Aku sudah punya tulisan','I have my own letter'),t('Aku tinggal tempelkan suratku di sini.','I’ll paste my letter here.')]].map(([v,l,d])=>`<label class="choice ${answers.letterMode === v ? 'selected' : ''}"><input type="radio" name="letterMode" data-field="letterMode" value="${v}" ${answers.letterMode === v ? 'checked' : ''}/><span><strong>${l}</strong><small>${d}</small></span></label>`).join('')}</div></fieldset>
  ${own ? field('story.ownText',t('Surat yang ingin kamu sampaikan','The letter you want to share'),{type:'textarea',long:true,rows:8,placeholder:t('Tempelkan seluruh tulisanmu di sini…','Paste your full letter here…'),hint:t('Isinya tetap utuh. Kami tidak mengganti kata-katamu tanpa pilihanmu.','Your full text is kept. We won’t change your words without your choice.')}) + `<label class="check-row"><input type="checkbox" data-field="story.allowPolish" ${answers.story.allowPolish ? 'checked' : ''}/><span>${t('Boleh bantu rapikan bahasanya, tanpa mengubah maksudku.','You may polish the wording while keeping my meaning.')}</span></label>` : field('story.brief',t('Apa yang paling ingin kamu bilang?','What do you most want to say?'),{type:'textarea',long:true,placeholder:t('Misalnya: Aku suka dia, tapi suka gugup kalau bilang langsung. Aku ingin dia tahu kalau aku serius ingin kenal lebih dekat.','For example: I like them, but I get nervous saying it. I want them to know I’d love to get closer.'),hint:t('Boleh singkat, boleh panjang. Ini bahan untuk tim, bukan tulisan yang harus sudah rapi.','Short or long is fine. These are your notes for the team, not a finished letter.')})}
  ${chips('tone',t('Tulisannya ingin terasa…','The writing should feel…'),[['casual',t('Santai','Casual')],['sweet',t('Manis','Sweet')],['playful','Playful'],['romantic',t('Romantis','Romantic')]])}
  <details class="details" open><summary>${t('Tambahkan sedikit cerita kalian','Add a little of your story')} <span class="optional">${t('Opsional','Optional')}</span></summary><div class="details-body fields">${field('story.beginning',t('Mulai dekatnya gimana?','How did you get closer?'),{type:'textarea',optional:true,rows:3,placeholder:t('Awalnya cuma teman sekelas, terus jadi sering tukar cerita…','We started as classmates, then began sharing little stories…'),hint:t('Bahan untuk bagian awal cerita. Isi yang benar-benar terjadi, ya.','This helps with the beginning chapter. Share what really happened.')})}<fieldset><legend class="label">${t('Hal kecil yang kamu suka dari dia','Little things you like about them')} <span class="optional">${t('Isi yang terpikir saja','Share what comes to mind')}</span></legend><div class="reason-list">${[0,1,2].map(i=>`<div class="reason-item"><b>0${i+1}</b><label class="field" style="flex:1"><span class="sr-only">${t('Alasan','Reason')} ${i+1}</span><input name="story.reasons.${i}" data-field="story.reasons.${i}" value="${esc(answers.story.reasons[i])}" placeholder="${esc([t('Misalnya, dia selalu mau mendengarkan','For example, they always listen'),t('Hal lain yang bikin kamu tersenyum','Something else that makes you smile'),t('Boleh dikosongkan dulu','It’s okay to leave this blank')][i])}"/></label></div>`).join('')}</div><p class="hint">${t('Nggak harus tiga. Kalau bahannya belum cukup, tim akan bantu meninjaunya.','It doesn’t have to be three. The team will review if more detail is needed.')}</p></fieldset></div></details></div>`;
}
function stepThree() {
  return `${head(3,t('Bikin makin terasa kamu.','Make it feel like you.'),t('Foto, warna, dan satu lagu untuk menemani ceritamu. Semuanya boleh sederhana.','Photos, a colour, and a song for your story. Simple is lovely too.'),'opening')}
  <div class="fields"><div><div class="section-title-row"><h3 class="minor-title">${t('Empat bagian, empat foto pilihanmu.','Four moments, four photos.')} <span class="optional">${t('Opsional','Optional')}</span></h3>${previewButton('puzzle',t('Lihat contoh','See example'))}</div>
  <p class="photo-intro">${t('Boleh pilih sampai 4 foto berbeda untuk bagian di bawah. Cuma punya satu? Aktifkan pilihan pakai foto yang sama.','Choose up to 4 different photos for the pages below. Have just one? You can reuse it too.')}</p>
  <div class="photo-grid">${PHOTO_ROLES.map((r,i)=>`<div class="photo-role">${photos[r] ? `<img src="${esc(photos[r].url)}" alt="${esc(roleName(r))}"/>` : `<div class="empty-photo">${icon('image')}<span>${t('Belum ada foto','No photo yet')}</span></div>`}<span class="photo-step">0${i+1}</span><strong>${roleName(r)}</strong><p class="hint">${[t('Dirangkai jadi puzzle saat gift dibuka.','Becomes the opening puzzle.'),t('Foto di sampul cerita kalian.','The photo on your story cover.'),t('Menemani kisah awal kalian.','Alongside your beginning chapter.'),t('Menemani alasan kamu suka dia.','Alongside your little reasons.')][i]}</p>${r === 'puzzle' || !answers.reusePhoto ? `${photoPicker(r,photos[r] ? t('Ganti foto','Replace photo') : t('Pilih foto','Choose photo'))}${photos[r] ? `<button type="button" class="remove" data-remove-photo="${r}">${t('Hapus','Remove')}</button>` : ''}` : `<span class="photo-reused">${t('Mengikuti foto puzzle','Using the puzzle photo')}</span>`}</div>`).join('')}</div>
  <label class="check-row photo-reuse"><input type="checkbox" data-field="reusePhoto" ${!photos.puzzle && !answers.reusePhoto ? 'disabled' : ''} ${answers.reusePhoto ? 'checked' : ''}/><span>${t('Pakai foto puzzle untuk keempat bagian.','Use the puzzle photo for all four pages.')}<small>${t('Matikan untuk memilih foto berbeda di setiap bagian.','Turn off to choose different photos for each page.')}</small></span></label>
  <p class="hint">JPEG, PNG, WebP · ${t('maksimal 8 MiB per foto. Boleh dikosongkan jika tidak ada.','up to 8 MiB each. You can leave these empty.')}</p>
  ${restoredFiles ? `<p class="notice" style="margin-top:12px">${t('Pilihan file pada percobaan sebelumnya perlu dipilih ulang setelah refresh. Tulisanmu tetap tersimpan.','Please reselect files after refreshing this prototype. Your writing is still saved.')}</p>` : ''}</div>
  <div><div class="section-title-row"><h3 class="minor-title">${t('Pilih suasana warnanya','Choose the colour mood')}</h3>${previewButton('chapter2',t('Lihat warna ini','See this colour'))}</div><div class="themes">${Object.entries(giftThemes).map(([id,theme])=>`<button type="button" class="theme-option ${answers.theme === id ? 'active' : ''}" data-theme="${id}" aria-pressed="${answers.theme === id}" aria-label="${esc(themeName(id))}"><span class="theme-art" style="background:${theme.colors.canvas};color:${theme.colors.accent};--sample-paper:${theme.colors.paper}"><span class="theme-paper">${icon('heart')}</span></span><span class="theme-name">${esc(themeName(id))}</span>${answers.theme === id ? `<span class="theme-tick">${icon('check')}</span>` : ''}</button>`).join('')}</div></div>
  <div><div class="section-title-row"><h3 class="minor-title">${t('Lagu untuk ceritamu','A song for your story')} <span class="optional">${t('Opsional','Optional')}</span></h3></div><div class="audio-card">${audio ? `<div class="audio-info"><div class="upload-icon">${icon('music')}</div><div class="picked-name"><strong>${esc(audio.name)}</strong><br/>${fileSize(audio.size)} · ${session ? (local?t('tersimpan di server lokal','saved on the local server'):t('tersimpan','saved')) : t('dipilih di perangkat','selected on this device')}</div><button type="button" class="remove" data-action="remove-audio">${t('Hapus','Remove')}</button></div><audio src="${esc(audio.url)}" controls preload="none"></audio>` : `<p class="hint" style="margin-top:0">${t('Punya file lagunya? Pilih satu MP3. Kalau belum, lewati dulu juga boleh.','Have a song file? Choose one MP3. You can skip this for now.')}</p>`}<label class="file-button">${icon('music')}${audio ? t('Ganti MP3','Replace MP3') : t('Pilih MP3','Choose MP3')}<input type="file" data-audio accept=".mp3,audio/mpeg" aria-label="${t('Pilih MP3','Choose MP3')}" ${pending.has('audio') ? 'disabled' : ''}/></label><p class="hint">MP3 · ${t('maksimal 25 MiB. File baru dipakai setelah lolos pemeriksaan.','up to 25 MiB. A replacement is used only after validation.')}</p></div>
  <details class="details"><summary>${t('Judul lagu & penyanyi','Song title & artist')} <span class="optional">${t('Opsional','Optional')}</span></summary><div class="details-body two-cols">${field('music.title',t('Judul lagu','Song title'),{optional:true})}${field('music.artist',t('Penyanyi','Artist'),{optional:true})}</div></details></div>
  <p class="notice">${session ? (local?t('Foto dan MP3 yang berhasil diunggah tersimpan pada penyimpanan lokal terisolasi.','Completed photos and MP3 uploads are stored in isolated local storage.'):t('Foto dan MP3 yang berhasil diunggah tersimpan bersama bahan pesananmu.','Uploaded photos and MP3 files stay with your order materials.')) : t('Prototype: foto dan MP3 hanya dicoba di perangkat ini. Belum ada upload ke server.','Prototype: photos and MP3 files stay on this device. Nothing is uploaded to a server.')}</p></div>`;
}
function stepFour() {
  return `${head(4,t('Satu pertanyaan terakhir.','One last question.'),t('Tutup ceritamu dengan ajakan yang paling mewakili perasaanmu.','End your story with the question that feels most like you.'),'ending')}
  <div class="fields">${field('ending.question',t('Kamu ingin tanya apa ke dia?','What would you like to ask?'),{type:'textarea',rows:3,optional:answers.intent !== 'custom',placeholder:suggestedQuestion(answers.intent,answers.contentLanguage==='en'),hint:t('Boleh pakai saran di atas atau tulis pertanyaanmu sendiri.','Use the suggestion above or write your own question.')})}
  <details class="details"><summary>${t('Atur tulisan tombol & balasan','Customise buttons & replies')} <span class="optional">${t('Opsional','Optional')}</span></summary><div class="details-body fields"><div class="two-cols">${field('ending.yes',t('Tombol iya','Yes button'),{optional:true,placeholder:t('Iya, mau!','Yes, let’s try!')})}${field('ending.no',t('Tombol tidak','No button'),{optional:true,placeholder:t('Belum dulu','Not yet')})}</div>${field('ending.yesBody',t('Pesan setelah dia memilih iya','Message after yes'),{type:'textarea',optional:true,rows:3})}${field('ending.noBody',t('Pesan setelah dia memilih tidak','Message after no'),{type:'textarea',optional:true,rows:3,hint:t('Tetap hangat dan menghargai jawabannya.','Keep it kind and respect their answer.')})}</div></details>
  <div class="rule" style="margin:3px 0"></div>${field('deadline',t('Ada tanggal khusus?','A special date in mind?'),{type:'datetime-local',optional:true,hint:t('Jam dalam WIB (UTC+7). Tanggal yang dekat perlu dikonfirmasi ke admin.','Time is in WIB (UTC+7). A close deadline needs confirmation with the team.')})}
  <p id="deadline-warning" class="notice" ${hasUrgentDeadline(answers.deadline) ? '' : 'hidden'}>${t('Deadline ini dekat atau sudah lewat. Konfirmasikan ke admin; mengisi tanggal belum berarti jadwal sudah disetujui.','This deadline is close or in the past. Please check with the team; entering a date is not a confirmed booking.')}</p>
  ${field('notes',t('Ada yang ingin kamu titipkan ke tim?','Anything else for the team?'),{type:'textarea',optional:true,rows:3,placeholder:t('Misalnya: jangan terlalu puitis, pakai panggilan Nay…','For example: keep it natural, use the nickname Nay…')})}
  <div class="notice"><strong>${t('Nanti setelah bahan lengkap','Once all materials are complete')}</strong><br/>${t('Preview pertama maksimal 1×24 jam, hingga 3 kali revisi. Waktu revisi di luar estimasi preview pertama.','Your first preview within 24 hours, with up to 3 revisions. Revision time is separate from the first-preview estimate.')}</div></div>`;
}
function render() {
  const c = giftThemes[answers.theme].colors;
  document.documentElement.style.setProperty('--accent',c.accentDeep);
  document.documentElement.style.setProperty('--tint',c.accentSoft);
  document.documentElement.lang = en() ? 'en' : 'id';
  document.title = t('Ceritakan tentang kalian','Tell us your story') + ' · For you, Always.';
  root.innerHTML = `<div class="shell"><header class="topbar"><span class="wordmark">For you, Always.</span><label class="locale-wrap"><span>${t('Bahasa','Language')}</span><select data-field="interfaceLocale" aria-label="${t('Bahasa antarmuka','Interface language')}"><option value="id" ${en() ? '' : 'selected'}>Indonesia</option><option value="en" ${en() ? 'selected' : ''}>English</option></select></label></header><div class="prototype-bar">${icon('lock')}<span><strong>${session ? (local?t('Uji form lokal','Local form test'):t('Form pribadi','Private form')) : t('Prototype lokal','Local prototype')}</strong> · ${session ? (local?t('Bahan tersimpan di backend lokal. Tidak mengubah pesanan website.','Materials are saved to the local backend. Website orders are unchanged.'):t('Isianmu disimpan otomatis. Simpan link ini untuk melanjutkan nanti.','Your entries save automatically. Keep this link to continue later.')) : t('Percobaan ini tidak mengirim pesanan atau mengubah gift.','This trial does not send an order or change a gift.')}</span></div>
  ${success ? successView() : `<section class="hero"><div><span class="eyebrow">CONFESSION PAGE · TERIMA JADI</span><h1>${t('Ceritakan tentang <em>kalian.</em>','Tell us <em>your story.</em>')}</h1><p>${t('Nggak perlu menulis dengan sempurna. Cukup jadi kamu, nanti tim kami bantu merangkai ceritanya.','You don’t need the perfect words. Just be you; our team will help shape your story.')}</p></div>${previewButton('puzzle',t('Lihat contoh Confession','See a Confession example'))}</section>
  <div class="layout"><div>${session ? `<p class="order-label">Order: <strong>${esc(session.server?.orderId)}</strong></p>` : ''}<form class="form-card" id="intake-form" novalidate><ol class="steps" aria-label="${t('Langkah pengisian','Form progress')}">${labels().map((l,i)=>`<li><button type="button" class="step-button ${step === i+1 ? 'current' : completed >= i+1 ? 'complete' : ''}" data-go="${i+1}" ${i+1 > completed+1 && i+1 !== step ? 'disabled' : ''} ${step === i+1 ? 'aria-current="step"' : ''}><span class="step-number">${completed >= i+1 && step !== i+1 ? icon('check') : '0'+(i+1)}</span><span>${l}</span></button></li>`).join('')}</ol><div class="card-body">${[stepOne,stepTwo,stepThree,stepFour][step-1]()}</div><footer class="footer-nav"><button type="button" class="nav-back" data-action="back" ${step === 1 ? 'style="visibility:hidden"' : ''}>${icon('back')}${t('Kembali','Back')}</button><button type="submit" class="primary">${step === 4 ? t('Periksa pesanan','Review details') : t('Lanjut','Continue')}${icon('arrow')}</button></footer></form><div class="save-note"><span class="save-state" id="save-state" role="status">${savedLabel()}</span><span>${session ? t('Berkas yang selesai diunggah tetap tersedia setelah refresh.','Completed uploads stay available after refresh.') : t('Foto & MP3 perlu dipilih ulang setelah refresh.','Reselect files after refreshing.')}</span></div></div><aside class="aside"><div class="aside-art">${icon('heart')}<span>one little story,<br/>a lot of feelings.</span></div><span class="eyebrow">A LITTLE REMINDER</span><h3>${t('Nggak harus sempurna.','It doesn’t need to be perfect.')}</h3><p>${t('Cerita paling manis sering datang dari hal sederhana. Tulis saja seperti kamu lagi cerita ke teman.','The sweetest stories often start with something simple. Write as if you’re telling a friend.')}</p><div class="aside-note">${t('Cukup isi bahan ceritanya.<br/>Tim yang bantu menyusun gift.<br/>Bisa ditinjau sebelum dibagikan.','Just share the story.<br/>We’ll help craft the gift.<br/>Review it before sharing.')}</div></aside></div><p class="privacy">${icon('lock')} ${t('Cerita dan nomor kontakmu untuk tim produksi. Nomor kontak tidak ditampilkan di gift.','Your story and contact details are for the production team. Contact details do not appear in the gift.')}</p>`}</div>`;
  if(session?.uncertain || session?.submitted)root.querySelectorAll('#intake-form input,#intake-form select,#intake-form textarea').forEach(el=>el.disabled=true);
}
function savedLabel() {
 if(!session)return prototypeSavedLabel();
 const messages={loading:t('Mengambil isian…','Loading materials…'),saved:local?t('Tersimpan online di server lokal','Saved online to the local server'):t('Tersimpan','Saved'),saving:t('Menyimpan…','Saving…'),unsaved:t('Menunggu tersimpan online…','Waiting to save online…'),offline:session.storageOk?t('Belum tersimpan online · salinan perangkat aman','Not saved online · device copy is safe'):t('Belum tersimpan online · jangan tutup tab ini','Not saved online · keep this tab open'),conflict:t('Ada versi lain · perlu ditinjau','Another version needs review'),submitted:t('Bahan terkirim · hanya baca','Materials received · read-only'),submitting:t('Mengirim bahan…','Sending materials…'),'submit-uncertain':t('Status pengiriman perlu diperiksa','Submission status needs checking'),'access-error':t('Akses form tidak valid','Invalid form access'),error:t('Belum tersimpan · coba lagi','Not saved yet · retry')};
 return messages[session.status]||messages.unsaved;
}
function syncBanner(){
 if(!session)return '';
 let text='',buttons='';
 if(session.conflict){text=t('Isian berubah di tab atau perangkat lain. Pilih versi yang ingin dipakai. Isian tab ini belum ditimpa.','This form changed in another tab or device. Choose a version; this tab’s writing has not been overwritten.');buttons=`<button type="button" class="secondary" data-resolve="server">${t('Gunakan versi tersimpan','Use saved version')}</button><button type="button" class="secondary" data-resolve="local">${t('Simpan isian tab ini','Save this tab’s version')}</button>`;}
 else if(session.uncertain){text=t('Koneksi terputus saat mengirim. Kami belum bisa memastikan statusnya. Periksa dulu agar tidak mengirim ganda.','The connection was interrupted while sending. Check the status before trying again.');buttons=`<button type="button" class="secondary" data-action="check-submit">${t('Periksa status kirim','Check submission status')}</button>`;}
 else if(['offline','error','access-error'].includes(session.status)){text=savedLabel();buttons=session.status==='access-error'?'':`<button type="button" class="secondary" data-action="retry-save">${t('Coba simpan lagi','Retry saving')}</button>`;}
 let output=text?`<div class="sync-notice" role="status"><p>${esc(text)}</p><div class="sync-actions">${buttons}</div></div>`:'';
 for(const [role,f]of uploadFailures)output+=`<div class="sync-notice upload-failed"><p>${esc(t('Upload belum berhasil: ','Upload failed: ')+f.file.name)}. ${t('Pilihan sebelumnya tetap aman.','Your previous selection is safe.')}</p><div class="sync-actions"><button type="button" class="secondary" data-retry-upload="${role}">${t('Coba upload lagi','Retry upload')}</button><button type="button" class="secondary" data-keep-upload="${role}">${t('Tetap pakai sebelumnya','Keep previous selection')}</button></div></div>`;
 for(const role of pending)output+=`<div class="upload-progress"><span data-progress-label="${role}">${esc(role==='audio'?'MP3':roleName(role))}: ${uploadProgress.get(role)||0}%</span><progress data-progress="${role}" max="100" value="${uploadProgress.get(role)||0}"></progress></div>`;
 return output;
}
function sessionChanged(event){
 if(event.replace && session?.server){hydrateLive(session.view());if(session.submitted){success=true;if(review.open)review.close();}render();}
 const label=root.querySelector('#save-state');if(label)label.textContent=savedLabel();
 const panel=root.querySelector('#sync-panel');if(panel)panel.innerHTML=syncBanner();
 const locked=!!(session?.submitted||session?.uncertain);root.querySelectorAll('#intake-form input,#intake-form select,#intake-form textarea').forEach(el=>el.disabled=locked);
 const submit=review.querySelector('[data-action="submit-live"]');if(submit)submit.disabled=session?.status==='submitting';
}
function hydrateLive(view){
 answers=restoreAnswers(view.activeAnswers||view.draft.answers);const source=view.activeAnswers||view.draft.answers;const assets=new Map(view.assets.map(a=>[a.id,a]));
 for(const r of PHOTO_ROLES)photos[r]=assets.get(source.photos?.[r])||null;audio=assets.get(source.music?.assetId)||null;restoredFiles=false;
}
async function bootLive(){
 root.innerHTML='<p class="loading">Mengambil isian dari penyimpanan lokal…</p>';
 try{const token=new URLSearchParams(location.hash.slice(1)).get('token');session=new FormSession({projectId:liveId,token,apiBase:API_BASE,onChange:sessionChanged});const view=await session.load();hydrateLive(view);success=session.submitted;render();if(session.dirty&&!session.conflict)void session.flush();}
 catch{root.innerHTML='<div class="shell"><h1 style="margin-top:60px">Form belum bisa dibuka.</h1><p>Periksa link lengkap atau sambungan internet. Isian yang sudah tersimpan tidak dihapus.</p><button type="button" class="secondary" onclick="location.reload()">Coba lagi</button></div>';}
}
async function resolveConflict(which){try{const view=await session.resolve(which);hydrateLive(view);success=session.submitted;render();}catch{showMediaError(t('Versi terbaru belum dapat diambil. Coba lagi; isian tab ini tetap aman.','The latest version is unavailable. Please retry; this tab’s writing is safe.'));}}
async function checkSubmission(){try{const receipt=await session.refreshStatus();if(receipt){success=true;render();}else{render();showMediaError(t('Bahan belum terkirim. Sambungkan kembali lalu periksa ringkasan.','Materials have not been submitted. Reconnect and review the form.'));}}catch{showMediaError(t('Status belum dapat diperiksa. Jangan kirim ulang dulu; coba saat koneksi kembali.','Status cannot be checked yet. Retry when connected.'));}}
async function submitLive(){
 if(pending.size||uploadFailures.size)return;
 try{await session.submit();success=true;if(review.open)review.close();render();window.scrollTo(0,0);}
 catch(e){if(review.open)review.close();render();showMediaError(t('Bahan belum terkonfirmasi. Selesaikan penyimpanan atau periksa status pengiriman sebelum mencoba lagi.','Submission is not confirmed. Finish saving or check submission status before retrying.'));}
}
async function liveUpload(role,file,retry){
 if(!file||session.submitted||session.uncertain)return;
 if(role==='audio' && !retry){const issue=await mp3FileProblem(file,LIMITS.mp3);if(issue){showMediaError(t('Pilih MP3 valid maksimal 25 MiB. Lagu sebelumnya tetap aman.','Choose a valid MP3 up to 25 MiB. Your previous song is safe.'));return;}}
 const version=selectionVersion[role]=(selectionVersion[role]||0)+1;pending.add(role);uploadProgress.set(role,0);render();let prepared=retry,validationMessage='';
 try{
  prepared ||= {file:role==='audio'?file:await photoForUpload(file),uploadId:crypto.randomUUID()};
  const asset=await session.upload(prepared.file,prepared.uploadId,n=>{uploadProgress.set(role,n);const label=root.querySelector(`[data-progress-label="${role}"]`);if(label)label.textContent=(role==='audio'?'MP3':roleName(role))+': '+n+'%';const bar=root.querySelector(`[data-progress="${role}"]`);if(bar)bar.value=n;});
  if(selectionVersion[role]!==version)return;
  if(role==='audio')audio=asset;else{photos[role]=asset;if(role==='puzzle'&&answers.reusePhoto)for(const r of PHOTO_ROLES)photos[r]=asset;}
  uploadFailures.delete(role);save();
 }catch(e){if(prepared)uploadFailures.set(role,prepared);else validationMessage=t('Foto belum bisa diproses. Pilih JPEG/PNG/WebP lain.','The photo could not be processed. Choose another JPEG/PNG/WebP.');}
 finally{pending.delete(role);uploadProgress.delete(role);render();if(validationMessage)showMediaError(validationMessage);}
}
function receivedView(){
 const whatsappUrl=completionWhatsAppUrl({receipt:session.server.submission,answers,locale:answers.interfaceLocale});
 return `<section class="success-wrap"><div class="success-card"><div class="success-seal">${icon('check')}</div><span class="eyebrow">${t('BAHAN BERHASIL DITERIMA','MATERIALS RECEIVED')}</span><h1>${t('Ceritamu sudah<br/>kami terima.','Your story<br/>has been received.')}</h1><p>${t('Bahanmu sudah diterima tim kami. Form sekarang hanya bisa dibaca agar isinya tetap sama saat tim meninjaunya.','Our team has received your materials. This form is now read-only while they review them.')}</p><div class="receipt"><p>ORDER ID<br/><strong>${esc(session.server.orderId)}</strong></p><p>${esc(answers.people.sender)} ${icon('arrow')} ${esc(answers.people.recipient)}</p><p>${t('Tema','Theme')}: ${esc(themeName(answers.theme))}</p></div><div class="notice">${local?t('Uji lokal: belum ada pesan WhatsApp/email atau perubahan gift website.','Local test: no WhatsApp/email has been sent and no website gift has changed.'):t('Tim akan mengabarkan preview pertama melalui WhatsApp setelah bahan lengkap. Jika perlu bantuan, hubungi admin dengan Order ID di atas.','The team will share your first preview through WhatsApp once the materials are complete. Contact the team with the Order ID above if you need help.')}</div><div class="success-actions received-actions">${whatsappUrl ? `<a class="primary whatsapp-notify" data-notify-admin href="${esc(whatsappUrl)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${t('Beritahu Admin via WhatsApp','Notify Admin via WhatsApp')}</a>` : ''}<button type="button" class="secondary" data-action="review">${t('Lihat bahan terkirim','View submitted materials')}</button></div>${whatsappUrl ? `<p class="whatsapp-help">${t('WhatsApp akan terbuka dengan pesan siap kirim. Tekan Kirim untuk memberi tahu admin.','WhatsApp opens with a prepared message. Tap Send to notify the team.')}</p>` : ''}</div></section>`;
}
window.addEventListener('online',()=>{if(session&&!session.submitted)void session.flush();});
function successView() {
  if (session) return receivedView();
  return `<section class="success-wrap"><div class="success-card"><div class="success-seal">${icon('check')}</div><span class="eyebrow">${t('CONTOH HALAMAN SETELAH KIRIM','EXAMPLE CONFIRMATION SCREEN')}</span><h1>${t('Cerita kecilmu,<br/>siap dirangkai.','Your little story,<br/>ready to be crafted.')}</h1><p>${t('Pada form pesanan yang sudah aktif nanti, bahanmu akan langsung masuk ke tim. Untuk percobaan ini, semuanya tetap di perangkatmu.','In the completed order form, your materials will go to our team. In this prototype, everything stays on your device.')}</p><div class="receipt"><p><span class="optional">ORDER CONTOH / SAMPLE ORDER</span><br/><strong>DEMO-CONFESS-001</strong></p><p>${esc(answers.people.sender)} ${icon('arrow')} ${esc(answers.people.recipient)}</p><p>${t('Tema','Theme')}: ${esc(themeName(answers.theme))}</p></div><div class="next-list"><div class="next-item"><b>01</b><span>${t('Tim membaca cerita dan bahan yang kamu kirim.','The team reads your story and materials.')}</span></div><div class="next-item"><b>02</b><span>${t('Preview pertama dikabarkan melalui WhatsApp setelah bahan lengkap.','You receive a first preview via WhatsApp once materials are complete.')}</span></div><div class="next-item"><b>03</b><span>${t('Kamu meninjau, revisi bila perlu, lalu menerima link final dan QR.','You review it, request revisions if needed, and receive your final link and QR.')}</span></div></div><div class="success-actions"><button type="button" class="primary" data-action="review">${t('Lihat ringkasan','View summary')}</button><button type="button" class="secondary" data-action="return">${t('Kembali ke form','Back to form')}</button></div><p class="hint" style="margin:18px 0 0">${t('Simulasi selesai. Tidak ada bahan yang dikirim ke admin.','Simulation complete. No materials have been sent to the team.')}</p></div></section>`;
}
function validation(stepToCheck) {
  const errors = validateStep(answers,stepToCheck);
  if (!errors.length) return true;
  step = stepToCheck; success = false; render();
  const box = document.querySelector('#form-error');
  box.textContent = t('Lengkapi bagian yang ditandai dulu, ya. Tulisan dapat berisi hingga 60.000 karakter.','Please complete the highlighted fields. Writing can contain up to 60,000 characters.');
  for (const key of errors) root.querySelector(`[data-field="${key}"]`)?.setAttribute('aria-invalid','true');
  root.querySelector(`[data-field="${errors[0]}"]`)?.focus();
  return false;
}
function go(next) { step = next; success = false; render(); document.querySelector('#step-title')?.focus({preventScroll:true}); root.querySelector('.form-card')?.scrollIntoView({block:'start',behavior:'instant'}); }
function showMediaError(message) { const box = root.querySelector('#form-error'); if (box) { box.textContent = message; box.scrollIntoView({block:'center'}); } }
function releaseUnused() {
  const used = new Set(Object.values(photos).filter(Boolean).map(p=>p.url));
  for (const url of photoURLs) if (!used.has(url)) { URL.revokeObjectURL(url); photoURLs.delete(url); }
}
const photoURLs = new Set();
async function choosePhoto(role, file) {
  if (!file) return;
  if (session) return liveUpload(role, file);
  if (!/\.(jpe?g|png|webp)$/i.test(file.name) || !['image/jpeg','image/png','image/webp'].includes(file.type) || !file.size || file.size > LIMITS.photo) { showMediaError(t('Pilih foto JPEG, PNG, atau WebP maksimal 8 MiB. Foto sebelumnya tetap disimpan.','Choose a JPEG, PNG, or WebP photo up to 8 MiB. Your previous photo is kept.')); return; }
  const version = selectionVersion[role] = (selectionVersion[role] || 0)+1;
  const url = URL.createObjectURL(file); pending.add(role);
  try {
    const image = new Image(); image.src = url; await image.decode();
    if (selectionVersion[role] !== version) { URL.revokeObjectURL(url); return; }
    const value = { url, name:file.name, size:file.size };
    photoURLs.add(url); photos[role] = value;
    if (role === 'puzzle' && answers.reusePhoto) for (const r of PHOTO_ROLES) photos[r] = value;
    releaseUnused(); restoredFiles = false; save();
  } catch { URL.revokeObjectURL(url); showMediaError(t('Foto belum bisa dibaca. Coba JPEG atau PNG lain; foto sebelumnya tetap aman.','This photo could not be read. Try another JPEG or PNG; your previous photo is safe.')); return; }
  finally { pending.delete(role); }
  render();
}
async function chooseAudio(file) {
  if (!file) return;
  if (session) return liveUpload('audio', file);
  const version = selectionVersion.audio = (selectionVersion.audio || 0)+1;
  pending.add('audio');
  try {
    const problem = await mp3FileProblem(file,LIMITS.mp3);
    if (version !== selectionVersion.audio) return;
    if (problem) { showMediaError(problem === 'size' ? t('MP3 harus berisi audio dan maksimal 25 MiB. Lagu sebelumnya tetap disimpan.','Choose a non-empty MP3 up to 25 MiB. Your previous song is kept.') : t('File ini bukan MP3 yang valid. Pilihan sebelumnya tetap aman.','This is not a valid MP3. Your previous selection is kept.')); return; }
    if (audio) URL.revokeObjectURL(audio.url);
    audio = { url:URL.createObjectURL(file),name:file.name,size:file.size }; save();
  } catch { showMediaError(t('File belum bisa dibaca. Silakan pilih ulang.','This file could not be read. Please choose it again.')); return; }
  finally { pending.delete('audio'); }
  render();
}
function line(label,value) { return `<dl class="review-line"><dt>${esc(label)}</dt><dd>${esc(value || t('Belum diisi','Not provided'))}</dd></dl>`; }
function reviewCard(title,index,html) { return `<section class="review-card"><header><h3>${title}</h3><button type="button" class="text-button" data-edit="${index}" ${session?.submitted || session?.uncertain ? 'disabled' : ''}>${t('Ubah','Edit')}</button></header>${html}</section>`; }
function openReview() {
  for (const s of [1,2,4]) if (!validation(s)) return;
  if (uploadFailures.size) { showMediaError(t('Selesaikan upload yang gagal atau pilih tetap memakai berkas sebelumnya.','Retry failed uploads or choose to keep the previous files.')); return; }
  if (pending.size) { showMediaError(t('File masih diperiksa. Tunggu sebentar, ya.','Files are still being checked. Please wait.')); return; }
  const own = answers.letterMode === 'own';
  review.innerHTML = `<header class="modal-header"><div><span class="eyebrow">${t('SEBELUM CERITAMU DIRANGKAI','BEFORE WE CRAFT YOUR STORY')}</span><h2 id="review-title">${t('Sudah terasa seperti kamu?','Does this feel like you?')}</h2><p>${t('Periksa bahanmu sekali lagi. Semua tulisan tetap utuh.','Take one more look. Your full writing is kept.')}</p></div><button type="button" class="close-button" data-close="review" aria-label="${t('Tutup ringkasan','Close summary')}">${icon('close')}</button></header><div class="review-body">
  ${reviewCard(t('01 · Tentang kalian','01 · About you'),1,line(t('Dari','From'),answers.people.sender)+line(t('Untuk','To'),answers.people.recipient)+line(t('Panggilan','Nickname'),answers.people.nickname)+line(t('Bahasa isi','Gift language'),{'id':'Bahasa Indonesia','en':'English','id-en':'Indonesia + English'}[answers.contentLanguage])+line('WhatsApp',answers.people.whatsapp)+line(t('Hubungan','Relationship'),relationshipName(answers.people.relationship))+line(t('Tujuan','Intent'),{like:t('Bilang suka','Say I like you'),closer:t('Ajak lebih dekat','Get closer'),date:t('Ajak pacaran','Ask to be together'),custom:t('Ajakan sendiri','My own question')}[answers.intent]))}
  ${reviewCard(t('02 · Cerita & isi hati','02 · Your story'),2,line(t('Cara menulis','Writing mode'),own ? t('Tulisan sendiri','My own letter') : t('Dibantu tim','Help from the team'))+line(t('Gaya','Tone'),toneName(answers.tone))+(own ? line(t('Rapikan bahasa','Polish wording'),answers.story.allowPolish ? t('Diizinkan','Allowed') : t('Pertahankan tulisan asli','Keep the original wording')) : '')+`<p class="review-copy" id="review-letter">${esc(own ? answers.story.ownText : answers.story.brief)}</p>`+line(t('Awal cerita','The beginning'),answers.story.beginning)+answers.story.reasons.filter(s=>s.trim()).map((r,i)=>line(t('Alasan ','Reason ')+(i+1),r)).join(''))}
  ${reviewCard(t('03 · Foto, warna & musik','03 · Photos, colour & music'),3,line(t('Warna','Colour'),themeName(answers.theme))+`<div class="review-photos">${PHOTO_ROLES.filter(r=>photos[r]).map(r=>`<figure><img src="${esc(photos[r].url)}" alt="${esc(roleName(r))}"/><figcaption>${roleName(r)}</figcaption></figure>`).join('') || `<p class="hint">${t('Tanpa foto. Gunakan ilustrasi bawaan.','No photos. Use the default illustration.')}</p>`}</div>`+line('MP3',audio?.name || t('Tanpa MP3','No MP3'))+line(t('Judul lagu','Song title'),answers.music.title)+line(t('Penyanyi','Artist'),answers.music.artist))}
  ${reviewCard(t('04 · Pertanyaan & catatan','04 · Question & notes'),4,line(t('Pertanyaan','Question'),answers.ending.question || suggestedQuestion(answers.intent,answers.contentLanguage==='en'))+line(t('Tombol iya','Yes button'),answers.ending.yes || (answers.contentLanguage==='en'?'Yes, let’s try!':'Iya, mau!'))+line(t('Tombol tidak','No button'),answers.ending.no || (answers.contentLanguage==='en'?'Not yet':'Belum dulu'))+line(t('Balasan iya','Yes reply'),answers.ending.yesBody || t('Gunakan saran tim','Use the team’s suggestion'))+line(t('Balasan tidak','No reply'),answers.ending.noBody || t('Gunakan saran tim','Use the team’s suggestion'))+line('Deadline',answers.deadline ? answers.deadline.replace('T',' · ')+' WIB' : t('Tidak ada tanggal khusus','No special date'))+line(t('Catatan','Notes'),answers.notes))}
  </div><footer class="modal-footer"><p>${session ? t('Periksa isianmu sebelum mengirim. Setelah berhasil, bahan akan ditinjau tim dan form menjadi hanya-baca.','Review your entries before sending. Our team will review the materials, and the form becomes read-only after submission.') : t('Prototype lokal: tombol ini hanya mencoba halaman konfirmasi. Tidak mengirim ke admin.','Local prototype: this button only simulates confirmation. Nothing is sent to the team.')}</p>${session?.submitted ? `<span class="save-state">${t('Bahan sudah terkirim','Materials received')}</span>` : `<button type="button" class="primary" data-action="${session ? 'submit-live' : 'simulate'}">${session ? t('Kirim bahan ke tim','Send materials to the team') : t('Simulasikan kirim bahan','Simulate sending materials')}${icon('arrow')}</button>`}</footer>`;
  review.showModal();
}
let previewOpener;
function openPreview(section, opener) {
  previewOpener = opener;
  preview.innerHTML = `<header class="modal-header"><div><h2 id="preview-title">${t('Intip ceritanya.','A peek at the story.')}</h2><p>${t('Contoh tampilan, bukan hasil akhir pesananmu.','An example, not your finished order.')}</p></div><button type="button" class="close-button" data-close="preview" aria-label="${t('Tutup contoh','Close example')}">${icon('close')}</button></header><iframe class="preview-frame" src="${esc(exampleUrl(answers.theme,section,answers.interfaceLocale))}" title="${t('Contoh gift Confession fiktif','Fictional Confession gift example')}"></iframe><p class="preview-note">${esc(themeName(answers.theme))} · ${t('Cerita fiktif Raka & Naya. Contoh tanpa suara.','A fictional Raka & Naya story. Silent example.')}</p>`;
  preview.showModal();
}
preview.addEventListener('close',()=>{ preview.replaceChildren(); if (previewOpener?.isConnected) previewOpener.focus({preventScroll:true}); });
document.addEventListener('click',event=>{
  const retry = event.target.closest('[data-retry-upload]'); if (retry) { const f=uploadFailures.get(retry.dataset.retryUpload); if(f)void liveUpload(retry.dataset.retryUpload,f.file,f); return; }
  const keep = event.target.closest('[data-keep-upload]'); if (keep) { uploadFailures.delete(keep.dataset.keepUpload); render(); return; }
  const resolve = event.target.closest('[data-resolve]'); if (resolve) { void resolveConflict(resolve.dataset.resolve); return; }
  const p = event.target.closest('[data-preview]'); if (p) return openPreview(p.dataset.preview,p);
  const close = event.target.closest('[data-close]'); if (close) return (close.dataset.close === 'review' ? review : preview).close();
  const edit = event.target.closest('[data-edit]'); if (edit) { review.close(); return go(Number(edit.dataset.edit)); }
  const theme = event.target.closest('[data-theme]'); if (theme) { answers.theme = theme.dataset.theme; save(); render(); return; }
  const goButton = event.target.closest('[data-go]'); if (goButton && !goButton.disabled) return go(Number(goButton.dataset.go));
  const remove = event.target.closest('[data-remove-photo]'); if (remove) { const role = remove.dataset.removePhoto; photos[role] = null; if (role === 'puzzle' && answers.reusePhoto) for (const r of PHOTO_ROLES) photos[r] = null; releaseUnused(); save(); render(); return; }
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (action === 'retry-save') { void session?.flush(); return; }
  if (action === 'check-submit') { void checkSubmission(); return; }
  if (action === 'submit-live') { void submitLive(); return; }
  if (session?.submitted && action === 'return') return;
  if (action === 'back') go(Math.max(1,step-1));
  if (action === 'review') openReview();
  if (action === 'return') go(1);
  if (action === 'remove-audio') { if (audio) URL.revokeObjectURL(audio.url); audio = null; save(); render(); }
  if (action === 'simulate') { review.close(); success = true; render(); window.scrollTo(0,0); root.querySelector('h1')?.setAttribute('tabindex','-1'); root.querySelector('h1')?.focus({preventScroll:true}); }
});
root.addEventListener('submit',event=>{ event.preventDefault(); if(session?.submitted || session?.uncertain)return; if (!validation(step)) return; if (pending.size) return showMediaError(t('Tunggu sampai file selesai diperiksa.','Please wait for file validation.')); completed = Math.max(completed,step); if (step === 4) openReview(); else go(step+1); });
root.addEventListener('input',event=>{
  const input = event.target; if (!input.dataset.field || ['radio','checkbox','select-one'].includes(input.type)) return;
  set(input.dataset.field,input.value); input.removeAttribute('aria-invalid'); save();
  if (!validateStep(answers,step).length) { const error = root.querySelector('#form-error'); if (error) error.textContent = ''; }
  if (input.dataset.field === 'deadline') { const warning = document.querySelector('#deadline-warning'); if (warning) warning.hidden = !hasUrgentDeadline(input.value); }
});
root.addEventListener('change',event=>{
  const input = event.target;
  if (input.dataset.photo) return void choosePhoto(input.dataset.photo,input.files?.[0]);
  if (input.hasAttribute('data-audio')) return void chooseAudio(input.files?.[0]);
  if (!input.dataset.field || !['radio','checkbox','select-one'].includes(input.type)) return;
  const value = input.type === 'checkbox' ? input.checked : input.value;
  if(input.dataset.field === 'reusePhoto' && value && !photos.puzzle) { input.checked=false; showMediaError(t('Pilih foto puzzle dulu untuk memakai foto yang sama.','Choose the puzzle photo first to reuse it.')); return; }
  if(input.dataset.field === 'reusePhoto' && value && PHOTO_ROLES.some(r=>photos[r] && photos[r] !== photos.puzzle && photos[r].url !== photos.puzzle?.url) && !confirm(t('Ganti foto di semua bagian dengan foto puzzle?','Replace all page photos with the puzzle photo?'))) { input.checked=false; return; }
  set(input.dataset.field,value);
  if (input.dataset.field === 'reusePhoto' && value) { for (const r of PHOTO_ROLES) photos[r] = photos.puzzle; releaseUnused(); }
  save();
  if (['interfaceLocale','letterMode','reusePhoto'].includes(input.dataset.field)) render();
});
for (const dialog of [review,preview]) dialog.addEventListener('click',event=>{ if (event.target === dialog) { const r = dialog.getBoundingClientRect(); if (event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom) dialog.close(); } });
if (liveMode) await bootLive();
else if (local) render();
else root.innerHTML = '<p class="loading">Form belum tersedia. Silakan hubungi admin melalui halaman pesananmu.</p>';
