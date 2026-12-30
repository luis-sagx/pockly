import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AutomationStore, type SavedWorkflow } from '../automation-store';
import { AutomationCloudService } from './automation-cloud.service';
import { WorkflowSyncService } from './workflow-sync.service';

describe('workflow device synchronization', () => {
  const scope = 'account:https://backend.example:owner';
  const local: SavedWorkflow = {
    id: 'local-flow',
    scope,
    workflow: { name: 'My workflow', input: 'text', steps: [{ tool: 'text-trim', parameters: {} }] },
    updatedAt: '2026-12-30T00:00:00.000Z',
    localVersion: 'local-mutation',
    revision: 3,
    dirty: true,
    deleted: false,
  };

  let controller: AbortController;
  let api: { rpc: ReturnType<typeof vi.fn>; from: ReturnType<typeof vi.fn> };
  let storage: {
    readChanges: ReturnType<typeof vi.fn>;
    confirmChange: ReturnType<typeof vi.fn>;
    resolveConflict: ReturnType<typeof vi.fn>;
    listRuns: ReturnType<typeof vi.fn>;
    applyRemote: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    controller = new AbortController();
    api = { rpc: vi.fn(), from: vi.fn() };
    storage = {
      readChanges: vi.fn().mockResolvedValue([local]),
      confirmChange: vi.fn().mockResolvedValue(true),
      resolveConflict: vi.fn().mockResolvedValue(true),
      listRuns: vi.fn().mockResolvedValue([]),
      applyRemote: vi.fn().mockResolvedValue(0),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AutomationStore, useValue: storage },
        { provide: AutomationCloudService, useValue: { access: () => ({
          client: api, signal: controller.signal, scope,
        }) } },
      ],
    });
  });

  it('synchronizes only the captured account and reuses each mutation ID for retries', async () => {
    api.rpc.mockResolvedValue({ data: { revision: 4 }, error: null });
    api.from.mockImplementation((name: string) => ({
      select: () => name === 'pockly_runs'
        ? { order: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }) }
        : Promise.resolve({ data: [], error: null }),
    }));

    const service = TestBed.inject(WorkflowSyncService);
    const first = service.sync();
    const second = service.sync();
    await expect(first).resolves.toEqual({ conflicts: 0 });
    await expect(second).resolves.toEqual({ conflicts: 0 });

    expect(storage.readChanges).toHaveBeenCalledExactlyOnceWith(scope);
    expect(api.rpc).toHaveBeenCalledExactlyOnceWith('pockly_save_workflow', expect.objectContaining({
      p_id: local.id, p_expected_revision: 3, p_mutation_id: local.localVersion,
    }));
    expect(storage.confirmChange).toHaveBeenCalledExactlyOnceWith(scope, local.id, local.localVersion, 4);
  });

  it('hands a conflicting remote workflow to the store for a revision-checked copy', async () => {
    api.rpc.mockResolvedValue({ data: null, error: { code: 'PT409' } });
    const remote = {
      id: local.id,
      name: 'Other device',
      input_kind: 'text',
      revision: 4,
      updated_at: local.updatedAt,
      deleted_at: null,
      pockly_workflow_steps: [{ position: 0, tool: 'text-trim', parameters: {} }],
    };
    api.from.mockImplementation((name: string) => ({
      select: () => name === 'pockly_runs'
        ? { order: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }) }
        : Object.assign(Promise.resolve({ data: [remote], error: null }), {
            eq: () => ({ maybeSingle: () => Promise.resolve({ data: remote, error: null }) }),
          }),
    }));

    await expect(TestBed.inject(WorkflowSyncService).sync()).resolves.toEqual({ conflicts: 1 });
    expect(storage.resolveConflict).toHaveBeenCalledExactlyOnceWith(scope, expect.objectContaining({
      id: local.id, revision: 4, workflow: expect.objectContaining({ name: 'Other device' }),
    }), local.localVersion);
  });

  it('ignores an in-flight reply after sign-out', async () => {
    api.rpc.mockImplementation(async () => {
      controller.abort();
      return { data: { revision: 4 }, error: null };
    });

    await expect(TestBed.inject(WorkflowSyncService).sync()).rejects.toMatchObject({ name: 'AbortError' });
    expect(storage.confirmChange).not.toHaveBeenCalled();
    expect(api.from).not.toHaveBeenCalled();
  });
});
