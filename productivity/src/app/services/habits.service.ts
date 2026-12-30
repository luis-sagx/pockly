import { Injectable, computed, inject } from '@angular/core';
import { type Habit } from '../components/pages/habits/habit.model';
import { getLocalDateKey } from '../components/pages/habits/habit.utils';
import { generateId } from '../components/pages/board/task.model';
import { ProductivityStore } from './productivity.store';

@Injectable({ providedIn: 'root' })
export class HabitsService {
  private readonly store = inject(ProductivityStore);

  readonly habits = this.store.habits;
  readonly logs = this.store.logs;
  readonly activeHabits = computed(() =>
    this.habits()
      .filter((habit) => !habit.archived)
      .sort((a, b) => a.sortOrder - b.sortOrder),
  );

  add(name: string, color = '#4d4f46'): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    const habit: Habit = {
      id: generateId(),
      name: trimmed.slice(0, 80),
      color,
      createdAt: Date.now(),
      archived: false,
      sortOrder: this.habits().length,
    };
    this.store.updateHabits((habits) => [...habits, habit]);
  }

  toggle(habitId: string, date = getLocalDateKey()): void {
    const matches = (log: { habitId: string; date: string }) =>
      log.habitId === habitId && log.date === date;
    this.store.updateLogs((logs) =>
      logs.some(matches) ? logs.filter((log) => !matches(log)) : [...logs, { habitId, date }],
    );
  }

  archive(habitId: string): void {
    this.store.updateHabits((habits) =>
      habits.map((habit) => (habit.id === habitId ? { ...habit, archived: true } : habit)),
    );
  }
}
