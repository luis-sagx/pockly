import { toolRegistry } from './tools';
import {
  ToolRegistry,
  validateDefinition,
  WorkflowError,
  WorkflowErrorCode,
  WorkflowOutput,
} from './workflow';

export interface BatchInput {
  name: string;
  data: Blob | string;
}

export interface BatchLimits {
  maxFiles: number;
  maxFileBytes: number;
  maxTotalBytes: number;
  concurrency: number;
}

const MiB = 1024 * 1024;
export const DEFAULT_BATCH_LIMITS: Readonly<BatchLimits> = {
  maxFiles: 20,
  maxFileBytes: 10 * MiB,
  maxTotalBytes: 50 * MiB,
  concurrency: 2,
};

const HARD_LIMITS: Readonly<BatchLimits> = {
  maxFiles: 100,
  maxFileBytes: 32 * MiB,
  maxTotalBytes: 128 * MiB,
  concurrency: 4,
};

export interface BatchProgress {
  index: number;
  completed: number;
  total: number;
  step: number;
  steps: number;
  status: 'running' | BatchResult['status'];
}

export type BatchResult = { index: number; name: string } & (
  | { status: 'succeeded'; output: WorkflowOutput }
  | { status: 'failed'; error: string; code: WorkflowErrorCode }
  | { status: 'cancelled' }
);

export interface BatchOptions {
  signal?: AbortSignal;
  limits?: Partial<BatchLimits>;
  registry?: ToolRegistry;
  onProgress?: (progress: BatchProgress) => void;
}

export async function runBatch(
  definition: unknown,
  inputs: readonly BatchInput[],
  options: BatchOptions = {},
): Promise<BatchResult[]> {
  const { registry = toolRegistry, signal, onProgress } = options;
  const workflow = validateDefinition(definition, registry);
  const limits = { ...DEFAULT_BATCH_LIMITS, ...options.limits };
  const limitKeys = Object.keys(HARD_LIMITS) as Array<keyof BatchLimits>;
  for (const key of limitKeys) {
    if (!Number.isSafeInteger(limits[key]) || limits[key] < 1 || limits[key] > HARD_LIMITS[key]) {
      throw new WorkflowError('limits', 'A batch limit is outside the supported range.');
    }
  }

  if (!inputs.length || inputs.length > limits.maxFiles) {
    throw new WorkflowError('limits', 'Select a number of files within the configured limit.');
  }
  let totalInputBytes = 0;
  const sizes = inputs.map(({ data }) => {
    const size = byteLength(data, limits.maxTotalBytes);
    totalInputBytes += size;
    if (totalInputBytes > limits.maxTotalBytes) {
      throw new WorkflowError('size', 'The total batch input exceeds its size limit.');
    }
    return size;
  });

  const results = new Array<BatchResult>(inputs.length);
  let nextIndex = 0;
  let completed = 0;
  let outputBytes = 0;

  async function runNext(): Promise<void> {
    while (nextIndex < inputs.length) {
      const index = nextIndex++;
      const input = inputs[index];
      const name = sanitizeFilename(input.name);
      let step = 0;
      const progress = (status: BatchProgress['status']) => {
        onProgress?.({
          index,
          completed,
          total: inputs.length,
          step,
          steps: workflow.steps.length,
          status,
        });
      };

      let result: BatchResult;
      try {
        signal?.throwIfAborted();
        if (sizes[index] > limits.maxFileBytes) {
          throw new WorkflowError('size', 'The file exceeds its configured size limit.');
        }
        let value = await readInput(workflow.input, { name, data: input.data });
        for (const { tool, parameters } of workflow.steps) {
          step++;
          progress('running');
          // Allow cancellation and progress rendering between synchronous transforms.
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
          signal?.throwIfAborted();
          const adapter = registry.get(tool)!;
          value = await adapter.run(value, parameters, signal);
          if (value.kind !== adapter.output)
            throw new WorkflowError('tool-failed', 'A tool returned an unexpected type.');
          if (byteLength(value.data, limits.maxFileBytes) > limits.maxFileBytes) {
            throw new WorkflowError('size', 'The step output exceeds the configured size limit.');
          }
        }
        signal?.throwIfAborted();
        const size = byteLength(value.data, limits.maxTotalBytes);
        if (outputBytes + size > limits.maxTotalBytes) {
          throw new WorkflowError(
            'size',
            'The combined batch outputs exceed the total size limit.',
          );
        }
        outputBytes += size;
        result = {
          index,
          name,
          status: 'succeeded',
          output: { ...value, name: sanitizeFilename(value.name) },
        };
      } catch (error) {
        result = signal?.aborted
          ? { index, name, status: 'cancelled' }
          : {
              index,
              name,
              status: 'failed',
              error:
                error instanceof WorkflowError
                  ? error.message
                  : 'The tool could not finish this file.',
              code: error instanceof WorkflowError ? error.code : 'tool-failed',
            };
      }

      results[index] = result;
      completed++;
      progress(result.status);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limits.concurrency, inputs.length) }, runNext));
  return results;
}

function byteLength(value: Blob | string, maximum: number): number {
  if (typeof value !== 'string') return value.size;
  // UTF-8 is never shorter than the UTF-16 length. Skip allocation for obvious oversize.
  return value.length > maximum ? value.length : new TextEncoder().encode(value).byteLength;
}

async function readInput(kind: WorkflowOutput['kind'], input: BatchInput): Promise<WorkflowOutput> {
  if (kind === 'image') {
    if (typeof input.data === 'string')
      throw new WorkflowError('input', 'This workflow needs an image file.');
    return { name: input.name, kind, data: input.data };
  }
  if (typeof input.data === 'string') return { name: input.name, kind, data: input.data };
  try {
    const bytes = await input.data.arrayBuffer();
    return {
      name: input.name,
      kind,
      data: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
    };
  } catch {
    throw new WorkflowError('input', 'The file could not be read as UTF-8 text.');
  }
}

export function sanitizeFilename(filename: string): string {
  return (
    filename
      .replace(/[<>:"/\\|?*\p{Cc}\p{Cf}]/gu, '_')
      .replace(/^[. ]+|[. ]+$/g, '')
      .slice(0, 180) || 'output'
  );
}
