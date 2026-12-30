import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { LanguageService } from '@pockly/shared';
import type { Translations } from '../../../translations';

@Component({
  selector: 'app-nav',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './nav.html',
})
export class Nav {
  private router = inject(Router);
  private languageService = inject(LanguageService);
  t = computed(() => this.languageService.getTranslations() as unknown as Translations);

  private _isMenuOpen = signal(false);
  isMenuOpen = computed(() => this._isMenuOpen());

  get isTextArea(): boolean {
    return this.router.url.startsWith('/text') || this.router.url.startsWith('/es/text');
  }

  get textCategoryRoute(): string {
    return this.router.url.startsWith('/es/') ? '/es/text' : '/text';
  }

  textRoute(tool: string): string {
    const prefix = this.router.url.startsWith('/es/') ? '/es/text' : '/text';
    return `${prefix}/${tool}`;
  }

  toggleMenu(): void {
    this._isMenuOpen.update((value) => !value);
  }

  closeMenu(): void {
    this._isMenuOpen.set(false);
  }
}
