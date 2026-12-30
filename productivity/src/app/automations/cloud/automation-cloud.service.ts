import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import type { AuthUser, createClient } from '@aws-amplifygen3/backend-client-js';
import { LanguageService } from '@pockly/shared';

type Backend = ReturnType<typeof createClient>;
export type CloudState = 'idle' | 'disabled' | 'ready' | 'unavailable';
export interface CloudUser { id: string; name: string; email: string }
export interface CloudAccess {
  client: Backend;
  user: CloudUser;
  scope: string;
  signal: AbortSignal;
}

const SESSION_MARKER = 'pockly-flow.cloud-active';
const DELETION_MARKER = 'pockly-flow.account-deletion';
const CONFIG_PATH = '/amplify-config.json';

export class CloudUnavailable extends Error {
  constructor() { super('Cloud account is unavailable'); }
}

export function cloudErrorCode(error: unknown): string | undefined {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    return error.code;
  }
  return undefined;
}

export function parsePublicConfig(config: unknown, pageHostname: string) {
  if (!config || typeof config !== 'object' || !('backendUrl' in config) ||
      !('publishableKey' in config) || typeof config.backendUrl !== 'string' ||
      typeof config.publishableKey !== 'string' || !config.publishableKey.trim()) {
    return null;
  }
  try {
    const url = new URL(config.backendUrl);
    const loopback = (host: string) => ['localhost', '127.0.0.1', '[::1]'].includes(host);
    const secure = url.protocol === 'https:' ||
      (url.protocol === 'http:' && loopback(url.hostname) && loopback(pageHostname));
    return !secure || url.username || url.password || url.search || url.hash || url.pathname !== '/'
      ? null : { backendUrl: url.origin, publishableKey: config.publishableKey };
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class AutomationCloudService {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly language = inject(LanguageService);
  private readonly active = signal<CloudAccess | null>(null);
  private readonly status = signal<CloudState>('idle');
  private controller = new AbortController();
  private client: Backend | null = null;
  private dataClient?: (userId: string, signal: AbortSignal) => Backend;
  private backendUrl = '';
  private connecting?: Promise<void>;
  private signingOut = false;

  readonly user = computed(() => this.active()?.user ?? null);
  readonly scope = computed(() => this.active()?.scope ?? 'guest');
  readonly state = this.status.asReadonly();

  connect(): Promise<void> {
    if (!this.browser || this.client) return Promise.resolve();
    this.connecting ??= this.initialize().finally(() => { this.connecting = undefined; });
    return this.connecting;
  }

  restore(): Promise<void> {
    return this.browser && this.readTab(SESSION_MARKER) ? this.connect() : Promise.resolve();
  }

  access(): CloudAccess {
    const active = this.active();
    if (!active) throw new CloudUnavailable();
    return active;
  }

  async signIn(email: string, password: string): Promise<void> {
    const client = await this.requireClient();
    const { data, error } = await client.auth.signIn.email({ email, password });
    if (error) throw error;
    if (!data.session) throw new CloudUnavailable();
    this.setUser(data.session.user);
  }

  async signUp(email: string, password: string, name: string, callbackURL: string): Promise<void> {
    const client = await this.requireClient();
    const { error } = await client.auth.signUp.email({ email, password, name, callbackURL });
    if (error) throw error;
  }

  async resendVerification(email: string, callbackURL: string): Promise<void> {
    const client = await this.requireClient();
    const { error } = await client.auth.resendVerificationEmail({ email, callbackURL });
    if (error) throw error;
  }

  async requestPasswordReset(email: string, redirectTo: string): Promise<void> {
    const client = await this.requireClient();
    const { error } = await client.auth.requestPasswordReset({ email, redirectTo });
    if (error) throw error;
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    const client = await this.requireClient();
    const { error } = await client.auth.resetPassword({ token, newPassword });
    if (error) throw error;
    this.setUser(null);
  }

  async signOut(everywhere = false): Promise<void> {
    const client = await this.requireClient();
    this.signingOut = true;
    this.setUser(null);
    try {
      if (everywhere) {
        const { error } = await client.auth.revokeSessions();
        if (error) throw error;
      }
    } finally {
      try {
        const { error } = await client.auth.signOut();
        if (error) throw error;
      } finally {
        this.signingOut = false;
      }
    }
  }

  async requestDeletion(callbackURL: string): Promise<void> {
    const { scope, signal } = this.access();
    const client = await this.requireClient();
    signal.throwIfAborted();
    const nonce = crypto.randomUUID();
    const callback = new URL(callbackURL);
    callback.searchParams.set('deleted', nonce);
    const result = await client.auth.$fetch('/delete-user', {
      method: 'POST', body: { callbackURL: callback.href },
    });
    if (result && typeof result === 'object' && 'error' in result && result.error) throw result.error;
    signal.throwIfAborted();
    try { localStorage.setItem(DELETION_MARKER, JSON.stringify({ nonce, scope })); } catch {
      this.writeTab(DELETION_MARKER, JSON.stringify({ nonce, scope }));
    }
  }

  async confirmDeletionWithEmailLink(rawLink: string, clearLocal: (scope: string) => Promise<void>): Promise<void> {
    const { scope, signal } = this.access();
    const link = new URL(rawLink.trim());
    const token = link.searchParams.get('token');
    if (link.origin !== this.backendUrl || link.pathname !== '/auth/delete-user/callback' ||
      link.username || link.password || !token || token.length > 256) {
      throw new Error('Invalid deletion link');
    }
    const client = await this.requireClient();
    signal.throwIfAborted();
    const result = await client.auth.$fetch('/delete-user', { method: 'POST', body: { token } });
    if (result && typeof result === 'object' && 'error' in result && result.error) throw result.error;
    if (this.active()?.scope === scope) {
      await client.auth.signOut();
      this.setUser(null);
    }
    await this.clearDeletedScope(scope, clearLocal);
  }

  async confirmDeletion(nonce: string, clearLocal: (scope: string) => Promise<void>): Promise<boolean> {
    let pending = this.readTab(DELETION_MARKER);
    try { pending ??= localStorage.getItem(DELETION_MARKER); } catch { /* Use the tab marker. */ }
    if (!pending) return false;
    const { nonce: expected, scope } = JSON.parse(pending) as { nonce?: string; scope?: string };
    if (nonce !== expected || !scope?.startsWith('account:')) return false;
    const client = await this.requireClient();
    const state = await client.auth.refetch();
    if (state.error) throw state.error;
    if (state.data?.session) return false;
    this.setUser(null);
    await this.clearDeletedScope(scope, clearLocal);
    return true;
  }

  private async clearDeletedScope(scope: string, clearLocal: (scope: string) => Promise<void>): Promise<void> {
    await clearLocal(scope);
    this.writeTab(DELETION_MARKER, null);
    try { localStorage.removeItem(DELETION_MARKER); } catch { /* No persisted marker. */ }
  }

  private async initialize(): Promise<void> {
    try {
      const response = await fetch(CONFIG_PATH, {
        cache: 'no-store', credentials: 'same-origin', redirect: 'error',
        signal: AbortSignal.timeout(5_000),
      });
      if (response.status === 404 || !response.headers.get('content-type')?.includes('json')) {
        this.status.set('disabled');
        return;
      }
      if (!response.ok) throw new CloudUnavailable();
      const config = parsePublicConfig(await response.json(), location.hostname);
      if (!config) {
        this.status.set('disabled');
        return;
      }
      const { createClient } = await import('@aws-amplifygen3/backend-client-js');
      const client = createClient(config.backendUrl, config.publishableKey, {
        auth: { sessionStore: 'sessionStorage', crossTabSync: false, locale: this.language.language() },
        db: { timeout: 15_000 },
      });
      this.client = client;
      this.backendUrl = config.backendUrl;
      this.dataClient = (userId, signal) => createClient(config.backendUrl, config.publishableKey, {
        auth: { authMode: 'token', sessionStore: 'memory', crossTabSync: false },
        db: { timeout: 15_000 },
        webTokenProvider: async () => {
          signal.throwIfAborted();
          const { data, error } = await client.auth.getSession();
          signal.throwIfAborted();
          if (error) throw error;
          if (!data.session || data.session.user.id !== userId) throw new CloudUnavailable();
          return data.session.access_token;
        },
        global: { fetch: async (input, options) => {
          const signals = options?.signal ? [signal, options.signal] : [signal];
          const response = await fetch(input, { ...options, signal: AbortSignal.any(signals) });
          if (response.status === 401 && !signal.aborted) void client.auth.refetch();
          return response;
        } },
      });
      client.auth.$store.subscribe((state) => {
        if (!this.signingOut && !state.isPending && !state.error) {
          this.setUser(state.data?.session?.user ?? null);
        }
      });
      const { data, error } = await client.auth.getSession();
      if (!error) this.setUser(data.session?.user ?? null);
      this.status.set('ready');
    } catch {
      this.status.set('unavailable');
    }
  }

  private setUser(user: AuthUser | null): void {
    const current = this.active();
    if (current?.user.id !== user?.id) {
      this.controller.abort();
      this.controller = new AbortController();
    }
    const signal = this.controller.signal;
    const client = current?.user.id === user?.id ? current?.client :
      user && this.dataClient?.(user.id, signal);
    // The publishable key can rotate. The backend origin identifies the data partition.
    this.active.set(user && client ? {
      user: { id: user.id, name: user.name ?? '', email: user.email ?? '' },
      client, scope: `account:${this.backendUrl}:${user.id}`, signal,
    } : null);
    this.writeTab(SESSION_MARKER, user ? '1' : null);
  }

  private async requireClient(): Promise<Backend> {
    await this.connect();
    if (!this.client) throw new CloudUnavailable();
    return this.client;
  }

  private readTab(key: string): string | null {
    try { return sessionStorage.getItem(key); } catch { return null; }
  }

  private writeTab(key: string, value: string | null): void {
    try {
      if (value === null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, value);
    } catch { /* The SDK can still keep this tab's session in memory. */ }
  }
}
