import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { getDatabase, resetDatabase, setTestDatabase } from '../../db';

async function main(): Promise<void> {
  process.env.API_ACCESS_TOKEN = '';
  process.env.RESEARCH_WORKER_ENABLED = 'false';
  const { createServer } = await import('../../server');
  setTestDatabase(':memory:');
  const db = getDatabase();
  db.addLeadWithEvidence(
    {
      name: 'Dashboard Test Dentist',
      category: 'dentist',
      description: 'Public dental services in Bengaluru',
      source: 'dashboard-test',
      website: 'javascript:alert(1)',
      metadata: { providerAttribution: { label: 'Powered by Geoapify', url: 'https://www.geoapify.com/' } }
    },
    {
      taskId: 'dashboard-evidence-task',
      provider: 'fixture-provider',
      discoveryUrl: 'https://example.test',
      fetchedUrl: 'https://example.test/dentist',
      fetchedAt: '2026-12-17T00:00:00.000Z',
      crawlSuccess: true,
      pageTitle: 'Dashboard evidence fixture',
      contentSha256: 'dashboard-evidence-sha256',
      structuredEntities: [{ type: 'LocalBusiness', name: 'Dashboard Test Dentist' }],
      fieldEvidence: { name: { sourceFormat: 'json-ld', pointer: 'structuredData[0].properties.name' } },
      extractorVersion: 'agos-content-extractor/1',
      securityDecisions: { redirects: 'disabled', privateNetworkAccess: 'denied' }
    }
  );

  const app = await createServer();
  const directSearch = await app.inject({ method: 'GET', url: '/leads?limit=100&search=dentist' });
  assert.equal(JSON.parse(directSearch.body).length, 1, 'dashboard fixture must be searchable through the actual API');
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    const address = await app.listen({ port: 0, host: '127.0.0.1' });
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    await page.goto(address, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#health')?.textContent === 'Online');
    assert.equal(await page.locator('#leadCount').textContent(), '0', 'no discovery providers should be enabled by default');

    await page.locator('#query').fill('dentists');
    await page.locator('#location').fill('Bengaluru, India');
    await page.locator('#researchForm button[type="submit"]').click();
    await page.waitForFunction(() => document.querySelector('#notice')?.textContent?.includes('Research task submitted.'));
    await page.waitForFunction(() => (document.querySelector('#tasks')?.textContent || '').includes('dentists'));
    assert.match(await page.locator('#tasks').textContent() || '', /Status: (completed|failed|processing|pending)/);

    await page.locator('#search').fill('dentist');
    await page.locator('#searchForm button[type="submit"]').click();
    await page.waitForTimeout(100);
    const renderedResults = await page.locator('#leads').textContent();
    if (!renderedResults?.includes('Dashboard Test Dentist')) {
      const browserApiResults = await page.evaluate(async () => fetch('/leads?limit=100&search=dentist').then(response => response.json()));
      throw new Error('Dashboard search did not render its API results. API=' + JSON.stringify(browserApiResults) + '; pageErrors=' + pageErrors.join(' | ') + '; notice=' + await page.locator('#notice').textContent());
    }
    assert.equal(await page.locator('#leads a[href^="javascript:"]').count(), 0, 'unsafe javascript: website links must not be rendered');
    assert.match(await page.locator('#leads').textContent() || '', /Powered by Geoapify/);
    assert.match(await page.locator('#leads').textContent() || '', /OpenStreetMap contributors/);
    await page.locator('#leads').getByRole('button', { name: 'Inspect evidence' }).click();
    await page.waitForFunction(() => (document.querySelector('#evidence')?.textContent || '').includes('dashboard-evidence-sha256'));
    const evidenceText = await page.locator('#evidence').textContent();
    assert.match(evidenceText || '', /fixture-provider/);
    assert.match(evidenceText || '', /agos-content-extractor\/1/);
    assert.match(evidenceText || '', /structuredData\[0\]\.properties\.name/);
    assert.match(evidenceText || '', /privateNetworkAccess/);
    assert.match(evidenceText || '', /https:\/\/example\.test\/dentist/);
    assert.deepEqual(pageErrors, [], 'dashboard JavaScript should not throw browser errors');

    await page.close();
    console.log('Dashboard browser end-to-end test passed: health, research submission, task status, result search and evidence inspection');
  } finally {
    if (browser) await browser.close();
    await app.close();
    resetDatabase();
    delete process.env.API_ACCESS_TOKEN;
    delete process.env.RESEARCH_WORKER_ENABLED;
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
