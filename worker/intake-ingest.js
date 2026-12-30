import {FormError} from '../src/form/schema.js';
import {handleForm,kvGet,put,digest,json,locked} from './form.js';
import {intakeEnabled} from './intake-admin.js';
export async function handleDfyIngest(request,env,legacyHandle,cors={}){
 if(new URL(request.url).pathname!=='/api/integrations/orders'||request.method!=='POST'||!intakeEnabled(request,env))return null;
 const reply=(body,status=200)=>Response.json(body,{status,headers:{...cors,'cache-control':'no-store'}});
 try{
  const supplied=(request.headers.get('authorization')||'').replace(/^Bearer\s+/i,'');if(!env.CRUSH_NOTE_INGEST_SECRET||![env.CRUSH_NOTE_INGEST_SECRET,env.DOKU_ORDER_INGEST_SECRET].filter(Boolean).includes(supplied))throw new FormError(401,'invalid_access','Akses integrasi tidak valid.');
  const body=await json(request.clone(),16384),orderId=String(body.orderId||'').trim();if(!/^[A-Za-z0-9_-]{4,100}$/.test(orderId))throw new FormError(400,'invalid_order','Order tidak valid.');
  const id='crush-note-'+(await digest(orderId.toLowerCase())).slice(0,24),mode=body.fulfillmentMode;
  if(mode===undefined||mode==='self_edit'){
   const meta=await kvGet(env,'project-meta:'+id);if(meta?.fulfillmentMode==='done_for_you')throw new FormError(409,'mode_conflict','Mode pesanan tidak cocok.');return null;
  }
  if(mode!=='done_for_you')throw new FormError(400,'invalid_mode','Mode pesanan tidak valid.');
  return await locked('ingest:'+id,async()=>{
   const fingerprint=await digest(JSON.stringify({orderId:orderId.toLowerCase(),mode,locale:body.locale==='en'?'en':'id',customerEmail:body.customerEmail||'',customerWhatsapp:body.customerWhatsapp||''}));
   const meta=await kvGet(env,'project-meta:'+id),intent=await kvGet(env,'form-ingest:'+id);
   if(intent&&intent.fingerprint!==fingerprint)throw new FormError(409,'order_conflict','Order dipakai untuk detail berbeda.');
   if(meta&&!intent)throw new FormError(409,'legacy_order','Order lama tetap memakai alur sebelumnya. Buat akses form secara eksplisit melalui admin.');
   if(!intent)await put(env,'form-ingest:'+id,{fingerprint,mode});
   const priorMode=meta?.fulfillmentMode;
   // Call the original ingest without the new mode. The legacy key/token contract stays unchanged.
   const clean=new Request(request.url,{method:'POST',headers:request.headers,body:JSON.stringify({orderId,locale:body.locale})});
   // Our own retry may already carry DFY metadata; bypass only this additive ingest hook.
   const generated=await legacyHandle(clean,{...env,INTAKE_INTERNAL_LEGACY:true});if(!generated.ok)throw new FormError(503,'generator_unavailable','Project belum dapat disiapkan.');const data=await generated.json();
   const current=await kvGet(env,'project-meta:'+id);await put(env,'project-meta:'+id,{...current,fulfillmentMode:'done_for_you'});
   const accessResponse=await handleForm(new Request(new URL('/api/admin/projects/'+id+'/intake-access',request.url),{method:'POST',headers:{authorization:'Bearer '+env.ADMIN_TOKEN,'content-type':'application/json'},body:JSON.stringify({orderId,customerWhatsapp:body.customerWhatsapp||''})}),env,cors);
   if(!accessResponse.ok)throw new FormError(503,'form_unavailable','Akses form belum siap. Retry aman tanpa membuat project baru.');const access=await accessResponse.json();
   return reply({ok:true,projectId:id,fulfillmentMode:'done_for_you',formUrl:access.formUrl,internalStudioUrl:data.studioUrl,customerActionType:'form',customerActionUrl:access.formUrl,idempotent:priorMode==='done_for_you'},intent?200:201);
  });
 }catch(e){return reply({error:e instanceof FormError?e.message:'Akses form belum siap.',code:e.code||'temporary_failure'},e.status||503);}
}
