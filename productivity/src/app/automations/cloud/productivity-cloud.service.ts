import { Injectable, inject } from '@angular/core';
import type { Task } from '../../components/pages/board/task.model';
import type { Habit, HabitLog } from '../../components/pages/habits/habit.model';
import { AutomationCloudService } from './automation-cloud.service';

export interface ProductivitySnapshot {
  revision: number;
  tasks: Task[];
  habits: Habit[];
  logs: HabitLog[];
}

@Injectable({ providedIn: 'root' })
export class ProductivityCloudService {
  private readonly cloud = inject(AutomationCloudService);

  async read(): Promise<ProductivitySnapshot> {
    const { client, signal } = this.cloud.access();
    const { data, error } = await client.rpc('pockly_get_productivity');
    signal.throwIfAborted();
    if (error) throw error;
    return this.parse(data);
  }

  async save(snapshot: ProductivitySnapshot, mutationId: string = crypto.randomUUID()): Promise<ProductivitySnapshot> {
    const { client, signal } = this.cloud.access();
    const { data, error } = await client.rpc('pockly_save_productivity', {
      p_expected_revision: snapshot.revision,
      p_mutation_id: mutationId,
      p_tasks: snapshot.tasks,
      p_habits: snapshot.habits,
      p_logs: snapshot.logs,
    });
    signal.throwIfAborted();
    if (error) throw error;
    return this.parse(data);
  }

  private parse(data: unknown): ProductivitySnapshot {
    const snapshot = data as ProductivitySnapshot | null;
    if (!snapshot || !Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0 ||
      !Array.isArray(snapshot.tasks) || !Array.isArray(snapshot.habits) || !Array.isArray(snapshot.logs)) {
      throw new Error('Invalid productivity snapshot');
    }
    return { revision: snapshot.revision, tasks: snapshot.tasks, habits: snapshot.habits, logs: snapshot.logs };
  }
}
