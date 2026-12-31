import test from 'node:test';import assert from 'node:assert/strict';
import {completionWhatsAppUrl,ATELIER_WHATSAPP} from '../src/form/whatsapp.js';
const receipt={orderId:'QA-CONFESS-001',submittedAt:'2027-01-01T12:00:00Z',revision:1};
test('WhatsApp completion requires a confirmed server receipt',()=>{
 for(const r of [undefined,null,{}, {...receipt,submittedAt:''},{...receipt,submittedAt:'invalid'},{...receipt,orderId:''}])assert.equal(completionWhatsAppUrl({receipt:r}),null);
});
test('Confession completion uses the Memoria admin number and safely encodes customer names',()=>{
 const answers={people:{sender:"Raka & Naya's <3",recipient:'Kirana 🩷\nQA'},deadline:'2027-02-10T19:30'},before=structuredClone(answers),url=new URL(completionWhatsAppUrl({receipt,answers})),text=url.searchParams.get('text');
 assert.equal(url.origin,'https://wa.me');assert.equal(url.pathname,'/'+ATELIER_WHATSAPP);assert.equal(ATELIER_WHATSAPP,'6281936109076');assert.match(text,/Confession Page/);assert.ok(text.includes("Dari: Raka & Naya's <3"));assert.ok(text.includes('Untuk: Kirana 🩷 QA'));assert.ok(text.includes(receipt.orderId));assert.match(text,/Deadline: .*19.30 WIB/);assert.match(text,/segera diproses/);assert.deepEqual(answers,before);
});
test('Confession message never includes private links, media, contacts or original letter',()=>{
 const secret='PRIVATE-FORM-TOKEN',answers={people:{sender:'QA',recipient:'QA 2',whatsapp:secret},story:{ownText:secret},notes:secret,photos:{puzzle:secret},studioUrl:secret};
 const text=new URL(completionWhatsAppUrl({receipt,answers})).searchParams.get('text');assert.ok(!text.includes(secret));assert.ok(!text.includes('undefined'));assert.ok(!text.includes('Deadline:'));
});
test('English completion is English and keeps the stable order reference',()=>{
 const text=new URL(completionWhatsAppUrl({receipt,answers:{people:{sender:'A',recipient:'B'},deadline:'2027-02-10T19:30'},locale:'en'})).searchParams.get('text');assert.match(text,/I have finished/);assert.match(text,/From: A/);assert.match(text,/To: B/);assert.match(text,/19:30 WIB/);assert.match(text,/Please process my digital gift soon/);
});
