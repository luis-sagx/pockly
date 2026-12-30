import { convertTextCase, formatJson, minifyJson, type TextCase } from '@pockly/shared';
import { transformImage } from './image-transform';
import type { ImageFormat } from './raster';
import { Localized, ToolDefinition, ToolRegistry, WorkflowError } from './workflow';

const label = (en: string, es: string): Localized => ({ en, es });

const caseModes: ReadonlyArray<{ value: TextCase; label: Localized }> = [
  { value: 'lowercase', label: label('Lowercase', 'Minúsculas') },
  { value: 'uppercase', label: label('Uppercase', 'Mayúsculas') },
  { value: 'title', label: label('Title case', 'Iniciales en mayúscula') },
  { value: 'sentence', label: label('Sentence case', 'Mayúsculas de oración') },
  { value: 'camel', label: label('Camel case', 'Camel case') },
  { value: 'snake', label: label('Snake case', 'Snake case') },
  { value: 'kebab', label: label('Kebab case', 'Kebab case') },
];

const outputFormats: ReadonlyArray<{ value: ImageFormat; label: Localized }> = [
  { value: 'image/webp', label: label('WebP', 'WebP') },
  { value: 'image/png', label: label('PNG', 'PNG') },
  { value: 'image/jpeg', label: label('JPEG', 'JPEG') },
];

const tools: readonly ToolDefinition[] = [
  {
    id: 'text-trim',
    label: label('Trim whitespace', 'Recortar espacios'),
    input: 'text',
    output: 'text',
    parameters: [],
    run: (input) => ({
      ...input,
      kind: 'text',
      data: String(input.data).trim(),
    }),
  },
  {
    id: 'text-case',
    label: label('Change case', 'Cambiar mayúsculas y minúsculas'),
    input: 'text',
    output: 'text',
    parameters: [
      {
        name: 'mode',
        label: label('Style', 'Estilo'),
        kind: 'choice',
        default: 'lowercase',
        options: caseModes,
      },
    ],
    run: (input, parameters) => ({
      ...input,
      kind: 'text',
      data: convertTextCase(String(input.data), parameters['mode'] as TextCase),
    }),
  },
  {
    id: 'json-validate',
    label: label('Validate JSON', 'Validar JSON'),
    input: 'json',
    output: 'json',
    parameters: [],
    run: (input) => ({
      ...input,
      kind: 'json',
      data: checkedJson(String(input.data)),
    }),
  },
  {
    id: 'json-format',
    label: label('Format JSON', 'Formatear JSON'),
    input: 'json',
    output: 'json',
    parameters: [
      {
        name: 'indent',
        label: label('Spaces', 'Espacios'),
        kind: 'number',
        default: 2,
        min: 0,
        max: 8,
      },
    ],
    run: (input, parameters) => ({
      ...input,
      kind: 'json',
      data: formatJson(checkedJson(String(input.data)), Number(parameters['indent'])),
    }),
  },
  {
    id: 'json-minify',
    label: label('Minify JSON', 'Minificar JSON'),
    input: 'json',
    output: 'json',
    parameters: [],
    run: (input) => ({
      ...input,
      kind: 'json',
      data: minifyJson(checkedJson(String(input.data))),
    }),
  },
  {
    id: 'json-to-csv',
    label: label('JSON to CSV', 'JSON a CSV'),
    input: 'json',
    output: 'text',
    parameters: [],
    run: (input) => ({
      name: withExtension(input.name, 'csv'),
      kind: 'text',
      data: jsonToCsv(checkedJson(String(input.data))),
    }),
  },
  {
    id: 'image-remove-background',
    label: label('Remove solid background', 'Eliminar fondo uniforme'),
    input: 'image',
    output: 'image',
    parameters: [
      {
        name: 'tolerance',
        label: label('Color tolerance', 'Tolerancia de color'),
        kind: 'number',
        default: 32,
        min: 0,
        max: 100,
      },
    ],
    run: async (input, parameters, signal) => ({
      kind: 'image',
      name: withExtension(input.name, 'png'),
      data: await transformImage(
        {
          image: input.data as Blob,
          format: 'image/png',
          removeBackgroundTolerance: Number(parameters['tolerance']),
        },
        signal,
      ),
    }),
  },
  {
    id: 'image-resize',
    label: label('Resize image', 'Redimensionar imagen'),
    input: 'image',
    output: 'image',
    parameters: [
      {
        name: 'width',
        label: label('Width (px)', 'Ancho (px)'),
        kind: 'number',
        default: 1200,
        min: 1,
        max: 4096,
      },
      {
        name: 'height',
        label: label('Height (px)', 'Alto (px)'),
        kind: 'number',
        default: 1200,
        min: 1,
        max: 4096,
      },
    ],
    run: async (input, parameters, signal) => ({
      kind: 'image',
      name: withExtension(input.name, 'png'),
      data: await transformImage(
        {
          image: input.data as Blob,
          format: 'image/png',
          width: Number(parameters['width']),
          height: Number(parameters['height']),
        },
        signal,
      ),
    }),
  },
  {
    id: 'image-convert',
    label: label('Convert image format', 'Convertir formato de imagen'),
    input: 'image',
    output: 'image',
    parameters: [
      {
        name: 'format',
        label: label('Format', 'Formato'),
        kind: 'choice',
        default: 'image/webp',
        options: outputFormats,
      },
    ],
    run: async (input, parameters, signal) => {
      const format = parameters['format'] as ImageFormat;
      return {
        kind: 'image',
        name: withExtension(input.name, format === 'image/jpeg' ? 'jpg' : format.slice(6)),
        data: await transformImage({ image: input.data as Blob, format }, signal),
      };
    },
  },
];

export const toolRegistry = new ToolRegistry(tools);

export function withExtension(name: string, extension: string): string {
  return name.replace(/\.[^.]+$/, '') + '.' + extension;
}

function checkedJson(text: string): string {
  // Cap size and nesting before formatting can magnify the input.
  if (text.length > 500 * 1024) {
    throw new WorkflowError('size', 'The JSON tool accepts up to 500 KiB of text.');
  }
  let depth = 0;
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character === '\\') index++;
      else if (character === '"') quoted = false;
    } else if (character === '"') {
      quoted = true;
    } else if (character === '{' || character === '[') {
      if (++depth > 64) throw new WorkflowError('json', 'The JSON has too many nested levels.');
    } else if (character === '}' || character === ']') {
      if (--depth < 0) throw new WorkflowError('json', 'The input is not valid JSON.');
    }
  }
  try {
    JSON.parse(text);
    return text;
  } catch {
    throw new WorkflowError('json', 'The input is not valid JSON.');
  }
}

function jsonToCsv(json: string): string {
  const input: unknown = JSON.parse(json);
  const rows = Array.isArray(input) ? input : [input];
  if (!rows.length) return '';
  if (!rows.every((row) => row !== null && typeof row === 'object' && !Array.isArray(row))) {
    throw new WorkflowError('json-table', 'CSV requires a JSON object or an array of objects.');
  }
  const columns = [...new Set(rows.flatMap(Object.keys))];
  if (columns.length * rows.length > 100_000) {
    throw new WorkflowError('size', 'This table is too large to export.');
  }
  const escapeCell = (value: unknown): string => {
    let cell =
      value === undefined || value === null
        ? ''
        : typeof value === 'object'
          ? JSON.stringify(value)
          : String(value);
    // Spreadsheet programs may otherwise interpret string cells as formulas.
    if (typeof value === 'string' && /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(cell)) cell = "'" + cell;
    return /[",\r\n]/.test(cell) ? '"' + cell.replaceAll('"', '""') + '"' : cell;
  };
  return [
    columns.map(escapeCell).join(','),
    ...rows.map((row: Record<string, unknown>) =>
      columns
        .map((column) => escapeCell(Object.hasOwn(row, column) ? row[column] : undefined))
        .join(','),
    ),
  ].join('\r\n');
}
