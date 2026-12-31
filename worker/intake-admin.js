import { intakeEnabled } from './intake-config.js';
import { FormError, UUID } from '../src/form/schema.js';
import { kvGet, put, digest, json, only, locked, formToken, assetsFor, committed, receipt } from './form.js';

export { intakeEnabled };
const adminOk=(r,e)=>e.ADMIN_TOKEN&&r.headers.get('authorization')==='Bearer '+e.ADMIN_TOKEN;
export async function intakeAccess(request,env,id,adminOnly=false){
 if(adminOk(request,env))return;
 const token=request.headers.get('x-studio-token');
 if(!adminOnly&&token&&await digest(token)===await env.CRUSH_NOTE_KV.get('studio-token:'+id))return;
 throw new FormError(401,'invalid_access','Akses internal tidak valid.');
}
export const draftHash=project=>digest(JSON.stringify(project));
function flatten(value,prefix=''){
 return Object.entries(value).flatMap(([key,v])=>{const path=prefix?prefix+'.'+key:key;return v&&typeof v==='object'&&!Array.isArray(v)?flatten(v,path):[[path,v]];});
}
function valueAt(project,path){return path.split('.').reduce((v,k)=>v?.[k],project);}
function setAt(project,path,value){const parts=path.split('.');let target=project;for(const key of parts.slice(0,-1))target=target[key];target[parts.at(-1)]=structuredClone(value);}
const states=['awaiting_materials','submitted','in_progress','needs_clarification','completed'];
async function getOrder(env,id){const access=await kvGet(env,'form-access:'+id);if(!access)throw new FormError(404,'not_found','Bahan form tidak ditemukan.');const order=await kvGet(env,'dfy-order:'+access.orderId);if(!order)throw new FormError(404,'not_found','Pesanan tidak ditemukan.');return{access,order};}
export async function comparison(env,id){
 const s=await committed(env,id);if(!s)throw new FormError(409,'not_submitted','Belum ada bahan terkirim pada versi aktif.');
 const draft=await kvGet(env,'project-draft:'+id);if(!draft)throw new FormError(404,'not_found','Draft tidak ditemukan.');
 const applied=await kvGet(env,'form-applied:'+id+':'+s.revision);
 const rows=flatten(s.prepared.projectFields).map(([path,after])=>({path,before:valueAt(draft,path),after,same:JSON.stringify(valueAt(draft,path))===JSON.stringify(after),applied:applied?.paths?.includes(path)||false}));
 return{revision:s.revision,draftHash:await draftHash(draft),rows,warnings:s.prepared.warnings,productionNotes:s.prepared.productionNotes};
}
export async function handleIntakeAdmin(request,env,cors={}){
 const path=new URL(request.url).pathname,match=path.match(/^\/api\/(admin\/orders|studio\/projects)\/([^/]+)(?:\/(intake|compare|apply|reopen|status|media-manifest))?$/);
 const guardedDelete=request.method==='DELETE'&&intakeEnabled(request,env)?path.match(/^\/api\/admin\/projects\/([^/]+)$/):null;
 const list=path==='/api/admin/orders';if(!list&&!match&&!guardedDelete)return null;
 const studio=match?.[1]==='studio/projects';if(studio&&!['intake','compare','apply'].includes(match[3]))return null;
 const reply=(body,status=200)=>Response.json(body,{status,headers:{...cors,'cache-control':'no-store'}});
 if(!intakeEnabled(request,env))return reply({error:'Endpoint tidak ditemukan.'},404);
 try{
  if(guardedDelete){await intakeAccess(request,env,guardedDelete[1],true);if(await kvGet(env,'form-access:'+guardedDelete[1]))throw new FormError(409,'intake_history','Pesanan ini memiliki riwayat bahan Terima Jadi. Gunakan status Selesai; penghapusan permanen membutuhkan alur khusus agar bahan tidak hilang.');return null;}
  if(list){
   await intakeAccess(request,env,'',true);if(request.method!=='GET')throw new FormError(405,'invalid_method','Metode tidak didukung.');
   const url=new URL(request.url),cursor=url.searchParams.get('cursor')||undefined,page=await env.CRUSH_NOTE_KV.list({prefix:'dfy-order:',limit:100,cursor});
   const orders=(await Promise.all(page.keys.map(k=>kvGet(env,k.name)))).filter(Boolean);
   await Promise.all(orders.map(async order=>{
    // Admin-only list summary; keep raw letters and contacts in the detail endpoint.
    const submission=order.submissionRevision?await kvGet(env,'form-submission:'+order.projectId+':'+order.submissionRevision):null;
    if(!submission)return;
    const a=submission.answers,photos=Object.values(a.photos||{}).filter(Boolean),count=new Set(photos).size;
    order.summary={sender:a.people.sender,recipient:a.people.recipient,submittedAt:submission.submittedAt,deadline:a.deadline,photoCount:count,photoPlacements:photos.length,photoLabel:!count?'Tanpa foto':count===1&&photos.length>1?`1 foto · dipakai di ${photos.length} bagian`:`${count} foto berbeda · ${photos.length}/4 bagian`,hasAudio:!!a.music.assetId};
   }));
   orders.sort((a,b)=>(b.updatedAt||b.createdAt).localeCompare(a.updatedAt||a.createdAt));return reply({orders,cursor:page.list_complete?null:page.cursor});
  }
  const id=match[2],action=match[3]||'';if(!/^[a-z0-9][a-z0-9-]{2,63}$/.test(id))throw new FormError(404,'not_found','Pesanan tidak ditemukan.');
  await intakeAccess(request,env,id,!studio);const ctx=await getOrder(env,id);
  if(request.method==='GET'&&['','intake'].includes(action)){
   const active=ctx.access.activeRevision||1,requested=Number(new URL(request.url).searchParams.get('revision')||active);if(!Number.isSafeInteger(requested)||requested<1||requested>active)throw new FormError(400,'invalid_revision','Versi tidak valid.');const s=await kvGet(env,'form-submission:'+id+':'+requested),history=[];
   for(let n=1;n<=active;n++){const row=await kvGet(env,'form-submission:'+id+':'+n);if(row)history.push({revision:n,submittedAt:row.submittedAt});}
   const meta=await kvGet(env,'project-meta:'+id);return reply({order:ctx.order,activeRevision:active,submission:s?{...receipt(s),answers:s.answers,prepared:s.prepared}:null,history,assets:[...(await assetsFor(request,env,id,s?.answers)).values()].map(({id,name,url,type,mime,size})=>({id,name,url,type,mime,size})),giftUrl:meta?.status==='published'?new URL('/share/'+id,env.PUBLIC_APP_URL).href:null});
  }
  if(request.method==='GET'&&action==='compare')return reply(await comparison(env,id));
  if(request.method==='GET'&&action==='media-manifest'){
   const s=await committed(env,id);if(!s)throw new FormError(409,'not_submitted','Belum ada bahan terkirim.');const ids=new Set([...Object.values(s.answers.photos),s.answers.music.assetId].filter(Boolean));const assets=await assetsFor(request,env,id,s?.answers);
   return reply({files:[...ids].map(id=>{const a=assets.get(id);if(!a)throw new FormError(409,'missing_media','Berkas belum tersedia.');return{id,name:a.name,url:a.url,type:a.type,size:a.size};})});
  }
  return await locked(id,async()=>{
   if(request.method==='POST'&&action==='apply'){
    const b=await json(request);only(b,['revision','draftHash','paths','applyId','reapply']);
    if(!UUID.test(b.applyId||'')||!Array.isArray(b.paths)||!b.paths.length||b.paths.length>40||new Set(b.paths).size!==b.paths.length)throw new FormError(400,'invalid_request','Pilih bagian yang akan diterapkan.');
    const key='form-application:'+id+':'+b.applyId,prior=await kvGet(env,key),fingerprint=await digest(JSON.stringify({revision:b.revision,paths:b.paths,reapply:!!b.reapply}));
    if(b.reapply!==undefined&&typeof b.reapply!=='boolean')throw new FormError(400,'invalid_request','Konfirmasi terapkan ulang tidak valid.');
    const finish=async record=>{
     const old=await kvGet(env,'form-applied:'+id+':'+record.revision),time=new Date().toISOString();
     await put(env,'form-applied:'+id+':'+record.revision,{revision:record.revision,paths:[...new Set([...(old?.paths||[]),...record.paths])],updatedAt:time});
     const current=await getOrder(env,id);
     if((current.access.activeRevision||1)===record.revision&&(current.order.version||0)===record.orderVersion)await put(env,'dfy-order:'+current.order.orderId,{...current.order,status:'in_progress',version:(current.order.version||0)+1,updatedAt:time});
     await put(env,key,{...record,state:'applied',appliedAt:time});
    };
    if(prior){
     if(prior.fingerprint!==fingerprint)throw new FormError(409,'idempotency_conflict','Permintaan penerapan berbeda.');
     const hash=await draftHash(await kvGet(env,'project-draft:'+id));
     if(prior.state!=='pending')return reply({ok:true,idempotent:true,draftHash:hash});
     if(hash===prior.afterHash){await finish(prior);return reply({ok:true,idempotent:true,draftHash:hash});}
     if(hash!==prior.baseHash)throw new FormError(409,'draft_conflict','Draft berubah setelah gangguan penyimpanan. Periksa perbandingan terbaru; edit manual tidak ditimpa.');
    }
    const c=await comparison(env,id);if(c.revision!==b.revision||c.draftHash!==b.draftHash)throw new FormError(409,'draft_conflict','Draft berubah. Muat perbandingan terbaru sebelum menerapkan.');
    const rows=new Map(c.rows.map(r=>[r.path,r]));for(const p of b.paths){if(!rows.has(p))throw new FormError(400,'invalid_path','Bagian tidak diizinkan.');if(rows.get(p).applied&&!b.reapply)throw new FormError(409,'already_applied','Versi ini pernah diterapkan. Konfirmasi terapkan ulang bila diperlukan.');}
    const draft=await kvGet(env,'project-draft:'+id);for(const p of b.paths)setAt(draft,p,rows.get(p).after);
    const order=(await getOrder(env,id)).order,afterHash=await draftHash(draft),record=prior||{state:'pending',fingerprint,paths:b.paths,revision:c.revision,baseHash:c.draftHash,afterHash,orderVersion:order.version||0};
    if(!prior)await put(env,key,record);
    await put(env,'project-draft:'+id,draft);
    await finish(record);
    return reply({ok:true,draftHash:afterHash});
   }
   if(request.method==='POST'&&action==='reopen'){
    const b=await json(request,16384);only(b,['revision','reopenId']);if(!UUID.test(b.reopenId||'')||!Number.isSafeInteger(b.revision))throw new FormError(400,'invalid_request','Permintaan buka ulang tidak valid.');
    const current=await getOrder(env,id);if(current.access.lastReopenId===b.reopenId)return reply({ok:true,revision:current.access.activeRevision,idempotent:true});
    const active=current.access.activeRevision||1;if(active!==b.revision||!await committed(env,id))throw new FormError(409,'version_conflict','Versi berubah atau form masih terbuka.');if(active>=20)throw new FormError(409,'revision_limit','Batas versi tercapai.');
    const draft=await kvGet(env,'form-draft:'+id);await put(env,'form-draft:'+id,{...draft,revision:draft.revision+1,lastSaveId:null});
    await put(env,'form-access:'+id,{...current.access,activeRevision:active+1,status:'open',lastReopenId:b.reopenId});
    await put(env,'dfy-order:'+ctx.order.orderId,{...current.order,status:'awaiting_materials',version:(current.order.version||0)+1,updatedAt:new Date().toISOString()});
    return reply({ok:true,revision:active+1});
   }
   if(request.method==='PUT'&&action==='status'){
    const b=await json(request,16384);only(b,['status','notes','baseVersion']);const current=(await getOrder(env,id)).order;
    if(!states.includes(b.status)||typeof b.notes!=='string'||b.notes.length>12000)throw new FormError(400,'invalid_request','Status atau catatan tidak valid.');if((current.version||0)!==b.baseVersion)throw new FormError(409,'order_conflict','Catatan berubah. Muat ulang detail.');
    const order={...current,status:b.status,internalNotes:b.notes,version:(current.version||0)+1,updatedAt:new Date().toISOString()};await put(env,'dfy-order:'+ctx.order.orderId,order);return reply({order});
   }
   throw new FormError(405,'invalid_method','Metode tidak didukung.');
  });
 }catch(e){if(e instanceof FormError)return reply({error:e.message,code:e.code},e.status);console.error('Intake admin operation failed:',e?.name);return reply({error:'Belum berhasil. Muat ulang sebelum mencoba lagi.'},503);}
}
