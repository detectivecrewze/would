import {el,button,modal,showAnswers,compareDialog} from './intake-ui.js';
export async function mountStudioIntake({id,request,beforeApply,onApplied,host}){
 const base='/api/studio/projects/'+id;let data;try{data=await request(base+'/intake');}catch{return;}
 const css=el('link');css.rel='stylesheet';css.href='/src/intake.css';css.dataset.intakeStyle='true';document.head.append(css);
 const bar=el('section',undefined,'intake-studio-bar');bar.id='studio-intake';bar.append(el('p',data.submission?'Bahan customer versi '+data.activeRevision+' tersedia. Lihat isinya atau terapkan ke draft.':'Terima Jadi · menunggu bahan customer versi '+data.activeRevision+'.'));
 const error=el('span');error.setAttribute('role','status');const run=fn=>async event=>{const b=event.currentTarget;b.disabled=true;try{await fn();error.textContent='';}catch(e){error.textContent=e.message;}finally{b.disabled=false;}};
 bar.append(button('Lihat bahan asli',run(async()=>{data=await request(base+'/intake');const {body}=modal('Bahan customer');if(data.submission){showAnswers(body,data.submission.answers);if(data.submission.prepared.warnings.length)body.append(el('p','Tim perlu meninjau kecukupan cerita dan menyusun surat jika customer meminta bantuan menulis.','intake-notice'));}else body.append(el('p','Bahan versi aktif belum dikirim.'));})),button('Terapkan bahan',run(()=>compareDialog({base,request,beforeApply,afterApply:onApplied}))),error);
 host.after(bar);
}
