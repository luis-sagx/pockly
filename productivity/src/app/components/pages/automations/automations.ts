import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LanguageService } from '@pockly/shared';
import { AUTOMATION_COPY } from '../../../automations/automation-copy';
import { AUTOMATION_TEMPLATES } from '../../../automations/automation-templates';
import { AutomationStore, GUEST_SCOPE, type RunMetadata, type SavedWorkflow } from '../../../automations/automation-store';
import { AutomationCloudService } from '../../../automations/cloud/automation-cloud.service';
import { WorkflowSyncService } from '../../../automations/cloud/workflow-sync.service';
import { MAX_WORKFLOW_STEPS, runBatch, toolRegistry, validateWorkflow, type BatchInput, type BatchResult, type Workflow } from '../../../automations/core';

type InputKind = Workflow['input'];
type Step = Workflow['steps'][number];
type EditorStep = Step & { key: number };
type Draft = Omit<Workflow, 'steps'> & { steps: EditorStep[] };
type CopyKey = keyof (typeof AUTOMATION_COPY)['en'];
type Value = Step['parameters'][string];

const MIB = 1024 * 1024;
const DEFAULT_LIMITS = { maxFiles: 12, maxFile: 12, maxTotal: 60, concurrency: 2 };

interface BatchSnapshot {
  workflow: Workflow;
  workflowId: string | null;
  inputs: BatchInput[];
  limits: { maxFiles: number; maxFileBytes: number; maxTotalBytes: number; concurrency: number };
}

@Component({
  selector: 'app-automations',
  imports: [FormsModule, RouterLink],
  templateUrl: './automations.html',
  styleUrl: './automations.css',
})
export class Automations {
  private readonly language = inject(LanguageService);
  private readonly store = inject(AutomationStore);
  private readonly cloud = inject(AutomationCloudService);
  private readonly workflowSync = inject(WorkflowSyncService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly libraryHeading = viewChild<ElementRef<HTMLElement>>('libraryHeading');
  private readonly configurationSummary = viewChild<ElementRef<HTMLElement>>('configurationSummary');
  private readonly runHeading = viewChild<ElementRef<HTMLElement>>('runHeading');
  private readonly browserReady = signal(false);
  private activeRun: AbortController | null = null;
  private lastRun: BatchSnapshot | null = null;
  private draftSequence = 0;
  private refreshSequence = 0;
  private zipSequence = 0;
  private disposed = false;

  protected readonly locale = this.language.language;
  protected readonly copy = computed(() => AUTOMATION_COPY[this.locale()]);
  protected readonly runDate = computed(() => new Intl.DateTimeFormat(this.locale(), {
    dateStyle: 'short', timeStyle: 'short',
  }));
  protected readonly templates = AUTOMATION_TEMPLATES;
  protected readonly accountPath = computed(() => this.locale() === 'es' ? '/es/account' : '/account');
  protected readonly scope = this.cloud.scope;
  protected readonly guestScope = GUEST_SCOPE;
  protected readonly syncing = this.workflowSync.syncing;
  protected readonly workflows = signal<SavedWorkflow[]>([]);
  protected readonly history = signal<RunMetadata[]>([]);
  protected readonly selectedId = signal<string | null>(null);
  protected readonly editorOpen = signal(false);
  protected readonly configurationOpen = signal(false);
  protected readonly canResume = signal(false);
  protected readonly draft = signal<Draft>({ name: '', input: 'text', steps: [] });
  protected readonly chosenTool = signal('');
  protected readonly maxSteps = MAX_WORKFLOW_STEPS;
  protected readonly inputs = ['text', 'json', 'image'] as const;
  protected readonly tools = toolRegistry;
  protected readonly files = signal<File[]>([]);
  protected readonly pastedInput = signal('');
  protected readonly limits = signal(DEFAULT_LIMITS);
  protected readonly limitsConfig = [
    { key: 'maxFiles', min: 1, max: 20 },
    { key: 'maxFile', min: 1, max: 16 },
    { key: 'maxTotal', min: 1, max: 64 },
    { key: 'concurrency', min: 1, max: 4 },
  ] as const;
  protected readonly running = signal(false);
  protected readonly writing = signal(false);
  protected readonly makingZip = signal(false);
  protected readonly results = signal<BatchResult[]>([]);
  protected readonly resultName = signal('');
  protected readonly progress = signal({ completed: 0, total: 0, step: 0, steps: 0 });
  protected readonly notice = signal<{ key: CopyKey; error: boolean } | null>(null);
  protected readonly zipAvailable = computed(() => this.results().some((item) => item.status === 'succeeded'));
  protected readonly retryAvailable = computed(() => this.results().some((item) => item.status !== 'succeeded'));
  protected readonly inputAvailable = computed(() => this.files().length > 0 || (
    this.draft().input !== 'image' && this.pastedInput().length > 0
  ));

  protected readonly firstIncompatibleStep = computed(() => {
    const draft = this.draft();
    let upstream: string = draft.input;
    for (const [index, step] of draft.steps.entries()) {
      const tool = toolRegistry.get(step.tool);
      if (!tool || tool.input !== upstream) return index;
      upstream = tool.output;
    }
    return -1;
  });

  protected readonly availableTools = computed(() => {
    const { input, steps } = this.draft();
    const previous = steps.at(-1);
    const kind = previous ? toolRegistry.get(previous.tool)?.output : input;
    return this.firstIncompatibleStep() < 0 ? toolRegistry.tools.filter((tool) => tool.input === kind) : [];
  });

  protected readonly workflow = computed(() => {
    const { name, input, steps } = this.draft();
    try {
      return validateWorkflow({
        name: name.trim() || this.copy().untitled,
        input,
        steps: steps.map(({ tool, parameters }) => ({ tool, parameters })),
      });
    } catch {
      return null;
    }
  });

  constructor() {
    afterNextRender(() => {
      this.browserReady.set(true);
      void this.cloud.restore();
    });
    effect(() => {
      if (!this.browserReady()) return;
      const scope = this.scope();
      untracked(() => {
        this.resetScope();
        void this.refresh(scope);
      });
    });
    this.destroyRef.onDestroy(() => {
      this.disposed = true;
      this.activeRun?.abort();
    });
  }

  protected dateMillis(value: string): number {
    return Date.parse(value);
  }

  protected setName(name: string): void {
    this.draft.update((draft) => ({ ...draft, name }));
  }

  protected setInput(input: InputKind): void {
    if (input === this.draft().input) return;
    this.files.set([]);
    this.pastedInput.set('');
    this.chosenTool.set('');
    this.draft.update((draft) => ({ ...draft, input }));
  }

  protected addStep(): void {
    const tool = this.availableTools().find(({ id }) => id === this.chosenTool());
    if (!tool || this.draft().steps.length >= MAX_WORKFLOW_STEPS) return;
    const parameters = Object.fromEntries(tool.parameters.map((parameter) => [parameter.name, parameter.default]));
    this.draft.update((draft) => ({
      ...draft,
      steps: [...draft.steps, { tool: tool.id, parameters, key: ++this.draftSequence }],
    }));
    this.chosenTool.set('');
  }

  protected move(index: number, offset: number): void {
    this.draft.update((draft) => {
      const steps = [...draft.steps];
      const target = index + offset;
      if (target < 0 || target >= steps.length) return draft;
      [steps[index], steps[target]] = [steps[target], steps[index]];
      return { ...draft, steps };
    });
    this.chosenTool.set('');
  }

  protected removeStep(key: number): void {
    this.draft.update((draft) => ({ ...draft, steps: draft.steps.filter((step) => step.key !== key) }));
    this.chosenTool.set('');
  }

  protected setParameter(key: number, name: string, value: Value): void {
    this.draft.update((draft) => ({
      ...draft,
      steps: draft.steps.map((step) => step.key === key
        ? { ...step, parameters: { ...step.parameters, [name]: value } }
        : step),
    }));
  }

  protected useTemplate(template: (typeof AUTOMATION_TEMPLATES)[number]): void {
    this.openWorkflow({ name: template.name[this.locale()], ...template.definition });
  }

  protected openWorkflow(workflow: Workflow, id: string | null = null): void {
    this.setInput(workflow.input);
    this.selectedId.set(id);
    this.draft.set({ ...workflow, steps: workflow.steps.map((step) => ({ ...step, key: ++this.draftSequence })) });
    this.chosenTool.set('');
    this.notice.set(null);
    this.configurationOpen.set(workflow.steps.length === 0);
    this.showEditor();
  }

  protected showEditor(): void {
    this.editorOpen.set(true);
    this.canResume.set(true);
    afterNextRender(() => {
      const target = this.configurationOpen() ? this.configurationSummary() : this.runHeading();
      target?.nativeElement.focus();
    }, { injector: this.injector });
  }

  protected showLibrary(): void {
    this.editorOpen.set(false);
    afterNextRender(() => this.libraryHeading()?.nativeElement.focus(), { injector: this.injector });
  }

  protected duplicate(workflow: Workflow): void {
    this.openWorkflow(workflow);
    this.show('duplicated');
  }

  protected createWorkflow(): void {
    this.openWorkflow({ name: '', input: 'text', steps: [] });
  }

  protected async save(): Promise<void> {
    const workflow = this.workflow();
    if (!workflow || this.writing()) return;
    const scope = this.scope();
    this.writing.set(true);
    try {
      const row = await this.store.saveWorkflow(scope, workflow, this.selectedId() ?? undefined);
      if (!this.current(scope)) return;
      this.selectedId.set(row.id);
      this.show('saved');
      await this.refresh(scope);
    } catch {
      if (this.current(scope)) this.show('storageFailed', true);
    } finally {
      if (this.current(scope)) this.writing.set(false);
    }
  }

  protected async delete(row: SavedWorkflow): Promise<void> {
    const scope = this.scope();
    if (this.writing() || !window.confirm(this.copy().confirmDelete)) return;
    this.writing.set(true);
    try {
      await this.store.removeWorkflow(scope, row.id);
      if (!this.current(scope)) return;
      if (this.selectedId() === row.id) this.selectedId.set(null);
      this.show('deleted');
      await this.refresh(scope);
    } catch {
      if (this.current(scope)) this.show('storageFailed', true);
    } finally {
      if (this.current(scope)) this.writing.set(false);
    }
  }

  protected async sync(): Promise<void> {
    const scope = this.scope();
    if (scope === GUEST_SCOPE || this.syncing()) return;
    try {
      const report = await this.workflowSync.sync();
      if (!this.current(scope)) return;
      this.show(report.conflicts ? 'syncConflict' : 'syncDone');
      await this.refresh(scope);
    } catch {
      if (this.current(scope)) this.show('syncFailed', true);
    }
  }

  protected async importWorkflow(picker: HTMLInputElement): Promise<void> {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file) return;
    const scope = this.scope();
    try {
      if (file.size > 32 * 1024) throw new Error('Workflow exceeds import limit');
      const workflow = validateWorkflow(JSON.parse(await file.text()));
      if (!this.current(scope)) return;
      this.openWorkflow(workflow);
      this.show('imported');
    } catch {
      if (this.current(scope)) this.show('invalidImport', true);
    }
  }

  protected exportWorkflow(): void {
    const workflow = this.workflow();
    if (!workflow) return;
    const json = new Blob([JSON.stringify(workflow, null, 2)], { type: 'application/json' });
    this.download(json, this.safeFilename(workflow.name) + '.json');
  }

  protected chooseFiles(picker: HTMLInputElement): void {
    const files = Array.from(picker.files ?? []);
    picker.value = '';
    if (files.length > this.limits().maxFiles || files.some((file) => file.size > this.limits().maxFile * MIB)
      || files.reduce((bytes, file) => bytes + file.size, 0) > this.limits().maxTotal * MIB) {
      this.show('badInput', true);
      return;
    }
    this.files.set(files);
    this.notice.set(null);
  }

  protected setLimit(key: keyof typeof DEFAULT_LIMITS, value: number | null): void {
    const range = this.limitsConfig.find((limit) => limit.key === key);
    if (!range || !Number.isInteger(value) || value === null || value < range.min || value > range.max) return;
    this.limits.update((limits) => ({ ...limits, [key]: value }));
  }

  protected async run(retry = false): Promise<void> {
    if (this.activeRun) return;
    if (retry) {
      const lastRun = this.lastRun;
      if (!lastRun) return;
      const indices = this.results().filter((result) => result.status !== 'succeeded').map((result) => result.index);
      if (indices.length) await this.execute(lastRun, indices);
      return;
    }
    const workflow = this.workflow();
    if (!workflow || !this.inputAvailable()) return;
    const inputs: BatchInput[] = this.files().map((file) => ({ name: file.name, data: file }));
    if (workflow.input !== 'image' && this.pastedInput().length) {
      inputs.unshift({ name: workflow.input === 'json' ? 'input.json' : 'input.txt', data: this.pastedInput() });
    }
    const { maxFiles, maxFile, maxTotal, concurrency } = this.limits();
    const snapshot: BatchSnapshot = {
      workflow,
      workflowId: this.selectedId(),
      inputs,
      limits: { maxFiles, maxFileBytes: maxFile * MIB, maxTotalBytes: maxTotal * MIB, concurrency },
    };
    this.lastRun = snapshot;
    this.results.set([]);
    this.resultName.set(workflow.name);
    await this.execute(snapshot, inputs.map((_, index) => index));
  }

  protected resultError(item: Extract<BatchResult, { status: 'failed' }>): string {
    switch (item.code) {
      case 'json': return this.copy().invalidJson;
      case 'json-table': return this.copy().invalidJsonTable;
      case 'image':
      case 'image-format': return this.copy().invalidImage;
      case 'size':
      case 'image-size':
      case 'limits': return this.copy().badInput;
      default: return this.copy().runFailed;
    }
  }

  protected cancel(): void {
    this.activeRun?.abort();
  }

  protected downloadResult(result: BatchResult): void {
    if (result.status !== 'succeeded') return;
    const { output } = result;
    const blob = output.data instanceof Blob ? output.data : new Blob([output.data], { type: 'text/plain;charset=utf-8' });
    this.download(blob, this.safeFilename(output.name));
  }

  protected async downloadZip(): Promise<void> {
    if (!this.zipAvailable() || this.makingZip()) return;
    const scope = this.scope();
    const sequence = ++this.zipSequence;
    const results = this.results();
    this.makingZip.set(true);
    try {
      const { default: JSZip } = await import('jszip');
      if (!this.current(scope) || sequence !== this.zipSequence) return;
      const zip = new JSZip();
      const names = new Set<string>();
      for (const result of results) {
        if (result.status !== 'succeeded') continue;
        const { output } = result;
        const name = this.safeFilename(output.name);
        const dot = name.lastIndexOf('.');
        const base = dot > 0 ? name.slice(0, dot) : name;
        const extension = dot > 0 ? name.slice(dot) : '';
        let candidate = name;
        for (let index = 2; names.has(candidate.toLowerCase()); index++) {
          candidate = `${base}-${index}${extension}`;
        }
        names.add(candidate.toLowerCase());
        zip.file(candidate, output.data);
      }
      const archive = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      if (this.current(scope) && sequence === this.zipSequence) this.download(archive, 'pockly-results.zip');
    } catch {
      if (this.current(scope) && sequence === this.zipSequence) this.show('zipFailed', true);
    } finally {
      if (this.current(scope) && sequence === this.zipSequence) this.makingZip.set(false);
    }
  }

  private async execute(snapshot: BatchSnapshot, indices: number[]): Promise<void> {
    const controller = new AbortController();
    const startedAt = new Date().toISOString();
    const scope = this.scope();
    this.activeRun = controller;
    this.running.set(true);
    this.notice.set(null);
    this.progress.set({ completed: 0, total: indices.length, step: 0, steps: snapshot.workflow.steps.length });
    try {
      const items = await runBatch(snapshot.workflow, indices.map((index) => snapshot.inputs[index]), {
        limits: snapshot.limits,
        signal: controller.signal,
        onProgress: (progress) => {
          if (this.activeRun === controller && this.current(scope)) this.progress.set(progress);
        },
      });
      if (this.activeRun !== controller || !this.current(scope)) return;
      const updated = new Map(this.results().map((result) => [result.index, result]));
      for (const item of items) {
        const index = indices[item.index];
        updated.set(index, { ...item, index });
      }
      this.results.set([...updated.values()].sort((a, b) => a.index - b.index));
      const metadata: RunMetadata = {
        id: crypto.randomUUID(),
        workflowId: snapshot.workflowId,
        startedAt,
        finishedAt: new Date().toISOString(),
        files: items.length,
        succeeded: items.filter((item) => item.status === 'succeeded').length,
        failed: items.filter((item) => item.status === 'failed').length,
        cancelled: items.filter((item) => item.status === 'cancelled').length,
      };
      try {
        await this.store.saveRun(scope, metadata);
        if (this.current(scope)) await this.refresh(scope);
      } catch {
        if (this.current(scope)) this.show('storageFailed', true);
      }
    } catch {
      if (this.current(scope) && this.activeRun === controller) this.show('badInput', true);
    } finally {
      if (this.activeRun === controller) {
        this.activeRun = null;
        this.running.set(false);
      }
    }
  }

  private resetScope(): void {
    this.activeRun?.abort();
    this.activeRun = null;
    this.lastRun = null;
    this.zipSequence++;
    this.running.set(false);
    this.writing.set(false);
    this.makingZip.set(false);
    this.pastedInput.set('');
    this.files.set([]);
    this.workflows.set([]);
    this.history.set([]);
    this.results.set([]);
    this.resultName.set('');
    this.selectedId.set(null);
    this.draft.set({ name: '', input: 'text', steps: [] });
    this.chosenTool.set('');
    this.notice.set(null);
    this.editorOpen.set(false);
    this.configurationOpen.set(false);
    this.canResume.set(false);
  }

  private current(scope: string): boolean {
    return !this.disposed && this.scope() === scope;
  }

  private async refresh(scope: string): Promise<void> {
    if (!this.current(scope)) return;
    const sequence = ++this.refreshSequence;
    try {
      const [workflows, history] = await Promise.all([this.store.listWorkflows(scope), this.store.listRuns(scope)]);
      if (!this.current(scope) || sequence !== this.refreshSequence) return;
      this.workflows.set(workflows);
      this.history.set(history);
    } catch {
      if (this.current(scope) && sequence === this.refreshSequence) this.show('storageFailed', true);
    }
  }

  private show(key: CopyKey, error = false): void {
    this.notice.set({ key, error });
  }

  private safeFilename(name: string): string {
    const basename = name.split(/[/\\]/).at(-1) ?? '';
    return Array.from(basename.replace(/[\u0000-\u001f<>:"|?*]/g, '_').replace(/^\.+/, '')).slice(0, 120).join('').trim() || 'pockly-result';
  }

  private download(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    try {
      anchor.click();
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
}
