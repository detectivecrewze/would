import { intakeEnabled } from './intake-config.js';
import { isMp3Audio } from '../src/mp3.js';
import { emptyAnswers, LIMITS } from '../src/form/contract.js';
import { FormError, UUID, validateIntake, prepareIntake } from '../src/form/schema.js';

// Owner chose KV. This mutex serializes one isolate, not distributed KV transactions.
const locks=new Map();
async function locked(id,fn){const prior=locks.get(id)||Promise.resolve();let release;const gate=new Promise(r=>release=r);const tail=prior.catch(()=>{}).then(()=>gate);locks.set(id,tail);await prior.catch(()=>{});try{return await fn();}finally{release();if(locks.get(id)===tail)locks.delete(id);}}
const idPattern=/^[a-z0-9][a-z0-9-]{2,63}$/;
const loopback=h=>['127.0.0.1','localhost','[::1]'].includes(h);
const hex=bytes=>[...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
const digest=async data=>hex(await crypto.subtle.digest('SHA-256',typeof data==='string'?new TextEncoder().encode(data):data));
async function formToken(id,env){if(!env.FORM_ACCESS_SECRET)throw new FormError(503,'not_configured','Akses form belum dikonfigurasi.');const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.FORM_ACCESS_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('confession-intake/v1/'+id)));}
const kvGet=(env,k)=>env.CRUSH_NOTE_KV.get(k,'json');
const put=(env,k,value)=>env.CRUSH_NOTE_KV.put(k,JSON.stringify(value));
async function limited(request,max){const length=Number(request.headers.get('content-length')||0);if(length>max)throw new FormError(413,'too_large','Ukuran file atau bahan melewati batas.');const reader=request.body?.getReader();if(!reader)return new Uint8Array();const chunks=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw new FormError(413,'too_large','Ukuran file atau bahan melewati batas.');}chunks.push(value);}const bytes=new Uint8Array(size);let at=0;for(const b of chunks){bytes.set(b,at);at+=b.length;}return bytes;}
async function json(request,max=2*1024*1024){if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw new FormError(415,'invalid_type','Gunakan JSON untuk bahan form.');try{return JSON.parse(new TextDecoder().decode(await limited(request,max)));}catch(e){if(e instanceof FormError)throw e;throw new FormError(400,'invalid_json','Data form tidak dapat dibaca.');}}
function only(body,keys){if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!keys.includes(k)))throw new FormError(400,'invalid_request','Format permintaan tidak valid.');}
function mediaUrl(request,env,key){return new URL('/media/'+key,env.MEDIA_PUBLIC_ORIGIN||new URL(request.url).origin).href;}
function publicAsset(request,env,a){return{id:a.id,name:a.name,size:a.size,type:a.type,mime:a.mime,url:mediaUrl(request,env,a.key)};}
async function assetsFor(request,env,id,answers){const page=await env.CRUSH_NOTE_KV.list({prefix:'form-asset:'+id+':',limit:100});const references=answers?[...Object.values(answers.photos||{}),answers.music?.assetId].filter(Boolean):[];const keys=[...new Set([...page.keys.map(k=>k.name),...references.map(assetId=>'form-asset:'+id+':'+assetId)])];const rows=await Promise.all(keys.map(k=>kvGet(env,k)));return new Map(rows.filter(a=>a?.projectId===id).map(a=>[a.id,{...a,url:mediaUrl(request,env,a.key)}]));}
async function resolveMedia(request,env,id,answers){const assets=await assetsFor(request,env,id,answers);for(const [assetId,type] of [...Object.values(answers.photos).map(v=>[v,'image']),[answers.music.assetId,'audio']]){if(!assetId)continue;const a=assets.get(assetId);if(!a||a.type!==type||!a.key.startsWith('crush-note/'+id+'/intake/'))throw new FormError(400,'invalid_media','Berkas bukan milik form ini atau jenisnya tidak sesuai.');const object=env.MEDIA.head?await env.MEDIA.head(a.key):await env.MEDIA.get(a.key);if(!object)throw new FormError(400,'missing_media','Berkas belum tersedia. Unggah ulang sebelum mengirim.');}return assets;}
async function context(request,env,id){const [access,meta]=await Promise.all([kvGet(env,'form-access:'+id),kvGet(env,'project-meta:'+id)]);if(!access||!meta)throw new FormError(404,'not_found','Form tidak ditemukan.');const token=request.headers.get('x-form-token')||'';if(!token||await digest(token)!==access.tokenHash)throw new FormError(401,'invalid_access','Link form tidak valid atau tidak lengkap.');const order=await kvGet(env,'dfy-order:'+access.orderId);if(!order||order.projectId!==id)throw new FormError(404,'not_found','Form tidak ditemukan.');return{access,order};}
async function committed(env,id){const a=await kvGet(env,'form-access:'+id);return kvGet(env,'form-submission:'+id+':'+(a?.activeRevision||1));}
function receipt(s){return{revision:s.revision,submittedAt:s.submittedAt,orderId:s.orderId,projectId:s.projectId,sourceDraftRevision:s.sourceDraftRevision};}
async function snapshot(request,env,id,ctx){const s=await committed(env,id);const draft=await kvGet(env,'form-draft:'+id);const all=await assetsFor(request,env,id,s?.answers||draft?.answers);return{projectId:id,orderId:ctx.order.orderId,status:s?'submitted':'open',draft:s?{revision:s.sourceDraftRevision,answers:s.answers,updatedAt:s.submittedAt}:draft,submission:s?receipt(s):null,assets:[...all.values()].map(a=>publicAsset(request,env,a))};}
async function requireOpen(env,id){if(await committed(env,id))throw new FormError(409,'form_submitted','Bahan sudah terkirim. Form sekarang hanya dapat dilihat.');}
async function mirror(env,id,ctx,s){
 await put(env,'form-prepared:'+id+':'+s.revision,s.prepared);
 const order=await kvGet(env,'dfy-order:'+ctx.order.orderId);
 if(order.submissionRevision!==s.revision)await put(env,'dfy-order:'+ctx.order.orderId,{...order,status:'submitted',submittedAt:s.submittedAt,submissionRevision:s.revision,version:(order.version||0)+1});
 const access=await kvGet(env,'form-access:'+id);await put(env,'form-access:'+id,{...access,status:'submitted'});
}
function imageValid(bytes,mime){const b=bytes,n=b.length;if(mime==='image/png')return n>=45&&hex(b.slice(0,8))==='89504e470d0a1a0a'&&new TextDecoder().decode(b.slice(12,16))==='IHDR'&&hex(b.slice(-12))==='0000000049454e44ae426082';if(mime==='image/jpeg')return n>30&&b[0]===255&&b[1]===216&&b[2]===255&&b[n-2]===255&&b[n-1]===217;if(mime==='image/webp')return n>=30&&new TextDecoder().decode(b.slice(0,4))==='RIFF'&&new TextDecoder().decode(b.slice(8,12))==='WEBP'&&new DataView(b.buffer,b.byteOffset,n).getUint32(4,true)+8===n&&['VP8 ','VP8L','VP8X'].includes(new TextDecoder().decode(b.slice(12,16)));return false;}
export async function handleForm(request,env,cors={}){
 const url=new URL(request.url),path=url.pathname;
 const admin=path.match(/^\/api\/admin\/projects\/([^/]+)\/intake-access$/),form=path.match(/^\/api\/form\/projects\/([^/]+)(?:\/(draft|media|submit))?$/),media=path.match(/^\/media\/crush-note\/([^/]+)\/intake\/(asset-[a-f0-9]{32}\.(?:webp|jpg|png|mp3))$/);
 if(!admin&&!form&&!media)return null;
 const headers={...cors,'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
 const reply=(value,status=200)=>new Response(JSON.stringify(value),{status,headers});
 if(!intakeEnabled(request,env))return reply({error:'Endpoint tidak ditemukan.'},404);
 try{
  const origin=request.headers.get('origin');if(origin&&!(env.ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).includes(origin))throw new FormError(403,'invalid_origin','Origin tidak diizinkan.');
  if(!env.CRUSH_NOTE_KV)throw new FormError(503,'not_configured','Penyimpanan belum tersedia.');
  const id=(admin||form||media)[1];if(!idPattern.test(id))throw new FormError(404,'not_found','Form tidak ditemukan.');
  if(media){if(request.method!=='GET')return reply({error:'Endpoint tidak ditemukan.'},404);const object=await env.MEDIA?.get('crush-note/'+id+'/intake/'+media[2]);if(!object)throw new FormError(404,'not_found','Berkas tidak ditemukan.');const h=new Headers(cors);object.writeHttpMetadata(h);h.set('cache-control','public, max-age=31536000, immutable');h.set('x-content-type-options','nosniff');return new Response(object.body,{headers:h});}
  if(admin){
   if(request.method!=='POST')return reply({error:'Endpoint tidak ditemukan.'},404);
   if(!env.ADMIN_TOKEN||request.headers.get('authorization')!=='Bearer '+env.ADMIN_TOKEN)throw new FormError(401,'invalid_access','Akses admin tidak valid.');
   const body=await json(request,16384);only(body,['orderId','customerWhatsapp']);
   return await locked(id,async()=>{
    const meta=await kvGet(env,'project-meta:'+id);if(!meta||!body.orderId||meta.orderId!==body.orderId)throw new FormError(409,'order_mismatch','Order dan project tidak sesuai.');
    const token=await formToken(id,env),prior=await kvGet(env,'form-access:'+id);
    if(prior&&prior.orderId!==body.orderId)throw new FormError(409,'order_mismatch','Form sudah terhubung ke order lain.');
    if(!prior){const answers=emptyAnswers();answers.photos={puzzle:null,cover:null,memory:null,reasons:null};answers.music.assetId=null;answers.people.whatsapp=typeof body.customerWhatsapp==='string'?body.customerWhatsapp.slice(0,60):'';
     await put(env,'dfy-order:'+body.orderId,{orderId:body.orderId,projectId:id,status:'awaiting_materials',createdAt:new Date().toISOString()});
     await put(env,'form-draft:'+id,{revision:0,answers,updatedAt:null,lastSaveId:null});
     await put(env,'form-access:'+id,{orderId:body.orderId,tokenHash:await digest(token),status:'open',activeRevision:1});
    }
    return reply({projectId:id,formUrl:new URL('/form/'+id+'#token='+token,env.PUBLIC_APP_URL||url.origin).href},prior?200:201);
   });
  }
  const ctx=await context(request,env,id),action=form[2]||'';
  if(request.method==='GET'&&!action)return reply(await snapshot(request,env,id,ctx));
  return await locked(id,async()=>{
   if(request.method==='PUT'&&action==='draft'){
    await requireOpen(env,id);const body=await json(request);only(body,['baseRevision','saveId','answers']);
    if(!Number.isSafeInteger(body.baseRevision)||body.baseRevision<0||!UUID.test(body.saveId||''))throw new FormError(400,'invalid_request','Versi penyimpanan tidak valid.');
    const answers=validateIntake(body.answers),hash=await digest(JSON.stringify(answers)),current=await kvGet(env,'form-draft:'+id);
    if(current?.lastSaveId===body.saveId){if(current.answersHash!==hash)throw new FormError(409,'idempotency_conflict','Identitas penyimpanan dipakai untuk isi berbeda.');return reply({revision:current.revision,updatedAt:current.updatedAt,idempotent:true});}
    if(body.baseRevision!==current?.revision)throw new FormError(409,'draft_conflict','Isian berubah di tab atau perangkat lain. Pilih versi yang ingin dipakai.');
    await resolveMedia(request,env,id,answers);const draft={revision:current.revision+1,answers,answersHash:hash,lastSaveId:body.saveId,updatedAt:new Date().toISOString()};await put(env,'form-draft:'+id,draft);return reply({revision:draft.revision,updatedAt:draft.updatedAt});
   }
   if(request.method==='POST'&&action==='media'){
    await requireOpen(env,id);if(!env.MEDIA)throw new FormError(503,'not_configured','Penyimpanan berkas belum tersedia.');
    const uploadId=request.headers.get('x-upload-id')||'';if(!UUID.test(uploadId))throw new FormError(400,'invalid_request','Identitas upload tidak valid.');
    const mime=(request.headers.get('content-type')||'').split(';')[0].toLowerCase();const ext={'image/webp':'webp','image/png':'png','image/jpeg':'jpg','audio/mpeg':'mp3'}[mime];if(!ext)throw new FormError(415,'invalid_media','Gunakan foto JPEG/PNG/WebP atau audio MP3.');
    let name;try{name=decodeURIComponent(request.headers.get('x-filename')||'');}catch{throw new FormError(400,'invalid_request','Nama berkas tidak valid.');}
    name=name.split(/[\\/]/).pop().replace(/[\x00-\x1f\x7f]/g,'').slice(0,150);if(!name||!(mime==='audio/mpeg'?/\.mp3$/i:/\.(png|jpe?g|webp)$/i).test(name))throw new FormError(415,'invalid_media','Ekstensi berkas tidak sesuai.');
    const bytes=await limited(request,mime==='audio/mpeg'?LIMITS.mp3:LIMITS.photo);if(!bytes.length||!(mime==='audio/mpeg'?isMp3Audio(bytes):imageValid(bytes,mime)))throw new FormError(415,'invalid_media','Isi berkas tidak valid. Pilihan lama tetap aman.');
    const assetId='asset-'+uploadId.replaceAll('-','').toLowerCase(),key='crush-note/'+id+'/intake/'+assetId+'.'+ext,recordKey='form-asset:'+id+':'+assetId,checksum=await digest(bytes),prior=await kvGet(env,recordKey);
    if(prior){if(prior.checksum!==checksum||prior.mime!==mime)throw new FormError(409,'idempotency_conflict','Identitas upload dipakai untuk berkas berbeda.');return reply({asset:publicAsset(request,env,prior),idempotent:true});}
    const count=await env.CRUSH_NOTE_KV.list({prefix:'form-asset:'+id+':',limit:41});if(count.keys.length>=40)throw new FormError(429,'upload_limit','Terlalu banyak upload. Hubungi admin untuk bantuan.');
    await env.MEDIA.put(key,bytes,{httpMetadata:{contentType:mime,cacheControl:'public, max-age=31536000, immutable'},customMetadata:{projectId:id,product:'crush-note',purpose:'intake'}});
    const asset={id:assetId,projectId:id,key,name,mime,size:bytes.length,type:mime==='audio/mpeg'?'audio':'image',checksum,createdAt:new Date().toISOString()};await put(env,recordKey,asset);return reply({asset:publicAsset(request,env,asset)},201);
   }
   if(request.method==='POST'&&action==='submit'){
    const body=await json(request,16384);only(body,['draftRevision','submissionId']);if(!UUID.test(body.submissionId||'')||!Number.isSafeInteger(body.draftRevision))throw new FormError(400,'invalid_request','Identitas pengiriman tidak valid.');
    const existing=await committed(env,id);if(existing){if(existing.sourceDraftRevision!==body.draftRevision)throw new FormError(409,'form_submitted','Bahan sudah terkirim.');await mirror(env,id,ctx,existing);return reply({submission:receipt(existing),idempotent:true});}
    const draft=await kvGet(env,'form-draft:'+id);if(draft?.revision!==body.draftRevision)throw new FormError(409,'draft_conflict','Simpan versi terbaru sebelum mengirim.');
    const answers=validateIntake(draft.answers,true),assets=await resolveMedia(request,env,id,answers),prepared=prepareIntake(answers,assets);
    const access=await kvGet(env,'form-access:'+id);
    const submission={revision:access.activeRevision||1,projectId:id,orderId:ctx.order.orderId,sourceDraftRevision:draft.revision,submissionId:body.submissionId,submittedAt:new Date().toISOString(),answers,prepared};
    // Authoritative single envelope first. Even if mirrors fail, further writes are locked.
    await put(env,'form-submission:'+id+':'+submission.revision,submission);await mirror(env,id,ctx,submission);return reply({submission:receipt(submission)},201);
   }
   return reply({error:'Endpoint tidak ditemukan.'},404);
  });
 }catch(e){if(e instanceof FormError)return reply({error:e.message,code:e.code,fields:e.fields},e.status);console.error('Local intake operation failed:',e?.name||'Error');return reply({error:'Belum berhasil menyimpan. Coba lagi; isian lama tetap aman.',code:'temporary_failure'},503);}
}

export { kvGet, put, digest, json, only, locked, formToken, assetsFor, committed, receipt };
