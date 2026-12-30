import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyAnswers, restoreAnswers, validateStep, suggestedQuestion, exampleUrl, hasUrgentDeadline } from '../src/form/contract.js';

test('new intake has no customer/demo text and independent mutable objects', () => {
  const a=emptyAnswers(), b=emptyAnswers(); a.people.sender='Raka'; a.story.reasons[0]='A reason';
  assert.equal(b.people.sender,''); assert.deepEqual(b.story.reasons,['','','']); assert.equal(b.story.ownText,'');
});
test('partial local draft restores known fields, preserves punctuation and both writing modes', () => {
  const a=emptyAnswers(); a.story.ownText="I'm here & still trying.\n\n<not markup>";a.story.brief='My own notes';a.people.recipient='Naya';
  const b=restoreAnswers(JSON.parse(JSON.stringify(a)));
  assert.equal(b.story.ownText,a.story.ownText);assert.equal(b.story.brief,a.story.brief);assert.equal(b.people.recipient,'Naya');
});
test('unknown enum or prototype keys cannot become valid form configuration',()=>{
  const b=restoreAnswers(JSON.parse('{"version":1,"theme":"customer-gift","letterMode":"bad","__proto__":{"polluted":true},"story":{"reasons":["one",null,3,"extra"]}}'));
  assert.equal(b.theme,'classic');assert.equal(b.letterMode,'assist');assert.equal({}.polluted,undefined);assert.deepEqual(b.story.reasons,['one','','']);
});
test('required content follows the chosen writing mode without trimming the stored letter',()=>{
  const a=emptyAnswers();assert.deepEqual(validateStep(a,1),['people.sender','people.recipient']);assert.deepEqual(validateStep(a,2),['story.brief']);
  a.story.brief='A feeling';assert.deepEqual(validateStep(a,2),[]);a.letterMode='own';assert.deepEqual(validateStep(a,2),['story.ownText']);
  a.story.ownText='  My words\n\nStay here.  ';assert.deepEqual(validateStep(a,2),[]);assert.equal(a.story.ownText,'  My words\n\nStay here.  ');
});
test('oversized letters are rejected rather than truncated',()=>{
  const a=emptyAnswers();a.letterMode='own';a.story.ownText='x'.repeat(60001);assert.deepEqual(validateStep(a,2),['story.ownText']);assert.equal(a.story.ownText.length,60001);
});
test('custom question is required while built-in intents can use a suggestion',()=>{
  const a=emptyAnswers();assert.deepEqual(validateStep(a,4),[]);a.intent='custom';assert.deepEqual(validateStep(a,4),['ending.question']);a.ending.question='A real question';assert.deepEqual(validateStep(a,4),[]);
  assert.match(suggestedQuestion('date'),/pacarku/);assert.match(suggestedQuestion('date',true),/partner/);
});
test('example URLs allow only shared themes/sections/locales and cannot select customer projects',()=>{
  const u=new URL(exampleUrl('not-a-theme','ending&gift=customer','xx'),'http://localhost');
  assert.equal(u.pathname,'/form-example.html');assert.equal(u.searchParams.get('section'),'puzzle');assert.equal(u.searchParams.get('theme'),'classic');assert.equal(u.searchParams.get('locale'),'id');assert.equal(u.searchParams.has('gift'),false);
});
test('deadline warning uses explicit WIB rather than the test machine timezone',()=>{
  const now=Date.parse('2026-12-29T12:00:00Z');assert.equal(hasUrgentDeadline('2026-12-29T20:00',now),true);assert.equal(hasUrgentDeadline('2026-12-31T20:00',now),false);assert.equal(hasUrgentDeadline('',now),false);
});
