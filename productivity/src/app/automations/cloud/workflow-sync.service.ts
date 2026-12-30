import { Injectable, inject, signal } from '@angular/core';
import {
  AutomationStore,
  type RemoteWorkflow,
  type RunMetadata,
  type SavedWorkflow,
} from '../automation-store';
import { validateWorkflow } from '../core';
import { AutomationCloudService, cloudErrorCode, type CloudAccess } from './automation-cloud.service';

const WORKFLOW_COLUMNS = 'id,name,input_kind,revision,updated_at,deleted_at,pockly_workflow_steps(position,tool,parameters)';

interface WorkflowRow {
  id: string;
  name: string;
  input_kind: string;
  revision: number;
  updated_at: string;
  deleted_at: string | null;
  pockly_workflow_steps: { position: number; tool: string; parameters: unknown }[];
}

interface SyncResult { conflicts: number }

function readWorkflow(row: WorkflowRow): RemoteWorkflow {
  const workflow = row.deleted_at
    ? validateWorkflow({ name: 'Deleted workflow', input: 'text', steps: [{ tool: 'text-trim', parameters: {} }] })
    : validateWorkflow({
        name: row.name,
        input: row.input_kind,
        steps: [...row.pockly_workflow_steps].sort((a, b) => a.position - b.position)
          .map(({ tool, parameters }) => ({ tool, parameters })),
      });
  return { id: row.id, workflow, updatedAt: row.updated_at, revision: row.revision, deleted: !!row.deleted_at };
}

@Injectable({ providedIn: 'root' })
export class WorkflowSyncService {
  private readonly cloud = inject(AutomationCloudService);
  private readonly store = inject(AutomationStore);
  private readonly active = signal(0);
  private readonly inFlight = new Map<AbortSignal, Promise<SyncResult>>();
  readonly syncing = () => this.active() > 0;

  async sync(): Promise<SyncResult> {
    const access = this.cloud.access();
    const previous = this.inFlight.get(access.signal);
    if (previous) return previous;
    this.active.update((count) => count + 1);
    const pending = this.syncAccount(access).finally(() => {
      this.inFlight.delete(access.signal);
      this.active.update((count) => count - 1);
    });
    this.inFlight.set(access.signal, pending);
    return pending;
  }

  private async syncAccount(access: CloudAccess): Promise<SyncResult> {
    const { scope, signal } = access;
    const changes = await this.store.readChanges(scope);
    let conflicts = 0;
    for (const row of changes) {
      signal.throwIfAborted();
      conflicts += await this.push(access, row);
    }
    const { data, error } = await access.client.from('pockly_workflows').select(WORKFLOW_COLUMNS);
    signal.throwIfAborted();
    if (error) throw error;
    const remote = (data as unknown as WorkflowRow[]).map(readWorkflow);
    await this.store.applyRemote(scope, remote);
    signal.throwIfAborted();
    await this.syncRuns(access, new Set(remote.map((item) => item.id)));
    return { conflicts };
  }

  private async push(access: CloudAccess, row: SavedWorkflow): Promise<number> {
    const { client, signal, scope } = access;
    const { data, error } = await client.rpc('pockly_save_workflow', {
      p_id: row.id,
      p_expected_revision: row.revision ?? 0,
      p_mutation_id: row.localVersion,
      p_name: row.workflow.name,
      p_input_kind: row.workflow.input,
      p_steps: row.deleted ? [] : row.workflow.steps,
      p_delete: row.deleted,
    });
    signal.throwIfAborted();
    if (!error) {
      const revision = (data as { revision: number }).revision;
      await this.store.confirmChange(scope, row.id, row.localVersion, revision);
      return 0;
    }
    if (cloudErrorCode(error) !== 'PT409') throw error;
    const latest = await client.from('pockly_workflows').select(WORKFLOW_COLUMNS).eq('id', row.id).maybeSingle();
    signal.throwIfAborted();
    if (latest.error) throw latest.error;
    if (!latest.data && row.deleted && row.revision === null) {
      await this.store.discardUnpublishedDeletion(scope, row.id, row.localVersion);
      return 0;
    }
    if (!latest.data) throw error;
    const replaced = await this.store.resolveConflict(scope, readWorkflow(latest.data as unknown as WorkflowRow), row.localVersion);
    return replaced ? 1 : 0;
  }

  private async syncRuns(access: CloudAccess, workflowIds: Set<string>): Promise<void> {
    const { scope, signal, client } = access;
    const [runs, remote] = await Promise.all([
      this.store.listRuns(scope),
      client.from('pockly_runs').select('id,workflow_id,status,item_count,succeeded_count,duration_ms,created_at')
        .order('created_at', { ascending: false }).limit(100),
    ]);
    signal.throwIfAborted();
    if (remote.error) throw remote.error;
    const localIds = new Set(runs.map(({ id }) => id));
    const remoteIds = new Set(remote.data.map(({ id }) => id));
    const pending = runs.filter(({ id }) => !remoteIds.has(id)).map((run) => ({
      id: run.id,
      workflow_id: run.workflowId && workflowIds.has(run.workflowId) ? run.workflowId : null,
      status: this.runStatus(run),
      item_count: run.files,
      succeeded_count: run.succeeded,
      duration_ms: Math.min(86_400_000, Math.max(0, Date.parse(run.finishedAt) - Date.parse(run.startedAt))),
      created_at: run.startedAt,
    }));
    if (pending.length) {
      const saved = await client.from('pockly_runs').upsert(pending, {
        onConflict: 'owner_id,id', ignoreDuplicates: true,
      });
      signal.throwIfAborted();
      if (saved.error) throw saved.error;
    }
    for (const row of remote.data) {
      signal.throwIfAborted();
      if (localIds.has(row.id)) continue;
      const remaining = row.item_count - row.succeeded_count;
      await this.store.saveRun(scope, {
        id: row.id,
        workflowId: row.workflow_id,
        startedAt: row.created_at,
        finishedAt: new Date(Date.parse(row.created_at) + row.duration_ms).toISOString(),
        files: row.item_count,
        succeeded: row.succeeded_count,
        failed: row.status === 'cancelled' ? 0 : remaining,
        cancelled: row.status === 'cancelled' ? remaining : 0,
      });
    }
  }

  private runStatus(run: RunMetadata): string {
    if (run.cancelled) return 'cancelled';
    if (run.succeeded === run.files) return 'completed';
    return run.succeeded ? 'partial' : 'failed';
  }
}
