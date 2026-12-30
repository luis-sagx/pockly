import type { Workflow } from './core';

interface AutomationTemplate {
  id: string;
  category: { en: string; es: string };
  name: { en: string; es: string };
  definition: Omit<Workflow, 'name'>;
}

export const AUTOMATION_TEMPLATES: readonly AutomationTemplate[] = [
  {
    id: 'webp',
    category: { en: 'Images', es: 'Imágenes' },
    name: { en: 'Remove a solid background and export WebP', es: 'Quitar un fondo uniforme y exportar WebP' },
    definition: {
      input: 'image',
      steps: [
        { tool: 'image-remove-background', parameters: { tolerance: 32 } },
        { tool: 'image-resize', parameters: { width: 1200, height: 1200 } },
        { tool: 'image-convert', parameters: { format: 'image/webp' } },
      ],
    },
  },
  {
    id: 'compact-json',
    category: { en: 'Software development', es: 'Desarrollo de software' },
    name: { en: 'Validate and minify JSON', es: 'Validar y minificar JSON' },
    definition: {
      input: 'json',
      steps: [
        { tool: 'json-validate', parameters: {} },
        { tool: 'json-minify', parameters: {} },
      ],
    },
  },
  {
    id: 'clean-text',
    category: { en: 'Text processing', es: 'Procesamiento de texto' },
    name: { en: 'Trim and lowercase text', es: 'Recortar texto y pasar a minúsculas' },
    definition: {
      input: 'text',
      steps: [
        { tool: 'text-trim', parameters: {} },
        { tool: 'text-case', parameters: { mode: 'lowercase' } },
      ],
    },
  },
  {
    id: 'csv-from-json',
    category: { en: 'Data transformation', es: 'Transformación de datos' },
    name: { en: 'Convert JSON to a CSV table', es: 'Convertir JSON a una tabla CSV' },
    definition: {
      input: 'json',
      steps: [
        { tool: 'json-validate', parameters: {} },
        { tool: 'json-to-csv', parameters: {} },
      ],
    },
  },
  {
    id: 'clean-note',
    category: { en: 'Productivity', es: 'Productividad' },
    name: { en: 'Trim a note or checklist', es: 'Recortar una nota o lista' },
    definition: {
      input: 'text',
      steps: [{ tool: 'text-trim', parameters: {} }],
    },
  },
];
