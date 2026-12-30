import test from 'node:test';import assert from 'node:assert/strict';
import {setup,save,call,environment} from './form-fixture.mjs';
import {prepareIntake} from '../src/form/schema.js';
const admin=s=>({authorization:'Bearer '+s.env.ADMIN_TOKEN});
async function submit(s){await save(s);const r=await s.form('/submit','POST',{draftRevision:1,submissionId:crypto.randomUUID()});assert.equal(r.status,201);}
const read=(s,key)=>JSON.parse(s.env.data.get(key)||'null');
test('admin intake auth, scoped Studio reads and full exact raw answers',async()=>{
 const s=await setup();s.answers.letterMode='own';s.answers.story.ownText="  I'm here & <b>literal</b>\n\nStill here.  ";await submit(s);
 assert.equal((await call(s.env,'/api/admin/orders')).status,401);assert.equal((await call(s.env,'/api/admin/orders/'+s.id,'GET',undefined,{'x-form-token':s.token})).status,401);
 const r=await(await call(s.env,'/api/admin/orders/'+s.id,'GET',undefined,admin(s))).json();assert.equal(r.submission.answers.story.ownText,s.answers.story.ownText);assert.equal(JSON.stringify(r).includes(s.token),false);
 const token=new URL(s.created.studioUrl).searchParams.get('token');assert.equal((await call(s.env,'/api/studio/projects/'+s.id+'/intake','GET',undefined,{'x-studio-token':token})).status,200);
 assert.equal((await call(s.env,'/api/admin/orders/'+s.id+'/status','PUT',{status:'completed',notes:'',baseVersion:0},{'x-studio-token':token})).status,401);
});
test('apply changes only selected fields and leaves manual editing, published gift and raw intact',async()=>{
 const s=await setup();await submit(s);const draft=read(s,'project-draft:'+s.id);draft.letter.body='Manual letter';draft.music={url:'https://existing.invalid/music.mp3',title:'Manual song',artist:'QA',source:'library'};s.env.data.set('project-draft:'+s.id,JSON.stringify(draft));s.env.data.set('project-published:'+s.id,JSON.stringify(draft));
 const raw=s.env.data.get('form-submission:'+s.id+':1'),published=s.env.data.get('project-published:'+s.id),c=await(await call(s.env,'/api/admin/orders/'+s.id+'/compare','GET',undefined,admin(s))).json();
 const b={revision:1,draftHash:c.draftHash,paths:['recipient'],applyId:crypto.randomUUID()};const path='/api/admin/orders/'+s.id+'/apply';assert.equal((await call(s.env,path,'POST',b,admin(s))).status,200);
 const after=read(s,'project-draft:'+s.id);assert.equal(after.recipient,'Naya');assert.equal(after.letter.body,'Manual letter');assert.deepEqual(after.music,draft.music);assert.equal(s.env.data.get('project-published:'+s.id),published);assert.equal(s.env.data.get('form-submission:'+s.id+':1'),raw);
 after.recipient='Manual polish';s.env.data.set('project-draft:'+s.id,JSON.stringify(after));assert.equal((await call(s.env,path,'POST',b,admin(s))).status,200);assert.equal(read(s,'project-draft:'+s.id).recipient,'Manual polish');
 const current=await(await call(s.env,'/api/admin/orders/'+s.id+'/compare','GET',undefined,admin(s))).json();assert.equal((await call(s.env,path,'POST',{...b,draftHash:current.draftHash,applyId:crypto.randomUUID()},admin(s))).status,409);
 assert.equal((await call(s.env,path,'POST',{...b,draftHash:current.draftHash,applyId:crypto.randomUUID(),reapply:true},admin(s))).status,200);
});
test('stale comparison, invalid paths and stale Studio writes cannot overwrite import',async()=>{
 const s=await setup();await submit(s);const token=new URL(s.created.studioUrl).searchParams.get('token'),headers={'x-studio-token':token};
 const old=await(await call(s.env,'/api/studio/projects/'+s.id,'GET',undefined,headers)).json();assert.ok(old.intakeEnabled);
 const b={revision:1,draftHash:old.draftHash,paths:['__proto__.polluted'],applyId:crypto.randomUUID()};assert.equal((await call(s.env,'/api/admin/orders/'+s.id+'/apply','POST',b,admin(s))).status,400);
 assert.equal((await call(s.env,'/api/admin/orders/'+s.id+'/apply','POST',{...b,paths:['recipient']},admin(s))).status,200);
 old.project.sender='stale';assert.equal((await call(s.env,'/api/studio/projects/'+s.id,'PUT',{project:old.project,baseHash:old.draftHash},headers)).status,409);
 assert.equal((await call(s.env,'/api/studio/projects/'+s.id+'/publish','POST',{baseHash:old.draftHash},headers)).status,409);assert.equal(read(s,'project-draft:'+s.id).recipient,'Naya');
});
test('reopen preserves revision history and manual Studio while saving a new submission',async()=>{
 const s=await setup();await submit(s);const original=s.env.data.get('form-submission:'+s.id+':1'),draft=s.env.data.get('project-draft:'+s.id),b={revision:1,reopenId:crypto.randomUUID()};
 assert.equal((await call(s.env,'/api/admin/orders/'+s.id+'/reopen','POST',b,admin(s))).status,200);assert.equal((await call(s.env,'/api/admin/orders/'+s.id+'/reopen','POST',b,admin(s))).status,200);
 let c=await(await s.form()).json();assert.equal(c.status,'open');assert.equal(c.draft.revision,2);s.answers.story.brief='New revision';assert.equal((await save(s,s.answers,2)).status,200);
 assert.equal((await s.form('/submit','POST',{draftRevision:3,submissionId:crypto.randomUUID()})).status,201);c=await(await s.form()).json();assert.equal(c.submission.revision,2);assert.equal(s.env.data.get('form-submission:'+s.id+':1'),original);assert.equal(s.env.data.get('project-draft:'+s.id),draft);
 const old=await(await call(s.env,'/api/admin/orders/'+s.id+'?revision=1','GET',undefined,admin(s))).json();assert.equal(old.submission.answers.story.brief,'Aku ingin bilang suka.');assert.equal(old.history.length,2);
});
test('status notes detect conflicts and retry of submit does not reset production progress',async()=>{
 const s=await setup();await submit(s);const path='/api/admin/orders/'+s.id+'/status';let order=read(s,'dfy-order:'+s.orderId);assert.equal((await call(s.env,path,'PUT',{status:'in_progress',notes:'Internal note',baseVersion:order.version},admin(s))).status,200);
 assert.equal((await call(s.env,path,'PUT',{status:'completed',notes:'stale',baseVersion:order.version},admin(s))).status,409);
 await s.form('/submit','POST',{draftRevision:1,submissionId:crypto.randomUUID()});order=read(s,'dfy-order:'+s.orderId);assert.equal(order.status,'in_progress');assert.equal(order.internalNotes,'Internal note');
});
test('DFY ingestion returns typed form access, is idempotent, and never converts old orders',async()=>{
 const env=environment(),h={authorization:'Bearer '+env.CRUSH_NOTE_INGEST_SECRET},b={orderId:'NEW-DFY-ORDER',fulfillmentMode:'done_for_you',customerWhatsapp:'081234000000'};
 const r=await call(env,'/api/integrations/orders','POST',b,h);assert.equal(r.status,201);const a=await r.json();assert.equal(a.customerActionType,'form');assert.ok(a.formUrl);assert.ok(a.internalStudioUrl);assert.equal(a.studioUrl,undefined);
 const again=await(await call(env,'/api/integrations/orders','POST',b,h)).json();assert.equal(again.projectId,a.projectId);assert.equal(again.formUrl,a.formUrl);
 assert.equal((await call(env,'/api/integrations/orders','POST',{...b,fulfillmentMode:'self_edit'},h)).status,409);assert.equal((await call(env,'/api/integrations/orders','POST',{...b,customerWhatsapp:'different'},h)).status,409);
 const old=await setup(env);assert.equal((await call(env,'/api/integrations/orders','POST',{orderId:old.orderId,fulfillmentMode:'done_for_you'},h)).status,409);
});
test('apply recovers a partial KV acknowledgement without reapplying or replacing later manual edits',async()=>{
 for(const manual of [false,true]){
  const s=await setup();await submit(s);const c=await(await call(s.env,'/api/admin/orders/'+s.id+'/compare','GET',undefined,admin(s))).json(),body={revision:1,draftHash:c.draftHash,paths:['recipient'],applyId:crypto.randomUUID()};
  const count=s.env.writes.filter(k=>k==='project-draft:'+s.id).length;s.env.faults.kv=k=>k==='form-applied:'+s.id+':1';
  assert.equal((await call(s.env,'/api/admin/orders/'+s.id+'/apply','POST',body,admin(s))).status,503);assert.equal(read(s,'project-draft:'+s.id).recipient,'Naya');
  if(manual){const draft=read(s,'project-draft:'+s.id);draft.letter.body='Later manual polish';s.env.data.set('project-draft:'+s.id,JSON.stringify(draft));}
  const retry=await call(s.env,'/api/admin/orders/'+s.id+'/apply','POST',body,admin(s));assert.equal(retry.status,manual?409:200);assert.equal(s.env.writes.filter(k=>k==='project-draft:'+s.id).length,count+1);
  if(manual)assert.equal(read(s,'project-draft:'+s.id).letter.body,'Later manual polish');
 }
});
test('optional button labels map to nonempty gift-language defaults without changing raw customer text',async()=>{
 const s=await setup();s.answers.interfaceLocale='en';s.answers.contentLanguage='id';const a=prepareIntake(s.answers,new Map());assert.equal(a.projectFields.question.yes,'Iya, mau!');assert.equal(a.projectFields.question.no,'Belum dulu');assert.equal(s.answers.ending.yes,'');
 s.answers.contentLanguage='en';const b=prepareIntake(s.answers,new Map());assert.equal(b.projectFields.question.yes,'Yes, let’s try!');assert.equal(b.projectFields.question.no,'Not yet');s.answers.ending.yes="I'm ready & sure";assert.equal(prepareIntake(s.answers,new Map()).projectFields.question.yes,"I'm ready & sure");
});
test('legacy delete remains available while a form order cannot lose its immutable intake history',async()=>{
 const s=await setup();await submit(s);assert.equal((await call(s.env,'/api/admin/projects/'+s.id,'DELETE',undefined,admin(s))).status,409);assert.ok(read(s,'project-draft:'+s.id));assert.ok(read(s,'form-submission:'+s.id+':1'));
 const created=await(await call(s.env,'/api/admin/projects','POST',{project:read(s,'project-draft:'+s.id)},admin(s))).json();assert.ok(created.project.id);assert.equal((await call(s.env,'/api/admin/projects/'+created.project.id,'DELETE',undefined,admin(s))).status,200);assert.equal(read(s,'project-meta:'+created.project.id),null);
});
