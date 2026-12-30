import test from 'node:test';import assert from 'node:assert/strict';
import worker from '../worker/index.js';import {FormSession} from '../src/form/api-client.js';import {setup,origin} from '../worker/form-fixture.mjs';
const store=()=>{const map=new Map();return{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)};};
function client(s,options={}){return new FormSession({projectId:s.id,token:s.token,localStore:store(),tabId:crypto.randomUUID(),fetchImpl:(p,i)=>worker.fetch(new Request(origin+p,i),s.env),...options});}
test('autosave serializes queued changes and preserves the most recent text',async()=>{
 const s=await setup(),c=client(s);await c.load();const a=structuredClone(s.answers);c.queue(a);a.notes='newest';c.queue(a);assert.equal(await c.flush(),true);assert.equal(c.revision,1);assert.equal((await(await s.form()).json()).draft.answers.notes,'newest');c.destroy();
});
test('lost save response retries the same operation without bumping revision twice',async()=>{
 const s=await setup();let lose=true;const storage=store();const c=client(s,{localStore:storage,fetchImpl:async(p,i)=>{const r=await worker.fetch(new Request(origin+p,i),s.env);if(i.method==='PUT'&&lose){lose=false;throw new TypeError('response lost');}return r;}});await c.load();c.queue(s.answers);assert.equal(await c.flush(),false);assert.equal((await(await s.form()).json()).draft.revision,1);assert.equal(await c.flush(),true);assert.equal(c.revision,1);c.destroy();
});
test('refresh after a lost save ACK recognizes its own operation and restores unsent edits',async()=>{
 const s=await setup();const storage=store(),tabId=crypto.randomUUID();let lose=true;
 const c=client(s,{localStore:storage,tabId,fetchImpl:async(p,i)=>{const r=await worker.fetch(new Request(origin+p,i),s.env);if(i.method==='PUT'&&lose){lose=false;throw new TypeError('response lost');}return r;}});await c.load();c.queue(s.answers);await c.flush();c.destroy();
 const fresh=client(s,{localStore:storage,tabId});await fresh.load();assert.equal(fresh.conflict,false);assert.equal(fresh.dirty,false);assert.equal(fresh.answers.people.sender,'Raka');assert.equal(fresh.revision,1);fresh.destroy();
});
test('offline cache survives refresh and replays only after reconciliation',async()=>{
 const s=await setup();const storage=store(),tabId=crypto.randomUUID();const c=client(s,{localStore:storage,tabId});await c.load();c.queue(s.answers);c.destroy();let offline=true;
 const fresh=client(s,{localStore:storage,tabId,fetchImpl:(p,i)=>{if(offline)throw new TypeError('offline');return worker.fetch(new Request(origin+p,i),s.env);}});await fresh.load();assert.equal(fresh.answers.people.recipient,'Naya');assert.equal(fresh.status,'offline');assert.equal(await fresh.flush(),false);offline=false;assert.equal(await fresh.flush(),true);assert.equal((await(await s.form()).json()).draft.answers.people.recipient,'Naya');fresh.destroy();
});
test('two tabs cannot silently overwrite; explicit conflict resolution chooses a version',async()=>{
 const s=await setup(),a=client(s),b=client(s);await a.load();await b.load();a.queue(s.answers);await a.flush();const other=structuredClone(s.answers);other.notes='second tab';b.queue(other);assert.equal(await b.flush(),false);assert.equal(b.conflict,true);assert.equal(b.answers.notes,'second tab');await b.resolve('local');assert.equal((await(await s.form()).json()).draft.answers.notes,'second tab');a.destroy();b.destroy();
});
test('lost submit response is confirmed with GET and does not resubmit',async()=>{
 const s=await setup();let lose=true;const c=client(s,{fetchImpl:async(p,i)=>{const r=await worker.fetch(new Request(origin+p,i),s.env);if(p.endsWith('/submit')&&lose){lose=false;throw new TypeError('response lost');}return r;}});await c.load();c.queue(s.answers);const receipt=await c.submit();assert.equal(receipt.revision,1);assert.equal(c.submitted,true);assert.equal(s.env.writes.filter(k=>k==='form-submission:'+s.id+':1').length,1);c.queue({...s.answers,notes:'late'});assert.equal(c.dirty,false);c.destroy();
});
