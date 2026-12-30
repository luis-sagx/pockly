import { Injectable } from '@angular/core';
import { validateWorkflow, type Workflow } from './core';

const DATABASE_NAME = 'pockly-automations';
const HISTORY_LIMIT = 30;
export const GUEST_SCOPE = 'guest';

export interface RemoteWorkflow {
  id: string;
  workflow: Workflow;
  updatedAt: string;
  revision: number;
  deleted: boolean;
}

export interface SavedWorkflow extends Omit<RemoteWorkflow, 'revision'> {
  scope: string;
  revision: number | null;
  localVersion: string;
  dirty: boolean;
}

export interface RunMetadata {
  id: string;
  workflowId: string | null;
  startedAt: string;
  finishedAt: string;
  files: number;
  succeeded: number;
  failed: number;
  cancelled: number;
}

function resultOf<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

@Injectable({ providedIn: 'root' })
export class AutomationStore {
  private connection?: Promise<IDBDatabase>;

  async listWorkflows(scope: string): Promise<SavedWorkflow[]> {
    const rows = await this.byScope<SavedWorkflow>('workflows', scope);
    return rows.filter((row) => !row.deleted).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async saveWorkflow(scope: string, input: Workflow, id: string = crypto.randomUUID()): Promise<SavedWorkflow> {
    const workflow = validateWorkflow(input);
    return this.transaction('workflows', 'readwrite', async (store) => {
      const previous: SavedWorkflow | undefined = await resultOf(store.get([scope, id]));
      const row: SavedWorkflow = {
        id,
        scope,
        workflow,
        updatedAt: new Date().toISOString(),
        revision: previous?.revision ?? null,
        localVersion: crypto.randomUUID(),
        dirty: scope !== GUEST_SCOPE,
        deleted: false,
      };
      await resultOf(store.put(row));
      return row;
    });
  }

  async removeWorkflow(scope: string, id: string): Promise<void> {
    await this.transaction('workflows', 'readwrite', async (store) => {
      const row: SavedWorkflow | undefined = await resultOf(store.get([scope, id]));
      if (!row || row.deleted) return;
      if (scope === GUEST_SCOPE) {
        await resultOf(store.delete([scope, id]));
        return;
      }
      await resultOf(store.put({
        ...row,
        updatedAt: new Date().toISOString(),
        localVersion: crypto.randomUUID(),
        dirty: true,
        deleted: true,
      } satisfies SavedWorkflow));
    });
  }

  async importGuest(scope: string): Promise<number> {
    if (scope === GUEST_SCOPE) return 0;
    return this.transaction('workflows', 'readwrite', async (store) => {
      const guestRows: SavedWorkflow[] = await resultOf(store.index('scope').getAll(GUEST_SCOPE));
      let copied = 0;
      for (const guest of guestRows) {
        if (guest.deleted || await resultOf(store.getKey([scope, guest.id]))) continue;
        await resultOf(store.add({
          ...guest,
          scope,
          workflow: validateWorkflow(guest.workflow),
          localVersion: crypto.randomUUID(),
          revision: null,
          dirty: true,
        } satisfies SavedWorkflow));
        copied++;
      }
      return copied;
    });
  }

  async discardUnpublishedDeletion(scope: string, id: string, version: string): Promise<void> {
    await this.transaction('workflows', 'readwrite', async (store) => {
      const row: SavedWorkflow | undefined = await resultOf(store.get([scope, id]));
      if (row?.dirty && row.deleted && row.revision === null && row.localVersion === version) {
        await resultOf(store.delete([scope, id]));
      }
    });
  }

  async readChanges(scope: string): Promise<SavedWorkflow[]> {
    return (await this.byScope<SavedWorkflow>('workflows', scope)).filter((row) => row.dirty);
  }

  async confirmChange(scope: string, id: string, localVersion: string, revision: number): Promise<boolean> {
    return this.transaction('workflows', 'readwrite', async (store) => {
      const row: SavedWorkflow | undefined = await resultOf(store.get([scope, id]));
      if (!row?.dirty || revision <= (row.revision ?? 0)) return false;
      const matched = row.localVersion === localVersion;
      // An acknowledgement can arrive after a newer local edit. Advance its base
      // revision while leaving that edit queued for the next push.
      await resultOf(store.put({ ...row, revision, dirty: !matched } satisfies SavedWorkflow));
      return matched;
    });
  }

  async applyRemote(scope: string, rows: readonly RemoteWorkflow[]): Promise<number> {
    return this.transaction('workflows', 'readwrite', async (store) => {
      let applied = 0;
      for (const remote of rows) {
        const row: SavedWorkflow | undefined = await resultOf(store.get([scope, remote.id]));
        if (row?.dirty || remote.revision <= (row?.revision ?? 0)) continue;
        await resultOf(store.put(this.fromRemote(scope, remote)));
        applied++;
      }
      return applied;
    });
  }

  async resolveConflict(scope: string, remote: RemoteWorkflow, localVersion: string): Promise<boolean> {
    return this.transaction('workflows', 'readwrite', async (store) => {
      const local: SavedWorkflow | undefined = await resultOf(store.get([scope, remote.id]));
      if (!local?.dirty || local.localVersion !== localVersion || remote.revision < (local.revision ?? 0)) {
        return false;
      }
      await resultOf(store.put(this.fromRemote(scope, remote)));
      if (!local.deleted) {
        // The superseded edit's UUID also makes its conflict copy idempotent.
        await resultOf(store.add({
          ...local,
          id: localVersion,
          revision: null,
          localVersion: crypto.randomUUID(),
        } satisfies SavedWorkflow));
      }
      return true;
    });
  }

  async listRuns(scope: string): Promise<RunMetadata[]> {
    return (await this.byScope<RunMetadata>('runs', scope)).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  async saveRun(scope: string, run: RunMetadata): Promise<void> {
    // Only the explicit, content-free fields cross the persistence boundary.
    const { id, workflowId, startedAt, finishedAt, files, succeeded, failed, cancelled } = run;
    await this.transaction('runs', 'readwrite', async (store) => {
      await resultOf(store.put({ scope, id, workflowId, startedAt, finishedAt, files, succeeded, failed, cancelled }));
      const rows: RunMetadata[] = await resultOf(store.index('scope').getAll(scope));
      rows.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
      await Promise.all(rows.slice(HISTORY_LIMIT).map((entry) => resultOf(store.delete([scope, entry.id]))));
    });
  }

  async clearScope(scope: string): Promise<void> {
    const db = await this.open();
    const transaction = db.transaction(['workflows', 'runs'], 'readwrite');
    const complete = this.completion(transaction);
    try {
      for (const name of ['workflows', 'runs']) {
        const store = transaction.objectStore(name);
        const keys = await resultOf(store.index('scope').getAllKeys(scope));
        await Promise.all(keys.map((key) => resultOf(store.delete(key))));
      }
    } catch (error) {
      transaction.abort();
      await complete.catch(() => undefined);
      throw error;
    }
    await complete;
  }

  private fromRemote(scope: string, remote: RemoteWorkflow): SavedWorkflow {
    return { ...remote, workflow: validateWorkflow(remote.workflow), scope, dirty: false, localVersion: crypto.randomUUID() };
  }

  private byScope<T>(name: 'workflows' | 'runs', scope: string): Promise<T[]> {
    return this.transaction(name, 'readonly', (store) => resultOf<T[]>(store.index('scope').getAll(scope)));
  }

  private async transaction<T>(
    name: 'workflows' | 'runs', mode: IDBTransactionMode, action: (store: IDBObjectStore) => Promise<T>,
  ): Promise<T> {
    const db = await this.open();
    const transaction = db.transaction(name, mode);
    const complete = this.completion(transaction);
    try {
      const value = await action(transaction.objectStore(name));
      await complete;
      return value;
    } catch (error) {
      try {
        transaction.abort();
      } catch {
        // IndexedDB may already have aborted the transaction.
      }
      await complete.catch(() => undefined);
      throw error;
    }
  }

  private completion(transaction: IDBTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction cancelled'));
    });
  }

  private open(): Promise<IDBDatabase> {
    if (!this.connection) {
      this.connection = new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(DATABASE_NAME, 1);
        request.onupgradeneeded = () => {
          for (const name of ['workflows', 'runs']) {
            const store = request.result.createObjectStore(name, { keyPath: ['scope', 'id'] });
            store.createIndex('scope', 'scope');
          }
        };
        request.onblocked = () => reject(new Error('Open Flow in one tab to upgrade local storage'));
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => {
            db.close();
            this.connection = undefined;
          };
          resolve(db);
        };
      }).catch((error) => {
        this.connection = undefined;
        throw error;
      });
    }
    return this.connection;
  }
}
