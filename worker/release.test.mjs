import test from'node:test';import assert from'node:assert/strict';import{intakeEnabled}from'./intake-config.js';import{environment,setup,call}from'./form-fixture.mjs';
test('production and sandbox intake require explicit flag, HTTPS and the correct API host',()=>{
 const request=host=>new Request('https://'+host+'/api/form/projects/crush-note-test');
 assert.equal(intakeEnabled(request('crush-note-api.aldoramadhan16.workers.dev'),{ENVIRONMENT:'production'}),false);
 const env={ENVIRONMENT:'production',DFY_FORM_ENABLED:'true'};assert.equal(intakeEnabled(request('crush-note-api.aldoramadhan16.workers.dev'),env),true);assert.equal(intakeEnabled(request('product.internal'),env),true);assert.equal(intakeEnabled(request('crush-note-sandbox-api.aldoramadhan16.workers.dev'),env),false);assert.equal(intakeEnabled(request('evil.invalid'),env),false);assert.equal(intakeEnabled(new Request('http://crush-note-api.aldoramadhan16.workers.dev'),env),false);
 assert.equal(intakeEnabled(request('crush-note-sandbox-api.aldoramadhan16.workers.dev'),{ENVIRONMENT:'sandbox',DFY_FORM_ENABLED:'true'}),true);
});
test('legacy library soundtrack remains unchanged on Self Edit save/publish',async()=>{
 const e=environment(),headers={authorization:'Bearer '+e.CRUSH_NOTE_INGEST_SECRET};const r=await(await call(e,'/api/integrations/orders','POST',{orderId:'RELEASE-LEGACY-MUSIC'},headers)).json(),id=r.projectId,token=new URL(r.studioUrl).searchParams.get('token'),sh={'x-studio-token':token};
 const project=(await(await call(e,'/api/studio/projects/'+id,'GET',undefined,sh)).json()).project;assert.equal(project.music.source,'library');project.music={source:'library',url:'https://library.example.invalid/owned-track.mp3',title:'Existing customer soundtrack',artist:'Original',coverUrl:''};
 assert.equal((await call(e,'/api/studio/projects/'+id,'PUT',{project},sh)).status,200);assert.equal((await call(e,'/api/studio/projects/'+id+'/publish','POST',undefined,sh)).status,200);const published=await(await call(e,'/api/public/gifts/'+id)).json();assert.deepEqual(published.project.music,project.music);
});
test('existing live DOKU ingest secondary secret remains valid',async()=>{
 const e=environment();e.DOKU_ORDER_INGEST_SECRET='secondary-functional-key';const r=await call(e,'/api/integrations/orders','POST',{orderId:'RELEASE-DOKU-SECONDARY'},{authorization:'Bearer '+e.DOKU_ORDER_INGEST_SECRET});assert.equal(r.status,201);
});
