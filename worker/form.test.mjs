import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {environment,setup,call,save,upload} from './form-fixture.mjs';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=','base64');
const tone=await readFile(new URL('../tests/music-fixtures/tone.mp3',import.meta.url));

test('newly uploaded referenced assets remain usable when KV list lags',async()=>{
 const s=await setup(),asset=(await(await upload(s,png,'image/png','fresh.png')).json()).asset;
 const list=s.env.CRUSH_NOTE_KV.list;s.env.CRUSH_NOTE_KV.list=async options=>options.prefix?.startsWith('form-asset:')?{keys:[],list_complete:true}:list(options);
 s.answers.photos={puzzle:asset.id,cover:asset.id,memory:asset.id,reasons:asset.id};assert.equal((await save(s)).status,200);
 const restored=await(await s.form()).json();assert.equal(restored.assets[0].id,asset.id);
 assert.equal((await s.form('/submit','POST',{draftRevision:1,submissionId:crypto.randomUUID()})).status,201);
 const details=await(await call(s.env,'/api/admin/orders/'+s.id,'GET',undefined,{authorization:'Bearer '+s.env.ADMIN_TOKEN})).json();assert.equal(details.assets[0].id,asset.id);
});

test('new form API is disabled in production and when local flag is absent',async()=>{
 const env=environment();delete env.DFY_FORM_LOCAL_ENABLED;assert.equal((await call(env,'/api/form/projects/crush-note-test')).status,404);
 env.DFY_FORM_LOCAL_ENABLED='true';env.ENVIRONMENT='production';assert.equal((await call(env,'/api/form/projects/crush-note-test')).status,404);assert.equal((await call(env,'/health')).status,200);
});
test('form access is scoped, separate from Studio and never exposed in context',async()=>{
 const s=await setup(),other=await setup(s.env);assert.notEqual(s.token,other.token);
 assert.equal((await s.form('','GET',undefined,{'x-form-token':'wrong'})).status,401);
 const studio=new URL(s.created.studioUrl).searchParams.get('token');assert.equal((await s.form('','GET',undefined,{'x-form-token':studio})).status,401);
 assert.equal((await call(s.env,'/api/studio/projects/'+s.id,'GET',undefined,{'x-studio-token':s.token})).status,401);
 const snapshot=await(await s.form()).json();const text=JSON.stringify(snapshot);assert.equal(text.includes(s.token),false);assert.equal(text.includes(studio),false);assert.equal(text.includes('studioUrl'),false);assert.equal(snapshot.draft.answers.people.whatsapp,'081234000000');
 assert.equal((await call(s.env,'/api/admin/projects/'+s.id+'/intake-access','POST',{orderId:'wrong-order'},{authorization:'Bearer '+s.env.ADMIN_TOKEN})).status,409);
});
test('draft CAS, replay and idempotency conflicts protect other tab versions',async()=>{
 const s=await setup();const id=crypto.randomUUID();let r=await save(s,s.answers,0,id);assert.equal(r.status,200);assert.equal((await r.json()).revision,1);
 assert.equal((await save(s,s.answers,0,id)).status,200);s.answers.notes='changed';assert.equal((await save(s,s.answers,0,id)).status,409);assert.equal((await save(s)).status,409);
});
test('concurrent saves in one local isolate serialize and reject the stale writer',async()=>{
 const s=await setup();const b=structuredClone(s.answers);b.notes='other tab';const r=await Promise.all([save(s),save(s,b)]);assert.deepEqual(r.map(x=>x.status).sort(),[200,409]);
});
test('server validates schema, media references, dates and exact long text',async()=>{
 const s=await setup();const a=structuredClone(s.answers);a.unexpected='no';assert.equal((await save(s,a)).status,400);delete a.unexpected;a.deadline='2026-02-30T10:00';assert.equal((await save(s,a)).status,400);a.deadline='';a.story.brief='a'.repeat(60001);assert.equal((await save(s,a)).status,400);
 a.story.brief="  I'm here & <not markup>\n\nStill here.  ";assert.equal((await save(s,a)).status,200);assert.equal((await(await s.form()).json()).draft.answers.story.brief,a.story.brief);
});
test('new intake upload checks MIME, signature, extension, empty and size bounds',async()=>{
 const s=await setup();assert.equal((await upload(s,Buffer.from('fake'),'audio/mpeg','fake.mp3')).status,415);assert.equal((await upload(s,tone,'audio/mp4','tone.m4a')).status,415);assert.equal((await upload(s,Buffer.from('fake'),'image/png','fake.png')).status,415);assert.equal((await upload(s,Buffer.alloc(0),'image/png','empty.png')).status,415);assert.equal((await upload(s,png,'image/png','wrong.mp3')).status,415);
 assert.equal((await s.form('/media','POST','x',{'content-length':String(26*1024*1024),'content-type':'audio/mpeg','x-upload-id':crypto.randomUUID(),'x-filename':'big.mp3'})).status,413);
});
test('upload retry is byte-exact and does not duplicate assets',async()=>{
 const s=await setup();const id=crypto.randomUUID();const first=await upload(s,tone,'audio/mpeg','tone.mp3',id);assert.equal(first.status,201);const asset=(await first.json()).asset;
 assert.equal((await upload(s,tone,'audio/mpeg','tone.mp3',id)).status,200);assert.equal(s.env.objects.size,1);assert.deepEqual([...s.env.objects.values()][0].bytes,new Uint8Array(tone));
 assert.equal((await upload(s,Buffer.concat([tone,Buffer.from([0])]),'audio/mpeg','tone.mp3',id)).status,409);assert.match(asset.url,/\/intake\/asset-/);
});
test('foreign project assets and wrong media purposes cannot enter a draft',async()=>{
 const s=await setup(),other=await setup(s.env);const a=(await(await upload(other,png,'image/png','photo.png')).json()).asset;s.answers.photos={puzzle:a.id,cover:a.id,memory:a.id,reasons:a.id};assert.equal((await save(s)).status,400);
 s.answers.photos={puzzle:null,cover:null,memory:null,reasons:null};s.answers.music.assetId=a.id;assert.equal((await save(s)).status,400);
});
test('R2 replacement failure and retry leave existing draft photo untouched',async()=>{
 const s=await setup();const a=(await(await upload(s,png,'image/png','old.png')).json()).asset;s.answers.photos={puzzle:a.id,cover:a.id,memory:a.id,reasons:a.id};await save(s);const before=s.env.data.get('form-draft:'+s.id);s.env.faults.r2=true;
 assert.equal((await upload(s,png,'image/png','new.png')).status,503);assert.equal(s.env.data.get('form-draft:'+s.id),before);assert.equal(s.env.objects.size,1);
});
test('submit validates required fields and missing stored media',async()=>{
 const s=await setup();const empty=structuredClone(s.answers);empty.people.sender='';await save(s,empty);assert.equal((await s.form('/submit','POST',{draftRevision:1,submissionId:crypto.randomUUID()})).status,400);assert.equal(s.env.data.has('form-submission:'+s.id+':1'),false);
 const a=(await(await upload(s,png,'image/png','photo.png')).json()).asset;s.answers.photos={puzzle:a.id,cover:a.id,memory:a.id,reasons:a.id};await save(s,s.answers,1);s.env.objects.clear();assert.equal((await s.form('/submit','POST',{draftRevision:2,submissionId:crypto.randomUUID()})).status,400);
});
test('concurrent submit stores one immutable receipt and locks draft and upload',async()=>{
 const s=await setup();s.answers.letterMode='own';s.answers.story.ownText="I'm here & stay.\n\n<not markup>";await save(s);
 const studioBefore=s.env.data.get('project-draft:'+s.id);const ids=[crypto.randomUUID(),crypto.randomUUID()];const r=await Promise.all(ids.map(submissionId=>s.form('/submit','POST',{draftRevision:1,submissionId})));assert.deepEqual(r.map(x=>x.status).sort(),[200,201]);
 assert.equal(s.env.writes.filter(k=>k==='form-submission:'+s.id+':1').length,1);assert.equal((await save(s,s.answers,1)).status,409);assert.equal((await upload(s,png,'image/png','late.png')).status,409);
 const raw=JSON.parse(s.env.data.get('form-submission:'+s.id+':1'));assert.equal(raw.answers.story.ownText,s.answers.story.ownText);assert.equal(raw.prepared.projectFields.letter.body,s.answers.story.ownText);assert.equal(s.env.data.get('project-draft:'+s.id),studioBefore);assert.equal(s.env.data.has('project-published:'+s.id),false);assert.equal((await(await s.form()).json()).status,'submitted');
});
test('commit survives mirror failure; retry repairs mirrors without a second submission',async()=>{
 const s=await setup();await save(s);s.env.faults.kv=k=>k.startsWith('form-prepared:');const request={draftRevision:1,submissionId:crypto.randomUUID()};assert.equal((await s.form('/submit','POST',request)).status,503);assert.equal((await(await s.form()).json()).status,'submitted');assert.equal((await save(s,s.answers,1)).status,409);
 assert.equal((await s.form('/submit','POST',request)).status,200);assert.equal(s.env.writes.filter(k=>k==='form-submission:'+s.id+':1').length,1);assert.equal(JSON.parse(s.env.data.get('dfy-order:'+s.orderId)).status,'submitted');assert.equal(s.env.data.has('form-prepared:'+s.id+':1'),true);
});
test('assisted writing is flagged for production rather than invented as a finished letter',async()=>{
 const s=await setup();await save(s);await s.form('/submit','POST',{draftRevision:1,submissionId:crypto.randomUUID()});const prepared=JSON.parse(s.env.data.get('form-prepared:'+s.id+':1'));assert.equal(prepared.projectFields.letter,undefined);assert.ok(prepared.warnings.includes('letter_needs_writing'));assert.ok(prepared.warnings.includes('reasons_need_review'));
});
test('KV save failure leaves the prior revision intact and can be retried',async()=>{
 const s=await setup();s.env.faults.kv=k=>k==='form-draft:'+s.id;const id=crypto.randomUUID();assert.equal((await save(s,s.answers,0,id)).status,503);assert.equal((await(await s.form()).json()).draft.revision,0);assert.equal((await save(s,s.answers,0,id)).status,200);
});
