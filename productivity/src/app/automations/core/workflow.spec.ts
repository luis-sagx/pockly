import { readWorkflowProposal, runBatch, ToolRegistry, validateWorkflow, Workflow } from './index';
import { removeSolidBackground } from './solid-background';

const workflow = (input: Workflow['input'], ...steps: Workflow['steps']): Workflow => ({
  name: 'Test flow',
  input,
  steps,
});

describe('automation engine', () => {
  it('executes a linear chain and validates optional defaults', async () => {
    const definition = workflow(
      'text',
      { tool: 'text-trim', parameters: {} },
      { tool: 'text-case', parameters: {} },
    );
    expect(validateWorkflow(definition).steps[1].parameters).toEqual({
      mode: 'lowercase',
    });
    const result = await runBatch(definition, [{ name: 'input.txt', data: '   ÁRBOL  \n' }]);
    expect(result).toMatchObject([
      { status: 'succeeded', output: { kind: 'text', data: 'árbol' } },
    ]);
  });

  it('rejects incompatible, unknown and misconfigured tools before execution', () => {
    expect(() =>
      validateWorkflow(
        workflow(
          'json',
          { tool: 'json-to-csv', parameters: {} },
          { tool: 'json-validate', parameters: {} },
        ),
      ),
    ).toThrow(expect.objectContaining({ code: 'incompatible', step: 1 }));
    expect(() =>
      validateWorkflow(workflow('image', { tool: 'image-resize', parameters: { width: 0 } })),
    ).toThrow(expect.objectContaining({ code: 'parameters', step: 0 }));
    expect(() =>
      validateWorkflow(
        workflow('image', {
          tool: 'image-convert',
          parameters: { payload: 'secret' },
        }),
      ),
    ).toThrow(expect.objectContaining({ code: 'parameters', step: 0 }));
    expect(() =>
      readWorkflowProposal(
        JSON.stringify(workflow('text', { tool: 'run-script', parameters: {} })),
      ),
    ).toThrow(expect.objectContaining({ code: 'tool', step: 0 }));
  });

  it('validates proposals as drafts through the same registry', () => {
    expect(
      readWorkflowProposal(
        JSON.stringify(workflow('image', { tool: 'image-convert', parameters: {} })),
      ).steps[0].parameters,
    ).toEqual({ format: 'image/webp' });
    expect(() => readWorkflowProposal('not json')).toThrow(/valid JSON/);
  });

  it('continues after a JSON failure and safely exports spreadsheet text', async () => {
    const result = await runBatch(
      workflow(
        'json',
        { tool: 'json-validate', parameters: {} },
        { tool: 'json-to-csv', parameters: {} },
      ),
      [
        { name: 'bad.json', data: '{]' },
        {
          name: 'ok.json',
          data: '[{"a":"=x"},{"b":"a,b","a":"hello\\"world"}]',
        },
      ],
    );

    expect(result).toMatchObject([
      { status: 'failed', name: 'bad.json', code: 'json' },
      {
        status: 'succeeded',
        name: 'ok.json',
        output: {
          name: 'ok.csv',
          data: 'a,b\r\n\'=x,\r\n"hello""world","a,b"',
        },
      },
    ]);
  });

  it('bounds concurrency and keeps output order even when completion is out of order', async () => {
    let active = 0;
    let peak = 0;
    const finished: number[] = [];
    const registry = new ToolRegistry([
      {
        id: 'test',
        label: { en: 'Test', es: 'Prueba' },
        input: 'text',
        output: 'text',
        parameters: [],
        run: async (input) => {
          peak = Math.max(peak, ++active);
          await new Promise<void>((resolve) => setTimeout(resolve, input.name === 'slow' ? 30 : 0));
          active--;
          return input;
        },
      },
    ]);

    const result = await runBatch(
      workflow('text', { tool: 'test', parameters: {} }),
      [
        { name: 'slow', data: '0' },
        { name: 'quick', data: '1' },
        { name: 'next', data: '2' },
      ],
      {
        registry,
        limits: { concurrency: 2 },
        onProgress: (progress) => {
          if (progress.status === 'succeeded') finished.push(progress.index);
        },
      },
    );

    expect(peak).toBe(2);
    expect(finished).toEqual([1, 2, 0]);
    expect(result.map(({ index, status }) => [index, status])).toEqual([
      [0, 'succeeded'],
      [1, 'succeeded'],
      [2, 'succeeded'],
    ]);
  });

  it('cancels work between steps and reports all queued inputs', async () => {
    const controller = new AbortController();
    const progress: string[] = [];
    const result = await runBatch(
      workflow(
        'text',
        { tool: 'text-trim', parameters: {} },
        { tool: 'text-trim', parameters: {} },
      ),
      [
        { name: 'a', data: 'a' },
        { name: 'b', data: 'b' },
      ],
      {
        signal: controller.signal,
        limits: { concurrency: 1 },
        onProgress: ({ status, step }) => {
          progress.push(status);
          if (status === 'running' && step === 2) controller.abort();
        },
      },
    );

    expect(progress).toEqual(['running', 'running', 'cancelled', 'cancelled']);
    expect(result).toMatchObject([{ status: 'cancelled' }, { status: 'cancelled' }]);
  });

  it('applies UTF-8 byte and count limits with useful file-level recovery', async () => {
    const definition = workflow('text', { tool: 'text-trim', parameters: {} });
    const inputs = [
      { name: 'e', data: 'é' },
      { name: 'a', data: 'a' },
    ];
    await expect(runBatch(definition, inputs, { limits: { maxFiles: 1 } })).rejects.toThrow(
      /number of files/,
    );
    await expect(runBatch(definition, inputs, { limits: { maxTotalBytes: 2 } })).rejects.toThrow(
      /total batch/,
    );
    expect(await runBatch(definition, inputs, { limits: { maxFileBytes: 1 } })).toMatchObject([
      { status: 'failed', code: 'size' },
      { status: 'succeeded' },
    ]);
  });

  it('removes a uniform border and preserves an enclosed similar color', () => {
    const width = 5;
    const height = 5;
    const colors = Array.from({ length: width * height }, (_, index) => {
      const border =
        index < width ||
        index > width * (height - 1) ||
        index % width === 0 ||
        index % width === width - 1;
      const white = border || index === 12;
      return white ? [250, 250, 250, 255] : [0, 0, 0, 255];
    });
    const data = new Uint8ClampedArray(colors.flat());
    removeSolidBackground({ width, height, data }, 0);
    expect(
      Array.from(data).filter((_, index) => index % 4 === 3 && data[index] === 0),
    ).toHaveLength(16);
    expect(data[12 * 4 + 3]).toBe(255);
  });
});
