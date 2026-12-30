import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LanguageService } from '@pockly/shared';
import type { NotificationPreferences } from '../../../models/notification.model';
import { NotificationService } from '../../../services/notification.service';

const copy = {
  en: {
    back: '← Home',
    title: 'Notifications',
    description: 'Show reminders in Flow while you use it. These preferences stay on this device.',
    save: 'Save preferences',
    saved: 'Preferences saved.',
    error: 'This browser could not save your preferences.',
    habitReminderOn: 'Habits to complete today',
    taskReminderOn: 'Tasks planned for today',
    streakAlertOn: 'Habits with a streak at risk',
  },
  es: {
    back: '← Inicio',
    title: 'Notificaciones',
    description: 'Muestra recordatorios mientras usas Flow. Estas preferencias se guardan en este dispositivo.',
    save: 'Guardar preferencias',
    saved: 'Preferencias guardadas.',
    error: 'El navegador no pudo guardar tus preferencias.',
    habitReminderOn: 'Hábitos pendientes de hoy',
    taskReminderOn: 'Tareas planificadas para hoy',
    streakAlertOn: 'Hábitos con una racha en riesgo',
  },
};

@Component({
  selector: 'app-notification-settings',
  imports: [RouterLink],
  templateUrl: './notification-settings.html',
  styleUrl: './notification-settings.css',
})
export class NotificationSettings {
  private readonly notifications = inject(NotificationService);
  private readonly language = inject(LanguageService);
  protected readonly labels = computed(() => copy[this.language.language()]);
  protected readonly home = computed(() => this.language.language() === 'es' ? '/es' : '/');
  protected readonly prefs = signal({ ...this.notifications.preferences() });
  protected readonly saved = signal<boolean | null>(null);
  protected readonly keys: (keyof NotificationPreferences)[] = [
    'habitReminderOn', 'taskReminderOn', 'streakAlertOn',
  ];

  protected toggle(key: keyof NotificationPreferences): void {
    this.prefs.update((prefs) => ({ ...prefs, [key]: !prefs[key] }));
    this.saved.set(null);
  }

  protected save(): void {
    this.saved.set(this.notifications.savePreferences(this.prefs()));
  }
}
