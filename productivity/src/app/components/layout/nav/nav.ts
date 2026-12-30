import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faUserCircle } from '@fortawesome/free-solid-svg-icons';
import { LanguageService } from '@pockly/shared';
import { NotificationBell } from '../../ui/notification-bell/notification-bell';
import type { Translations } from '../../../translations';

@Component({
  selector: 'app-nav',
  imports: [RouterLink, FaIconComponent, NotificationBell],
  templateUrl: './nav.html',
  styleUrl: './nav.css',
})
export class Nav {
  private readonly language = inject(LanguageService);
  protected readonly t = computed(() => this.language.getTranslations() as unknown as Translations);
  protected readonly prefix = computed(() => this.language.language() === 'es' ? '/es' : '');
  protected readonly accountIcon = faUserCircle;
  protected readonly isMenuOpen = signal(false);
  protected readonly links = [
    { path: '/', key: 'navHome' },
    { path: '/board', key: 'navBoard' },
    { path: '/habits', key: 'navHabits' },
    { path: '/scratchpad', key: 'navScratchpad' },
    { path: '/automations', key: 'navAutomations' },
  ] as const;
}
