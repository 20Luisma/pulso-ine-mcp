import { expect, test } from '@playwright/test';

test('opens private feedback widget, submits message, and closes via Escape without CSP errors', async ({
  page
}) => {
  const consoleErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  await page.route('**/api/feedback', async (route) => {
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, id: 'fb-e2e-pulso' })
    });
  });

  await page.goto('/');
  await expect(page.locator('footer a[href="https://www.creawebes.com/"]')).toBeVisible();
  await expect(page.locator('footer a[href="https://mcp.creawebes.com/"]')).toBeVisible();
  await page.locator('#cw-feedback-trigger').click();
  await expect(page.locator('#cw-feedback-modal')).toBeVisible();
  await page.locator('#cw-fb-type').selectOption('sugerencia');
  await page.locator('#cw-fb-message').fill('Sugerencia de prueba E2E para Pulso Inmobiliario INE.');
  await page.locator('#cw-feedback-submit').click();
  await expect(page.locator('#cw-fb-status')).toContainText('Recibido en el buzón privado');

  await page.keyboard.press('Escape');
  await expect(page.locator('#cw-feedback-modal')).toBeHidden();
  expect(consoleErrors).toEqual([]);
});
