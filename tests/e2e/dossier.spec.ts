import { expect, test } from '@playwright/test';

test.describe('Pulso Inmobiliario INE — Ficha de Zona Oficial', () => {
  test('carga la interfaz institucional, muestra indicadores verificables y el Inspector MCP', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page).toHaveTitle(/Pulso Inmobiliario INE/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page.getByRole('heading', { level: 1, name: 'Pulso Inmobiliario INE' })).toBeVisible();

    await expect(page.getByLabel('Comunidad Autónoma')).toBeVisible();
    await expect(page.getByLabel('Provincia')).toBeVisible();
    await expect(page.getByLabel('Municipio (Código INE)')).toBeVisible();

    await expect(page.locator('#ficha-section')).toBeVisible();
    await expect(page.locator('.methodology-note')).toBeVisible();
    await expect(page.locator('#indicadores-municipio .indicator-card')).toHaveCount(4);
    await expect(page.locator('#indicadores-mercado .indicator-card')).toHaveCount(3);

    const ineLinks = page.locator('.indicator-source a[href^="https://www.ine.es/"]');
    await expect(ineLinks).toHaveCount(7);

    await page.locator('#titulo-inspector').click();
    await expect(page.locator('#inspector-tbody tr')).toHaveCount(5);
    await expect(page.locator('#inspector-tbody')).toContainText('ine_select_operation');
    await expect(page.locator('#inspector-tbody')).toContainText('ine_select_multiple_table_data');

    await page.getByLabel('Comunidad Autónoma').selectOption('Cataluña');
    await page.getByLabel('Provincia').selectOption('Barcelona');
    await page.getByLabel('Municipio (Código INE)').selectOption('08205');
    await page.getByRole('button', { name: 'Consultar Ficha Oficial' }).click();

    await expect(page.locator('#titulo-ficha')).toHaveText('Sant Cugat del Vallès');
    await expect(page.locator('#ficha-codigo')).toHaveText('08205');

    const searchInput = page.getByLabel(/Búsqueda rápida en toda España/);
    await searchInput.fill('Madrid');
    const firstResult = page.locator('#search-results button').first();
    await expect(firstResult).toBeVisible();
    await searchInput.press('ArrowDown');
    await expect(firstResult).toHaveAttribute('aria-selected', 'true');
    await searchInput.press('Enter');
    await expect(page.locator('#ficha-codigo')).toHaveText('28079');
  });

  test('caminos negativos devuelven 400 y 404 correctamente', async ({ request }) => {
    const invalidRes = await request.get('/api/dossier?municipio=INVALID');
    expect(invalidRes.status()).toBe(400);

    const notFoundRes = await request.get('/ruta-que-no-existe');
    expect(notFoundRes.status()).toBe(404);
  });
});
