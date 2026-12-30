import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { createClient } from '@aws-amplifygen3/backend-client-js';

const backendUrl = process.env.POCKLY_AMPLIFY_TEST_URL;
const mailpitUrl = process.env.POCKLY_MAILPIT_TEST_URL;
const appUrl = process.env.POCKLY_FLOW_TEST_URL;
const localKey = 'hpk_v1.local';

function loopbackOrigin(input) {
  const url = new URL(input);
  assert.equal(url.protocol, 'http:');
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
  assert.equal(url.href, `${url.origin}/`);
  return url.origin;
}

function result(response) {
  assert.ifError(response.error);
  return response.data;
}

async function mailLink(mailpit, email, pathPrefix, backend) {
  const query = new URLSearchParams({ query: `to:${email}`, limit: '10' });
  for (let attempt = 0; attempt < 40; attempt++) {
    const search = await fetch(`${mailpit}/api/v1/search?${query}`, { redirect: 'error' });
    assert.equal(search.status, 200);
    const { messages } = await search.json();
    for (const message of messages ?? []) {
      const view = await fetch(`${mailpit}/view/${encodeURIComponent(message.ID)}.html`, { redirect: 'error' });
      assert.equal(view.status, 200);
      for (const match of (await view.text()).matchAll(/href=["']([^"']+)["']/gi)) {
        const url = new URL(match[1].replaceAll('&amp;', '&'), backend);
        if (url.origin === backend && url.pathname.startsWith(pathPrefix)) return url;
      }
    }
    await delay(125);
  }
  assert.fail(`Missing ${pathPrefix} email in the local mail catcher`);
}

async function mailRedirect(link, backend, callback) {
  let target = link;
  for (let hop = 0; hop < 5; hop++) {
    const response = await fetch(target, { redirect: 'manual', headers: { apikey: localKey } });
    assert.ok(response.status >= 300 && response.status < 400, `Unexpected confirmation status ${response.status}`);
    target = new URL(response.headers.get('location'), backend);
    assert.equal(target.searchParams.has('error'), false);
    if (target.origin === callback.origin && target.pathname === callback.pathname) return target;
    assert.equal(target.origin, backend);
    assert.ok(target.pathname.startsWith('/auth/'));
  }
  assert.fail('Confirmation did not return to the configured callback');
}

test('local Amplify verifies email, resets passwords, isolates data, and confirms deletion', {
  skip: !backendUrl && !mailpitUrl && !appUrl ? 'Set local Amplify, Mailpit, and Flow test URLs' : false,
  timeout: 35000,
}, async (t) => {
  const backend = loopbackOrigin(backendUrl);
  const mailpit = loopbackOrigin(mailpitUrl);
  const callback = new URL('/account', loopbackOrigin(appUrl));
  const callbackURL = callback.href;
  const client = () => createClient(backend, localKey);

  async function register(label) {
    const backendClient = client();
    const email = `pockly-test-${randomUUID()}@example.test`;
    const password = `Test-only-${randomUUID()}`;
    const signup = result(await backendClient.auth.signUp.email({ email, password, name: label, callbackURL }));
    assert.equal(signup.session, null);
    const link = await mailLink(mailpit, email, '/auth/verify-email', backend);
    assert.equal((await backendClient.auth.signIn.email({ email, password })).error?.code, 'EMAIL_NOT_VERIFIED');
    await mailRedirect(link, backend, callback);
    const verified = result(await backendClient.auth.signIn.email({ email, password }));
    assert.ok(verified.session);
    return { backendClient, email, password, userId: verified.user?.id ?? verified.session.user.id };
  }

  async function confirmDeletion(account) {
    result(await account.backendClient.auth.$fetch('/delete-user', { method: 'POST', body: { callbackURL } }));
    const link = await mailLink(mailpit, account.email, '/auth/delete-user', backend);
    const token = link.searchParams.get('token');
    assert.ok(token);
    result(await account.backendClient.auth.$fetch('/delete-user', { method: 'POST', body: { token } }));
  }

  const owner = await register('Local test owner');
  let ownerDeleted = false;
  t.after(async () => { if (!ownerDeleted) await confirmDeletion(owner); });
  const other = await register('Local test second account');
  t.after(() => confirmDeletion(other));

  const anon = client();
  const workflow = {
    p_id: randomUUID(), p_expected_revision: 0, p_mutation_id: randomUUID(),
    p_name: 'My flow', p_input_kind: 'text',
    p_steps: [{ tool: 'text-trim', parameters: {} }],
  };
  assert.ok((await anon.from('pockly_workflows').select('id')).error);
  assert.ok((await anon.rpc('pockly_save_workflow', workflow)).error);
  const receipt = result(await owner.backendClient.rpc('pockly_save_workflow', workflow));
  assert.equal(receipt.revision, 1);
  assert.deepEqual(result(await owner.backendClient.rpc('pockly_save_workflow', workflow)), receipt);
  assert.equal((await owner.backendClient.rpc('pockly_save_workflow', {
    ...workflow, p_mutation_id: randomUUID(),
  })).error?.code, 'PT409');
  const owned = result(await owner.backendClient.from('pockly_workflows').select('id,pockly_workflow_steps(tool)'));
  assert.deepEqual(owned, [{ id: workflow.p_id, pockly_workflow_steps: [{ tool: 'text-trim' }] }]);
  assert.deepEqual(result(await other.backendClient.from('pockly_workflows').select('id')), []);
  assert.deepEqual(result(await other.backendClient.from('pockly_workflow_steps').select('tool')), []);

  result(await owner.backendClient.from('pockly_profiles').upsert({ display_name: 'Owner profile' }, { onConflict: 'owner_id' }));
  assert.deepEqual(result(await other.backendClient.from('pockly_profiles').select('display_name')), []);
  assert.ok((await other.backendClient.from('pockly_profiles').insert({ owner_id: owner.userId, display_name: 'Another user' })).error);
  const knownFavorite = { tool_id: 'automations' };
  result(await owner.backendClient.from('pockly_favorites').insert(knownFavorite));
  assert.deepEqual(result(await owner.backendClient.from('pockly_favorites').select('tool_id')), [knownFavorite]);
  assert.equal((await owner.backendClient.from('pockly_favorites').insert({ tool_id: 'unknown-tool' })).error?.code, '23514');

  const task = {
    id: 'local-task', title: 'Owner task', description: '', horizon: 'today', priority: 'medium',
    createdAt: 1000, updatedAt: 1000, checklist: [],
  };
  const snapshot = result(await owner.backendClient.rpc('pockly_save_productivity', {
    p_expected_revision: 0, p_mutation_id: randomUUID(), p_tasks: [task], p_habits: [], p_logs: [],
  }));
  assert.deepEqual(snapshot.tasks, [task]);
  assert.deepEqual(result(await other.backendClient.rpc('pockly_get_productivity')).tasks, []);

  result(await owner.backendClient.auth.requestPasswordReset({ email: owner.email, redirectTo: callbackURL }));
  const resetLink = await mailLink(mailpit, owner.email, '/auth/reset-password', backend);
  const resetToken = (await mailRedirect(resetLink, backend, callback)).searchParams.get('token');
  assert.ok(resetToken);
  const newPassword = `Reset-only-${randomUUID()}`;
  result(await anon.auth.resetPassword({ token: resetToken, newPassword }));
  assert.ok((await anon.auth.signIn.email({ email: owner.email, password: owner.password })).error);
  result(await owner.backendClient.auth.signIn.email({ email: owner.email, password: newPassword }));
  await confirmDeletion(owner);
  ownerDeleted = true;
  assert.ok((await anon.auth.signIn.email({ email: owner.email, password: newPassword })).error);
});
