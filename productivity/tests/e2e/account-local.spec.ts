import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';

const appUrl = process.env['POCKLY_TEST_URL'];
const backendUrl = process.env['POCKLY_AMPLIFY_TEST_URL'];
const mailpitUrl = process.env['POCKLY_MAILPIT_TEST_URL'];

function loopbackOrigin(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.href !== url.origin + '/') {
    throw new Error('Account integration tests require plain loopback origins.');
  }
  return url.origin;
}

async function findMailLink(
  request: APIRequestContext, mailpit: string, backend: string, recipient: string, path: string,
): Promise<string> {
  const query = new URLSearchParams({ query: 'to:' + recipient });
  let found = '';
  await expect.poll(async () => {
    const inbox = await request.get(mailpit + '/api/v1/search?' + query, { maxRedirects: 0 });
    if (!inbox.ok()) return false;
    const { messages = [] } = await inbox.json();
    for (const message of messages) {
      const payload = await request.get(mailpit + '/view/' + encodeURIComponent(message.ID) + '.html', {
        maxRedirects: 0,
      });
      if (!payload.ok()) continue;
      for (const [, href] of (await payload.text()).matchAll(/href=["']([^"']+)["']/g)) {
        const link = new URL(href.replaceAll('&amp;', '&'), backend);
        const hasToken = path === '/auth/reset-password'
          ? link.pathname.startsWith(path + '/')
          : link.pathname === path && link.searchParams.has('token');
        if (link.origin === backend && hasToken) {
          found = link.href;
          return true;
        }
      }
    }
    return false;
  }, { timeout: 12000, message: 'Wait for an email in the local Mailpit inbox' }).toBe(true);
  return found;
}

async function fillPrivate(input: Locator, value: string): Promise<void> {
  await expect(input).toBeVisible();
  await input.fill(value);
}

async function followPrivateLink(page: Page, link: string, accountUrl: string): Promise<void> {
  await page.goto('about:blank');
  await page.evaluate((href) => { location.assign(href); }, link);
  await page.waitForURL((url) => url.origin + url.pathname === accountUrl, { timeout: 8000 });
}

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test.describe('Amplify Gen 3 local accounts', () => {
  test.skip(!appUrl || !backendUrl || !mailpitUrl, 'Set the local app, Amplify and Mailpit URLs.');

  test('verifies email, syncs a profile, resets a password and deletes an account', async ({ page, request }) => {
    test.setTimeout(65000);
    const accountUrl = loopbackOrigin(appUrl!) + '/account';
    const backend = loopbackOrigin(backendUrl!);
    const mailpit = loopbackOrigin(mailpitUrl!);
    const email = 'pockly-e2e-' + randomUUID() + '@example.test';
    const password = 'Local-only-' + randomUUID();
    const newPassword = 'Local-only-' + randomUUID();
    const signIn = page.getByRole('button', { name: 'Sign in', exact: true });
    const signOut = page.locator('header').getByRole('button', { name: 'Sign out', exact: true });
    const requestDeletion = page.getByRole('button', { name: 'Send account deletion link', exact: true });
    const deletionInput = page.getByLabel('Confirmation link from your email');
    const profile = page.getByRole('heading', { name: 'Profile', exact: true });

    await page.goto(accountUrl);
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await page.getByLabel('Display name').fill('Pockly local test');
    await fillPrivate(page.getByLabel('Email address'), email);
    await fillPrivate(page.getByLabel('Password', { exact: true }), password);
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Check your email to verify');
    await followPrivateLink(page, await findMailLink(request, mailpit, backend, email, '/auth/verify-email'), accountUrl);

    await expect(signIn.or(profile)).toBeVisible();
    if (await signIn.isVisible()) {
      await fillPrivate(page.getByLabel('Email address'), email);
      await fillPrivate(page.getByLabel('Password', { exact: true }), password);
      await signIn.click();
    }
    await expect(profile).toBeVisible();
    await expect(signOut).toBeVisible();
    await expect(requestDeletion).toBeHidden();
    await expect(deletionInput).toBeHidden();
    await page.getByLabel('Display name').fill('Verified profile');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Saved.');
    await page.getByRole('checkbox', { name: 'Automations', exact: true }).check();
    await expect(page.getByRole('status')).toHaveText('Saved.');
    await page.getByRole('button', { name: 'Sync workflows and history', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Workflows and history are in sync.');

    await signOut.click();
    await page.getByRole('button', { name: 'Forgot your password?', exact: true }).click();
    await fillPrivate(page.getByLabel('Email address'), email);
    await page.getByRole('button', { name: 'Forgot your password?', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('reset link');
    const resetLink = await findMailLink(request, mailpit, backend, email, '/auth/reset-password');
    await followPrivateLink(page, resetLink, accountUrl);
    await fillPrivate(page.getByLabel('New password', { exact: true }), newPassword);
    await page.getByRole('button', { name: 'Set a new password', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Password updated');
    await fillPrivate(page.getByLabel('Email address'), email);
    await fillPrivate(page.getByLabel('Password', { exact: true }), newPassword);
    await signIn.click();
    await expect(profile).toBeVisible();

    await page.locator('summary').filter({ hasText: 'Delete account' }).press('Enter');
    await requestDeletion.click();
    await expect(page.getByRole('status')).toContainText('confirm deletion');
    await fillPrivate(
      deletionInput,
      await findMailLink(request, mailpit, backend, email, '/auth/delete-user/callback'),
    );
    await page.getByRole('button', { name: 'Confirm account deletion', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Your account data was removed from this device.');
    await fillPrivate(page.getByLabel('Email address'), email);
    await fillPrivate(page.getByLabel('Password', { exact: true }), newPassword);
    await signIn.click();
    await expect(page.getByRole('alert')).toContainText('Sign-in failed');
  });
});
