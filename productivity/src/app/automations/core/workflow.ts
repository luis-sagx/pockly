export type WorkflowKind = 'text' | 'json' | 'image';
export type ParameterValue = boolean | number | string;
export type Localized = { en: string; es: string };

export interface Workflow {
  name: string;
  input: WorkflowKind;
  steps: WorkflowStep[];
}

export interface WorkflowStep {
  tool: string;
  parameters: Record<string, ParameterValue>;
}

export type ParameterDefinition = { name: string; label: Localized } & (
  | { kind: 'number'; default: number; min: number; max: number }
  | { kind: 'boolean'; default: boolean }
  | {
      kind: 'choice';
      default: string;
      options: readonly { value: string; label: Localized }[];
    }
);

export type WorkflowOutput = { name: string } & (
  | { kind: 'text' | 'json'; data: string }
  | { kind: 'image'; data: Blob }
);

export interface ToolDefinition {
  id: string;
  label: Localized;
  input: WorkflowKind;
  output: WorkflowKind;
  parameters: readonly ParameterDefinition[];
  run(
    input: WorkflowOutput,
    parameters: Readonly<WorkflowStep['parameters']>,
    signal?: AbortSignal,
  ): WorkflowOutput | Promise<WorkflowOutput>;
}

export class ToolRegistry {
  readonly tools: readonly ToolDefinition[];
  readonly #byId: ReadonlyMap<string, ToolDefinition>;

  constructor(tools: readonly ToolDefinition[]) {
    this.#byId = new Map(tools.map((tool) => [tool.id, tool]));
    if (this.#byId.size !== tools.length) throw new Error('Duplicate automation tool ID.');
    this.tools = Object.freeze([...tools]);
  }

  get(id: string): ToolDefinition | undefined {
    return this.#byId.get(id);
  }
}

export type WorkflowErrorCode =
  | 'workflow'
  | 'tool'
  | 'incompatible'
  | 'parameters'
  | 'limits'
  | 'size'
  | 'input'
  | 'json'
  | 'json-table'
  | 'image'
  | 'image-size'
  | 'image-format'
  | 'tool-failed';

export class WorkflowError extends Error {
  constructor(
    readonly code: WorkflowErrorCode,
    message: string,
    readonly step?: number,
  ) {
    super(message);
  }
}

export const WORKFLOW_KINDS: readonly WorkflowKind[] = ['text', 'json', 'image'];
export const MAX_WORKFLOW_STEPS = 20;
export const MAX_WORKFLOW_NAME = 100;

function record(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  );
}

function keysAre(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

export function validateDefinition(value: unknown, registry: ToolRegistry): Workflow {
  if (!record(value) || !keysAre(value, ['name', 'input', 'steps'])) {
    throw new WorkflowError('workflow', 'Invalid workflow.');
  }
  const { name, input, steps } = value;
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.trim().length > MAX_WORKFLOW_NAME ||
    !WORKFLOW_KINDS.includes(input as WorkflowKind) ||
    !Array.isArray(steps) ||
    steps.length < 1 ||
    steps.length > MAX_WORKFLOW_STEPS
  ) {
    throw new WorkflowError('workflow', 'Give the workflow a name, an input and 1–20 steps.');
  }
  let currentKind = input as WorkflowKind;
  const validatedSteps = Array.from(steps, (step: unknown, index): WorkflowStep => {
    if (
      !record(step) ||
      !keysAre(step, ['tool', 'parameters']) ||
      typeof step['tool'] !== 'string'
    ) {
      throw new WorkflowError('tool', 'Invalid workflow step.', index);
    }
    const tool = registry.get(step['tool']);
    if (!tool) throw new WorkflowError('tool', 'Unknown tool.', index);
    if (tool.input !== currentKind) {
      throw new WorkflowError('incompatible', 'This step cannot read the previous output.', index);
    }
    const parameters = step['parameters'];
    if (
      !record(parameters) ||
      !keysAre(
        parameters,
        tool.parameters.map((item) => item.name),
      )
    ) {
      throw new WorkflowError('parameters', 'Unknown or invalid tool parameters.', index);
    }
    const entries = tool.parameters.map((definition) => {
      const argument = Object.hasOwn(parameters, definition.name)
        ? parameters[definition.name]
        : definition.default;
      if (!isParameterValue(definition, argument)) {
        throw new WorkflowError(
          'parameters',
          'A tool parameter is out of range or invalid.',
          index,
        );
      }
      return [definition.name, argument] as const;
    });
    currentKind = tool.output;
    return { tool: tool.id, parameters: Object.fromEntries(entries) };
  });
  return {
    name: name.trim(),
    input: input as WorkflowKind,
    steps: validatedSteps,
  };
}

function isParameterValue(
  definition: ParameterDefinition,
  value: unknown,
): value is ParameterValue {
  switch (definition.kind) {
    case 'number':
      return (
        typeof value === 'number' &&
        Number.isSafeInteger(value) &&
        value >= definition.min &&
        value <= definition.max
      );
    case 'boolean':
      return typeof value === 'boolean';
    case 'choice':
      return definition.options.some((item) => item.value === value);
  }
}
