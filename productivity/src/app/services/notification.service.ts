import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { HabitsService } from './habits.service';
import { getLocalDateKey } from '../components/pages/habits/habit.utils';
import { DEFAULT_PREFERENCES, type InAppNotification, type NotificationPreferences } from '../models/notification.model';
import { ProductivityStore } from './productivity.store';

const STORAGE_KEY = 'pockly-notification-preferences';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly habits = inject(HabitsService);
  private readonly productivity = inject(ProductivityStore);
  private readonly currentPreferences = signal(this.load());

  readonly preferences = this.currentPreferences.asReadonly();
  readonly inAppNotifications = computed<InAppNotification[]>(() => {
    const prefs = this.preferences();
    const habits = this.habits.activeHabits();
    const logs = this.habits.logs();
    const date = new Date();
    const doneToday = this.completed(getLocalDateKey(date), logs);
    const pending = habits.filter((habit) => !doneToday.has(habit.id));
    const notifications: InAppNotification[] = [];

    if (prefs.habitReminderOn && pending.length) {
      notifications.push({ id: 'habit_reminder', count: pending.length });
    }

    if (prefs.taskReminderOn) {
      const today = this.productivity.tasks().filter((task) => task.horizon === 'today');
      if (today.length) notifications.push({ id: 'task_reminder', count: today.length });
    }

    if (prefs.streakAlertOn) {
      date.setDate(date.getDate() - 1);
      const doneYesterday = this.completed(getLocalDateKey(date), logs);
      const atRisk = pending.filter((habit) => doneYesterday.has(habit.id));
      if (atRisk.length) notifications.push({ id: 'streak_alert', count: atRisk.length });
    }

    return notifications;
  });

  readonly notificationCount = computed(() => this.inAppNotifications().length);

  savePreferences(preferences: NotificationPreferences): boolean {
    this.currentPreferences.set(preferences);
    if (!this.browser) return false;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
      return true;
    } catch {
      return false;
    }
  }

  private load(): NotificationPreferences {
    if (this.browser) {
      try {
        const data = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<NotificationPreferences> | null;
        if (data) {
          return {
            habitReminderOn: typeof data.habitReminderOn === 'boolean' ? data.habitReminderOn : DEFAULT_PREFERENCES.habitReminderOn,
            taskReminderOn: typeof data.taskReminderOn === 'boolean' ? data.taskReminderOn : DEFAULT_PREFERENCES.taskReminderOn,
            streakAlertOn: typeof data.streakAlertOn === 'boolean' ? data.streakAlertOn : DEFAULT_PREFERENCES.streakAlertOn,
          };
        }
      } catch {
        // The preferences remain usable if storage is blocked.
      }
    }
    return DEFAULT_PREFERENCES;
  }

  private completed(date: string, logs: ReturnType<HabitsService['logs']>): Set<string> {
    return new Set(logs.filter((log) => log.date === date).map((log) => log.habitId));
  }
}
