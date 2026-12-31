import test from 'node:test';
import assert from 'node:assert/strict';
import { materialPaths, applyMaterials, niceDate, photoSummary } from '../src/intake-view.js';
import { emptyAnswers, restoreAnswers } from '../src/form/contract.js';
import { setup, save, call } from '../worker/form-fixture.mjs';
const row=(path,before,after,applied=false)=>({path,before,after,applied,same:JSON.stringify(before)===JSON.stringify(after)});
test('four-photo default is visible independent placement while saved one-photo drafts keep their choice',()=>{
 assert.equal(emptyAnswers().reusePhoto,false);assert.equal(restoreAnswers({...emptyAnswers(),reusePhoto:true}).reusePhoto,true);
 assert.equal(restoreAnswers({...emptyAnswers(),reusePhoto:false}).reusePhoto,false);
 assert.equal(photoSummary({puzzle:'a',cover:'a',memory:'a',reasons:'a'}).label,'1 foto · dipakai di 4 bagian');
 assert.equal(photoSummary({puzzle:'a',cover:'b',memory:'c',reasons:'d'}).count,4);
 assert.match(niceDate('2027-01-15T19:30'),/19.30 WIB/);
});
test('simple apply keeps empty optional materials and previously applied manual work',()=>{
 assert.deepEqual(materialPaths([row('recipient','manual','Naya'),row('memory.body','manual',''),row('cover.photo','old',''),row('letter.body','manual','customer',true)]),['recipient']);
 assert.deepEqual(materialPaths([row('music.url','old','new'),row('music.coverUrl','old-cover',''),row('music.title','old-title','')]),['music.url','music.coverUrl','music.title']);
 assert.deepEqual(materialPaths([row('reasons.items',['manual 1','manual 2','manual 3'],['customer 1','',''])]),[]);
});
test('one confirmation applies the reviewed material with hash protection and exact retry identity',async()=>{
 const base='/qa/'+crypto.randomUUID();let confirmed=0,completed=0,attempts=[],fail=true;
 const request=async(path,options)=>{
  if(path.endsWith('/compare'))return{revision:1,draftHash:'hash',warnings:[],rows:[row('recipient','','Naya')]};
  attempts.push(options.body);if(fail){fail=false;throw Error('Lost acknowledgement');}return{ok:true};
 };
 const args={base,request,confirmApply:()=>{confirmed++;return true;},afterApply:()=>{completed++;}};
 await assert.rejects(applyMaterials(args));await applyMaterials(args);
 assert.equal(confirmed,2);assert.equal(completed,1);assert.equal(attempts[0].applyId,attempts[1].applyId);assert.deepEqual(attempts[0].paths,['recipient']);assert.equal(attempts[0].draftHash,'hash');
});
test('cancel never writes and a stale draft drops the pending operation before a new review',async()=>{
 let writes=0,reads=0;const base='/qa/'+crypto.randomUUID(),request=async(path)=>{if(path.endsWith('/compare')){reads++;return{revision:1,draftHash:'h'+reads,rows:[row('sender','','Raka')]};}writes++;const e=Error('Conflict');e.status=409;throw e;};
 await applyMaterials({base,request,confirmApply:()=>false});assert.equal(writes,0);
 await assert.rejects(applyMaterials({base,request,confirmApply:()=>true}));await assert.rejects(applyMaterials({base,request,confirmApply:()=>true}));assert.equal(reads,3);
});
test('admin summaries expose readable people and counts only to admins, without raw letter or form token',async()=>{
 const s=await setup();s.answers.letterMode='own';s.answers.story.ownText="I'm here & <literal>\n\nKeep this exact.";await save(s);await s.form('/submit','POST',{draftRevision:1,submissionId:crypto.randomUUID()});
 const path='/api/admin/orders';assert.equal((await call(s.env,path)).status,401);
 const response=await call(s.env,path,'GET',undefined,{authorization:'Bearer '+s.env.ADMIN_TOKEN});const {orders}=await response.json();
 assert.equal(orders[0].summary.sender,'Raka');assert.equal(orders[0].summary.recipient,'Naya');assert.equal(orders[0].summary.photoCount,0);assert.equal(JSON.stringify(orders).includes(s.answers.story.ownText),false);assert.equal(JSON.stringify(orders).includes(s.token),false);
});
