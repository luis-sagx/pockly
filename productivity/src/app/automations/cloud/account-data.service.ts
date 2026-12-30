import { Injectable, inject } from '@angular/core';
import { AutomationCloudService } from './automation-cloud.service';

export type AccountLanguage = 'en' | 'es';
export interface AccountSettings {
  displayName: string;
  language: AccountLanguage;
  favorites: string[];
}

type Tool = { id: string; labels: Record<AccountLanguage, string>; origin?: string };

export const FAVORITE_TOOLS: readonly Tool[] = [
  { id: 'automations', labels: { en: 'Automations', es: 'Automatizaciones' } },
  { id: 'board', labels: { en: 'Task board', es: 'Tablero de tareas' } },
  { id: 'habits', labels: { en: 'Habits', es: 'Hábitos' } },
  { id: 'scratchpad', labels: { en: 'Scratchpad', es: 'Bloc de notas' } },
  { id: 'text-case', labels: { en: 'Text case', es: 'Mayúsculas y minúsculas' }, origin: 'https://text.pockly.uk' },
  { id: 'utils', labels: { en: 'JSON utilities', es: 'Utilidades JSON' }, origin: 'https://json.pockly.uk' },
  { id: 'resize-dimensions', labels: { en: 'Resize images', es: 'Redimensionar imágenes' }, origin: 'https://image.pockly.uk' },
];

@Injectable({ providedIn: 'root' })
export class AccountDataService {
  private readonly cloud = inject(AutomationCloudService);

  async load(language: AccountLanguage): Promise<AccountSettings> {
    const { client, user, signal } = this.cloud.access();
    const [profile, preferences, favorites] = await Promise.all([
      client.from('pockly_profiles').select('display_name').maybeSingle(),
      client.from('pockly_preferences').select('language').maybeSingle(),
      client.from('pockly_favorites').select('tool_id'),
    ]);
    signal.throwIfAborted();
    const error = profile.error ?? preferences.error ?? favorites.error;
    if (error) throw error;
    return {
      displayName: profile.data?.display_name ?? user.name,
      language: preferences.data?.language === 'es' || preferences.data?.language === 'en'
        ? preferences.data.language : language,
      favorites: favorites.data?.map((favorite) => favorite.tool_id) ?? [],
    };
  }

  async saveDisplayName(value: string): Promise<void> {
    const displayName = value.trim();
    if (!displayName || displayName.length > 80) throw new RangeError('Invalid display name');
    const { client, signal } = this.cloud.access();
    const { error } = await client.from('pockly_profiles').upsert(
      { display_name: displayName }, { onConflict: 'owner_id' },
    );
    signal.throwIfAborted();
    if (error) throw error;
  }

  async saveLanguage(language: AccountLanguage): Promise<void> {
    const { client, signal } = this.cloud.access();
    const { error } = await client.from('pockly_preferences').upsert(
      { language }, { onConflict: 'owner_id' },
    );
    signal.throwIfAborted();
    if (error) throw error;
  }

  async setFavorite(tool: string, favorite: boolean): Promise<void> {
    if (!FAVORITE_TOOLS.some((item) => item.id === tool)) throw new RangeError('Unknown tool');
    const { client, signal } = this.cloud.access();
    const { error } = favorite
      ? await client.from('pockly_favorites').upsert(
          { tool_id: tool }, { onConflict: 'owner_id,tool_id', ignoreDuplicates: true },
        )
      : await client.from('pockly_favorites').delete().eq('tool_id', tool);
    signal.throwIfAborted();
    if (error) throw error;
  }
}
