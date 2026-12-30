import {el,button,modal,showAnswers,compareDialog} from './intake-ui.js';
import {downloadIntakeZip} from './intake-zip.js';
import {openManualOrder} from './admin-manual.js';
const stateLabels={awaiting_materials:'Menunggu bahan',submitted:'Bahan masuk',in_progress:'Dikerjakan',needs_clarification:'Perlu konfirmasi',completed:'Selesai'};
export async function mountIntake({host,request,openStudio,apiBase,notify,onCreated}){
 let rows=[],cursor=null,filter='all';let first;try{first=await request('/api/admin/orders');}catch{return null;}
 const panel=el('section',undefined,'intake-panel');panel.id='intake-panel';
 const heading=el('div',undefined,'intake-heading'),title=el('div');title.append(el('small','CONFESSION · TERIMA JADI'),el('h2','Antrean bahan customer'));
 const create=button('Buat Pesanan Terima Jadi',()=>openManualOrder({request,openStudio,notify,onCreated:async()=>{if(onCreated)await onCreated();else await refresh();}}));create.classList.add('manual-order-primary');heading.append(title,create);panel.append(heading);
 const filters=el('div',undefined,'intake-actions');for(const[key,label]of [['all','Semua'],...Object.entries(stateLabels)])filters.append(button(label,()=>{filter=key;render();}));
 const list=el('div');list.id='intake-order-list';const more=button('Muat pesanan lainnya',async()=>{const page=await request('/api/admin/orders?cursor='+encodeURIComponent(cursor));rows.push(...page.orders);cursor=page.cursor;render();});
 panel.append(filters,list,button('Refresh antrean',()=>refresh().catch(e=>notify(e.message))),more);host.prepend(panel);
 // Load the shared visual rules without opening a dialog.
 if(!document.querySelector('link[data-intake-style]')){const css=el('link');css.rel='stylesheet';css.href='/src/intake.css';css.dataset.intakeStyle='true';document.head.append(css);}
 async function refresh(){const r=await request('/api/admin/orders');rows=r.orders;cursor=r.cursor;render();}
 function render(){list.replaceChildren();more.hidden=!cursor;const selected=rows.filter(o=>filter==='all'||o.status===filter);if(!selected.length)list.append(el('p','Belum ada pesanan pada status ini.'));for(const order of selected){const card=el('article',undefined,'intake-order'),info=el('div');info.append(el('strong',order.orderId));if(order.source==='manual')info.append(el('span','Pesanan manual','manual-order-badge'),el('p',order.customerName));info.append(el('p',stateLabels[order.status]||order.status),el('small',order.projectId));card.append(info,button('Detail Order',()=>detail(order.projectId).catch(e=>notify(e.message))));list.append(card);}}
 async function detail(id){
  const data=await request('/api/admin/orders/'+id),{dialog,body}=modal('Detail Order · '+data.order.orderId);const base='/api/admin/orders/'+id;
  body.append(el('p','Status: '+(stateLabels[data.order.status]||data.order.status)+' · Versi bahan '+data.activeRevision));
  if(data.order.source==='manual'){const customer=el('section',undefined,'intake-card');customer.append(el('h3','Pesanan manual'),el('p',data.order.customerName),el('p','WhatsApp pemesan: '+data.order.customerWhatsapp));body.append(customer);}
  const actions=el('div',undefined,'intake-actions');const run=fn=>async()=>{try{await fn();}catch(e){notify(e.message);}};
  actions.append(button('Buka Studio',run(()=>openStudio(id))),button('Salin link form',run(async()=>{const r=await request('/api/admin/projects/'+id+'/intake-access',{method:'POST',body:{orderId:data.order.orderId}});await navigator.clipboard.writeText(r.formUrl);notify('Link form disalin.');})),button('Unduh bahan ZIP',run(()=>downloadIntakeZip({id,request,apiBase}))));
  if(data.giftUrl){const a=el('a','Lihat gift');a.href=data.giftUrl;a.target='_blank';a.rel='noopener';actions.append(a);}body.append(actions);
  if(data.submission){
   actions.append(button('Tinjau & terapkan ke Studio',run(()=>compareDialog({base,request,afterApply:async()=>{dialog.close();await refresh();await detail(id);}}))));
   body.append(el('h3','Bahan asli customer'),el('p','Diterima '+new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(new Date(data.submission.submittedAt))+' WIB'));
   showAnswers(body,data.submission.answers);
   const ids=new Set([...Object.values(data.submission.answers.photos),data.submission.answers.music.assetId].filter(Boolean)),media=el('section',undefined,'intake-media');
   for(const a of data.assets.filter(a=>ids.has(a.id))){const card=el('div');if(a.type==='image'){const img=el('img');img.src=a.url;img.alt=a.name;img.loading='lazy';card.append(img);}else{const audio=el('audio');audio.src=a.url;audio.controls=true;audio.preload='none';audio.style.maxWidth='100%';card.append(audio);}const label=el('p',a.name);card.append(label);media.append(card);}body.append(el('h3','Foto & MP3'),media);
   const reopen=button('Buka ulang form untuk revisi',run(async()=>{if(!confirm('Buka versi baru untuk customer? Bahan versi sebelumnya dan edit Studio tetap disimpan.'))return;await request(base+'/reopen',{method:'POST',body:{revision:data.activeRevision,reopenId:crypto.randomUUID()}});dialog.close();await refresh();await detail(id);}));body.append(reopen);
  }else body.append(el('p','Customer belum mengirim bahan versi aktif. Draft dan gift Studio tidak berubah.'));
  if(data.history.length){const history=el('details');history.append(el('summary','Riwayat '+data.history.length+' versi bahan'));for(const item of data.history)history.append(button('Lihat versi '+item.revision,run(async()=>{const old=await request(base+'?revision='+item.revision),view=modal('Bahan asli versi '+item.revision);if(old.submission)showAnswers(view.body,old.submission.answers);})));body.append(history);}
  const section=el('section',undefined,'intake-card');section.append(el('h3','Status & catatan internal'));const select=el('select');select.id='intake-status';select.setAttribute('aria-label','Status produksi');for(const[key,label]of Object.entries(stateLabels)){const option=el('option',label);option.value=key;select.append(option);}select.value=data.order.status;const notes=el('textarea');notes.id='intake-notes';notes.setAttribute('aria-label','Catatan internal');notes.value=data.order.internalNotes||'';
  section.append(select,notes,button('Simpan status & catatan',run(async()=>{await request(base+'/status',{method:'PUT',body:{status:select.value,notes:notes.value,baseVersion:data.order.version||0}});dialog.close();await refresh();notify('Status dan catatan tersimpan.');})),button('Salin konfirmasi WhatsApp',run(async()=>{await navigator.clipboard.writeText('Halo kak, bahan Confession untuk pesanan '+data.order.orderId+' sudah kami terima. Tim akan meninjau dan mengabarkan preview pertama melalui WhatsApp setelah bahan lengkap.');notify('Template pesan disalin. Belum dikirim.');})));body.append(section);
 }
 rows=first.orders;cursor=first.cursor;render();return{refresh};
}
