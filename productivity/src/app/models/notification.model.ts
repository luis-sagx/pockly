export interface NotificationPreferences {
  habitReminderOn: boolean;
  taskReminderOn: boolean;
  streakAlertOn: boolean;
}

export const DEFAULT_PREFERENCES: NotificationPreferences = {
  habitReminderOn: true,
  taskReminderOn: true,
  streakAlertOn: true,
};

export interface InAppNotification {
  id: 'habit_reminder' | 'task_reminder' | 'streak_alert';
  count: number;
}
