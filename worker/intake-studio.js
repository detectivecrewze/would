import { FormError } from '../src/form/schema.js';
import { kvGet,put,json,only,locked } from './form.js';
import { intakeEnabled,intakeAccess,draftHash } from './intake-admin.js';
export async function handleIntakeStudio(request,env,cors={}){
 const m=new URL(request.url).pathname.match(/^\/api\/studio\/projects\/([^/]+)(?:\/(publish))?$/);if(!m||!intakeEnabled(request,env))return null;
 const id=m[1];if(!await kvGet(env,'form-access:'+id))return null;
 const reply=(body,status=200)=>Response.json(body,{status,headers:{...cors,'cache-control':'no-store'}});
 try{
  await intakeAccess(request,env,id);const action=m[2];
  return await locked(id,async()=>{
   const draft=await kvGet(env,'project-draft:'+id),meta=await kvGet(env,'project-meta:'+id);if(!draft||!meta)throw new FormError(404,'not_found','Draft tidak ditemukan.');
   const hash=await draftHash(draft);
   if(request.method==='GET'&&!action)return reply({project:draft,status:meta.status,draftHash:hash,intakeEnabled:true});
   if((request.method==='PUT'&&!action)||(request.method==='POST'&&action==='publish')){
    const body=await json(request);only(body,action?['baseHash']:['project','baseHash']);if(body.baseHash!==hash)throw new FormError(409,'draft_conflict','Draft berubah di Studio lain atau setelah penerapan bahan. Muat ulang sebelum menyimpan.');
    const now=new Date().toISOString();
    if(action==='publish'){
     await put(env,'project-published:'+id,draft);await put(env,'project-meta:'+id,{...meta,status:'published',updatedAt:now,publishedAt:now});return reply({ok:true,project:{...meta,status:'published',updatedAt:now,publishedAt:now},giftUrl:new URL('/share/'+id,env.PUBLIC_APP_URL).href});
    }
    const p=body.project;
    if(!p||typeof p!=='object'||!['id','en'].includes(p.locale)||!['classic','strawberry','matcha','blue'].includes(p.theme)||['sender','recipient'].some(k=>typeof p[k]!=='string')||['puzzle','cover','memory','reasons','letter','question','music'].some(k=>!p[k]||typeof p[k]!=='object'||Array.isArray(p[k])))throw new FormError(400,'invalid_project','Data gift tidak valid.');
    const project={...p,id};await put(env,'project-draft:'+id,project);await put(env,'project-meta:'+id,{...meta,updatedAt:now});return reply({ok:true,updatedAt:now,draftHash:await draftHash(project)});
   }
   throw new FormError(405,'invalid_method','Metode tidak didukung.');
  });
 }catch(e){return reply({error:e instanceof FormError?e.message:'Draft belum dapat disimpan.',code:e.code||'temporary_failure'},e.status||503);}
}
