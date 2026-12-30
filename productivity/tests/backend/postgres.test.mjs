import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migrations = new URL('../../../migrations/', import.meta.url);
let database;

before(async () => {
  database = await PGlite.create();
  await database.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth."user" (id text primary key);
    create function auth.uid() returns text language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '');
    $$;
    grant usage on schema auth to anon, authenticated;
    insert into auth."user" (id) values ('owner-a'), ('owner-b'), ('owner-to-delete');
  `);
  for (const name of (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort()) {
    const sql = await readFile(new URL(name, migrations), 'utf8');
    await database.transaction((tx) => tx.exec(sql));
  }
});

after(async () => database?.close());

function asUser(user, operation) {
  return database.transaction(async (tx) => {
    await tx.exec(user ? 'set local role authenticated' : 'set local role anon');
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [user ?? '']);
    return operation(tx);
  });
}

async function saveWorkflow(tx, id, revision, mutation = randomUUID(), options = {}) {
  const { name = 'Clean text', steps = [{ tool: 'text.trim', parameters: {} }], deleted = false } = options;
  const result = await tx.query(
    'select public.pockly_save_workflow($1, $2, $3, $4, $5, $6::jsonb, null, $7) as receipt',
    [id, revision, mutation, name, 'text', JSON.stringify(steps), deleted],
  );
  return result.rows[0].receipt;
}

async function saveProductivity(tx, revision, mutation, tasks, habits, logs) {
  const { rows } = await tx.query(
    'select public.pockly_save_productivity($1, $2, $3::jsonb, $4::jsonb, $5::jsonb) as snapshot',
    [revision, mutation, JSON.stringify(tasks), JSON.stringify(habits), JSON.stringify(logs)],
  );
  return rows[0].snapshot;
}

const denied = { code: '42501' };

test('signed-out users cannot select private tables or execute the write RPC', async () => {
  await assert.rejects(asUser(null, (tx) => tx.query('select * from public.pockly_workflows')), denied);
  await assert.rejects(asUser(null, (tx) => saveWorkflow(tx, randomUUID(), 0)), denied);
  await assert.rejects(asUser(null, (tx) => tx.query('select public.pockly_get_productivity()')), denied);
});

test('profile, preference, and favorite policies enforce the request identity', async () => {
  await asUser('owner-a', (tx) => tx.exec(`
    insert into public.pockly_profiles (display_name) values ('Account A');
    insert into public.pockly_preferences (language) values ('es');
    insert into public.pockly_favorites (tool_id) values ('automations');
  `));
  await asUser('owner-b', async (tx) => {
    assert.deepEqual((await tx.query('select * from public.pockly_profiles')).rows, []);
    assert.deepEqual((await tx.query('select * from public.pockly_preferences')).rows, []);
    assert.deepEqual((await tx.query('select * from public.pockly_favorites')).rows, []);
    assert.deepEqual((await tx.query("update public.pockly_profiles set display_name = 'Overwrite' returning owner_id")).rows, []);
  });
  await assert.rejects(asUser('owner-b', (tx) => tx.query(
    "insert into public.pockly_preferences (owner_id, language) values ('owner-a', 'en')",
  )), denied);
});

test('workflow RPC is atomic, retryable, and isolates matching IDs across accounts', async () => {
  const id = randomUUID();
  const mutation = randomUUID();
  const receipt = await asUser('owner-a', (tx) => saveWorkflow(tx, id, 0, mutation));
  assert.equal(receipt.revision, 1);
  assert.deepEqual(await asUser('owner-a', (tx) => saveWorkflow(tx, id, 0, mutation)), receipt);
  await assert.rejects(asUser('owner-a', (tx) => saveWorkflow(tx, id, 0)), { code: 'PT409' });
  await assert.rejects(asUser('owner-a', (tx) => saveWorkflow(tx, id, 1, randomUUID(), {
    steps: [{ tool: 'text.trim', parameters: { payload: ['private file'] } }],
  })), { code: '22023' });
  await assert.rejects(asUser('owner-a', (tx) => tx.query('delete from public.pockly_workflow_steps')), denied);

  const independent = await asUser('owner-b', async (tx) => {
    assert.deepEqual((await tx.query('select * from public.pockly_workflows')).rows, []);
    assert.deepEqual((await tx.query('select * from public.pockly_workflow_steps')).rows, []);
    return saveWorkflow(tx, id, 0, randomUUID(), { name: 'Account B workflow' });
  });
  assert.equal(independent.revision, 1);
  const deletion = await asUser('owner-a', (tx) => saveWorkflow(tx, id, 1, randomUUID(), { deleted: true }));
  assert.ok(deletion.deleted_at);
  assert.equal(deletion.revision, 2);
  await assert.rejects(asUser('owner-a', (tx) => saveWorkflow(tx, id, 2)), { code: 'PT409' });
  await asUser('owner-b', async (tx) => {
    assert.deepEqual((await tx.query('select name, deleted_at from public.pockly_workflows')).rows,
      [{ name: 'Account B workflow', deleted_at: null }]);
    assert.equal((await tx.query('select tool from public.pockly_workflow_steps')).rows.length, 1);
  });
});

test('productivity collection uses owner-scoped compare-and-set and rolls back invalid links', async () => {
  const tasks = [{ id: 'local-task', title: 'Review', description: '', horizon: 'today', priority: 'high',
    createdAt: 100, updatedAt: 100, checklist: [{ id: 'item', text: 'Check locally', checked: false }] }];
  const habits = [{ id: 'local-habit', name: 'Walk', color: '#4d4f46', createdAt: 100, archived: false, sortOrder: 0 }];
  const logs = [{ habitId: 'local-habit', date: '2026-12-29' }];
  const mutation = randomUUID();
  const saved = await asUser('owner-a', (tx) => saveProductivity(tx, 0, mutation, tasks, habits, logs));
  assert.equal(saved.revision, 1);
  assert.deepEqual(saved.tasks, tasks);
  assert.deepEqual(saved.habits, habits);
  assert.deepEqual(saved.logs, logs);
  assert.deepEqual(await asUser('owner-a', (tx) => saveProductivity(tx, 0, mutation, tasks, habits, logs)), saved);
  await assert.rejects(asUser('owner-a', (tx) => saveProductivity(tx, 0, randomUUID(), [], [], [])), { code: 'PT409' });
  await assert.rejects(asUser('owner-b', (tx) => saveProductivity(tx, 0, randomUUID(), [], [], logs)), { code: '23503' });
  await asUser('owner-b', async (tx) => {
    const result = await tx.query('select public.pockly_get_productivity() as snapshot');
    assert.deepEqual(result.rows[0].snapshot, { revision: 0, updated_at: null, tasks: [], habits: [], logs: [] });
    assert.deepEqual((await tx.query('select * from public.pockly_task_checklist_items')).rows, []);
  });
});

test('history rejects foreign workflows, limits retained rows, and account deletion cascades', async () => {
  const workflowId = randomUUID();
  await asUser('owner-to-delete', (tx) => saveWorkflow(tx, workflowId, 0));
  await assert.rejects(asUser('owner-b', (tx) => tx.query(`
    insert into public.pockly_runs (id, workflow_id, status, item_count, succeeded_count, duration_ms)
      values ($1, $2, 'completed', 1, 1, 10)
  `, [randomUUID(), workflowId])), { code: '23503' });

  await asUser('owner-to-delete', async (tx) => {
    await tx.query(`
      insert into public.pockly_runs (id, workflow_id, status, item_count, succeeded_count, duration_ms)
        select gen_random_uuid(), $1, 'completed', 1, 1, 10 from generate_series(1, 105)
    `, [workflowId]);
    assert.equal((await tx.query('select id from public.pockly_runs')).rows.length, 100);
    await tx.exec(`
      insert into public.pockly_profiles (display_name) values ('Disposable');
      insert into public.pockly_preferences (language) values ('en');
      insert into public.pockly_favorites (tool_id) values ('automations');
    `);
    await saveProductivity(tx, 0, randomUUID(), [], [], []);
  });

  await database.query('delete from auth."user" where id = $1', ['owner-to-delete']);
  const tables = ['profiles', 'preferences', 'favorites', 'workflows', 'workflow_steps', 'runs', 'productivity_versions'];
  for (const table of tables) {
    assert.deepEqual((await database.query(`select * from public.pockly_${table} where owner_id = $1`, ['owner-to-delete'])).rows, []);
  }
  assert.equal((await database.query('select owner_id from public.pockly_profiles')).rows.length, 1);
});

test('account metadata accepts registered favorites and finite run timestamps', async () => {
  await assert.rejects(asUser('owner-b', (tx) => tx.query(
    "insert into public.pockly_favorites (tool_id) values ('unknown-tool')",
  )), { code: '23514' });
  await assert.rejects(asUser('owner-b', (tx) => tx.query(`
    insert into public.pockly_runs (id, status, item_count, succeeded_count, duration_ms, created_at)
      values ($1, 'completed', 1, 1, 10, 'infinity')
  `, [randomUUID()])), { code: '23514' });
});
