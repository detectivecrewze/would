import { PHOTO_ROLES, LIMITS } from './contract.js';
import { validateIntake } from './schema.js';

export function payloadFor(answers,photos,audio){return{...structuredClone(answers),photos:Object.fromEntries(PHOTO_ROLES.map(r=>[r,photos[r]?.id||null])),music:{...answers.music,assetId:audio?.id||null}};}
export class ApiError extends Error{constructor(body,status){super(body.error||'Permintaan belum berhasil.');this.code=body.code;this.status=status;this.fields=body.fields||[];}}
function storage(name){try{return globalThis[name];}catch{return null;}}
export class FormSession{
 constructor({projectId,token,apiBase='',onChange=()=>{},fetchImpl=globalThis.fetch?.bind(globalThis),localStore=storage('localStorage'),sessionStore=storage('sessionStorage'),tabId}){
  if(!/^[a-z0-9][a-z0-9-]{2,63}$/.test(projectId)||!token)throw new Error('Link form tidak lengkap.');
  this.id=projectId;this.apiBase=apiBase.replace(/\/$/,'');this.token=token;this.fetch=fetchImpl;this.onChange=onChange;this.store=localStore;this.storageOk=Boolean(localStore);this.seq=0;this.dirty=false;this.submitted=false;this.conflict=false;this.uncertain=false;
  try{tabId ||= sessionStore?.getItem('confession:form-tab');if(!tabId){tabId=crypto.randomUUID();sessionStore?.setItem('confession:form-tab',tabId);}}catch{tabId=crypto.randomUUID();this.storageOk=false;}
  this.key='confession:dfy-form:v1:'+projectId+':'+tabId;try{this.cached=JSON.parse(this.store?.getItem(this.key)||'null');}catch{this.cached=null;this.storageOk=false;}
  if(this.cached?.projectId!==projectId)this.cached=null;
  this.status='loading';this.lastWriteAt=0;
 }
 async request(suffix='',method='GET',body){
  const response=await this.fetch(this.apiBase+'/api/form/projects/'+encodeURIComponent(this.id)+suffix,{method,cache:'no-store',headers:{'X-Form-Token':this.token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const value=await response.json();if(!response.ok)throw new ApiError(value,response.status);return value;
 }
 notify(status,extra={}){this.status=status;this.onChange({status,storageOk:this.storageOk,session:this,...extra});}
 write(){try{this.store?.setItem(this.key,JSON.stringify({projectId:this.id,answers:this.answers,serverRevision:this.revision,dirty:this.dirty,seq:this.seq,operation:this.operation||null,context:this.server,submissionId:this.submissionId||null,submissionAttempted:!!this.submissionAttempted}));if(!this.store)this.storageOk=false;}catch{this.storageOk=false;}}
 async load(){
  let remote;
  try{remote=await this.request();}catch(e){
   const c=this.cached;
   if((!e.status||e.status>=500)&&c?.context&&c.answers){this.server=c.context;this.answers=validateIntake(c.answers);this.revision=c.serverRevision;this.dirty=c.dirty;this.seq=c.seq||0;this.operation=c.operation;this.submissionId=c.submissionId;this.submissionAttempted=c.submissionAttempted;this.needsReconcile=true;this.submitted=c.context.status==='submitted';this.notify(this.submitted?'submitted':'offline');return this.view();}
   this.notify('access-error');throw e;
  }
  this.server=remote;this.revision=remote.draft.revision;this.needsReconcile=false;this.submitted=remote.status==='submitted';
  const c=this.cached;this.cached=null;
  this.answers=validateIntake(remote.draft.answers);this.seq=c?.seq||0;this.submissionId=c?.submissionId;
  if(this.submitted){this.dirty=false;this.operation=null;this.uncertain=false;this.write();this.notify('submitted');return this.view();}
  if(c?.dirty){
   try{this.answers=validateIntake(c.answers);this.dirty=true;this.operation=c.operation;
    if(c.serverRevision!==remote.draft.revision){
     if(c.operation?.saveId===remote.draft.lastSaveId){this.operation=null;this.dirty=JSON.stringify(this.answers)!==JSON.stringify(remote.draft.answers);}
     else this.conflict=true;
    }
   }catch{this.answers=validateIntake(remote.draft.answers);this.dirty=false;this.operation=null;}
  }
  this.write();this.notify(this.conflict?'conflict':this.dirty?'unsaved':'saved');return this.view();
 }
 view(){return{...this.server,activeAnswers:structuredClone(this.answers),dirty:this.dirty,conflict:this.conflict};}
 queue(answers){if(this.submitted||this.uncertain)return;this.answers=structuredClone(answers);this.seq++;this.dirty=true;this.write();this.notify(this.conflict?'conflict':'unsaved');clearTimeout(this.timer);this.timer=setTimeout(()=>void this.flush(),1200);}
 async flush(){
  clearTimeout(this.timer);if(this.inflight)return this.inflight;
  this.inflight=this.drain();try{return await this.inflight;}finally{this.inflight=null;}
 }
 async drain(){
  if(this.submitted)return true;if(this.conflict||this.uncertain)return false;
  if(this.needsReconcile){this.cached={projectId:this.id,answers:this.answers,serverRevision:this.revision,dirty:this.dirty,seq:this.seq,operation:this.operation,submissionId:this.submissionId,context:this.server};try{await this.load();}catch{return false;}if(this.needsReconcile||this.conflict||this.submitted)return !this.dirty;this.onChange({status:this.status,session:this,replace:true});}
  while(this.dirty&&!this.conflict&&!this.submitted){
   const wait=1100-(Date.now()-this.lastWriteAt);if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
   this.operation ||= {baseRevision:this.revision,saveId:crypto.randomUUID(),answers:structuredClone(this.answers),seq:this.seq};this.write();this.notify('saving');
   try{
    const result=await this.request('/draft','PUT',{baseRevision:this.operation.baseRevision,saveId:this.operation.saveId,answers:this.operation.answers});
    this.lastWriteAt=Date.now();this.revision=result.revision;this.server.draft={revision:result.revision,answers:this.operation.answers,updatedAt:result.updatedAt,lastSaveId:this.operation.saveId};
    this.dirty=this.operation.seq!==this.seq;this.operation=null;this.write();
   }catch(e){
    if(e.code==='draft_conflict'||e.code==='idempotency_conflict'){this.conflict=true;this.write();this.notify('conflict',{error:e});}
    else if(e.code==='form_submitted'){try{await this.refreshStatus();}catch{}if(!this.submitted)this.notify('error',{error:e});}
    else this.notify(e.status===401?'access-error':e.status&&e.status<500?'error':'offline',{error:e});
    this.write();return false;
   }
  }
  if(!this.submitted)this.notify('saved');return !this.dirty;
 }
 async resolve(which){
  const remote=await this.request();this.server=remote;if(remote.status==='submitted'){this.finish(remote.submission,remote);return this.view();}
  this.revision=remote.draft.revision;this.conflict=false;this.operation=null;
  if(which==='server'){this.answers=validateIntake(remote.draft.answers);this.dirty=false;}else{this.dirty=true;this.seq++;}
  this.write();if(this.dirty)await this.flush();else this.notify('saved');return this.view();
 }
 finish(receipt,context){this.server=context||{...this.server,status:'submitted',submission:receipt,draft:{...this.server.draft,answers:this.answers,revision:receipt.sourceDraftRevision}};this.submitted=true;this.dirty=false;this.uncertain=false;this.operation=null;this.write();this.notify('submitted',{replace:true});return receipt;}
 async refreshStatus(){const remote=await this.request();if(remote.status==='submitted')return this.finish(remote.submission,remote);this.uncertain=false;this.notify(this.dirty?'unsaved':'saved');return null;}
 async submit(){
  if(this.submitted)return this.server.submission;
  if(this.submissionAttempted){const receipt=await this.refreshStatus();if(receipt)return receipt;}
  if(!await this.flush())throw new Error('Simpan isian online dan selesaikan konflik sebelum mengirim.');
  const remote=await this.request();if(remote.status==='submitted')return this.finish(remote.submission,remote);
  if(remote.draft.revision!==this.revision){this.conflict=true;this.notify('conflict');throw new Error('Isian berubah di perangkat lain. Periksa versi sebelum mengirim.');}
  this.submissionId ||= crypto.randomUUID();this.submissionAttempted=true;this.write();this.notify('submitting');
  try{const result=await this.request('/submit','POST',{draftRevision:this.revision,submissionId:this.submissionId});return this.finish(result.submission);}
  catch(e){
   try{const receipt=await this.refreshStatus();if(receipt)return receipt;}catch{}
   this.uncertain=!e.status||e.status>=500;this.notify(this.uncertain?'submit-uncertain':'error',{error:e});throw e;
  }
 }
 upload(file,uploadId,onProgress=()=>{}){
  return new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open('POST',this.apiBase+'/api/form/projects/'+encodeURIComponent(this.id)+'/media');xhr.timeout=45000;xhr.setRequestHeader('X-Form-Token',this.token);xhr.setRequestHeader('X-Upload-Id',uploadId);xhr.setRequestHeader('X-Filename',encodeURIComponent(file.name));xhr.setRequestHeader('Content-Type',file.type);xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress(Math.min(95,Math.round(e.loaded/e.total*95)));};xhr.onerror=()=>reject(new Error('Upload belum berhasil. Pilihan sebelumnya tetap aman.'));xhr.ontimeout=xhr.onerror;xhr.onabort=xhr.onerror;xhr.onload=()=>{let result;try{result=JSON.parse(xhr.responseText);}catch{return reject(new Error('Respons upload belum dapat dibaca.'));}if(xhr.status<200||xhr.status>=300)return reject(new ApiError(result,xhr.status));onProgress(100);this.server.assets=[...(this.server.assets||[]).filter(a=>a.id!==result.asset.id),result.asset];this.write();resolve(result.asset);};xhr.send(file);});
 }
 destroy(){clearTimeout(this.timer);}
}
export async function photoForUpload(file){
 if(!file.size||file.size>LIMITS.photo||!['image/jpeg','image/png','image/webp'].includes(file.type)||! /\.(jpe?g|png|webp)$/i.test(file.name))throw new Error('Pilih foto JPEG, PNG, atau WebP maksimal 8 MiB.');
 const url=URL.createObjectURL(file);
 try{const image=new Image();image.src=url;await image.decode();const scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);const blob=await new Promise(r=>canvas.toBlob(r,'image/webp',.86));if(!blob)throw new Error('Foto belum bisa diproses.');const ext=blob.type==='image/webp'?'webp':blob.type==='image/png'?'png':'jpg';return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.'+ext,{type:blob.type});}finally{URL.revokeObjectURL(url);}
}
