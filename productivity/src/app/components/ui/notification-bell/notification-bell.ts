import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LanguageService } from '@pockly/shared';
import { NotificationService } from '../../../services/notification.service';

const copy = {
  en: {
    title: 'Notifications', settings: 'Settings', empty: 'You are up to date.',
    habit_reminder: 'Habits to complete today',
    task_reminder: 'Tasks planned for today',
    streak_alert: 'Habits with a streak at risk',
  },
  es: {
    title: 'Notificaciones', settings: 'Preferencias', empty: 'Estás al día.',
    habit_reminder: 'Hábitos pendientes de hoy',
    task_reminder: 'Tareas planificadas para hoy',
    streak_alert: 'Hábitos con una racha en riesgo',
  },
};

@Component({
  selector: 'app-notification-bell',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './notification-bell.html',
  styleUrl: './notification-bell.css',
})
export class NotificationBell {
  private notificationService = inject(NotificationService);

  private readonly language = inject(LanguageService);
  protected readonly labels = computed(() => copy[this.language.language()]);
  protected readonly settings = computed(() => this.language.language() === 'es'
    ? '/es/settings/notifications' : '/settings/notifications');

  count = this.notificationService.notificationCount;
  notifications = this.notificationService.inAppNotifications;
  isOpen = signal(false);

  toggle() {
    this.isOpen.update((v) => !v);
  }

  close() {
    this.isOpen.set(false);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event) {
    const target = event.target as HTMLElement;
    if (!target.closest('app-notification-bell')) this.close();
  }
}
