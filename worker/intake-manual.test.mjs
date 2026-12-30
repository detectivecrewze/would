import test from 'node:test';
import assert from 'node:assert/strict';
import { environment, call } from './form-fixture.mjs';

const path = '/api/admin/orders/manual';
const body = () => ({ requestId: crypto.randomUUID(), customerName: 'Customer QA', customerWhatsapp: '+60 123-456-789' });
const create = (env, data, headers = { authorization: 'Bearer ' + env.ADMIN_TOKEN }) => call(env, path, 'POST', data, headers);
const tokenOf = result => new URLSearchParams(new URL(result.formUrl).hash.slice(1)).get('token');

test('manual creation requires intake flag, admin authentication, allowed origin and POST', async () => {
  const env = environment(), input = body();
  for (const headers of [{}, { 'x-studio-token': 'not-admin' }, { 'x-form-token': 'not-admin' }]) {
    assert.equal((await create(env, input, headers)).status, 401);
  }
  assert.equal((await create(env, input, { authorization: 'Bearer ' + env.ADMIN_TOKEN, origin: 'https://foreign.example' })).status, 403);
  assert.equal((await call(env, path, 'GET', undefined, { authorization: 'Bearer ' + env.ADMIN_TOKEN })).status, 405);
  delete env.DFY_FORM_LOCAL_ENABLED;
  assert.equal((await create(env, input)).status, 404);
  assert.equal(env.writes.length, 0);
});

test('manual input is bounded and cannot choose project IDs, order IDs, URLs or financial state', async () => {
  const env = environment(), input = body();
  for (const patch of [{ requestId: 'abc' }, { customerName: '' }, { customerName: 'x'.repeat(81) },
    { customerName: 'name\nline' }, { customerWhatsapp: 'abc' }, { customerWhatsapp: '123' },
    { customerWhatsapp: '1'.repeat(16) }, { customerName: {} }, { projectId: 'existing-gift' },
    { orderId: 'CUSTOMER-ORDER' }, { paid: true }, { formUrl: 'https://foreign.example' }]) {
    assert.equal((await create(env, { ...input, ...patch })).status, 400);
  }
  assert.equal(env.writes.length, 0);
  delete env.FORM_ACCESS_SECRET;
  assert.equal((await create(env, input)).status, 503);
  assert.equal(env.writes.length, 0);
});

test('manual order has one private form and blank Studio, keeping payer name separate from gift names', async () => {
  const env = environment(), input = body(), response = await create(env, input), result = await response.json();
  assert.equal(response.status, 201); assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(result.projectId, /^crush-note-[a-f0-9]{24}$/); assert.match(result.orderId, /^MANUAL-CONFESS-[A-F0-9]{32}$/);
  assert.equal(result.source, 'manual'); assert.equal(result.customerName, input.customerName);
  assert.equal(result.studioUrl, undefined); assert.equal(result.internalStudioUrl, undefined);
  assert.equal(result.studioToken, undefined); assert.equal(result.giftUrl, undefined);
  const id = result.projectId, token = tokenOf(result), headers = { 'x-form-token': token };
  const context = await (await call(env, '/api/form/projects/' + id, 'GET', undefined, headers)).json();
  assert.equal(context.status, 'open'); assert.equal(context.draft.answers.people.sender, '');
  assert.equal(context.draft.answers.people.recipient, ''); assert.equal(context.draft.answers.people.whatsapp, input.customerWhatsapp);
  const draft = JSON.parse(env.data.get('project-draft:' + id));
  assert.equal(draft.sender, ''); assert.equal(draft.recipient, ''); assert.equal(draft.letter.body, '');
  assert.equal(draft.music.url, ''); assert.equal(draft.puzzle.photo, ''); assert.deepEqual(context.assets, []);
  const access = await (await call(env, '/api/admin/projects/' + id + '/access', 'POST', undefined,
    { authorization: 'Bearer ' + env.ADMIN_TOKEN })).json();
  assert.notEqual(access.studioToken, token);
  const studio = await (await call(env, '/api/studio/projects/' + id, 'GET', undefined, { 'x-studio-token': access.studioToken })).json();
  assert.equal(studio.intakeEnabled, true); assert.equal(studio.project.id, id);
  assert.equal((await call(env, '/api/form/projects/' + id, 'GET', undefined, { 'x-form-token': access.studioToken })).status, 401);
  assert.equal((await call(env, '/api/public/gifts/' + id)).status, 404);
  const orders = await (await call(env, '/api/admin/orders', 'GET', undefined, { authorization: 'Bearer ' + env.ADMIN_TOKEN })).json();
  assert.equal(orders.orders.length, 1); assert.equal(orders.orders[0].customerName, input.customerName);
  assert.equal(orders.orders[0].source, 'manual');
});

test('same request retries without new writes and changed details are rejected', async () => {
  const env = environment(), input = body(), first = await (await create(env, input)).json(), count = env.writes.length;
  const retry = await create(env, input); assert.equal(retry.status, 200);
  assert.equal((await retry.json()).formUrl, first.formUrl); assert.equal(env.writes.length, count);
  assert.equal((await create(env, { ...input, customerName: 'A different customer' })).status, 409);
  assert.equal((await create(env, { ...input, customerWhatsapp: '08123456789' })).status, 409);
  assert.equal(env.writes.length, count);
  const second = await (await create(env, { ...input, requestId: crypto.randomUUID() })).json();
  assert.notEqual(second.projectId, first.projectId);
});

test('creating a manual form leaves existing website DFY and published Self Edit records untouched', async () => {
  const env = environment(), ingest = { authorization: 'Bearer ' + env.CRUSH_NOTE_INGEST_SECRET };
  await call(env, '/api/integrations/orders', 'POST', { orderId: 'WEB-DFY-BEFORE-MANUAL', fulfillmentMode: 'done_for_you' }, ingest);
  const legacy = await (await call(env, '/api/integrations/orders', 'POST', { orderId: 'LEGACY-BEFORE-MANUAL' }, ingest)).json();
  const studio = { 'x-studio-token': new URL(legacy.studioUrl).searchParams.get('token') };
  assert.equal((await call(env, '/api/studio/projects/' + legacy.projectId + '/publish', 'POST', undefined, studio)).status, 200);
  const before = new Map(env.data);
  assert.equal((await create(env, body())).status, 201);
  for (const [key, value] of before) assert.equal(env.data.get(key), value, key);
});

test('an occupied project is never adopted as a new manual order', async () => {
  const env = environment(), input = body();
  const hash = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('confession/manual/v1/' + input.requestId))).toString('hex');
  env.data.set('project-draft:crush-note-' + hash.slice(0, 24), JSON.stringify({ letter: 'Keep original' }));
  const before = new Map(env.data);
  assert.equal((await create(env, input)).status, 409);
  assert.deepEqual(env.data, before);
});

test('partial KV failures resume the same manual order at every initialization boundary', async () => {
  for (const prefix of ['manual-order:', 'project-meta:', 'project-draft:', 'studio-token:', 'form-draft:', 'form-access:', 'dfy-order:']) {
    const env = environment(), input = body(); env.faults.kv = key => key.startsWith(prefix);
    assert.equal((await create(env, input)).status, 503, prefix);
    const retry = await create(env, input); assert.ok([200, 201].includes(retry.status), prefix);
    const result = await retry.json();
    const context = await call(env, '/api/form/projects/' + result.projectId, 'GET', undefined, { 'x-form-token': tokenOf(result) });
    assert.equal(context.status, 200, prefix);
    assert.equal([...env.data.keys()].filter(k => k.startsWith('dfy-order:')).length, 1);
    assert.equal([...env.data.keys()].filter(k => k.startsWith('project-draft:')).length, 1);
    assert.equal(env.writes.filter(k => k === 'project-draft:' + result.projectId).length, 1);
  }
});

test('lost KV acknowledgement and concurrent same-isolate create do not duplicate a manual order', async () => {
  const env = environment(), input = body(), put = env.CRUSH_NOTE_KV.put;
  let lost = true;
  env.CRUSH_NOTE_KV.put = async (key, value) => { await put(key, value); if (lost && key.startsWith('dfy-order:')) { lost = false; throw Error('Lost write acknowledgement'); } };
  assert.equal((await create(env, input)).status, 503);
  const recovered = await (await create(env, input)).json();
  const replies = await Promise.all([create(env, body()), create(env, input)]);
  assert.ok(replies.every(r => [200, 201].includes(r.status)));
  const fresh = environment(), request = body(), concurrent = await Promise.all([create(fresh, request), create(fresh, request)]);
  assert.deepEqual(concurrent.map(r => r.status).sort(), [200, 201]);
  assert.equal(fresh.writes.filter(k => k.startsWith('project-draft:')).length, 1);
  assert.equal(env.writes.filter(k => k === 'dfy-order:' + recovered.orderId).length, 1);
});

test('a manual retry preserves submitted text, revision history, Studio token/edits and production notes', async () => {
  const env = environment(), input = body(), result = await (await create(env, input)).json(), id = result.projectId;
  const form = (suffix = '', method = 'GET', value) => call(env, '/api/form/projects/' + id + suffix, method, value, { 'x-form-token': tokenOf(result) });
  const context = await (await form()).json(), answers = context.draft.answers;
  answers.people.sender = 'Raka'; answers.people.recipient = 'Naya'; answers.letterMode = 'own';
  answers.story.ownText = "I'm here & <this stays literal>.\n\nSurat asli customer.";
  assert.equal((await form('/draft', 'PUT', { baseRevision: 0, saveId: crypto.randomUUID(), answers })).status, 200);
  assert.equal((await form('/submit', 'POST', { draftRevision: 1, submissionId: crypto.randomUUID() })).status, 201);
  const auth = { authorization: 'Bearer ' + env.ADMIN_TOKEN };
  const access = await (await call(env, '/api/admin/projects/' + id + '/access', 'POST', undefined, auth)).json();
  const studioHeaders = { 'x-studio-token': access.studioToken };
  const studio = await (await call(env, '/api/studio/projects/' + id, 'GET', undefined, studioHeaders)).json();
  studio.project.letter.body = 'Manual admin work';
  assert.equal((await call(env, '/api/studio/projects/' + id, 'PUT', { project: studio.project, baseHash: studio.draftHash }, studioHeaders)).status, 200);
  const details = await (await call(env, '/api/admin/orders/' + id, 'GET', undefined, auth)).json();
  await call(env, '/api/admin/orders/' + id + '/status', 'PUT', { status: 'in_progress', notes: 'Do not reset', baseVersion: details.order.version || 0 }, auth);
  const snapshot = new Map(env.data);
  const retried = await (await create(env, input)).json(); assert.equal(retried.formUrl, result.formUrl);
  assert.deepEqual(env.data, snapshot);
  assert.equal((await form()).status, 200);
  const c = await (await call(env, '/api/admin/orders/' + id + '/compare', 'GET', undefined, auth)).json();
  await call(env, '/api/admin/orders/' + id + '/apply', 'POST', { revision: c.revision, draftHash: c.draftHash, paths: ['recipient'], applyId: crypto.randomUUID(), reapply: false }, auth);
  const changed = JSON.parse(env.data.get('project-draft:' + id));
  assert.equal(changed.recipient, 'Naya'); assert.equal(changed.letter.body, 'Manual admin work');
  await call(env, '/api/admin/orders/' + id + '/reopen', 'POST', { revision: 1, reopenId: crypto.randomUUID() }, auth);
  const beforeReplay = new Map(env.data); await create(env, input); assert.deepEqual(env.data, beforeReplay);
  const reopened = await (await form()).json(); assert.equal(reopened.status, 'open');
  assert.equal(JSON.parse(env.data.get('form-access:' + id)).activeRevision, 2);
  assert.equal(JSON.parse(env.data.get('form-submission:' + id + ':1')).answers.story.ownText, answers.story.ownText);
});
