import { isPlatformBrowser } from '@angular/common';
import { DestroyRef, Injectable, PLATFORM_ID, afterNextRender, computed, effect, inject, signal } from '@angular/core';
import { AutomationCloudService, cloudErrorCode } from '../automations/cloud/automation-cloud.service';
import { ProductivityCloudService, type ProductivitySnapshot } from '../automations/cloud/productivity-cloud.service';
import {
  CURRENT_VERSION as BOARD_VERSION, STORAGE_KEY as BOARD_KEY, type BoardState, type Task,
} from '../components/pages/board/task.model';
import {
  CURRENT_VERSION as HABITS_VERSION, STORAGE_KEY as HABITS_KEY, type Habit, type HabitLog, type HabitsState,
} from '../components/pages/habits/habit.model';

type Snapshot = Pick<ProductivitySnapshot, 'tasks' | 'habits' | 'logs'>;
type SnapshotPatch = (data: Snapshot) => Partial<Snapshot>;
interface CachedSnapshot extends ProductivitySnapshot {
  scope: string;
  mutationId: string | null;
}

function empty(): Snapshot {
  return { tasks: [], habits: [], logs: [] };
}

function readBrowser<T>(key: string): Partial<T> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return value && typeof value === 'object' ? value as Partial<T> : {};
  } catch {
    return {};
  }
}

function readGuest(): Snapshot {
  const board = readBrowser<BoardState>(BOARD_KEY);
  const habits = readBrowser<HabitsState>(HABITS_KEY);
  return {
    tasks: Array.isArray(board.tasks) ? board.tasks : [],
    habits: Array.isArray(habits.habits) ? habits.habits : [],
    logs: Array.isArray(habits.logs) ? habits.logs : [],
  };
}

function mergeById<T>(current: T[], incoming: T[], id: (value: T) => string): T[] {
  const values = new Map(current.map((value) => [id(value), value]));
  for (const value of incoming) {
    const key = id(value);
    if (!values.has(key)) values.set(key, value);
  }
  return [...values.values()];
}

@Injectable({ providedIn: 'root' })
export class ProductivityStore {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly cloud = inject(AutomationCloudService);
  private readonly remote = inject(ProductivityCloudService);
  private readonly guest = signal(empty());
  private readonly account = signal<CachedSnapshot | null>(null);
  private readonly selected = signal<string | null>(null);
  private readonly conflict = signal<ProductivitySnapshot | null>(null);
  private database?: Promise<IDBDatabase>;
  private timer?: ReturnType<typeof setTimeout>;
  private pending?: Promise<void>;
  private epoch = 0;

  readonly available = computed(() => this.cloud.user() !== null);
  readonly enabled = computed(() => this.selected() !== null && this.selected() === this.cloud.scope());
  readonly hasConflict = computed(() => this.enabled() && this.conflict() !== null);
  readonly saving = signal(false);
  readonly error = signal<'network' | 'storage' | null>(null);
  readonly hasGuestData = computed(() => this.guest().tasks.length > 0 || this.guest().habits.length > 0);

  private readonly snapshot = computed(() => this.enabled() ? this.account() ?? empty() : this.guest());
  readonly tasks = computed(() => this.snapshot().tasks);
  readonly habits = computed(() => this.snapshot().habits);
  readonly logs = computed(() => this.snapshot().logs);

  constructor() {
    if (!this.browser) return;
    afterNextRender(() => {
      this.guest.set(readGuest());
      void this.cloud.restore();
    });
    effect(() => {
      const selected = this.selected();
      if (selected !== null && selected !== this.cloud.scope()) this.useGuest();
    });

    const onOnline = () => { if (this.enabled()) void this.sync(); };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === BOARD_KEY || event.key === HABITS_KEY) {
        this.guest.set(readGuest());
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('storage', onStorage);
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('storage', onStorage);
    });
  }

  async enable(): Promise<void> {
    if (!this.browser || !this.available() || this.enabled() || this.saving()) return;
    const { scope, signal } = this.cloud.access();
    const epoch = ++this.epoch;
    this.saving.set(true);
    this.error.set(null);
    try {
      const cached = await this.cache('readonly', (store) => store.get(scope)) as CachedSnapshot | undefined;
      if (signal.aborted || this.epoch !== epoch) return;
      this.account.set(cached ?? { ...empty(), scope, mutationId: null, revision: 0 });
      this.selected.set(scope);
    } catch {
      if (this.epoch === epoch) this.error.set('storage');
    } finally {
      if (this.epoch === epoch) this.saving.set(false);
    }
    if (this.epoch === epoch && this.enabled()) await this.sync();
  }

  useGuest(): void {
    ++this.epoch;
    clearTimeout(this.timer);
    this.pending = undefined;
    this.selected.set(null);
    this.account.set(null);
    this.conflict.set(null);
    this.saving.set(false);
    this.error.set(null);
  }

  updateTasks(change: (items: Task[]) => Task[]): void {
    this.update(({ tasks }) => ({ tasks: change(tasks) }));
  }

  updateHabits(change: (items: Habit[]) => Habit[]): void {
    this.update(({ habits }) => ({ habits: change(habits) }));
  }

  updateLogs(change: (items: HabitLog[]) => HabitLog[]): void {
    this.update(({ logs }) => ({ logs: change(logs) }));
  }

  copyGuestData(): void {
    if (!this.enabled() || this.hasConflict()) return;
    const guest = this.guest();
    this.update(({ tasks, habits, logs }) => ({
      tasks: mergeById(tasks, guest.tasks, (task) => task.id),
      habits: mergeById(habits, guest.habits, (habit) => habit.id),
      logs: mergeById(logs, guest.logs, (log) => `${log.habitId}/${log.date}`),
    }));
  }

  resolveConflict(choice: 'cloud' | 'device'): void {
    const current = this.account();
    const conflicting = this.conflict();
    if (!this.enabled() || !current || !conflicting) return;
    this.conflict.set(null);
    const data = choice === 'cloud'
      ? { ...conflicting, scope: current.scope, mutationId: null }
      : { ...current, revision: conflicting.revision, mutationId: crypto.randomUUID() };
    this.account.set(data);
    this.persist(data);
    if (data.mutationId) this.schedule();
  }

  sync(): Promise<void> {
    if (!this.enabled() || this.hasConflict()) return Promise.resolve();
    if (this.pending) return this.pending;
    clearTimeout(this.timer);
    const epoch = this.epoch;
    const pending = this.synchronize(epoch).finally(() => {
      if (this.pending === pending) this.pending = undefined;
      if (this.epoch === epoch) this.saving.set(false);
    });
    this.pending = pending;
    return pending;
  }

  async clearScope(scope: string): Promise<void> {
    if (this.selected() === scope) this.useGuest();
    await this.cache('readwrite', (store) => store.delete(scope));
  }

  private update(change: SnapshotPatch): void {
    this.error.set(null);
    if (!this.enabled()) {
      const patch = change(this.guest());
      const data = { ...this.guest(), ...patch };
      this.guest.set(data);
      if (!this.browser) return;
      try {
        if (patch.tasks) localStorage.setItem(BOARD_KEY, JSON.stringify({ version: BOARD_VERSION, tasks: data.tasks }));
        if (patch.habits || patch.logs) {
          localStorage.setItem(HABITS_KEY, JSON.stringify({
            version: HABITS_VERSION, habits: data.habits, logs: data.logs,
          }));
        }
      } catch {
        this.error.set('storage');
      }
      return;
    }

    const current = this.account();
    if (!current) return;
    const data = { ...current, ...change(current), mutationId: crypto.randomUUID() };
    this.account.set(data);
    this.persist(data);
    this.schedule();
  }

  private schedule(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.sync(); }, 600);
  }

  private async synchronize(epoch: number): Promise<void> {
    const original = this.account();
    if (!original) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      const response = original.mutationId
        ? await this.remote.save(original, original.mutationId)
        : await this.remote.read();
      if (epoch !== this.epoch || !this.enabled()) return;
      const current = this.account();
      if (!current || current.scope !== original.scope) return;
      if (current.mutationId !== original.mutationId && !original.mutationId &&
          response.revision > original.revision) {
        this.conflict.set(response);
        return;
      }
      const acknowledged = current.mutationId === original.mutationId
        ? { ...response, scope: original.scope, mutationId: null }
        : { ...current, revision: response.revision };
      this.account.set(acknowledged);
      this.persist(acknowledged);
      if (acknowledged.mutationId) this.schedule();
    } catch (error) {
      if (epoch !== this.epoch || !this.enabled()) return;
      if (cloudErrorCode(error) === 'PT409') {
        try {
          const remote = await this.remote.read();
          if (epoch === this.epoch && this.enabled()) this.conflict.set(remote);
        } catch {
          if (epoch === this.epoch) this.error.set('network');
        }
      } else {
        this.error.set('network');
      }
    }
  }

  private persist(snapshot: CachedSnapshot): void {
    void this.cache('readwrite', (store) => store.put(snapshot)).catch(() => {
      if (this.selected() === snapshot.scope) this.error.set('storage');
    });
  }

  private async cache(mode: IDBTransactionMode, perform: (store: IDBObjectStore) => IDBRequest) {
    this.database ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('pockly-productivity', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('snapshots', { keyPath: 'scope' });
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          this.database = undefined;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Productivity storage is blocked'));
    }).catch((error) => {
      this.database = undefined;
      throw error;
    });
    const db = await this.database;
    return new Promise<unknown>((resolve, reject) => {
      const transaction = db.transaction('snapshots', mode);
      const request = perform(transaction.objectStore('snapshots'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? new Error('Storage transaction aborted'));
    });
  }
}
