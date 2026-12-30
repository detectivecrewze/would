import worker from './index.js';
import { emptyAnswers } from '../src/form/contract.js';
export const origin='http://127.0.0.1:5297';
export function environment(){
 const data=new Map(),objects=new Map(),writes=[];const faults={};
 return{data,objects,writes,faults,ADMIN_TOKEN:'local-form-admin',FORM_ACCESS_SECRET:'local-form-access-only',CRUSH_NOTE_INGEST_SECRET:'local-ingest-only',ENVIRONMENT:'local',DFY_FORM_LOCAL_ENABLED:'true',PUBLIC_APP_URL:'http://127.0.0.1:5296',MEDIA_PUBLIC_ORIGIN:'http://127.0.0.1:5296',ALLOWED_ORIGINS:'http://127.0.0.1:5296',
  CRUSH_NOTE_KV:{async get(k,type){const v=data.get(k);return v==null?null:type==='json'?JSON.parse(v):v;},async put(k,v){if(faults.kv?.(k)){faults.kv=null;throw new Error('Synthetic KV failure');}writes.push(k);data.set(k,v);},async delete(k){data.delete(k);},async list({prefix='',limit=1000}){return{keys:[...data.keys()].filter(k=>k.startsWith(prefix)).slice(0,limit).map(name=>({name})),list_complete:true};}},
  MEDIA:{async put(k,b,options){if(faults.r2){faults.r2=false;throw new Error('Synthetic R2 failure');}objects.set(k,{bytes:new Uint8Array(b),options});},async head(k){return objects.has(k)?{size:objects.get(k).bytes.length}:null;},async get(k){const o=objects.get(k);return o?{body:o.bytes,httpEtag:'local-etag',writeHttpMetadata(h){h.set('content-type',o.options.httpMetadata.contentType);}}:null;},async delete(k){for(const name of Array.isArray(k)?k:[k])objects.delete(name);},async list({prefix=''}){return{objects:[...objects.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key})),truncated:false};}}
 };
}
export function call(env,path,method='GET',body,headers={}){return worker.fetch(new Request(origin+path,{method,headers:{...(body!==undefined?{'content-type':'application/json'}:{}),...headers},...(body!==undefined?{body:typeof body==='string'?body:JSON.stringify(body)}:{})}),env);}
let counter=0;
export async function setup(env=environment()){
 const orderId='LOCAL-QA-CONFESS-'+(++counter);
 const created=await(await call(env,'/api/integrations/orders','POST',{orderId,locale:'id'},{authorization:'Bearer '+env.CRUSH_NOTE_INGEST_SECRET})).json();
 const access=await(await call(env,'/api/admin/projects/'+created.projectId+'/intake-access','POST',{orderId,customerWhatsapp:'081234000000'},{authorization:'Bearer '+env.ADMIN_TOKEN})).json();
 const id=created.projectId,token=new URLSearchParams(new URL(access.formUrl).hash.slice(1)).get('token');
 const form=(suffix='',method='GET',body,headers={})=>call(env,'/api/form/projects/'+id+suffix,method,body,{'x-form-token':token,...headers});
 const answers=emptyAnswers();answers.photos={puzzle:null,cover:null,memory:null,reasons:null};answers.music.assetId=null;answers.people.sender='Raka';answers.people.recipient='Naya';answers.story.brief='Aku ingin bilang suka.';
 return{env,id,orderId,created,access,token,form,answers};
}
export async function save(s,answers=s.answers,baseRevision=0,saveId=crypto.randomUUID()){return s.form('/draft','PUT',{answers,baseRevision,saveId});}
export async function upload(s,bytes,mime,name,id=crypto.randomUUID()){
 return worker.fetch(new Request(origin+'/api/form/projects/'+s.id+'/media',{method:'POST',headers:{'x-form-token':s.token,'x-upload-id':id,'x-filename':encodeURIComponent(name),'content-type':mime},body:bytes}),s.env);
}
