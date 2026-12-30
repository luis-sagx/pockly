import { Component, computed, inject } from '@angular/core';
import { LanguageService } from '@pockly/shared';
import { ProductivityStore } from '../../../services/productivity.store';

const copy = {
  en: {
    enter: 'Open synced board and habits',
    description: 'Items in this account workspace sync across devices.',
    local: 'Return to this device',
    loading: 'Syncing…',
    sync: 'Sync now',
    import: 'Copy this device’s tasks and habits to my account',
    conflict: 'Another device changed your board or habits. Choose which version to keep.',
    device: 'Keep this version',
    cloud: 'Use other device’s version',
    storageError: 'This browser could not save your changes locally.',
    networkError: 'Sync failed. Your changes are still available on this device.',
  },
  es: {
    enter: 'Abrir tablero y hábitos sincronizados',
    description: 'Los datos de este espacio se sincronizan entre dispositivos.',
    local: 'Volver a los datos de este dispositivo',
    loading: 'Sincronizando…',
    sync: 'Sincronizar ahora',
    import: 'Copiar tareas y hábitos de este dispositivo a mi cuenta',
    conflict: 'Otro dispositivo cambió tu tablero o tus hábitos. Elige la versión que quieres conservar.',
    device: 'Conservar esta versión',
    cloud: 'Usar la versión del otro dispositivo',
    storageError: 'El navegador no pudo guardar tus cambios en este dispositivo.',
    networkError: 'Falló la sincronización. Tus cambios siguen disponibles en este dispositivo.',
  },
};

@Component({
  selector: 'app-productivity-sync',
  template: `
    @if (store.available()) {
      <section class="flex flex-wrap items-center gap-3 text-sm" [attr.aria-label]="labels().sync">
        @if (store.enabled()) {
          <p class="flex-1 min-w-48">{{ labels().description }}</p>
          <button type="button" class="btn-secondary" (click)="store.useGuest()">{{ labels().local }}</button>
          <button type="button" class="btn-secondary" (click)="store.sync()" [disabled]="store.saving() || store.hasConflict()">
            {{ store.saving() ? labels().loading : labels().sync }}
          </button>
          @if (store.hasGuestData()) {
            <button type="button" class="btn-secondary" (click)="store.copyGuestData()" [disabled]="store.saving() || store.hasConflict()">
              {{ labels().import }}
            </button>
          }
        } @else {
          <button type="button" class="btn-secondary" (click)="store.enable()" [disabled]="store.saving()">
            {{ store.saving() ? labels().loading : labels().enter }}
          </button>
        }
      </section>
    }
    @if (store.hasConflict()) {
      <div class="mt-3 space-y-2 rounded-lg border border-olive-border p-3 text-sm">
        <p role="status">{{ labels().conflict }}</p>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn-secondary" (click)="store.resolveConflict('cloud')">{{ labels().cloud }}</button>
          <button type="button" class="btn-secondary" (click)="store.resolveConflict('device')">{{ labels().device }}</button>
        </div>
      </div>
    }
    @if (store.error(); as error) {
      <p class="mt-2 text-sm text-olive-ink" role="status">
        {{ error === 'storage' ? labels().storageError : labels().networkError }}
      </p>
    }
  `,
})
export class ProductivitySync {
  private readonly language = inject(LanguageService);
  protected readonly store = inject(ProductivityStore);
  protected readonly labels = computed(() => copy[this.language.language()]);
}
