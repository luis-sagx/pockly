import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import JSZip from 'jszip';

test.beforeEach(async ({ page }) => {
  await page.route('**/amplify-config.json', (route) => route.fulfill({ status: 404 }));
});

test('saves a workflow locally and runs it without a connection', async ({ page, context }) => {
  await page.goto('/automations');
  await expect(page.getByRole('heading', { name: 'Pockly Automations' })).toBeVisible();
  await page.getByRole('button', { name: 'Trim and lowercase text', exact: true }).click();
  const name = page.getByLabel('Workflow name');
  const configuration = page.getByText('Edit configuration', { exact: true });
  await expect(name).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Run workflow' })).toBeFocused();
  await configuration.click();
  await name.fill('Clean release notes');
  await page.getByRole('button', { name: 'Save workflow' }).click();
  await expect(page.getByRole('status')).toHaveText('Workflow saved.');

  await page.reload();
  await page.getByRole('button', { name: 'Clean release notes' }).click();
  await expect(name).toBeHidden();
  await configuration.click();
  await expect(name).toHaveValue('Clean release notes');
  await configuration.click();
  await expect(name).toBeHidden();
  await context.setOffline(true);
  await page.getByLabel('Paste input').fill('  READY TO SHIP  ');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.getByText('Preview result').click();
  await expect(page.locator('pre')).toHaveText('ready to ship');
});

test('opens the configuration for a blank workflow and remembers when it is collapsed', async ({ page }) => {
  await page.goto('/automations');
  await page.getByRole('button', { name: 'Start from scratch' }).click();
  const configuration = page.getByText('Edit configuration', { exact: true });
  const name = page.getByLabel('Workflow name');
  await expect(name).toBeVisible();
  await expect(configuration).toBeFocused();
  await configuration.press('Enter');
  await expect(name).toBeHidden();
  await page.getByRole('button', { name: 'Back to workflows' }).click();
  await page.getByRole('button', { name: 'Continue editing' }).click();
  await expect(name).toBeHidden();
  await configuration.press('Space');
  await expect(name).toBeVisible();
});

test('reports one invalid JSON file and exports the successful item', async ({ page }) => {
  await page.goto('/automations');
  await page.getByRole('button', { name: 'Validate and minify JSON' }).click();
  await page.getByLabel('Files', { exact: true }).setInputFiles([
    { name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"broken"') },
    { name: 'valid.json', mimeType: 'application/json', buffer: Buffer.from('{ "count": 1 }') },
  ]);
  await page.getByRole('button', { name: 'Run', exact: true }).click();

  await expect(page.getByText('This input contains invalid JSON.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry unsuccessful items' })).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download ZIP' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('pockly-results.zip');
  const archive = await JSZip.loadAsync(await readFile(await download.path()));
  expect(Object.keys(archive.files)).toEqual(['valid.json']);
  expect(await archive.file('valid.json')?.async('string')).toBe('{"count":1}');
});

test('processes images in the Spanish builder and keeps duplicate filenames distinct', async ({ page }) => {
  await page.goto('/es/automations');
  await page.getByRole('button', { name: 'Quitar un fondo uniforme y exportar WebP' }).click();
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    const context = canvas.getContext('2d')!;
    context.fillStyle = 'white';
    context.fillRect(0, 0, 8, 8);
    context.fillStyle = 'black';
    context.fillRect(2, 2, 4, 4);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.getByLabel('Archivos', { exact: true }).setInputFiles(
    Array.from({ length: 2 }, () => ({
      name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64'),
    })),
  );
  await page.getByRole('button', { name: 'Ejecutar', exact: true }).click();

  const zip = page.getByRole('button', { name: 'Descargar ZIP' });
  await expect(zip).toBeEnabled();
  const downloadPromise = page.waitForEvent('download');
  await zip.click();
  const download = await downloadPromise;
  const archive = await JSZip.loadAsync(await readFile(await download.path()));
  expect(Object.keys(archive.files)).toEqual(['sample.webp', 'sample-2.webp']);
  expect((await archive.file('sample.webp')!.async('nodebuffer')).subarray(8, 12).toString()).toBe('WEBP');
});

test('keeps the Spanish account redirect and presents local-only mode', async ({ page }) => {
  await page.goto('/es/sign-in');
  await expect(page).toHaveURL(/\/es\/account\/?$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/cuenta/i);
});
