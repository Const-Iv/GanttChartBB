import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import { withQaWorkspaceViaApi, seedTimelineHelicopterQaState, openQaWorkspaceRoute } from './helpers';

test('Diagnostics-traffic: 100 real sequential edits', async ({ page, request }) => {
  test.setTimeout(900000);
  await withQaWorkspaceViaApi(page, request, async workspace => {
    await seedTimelineHelicopterQaState(request, workspace);
    await openQaWorkspaceRoute(page, workspace);
    const title = page.locator("[data-gantt-task-name-trigger='true']").first();
    await expect(title).toBeVisible();
    await page.waitForTimeout(16000);
    let bytes = 0; let actions = 0; let saved = 0; let gaps = 0; let batches = 0;
    const pending: Promise<void>[] = [];
    const measuredHeaders = (headers: Record<string,string>) => Object.entries(headers).reduce((sum,[key,value]) =>
      /^(x-diagnostic|x-diagnostics|x-request-id|x-client-release|access-control-expose-headers)/i.test(key) ? sum + key.length + value.length + 4 : sum, 0);
    page.on('request', req => {
      if (!req.url().includes('/api/')) return;
      if (!req.url().includes('/diagnostics/events')) { bytes += measuredHeaders(req.headers()); return; }
      pending.push(req.allHeaders().then(headers => { bytes += Object.entries(headers).reduce((sum, [key, value]) => sum + key.length + value.length + 4, 0) + req.method().length + req.url().length; }));
      const body = req.postData() ?? ''; bytes += Buffer.byteLength(body); batches++;
      const payload = JSON.parse(body);
      for (const event of payload.events) {
        if (event.event === 'workspace.edit') actions++;
        if (event.event === 'autosave.finished') saved++;
        if (event.event === 'client.gap') gaps++;
      }
    });
    page.on('response', response => {
      if (response.url().includes('/api/')) pending.push(response.allHeaders().then(headers => {
        bytes += response.url().includes('/diagnostics/events')
          ? Object.entries(headers).reduce((sum, [key, value]) => sum + key.length + value.length + 4, 0) + 3
          : measuredHeaders(headers);
      }));
    });
    const started = Date.now();
    for (let i = 0; i < 100; i++) {
      await title.click();
      const editor = page.locator("[data-gantt-task-name-editor='true']").first();
      await editor.fill(`QA traffic ${i}`); await editor.press('Enter');
      await expect(title).toHaveText(`QA traffic ${i}`);
      await page.waitForTimeout(300);
      if ((i + 1) % 20 === 0) console.log("TRAFFIC_PROGRESS", JSON.stringify({edits:i+1,elapsedMs:Date.now()-started,bytes,actions,gaps}));
    }
    await expect.poll(() => actions, { timeout: 45000 }).toBeGreaterThanOrEqual(100);
    await expect.poll(() => saved, { timeout: 30000 }).toBeGreaterThan(0);
    await page.waitForTimeout(16000); await Promise.all(pending);
    const result = { realEdits: 100, capturedActions: actions, confirmedSaves: saved, gaps, batches, bytesIncludingDiagnosticHeaders: bytes, bytesPerEdit: bytes / 100 };
    await fs.writeFile('tmp/diagnostics-real-traffic.json', JSON.stringify(result, null, 2));
    expect(gaps).toBe(0); expect(result.bytesPerEdit).toBeLessThanOrEqual(2048);
    console.log('DIAGNOSTICS_REAL_TRAFFIC', JSON.stringify(result));
  });
});
