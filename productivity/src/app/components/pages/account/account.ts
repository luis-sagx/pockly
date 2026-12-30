import { afterNextRender, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LanguageService } from '@pockly/shared';
import { AutomationStore } from '../../../automations/automation-store';
import {
  AccountDataService,
  type AccountSettings,
  FAVORITE_TOOLS,
} from '../../../automations/cloud/account-data.service';
import { AutomationCloudService, cloudErrorCode } from '../../../automations/cloud/automation-cloud.service';
import { WorkflowSyncService } from '../../../automations/cloud/workflow-sync.service';
import { ProductivityStore } from '../../../services/productivity.store';
import { ACCOUNT_COPY } from './account-copy';

type AccountMessage = keyof (typeof ACCOUNT_COPY)['en'];
type AuthenticationForm = 'signIn' | 'signUp' | 'forgot' | 'resend' | 'reset';

@Component({
  selector: 'app-account',
  imports: [FormsModule, RouterLink],
  templateUrl: './account.html',
})
export class Account {
  protected readonly language = inject(LanguageService);
  private readonly cloud = inject(AutomationCloudService);
  private readonly settingsService = inject(AccountDataService);
  private readonly workflowSync = inject(WorkflowSyncService);
  private readonly local = inject(AutomationStore);
  private readonly productivity = inject(ProductivityStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private resetToken: string | null = null;

  protected readonly copy = computed(() => ACCOUNT_COPY[this.language.language()]);
  protected readonly prefix = computed(() => this.language.language() === 'es' ? '/es' : '');
  protected readonly state = this.cloud.state;
  protected readonly user = this.cloud.user;
  protected readonly busy = signal(false);
  protected readonly loadingProfile = signal(false);
  protected readonly form = signal<AuthenticationForm>('signIn');
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly deletionLink = signal('');
  protected readonly name = signal('');
  protected readonly accountSettings = signal<AccountSettings | null>(null);
  protected readonly message = signal<AccountMessage | null>(null);
  protected readonly failed = signal(false);
  protected readonly favoriteTools = FAVORITE_TOOLS;
  protected readonly modeTitle = computed(() => this.form() === 'forgot' ? 'forgot' : this.form());

  constructor() {
    afterNextRender(() => void this.initialize());
    effect(() => {
      const scope = this.cloud.scope();
      untracked(() => {
        this.accountSettings.set(null);
        if (scope !== 'guest') void this.loadProfile(scope);
      });
    });
  }

  protected setForm(form: AuthenticationForm): void {
    this.form.set(form);
    this.password.set('');
    this.message.set(null);
    this.failed.set(false);
  }

  protected submit(): void {
    const form = this.form();
    const email = this.email().trim();
    const password = this.password();
    void this.perform(async () => {
      try {
        switch (form) {
          case 'signIn':
            await this.cloud.signIn(email, password);
            return null;
          case 'signUp':
            await this.cloud.signUp(email, password, this.name().trim(), this.callback());
            this.form.set('signIn');
            return 'verification';
          case 'forgot':
            await this.cloud.requestPasswordReset(email, this.callback());
            return 'resetSent';
          case 'resend':
            await this.cloud.resendVerification(email, this.callback());
            return 'verification';
          case 'reset':
            if (!this.resetToken) throw new Error('Missing reset token');
            await this.cloud.resetPassword(this.resetToken, password);
            this.resetToken = null;
            this.form.set('signIn');
            return 'resetDone';
        }
      } finally {
        this.password.set('');
      }
    }, form === 'signIn' ? 'authError' : 'actionError');
  }

  protected retry(): void {
    void this.initialize();
  }

  protected retryProfile(): void {
    void this.loadProfile(this.cloud.scope());
  }

  protected editSettings(update: Partial<AccountSettings>): void {
    this.accountSettings.update((current) => current && { ...current, ...update });
  }

  protected saveProfile(): void {
    const settings = this.accountSettings();
    if (!settings) return;
    void this.perform(async () => {
      await this.settingsService.saveDisplayName(settings.displayName);
      await this.settingsService.saveLanguage(settings.language);
      await this.router.navigateByUrl(settings.language === 'es' ? '/es/account' : '/account');
      return 'saved';
    });
  }

  protected setFavorite(id: string, favorite: boolean): void {
    const settings = this.accountSettings();
    if (!settings) return;
    void this.perform(async () => {
      try {
        await this.settingsService.setFavorite(id, favorite);
        this.editSettings({
          favorites: favorite ? [...settings.favorites, id] : settings.favorites.filter((item) => item !== id),
        });
      } catch (error) {
        this.accountSettings.set({ ...settings, favorites: [...settings.favorites] });
        throw error;
      }
      return 'saved';
    });
  }

  protected sync(importGuest = false): void {
    void this.perform(async () => {
      const { scope, signal } = this.cloud.access();
      if (importGuest) await this.workflowSync.sync();
      signal.throwIfAborted();
      const copied = importGuest ? await this.local.importGuest(scope) : 0;
      signal.throwIfAborted();
      const { conflicts } = await this.workflowSync.sync();
      return conflicts ? 'syncConflict' : importGuest ? (copied ? 'importDone' : 'noImport') : 'syncDone';
    });
  }

  protected signOut(everywhere: boolean): void {
    void this.perform(async () => {
      await this.cloud.signOut(everywhere);
      return 'signedOut';
    });
  }

  protected deleteAccount(): void {
    void this.perform(async () => {
      await this.cloud.requestDeletion(this.callback());
      return 'deleteSent';
    });
  }

  protected completeDeletion(): void {
    void this.perform(async () => {
      const link = this.deletionLink();
      this.deletionLink.set('');
      await this.cloud.confirmDeletionWithEmailLink(link, (scope) => this.clearLocalScope(scope));
      return 'deleteDone';
    });
  }

  private async clearLocalScope(scope: string): Promise<void> {
    await Promise.all([this.local.clearScope(scope), this.productivity.clearScope(scope)]);
  }

  private async initialize(): Promise<void> {
    const params = this.route.snapshot.queryParamMap;
    const token = params.get('token');
    const deleted = params.get('deleted');
    if (token && !params.has('error')) {
      this.resetToken = token;
      this.form.set('reset');
    }
    if (token || deleted || params.has('error')) {
      await this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    }
    await this.cloud.connect();
    if (deleted && !params.has('error') && this.state() === 'ready') {
      await this.perform(async () => {
        const cleared = await this.cloud.confirmDeletion(deleted, (scope) => this.clearLocalScope(scope));
        return cleared ? 'deleteDone' : null;
      });
    }
  }

  private async loadProfile(scope: string): Promise<void> {
    this.loadingProfile.set(true);
    try {
      const data = await this.settingsService.load(this.language.language());
      if (this.cloud.scope() === scope) this.accountSettings.set(data);
    } catch {
      if (this.cloud.scope() === scope) {
        this.message.set('actionError');
        this.failed.set(true);
      }
    } finally {
      if (this.cloud.scope() === scope) this.loadingProfile.set(false);
    }
  }

  private callback(): string {
    return new URL(this.prefix() + '/account', location.origin).href;
  }

  private async perform(
    action: () => Promise<AccountMessage | null>,
    errorMessage: AccountMessage = 'actionError',
  ): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set(null);
    this.failed.set(false);
    try {
      this.message.set(await action());
    } catch (error) {
      this.message.set(cloudErrorCode(error) === 'EMAIL_NOT_VERIFIED' ? 'verificationRequired' : errorMessage);
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
