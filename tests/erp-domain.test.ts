import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, type PlanningBordAppHandle } from '../server/app.js';
import { classifyMutatingRoute } from '../server/licensePolicy.js';

interface TestCtx {
  handle: PlanningBordAppHandle;
  port: number;
  secret: string;
  ceoHeaders: Record<string, string>;
}

const cleanups: (() => Promise<void>)[] = [];

async function bootConfiguredApp(nowFn?: () => number): Promise<TestCtx> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tpb-dom-'));
  const secret = 'domain-test-secret-987654';
  const handle = createApp({
    dbPath: path.join(dir, 'workspace.db'),
    launchSecret: secret,
    strictLocalSecurity: true,
    disableDailyBackup: true,
    nowFn,
  });
  const server = http.createServer(handle.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as { port: number }).port;
  cleanups.push(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    handle.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const setupRes = await rawReq(port, '/api/setup/complete', {
    method: 'POST',
    headers: { 'X-TPB-Secret': secret },
    body: {
      companyName: 'Domain Corp',
      adminUsername: 'ceo',
      adminName: 'CEO Admin',
      adminEmail: 'ceo@domain.example',
      adminPassword: 'StrongCeoPassword1!',
      businessType: 'both',
    },
  });
  if (setupRes.status !== 200) {
    throw new Error(`Setup failed: ${JSON.stringify(setupRes.json)}`);
  }

  return {
    handle,
    port,
    secret,
    ceoHeaders: {
      'X-TPB-Secret': secret,
      Authorization: `Bearer ${setupRes.json.token}`,
    },
  };
}

function rawReq(
  port: number,
  reqPath: string,
  opts: { method?: string; headers?: Record<string, string>; body?: unknown } = {}
): Promise<{ status: number; json: any }> {
  return new Promise((resolve, reject) => {
    const payload = opts.body !== undefined ? JSON.stringify(opts.body) : undefined;
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: reqPath,
        method: opts.method || 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(payload ? { 'Content-Length': String(Buffer.byteLength(payload)) } : {}),
          ...(opts.headers || {}),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode || 0, json: JSON.parse(data) });
          } catch {
            resolve({ status: res.statusCode || 0, json: data });
          }
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

afterEach(async () => {
  while (cleanups.length > 0) {
    await cleanups.pop()!();
  }
});

describe('ERP Domain Rules & Exhaustive Route Policy', () => {
  it('classifies every registered mutating /api/* route in ROUTE_ACCESS_POLICY', async () => {
    const ctx = await bootConfiguredApp();
    const mutatingRoutes = ctx.handle.getRegisteredMutatingRoutes();
    expect(mutatingRoutes.length).toBeGreaterThan(20);

    const unclassified = mutatingRoutes.filter((r) => {
      const normalized = r.path.replace(/^\/api/, '') || '/';
      return classifyMutatingRoute(r.method, normalized) === null;
    });

    expect(unclassified, `Unclassified routes found: ${JSON.stringify(unclassified)}`).toEqual([]);
  });

  it('prevents duplicate Quote -> SO and SO -> Invoice conversions with 409', async () => {
    const ctx = await bootConfiguredApp();

    const quoteRes = await rawReq(ctx.port, '/api/quotes', {
      method: 'POST',
      headers: ctx.ceoHeaders,
      body: {
        clientName: 'Acme Buyer',
        title: 'Annual Retainer',
        amount: 12000,
        status: 'Approved',
      },
    });
    expect(quoteRes.status).toBe(200);
    const quoteId = quoteRes.json.id;

    // First conversion Quote -> SO succeeds
    const conv1 = await rawReq(ctx.port, `/api/quotes/${quoteId}/convert`, {
      method: 'POST',
      headers: ctx.ceoHeaders,
    });
    expect(conv1.status).toBe(200);
    const soId = conv1.json.salesOrder?.id ?? conv1.json.id;

    // Duplicate conversion Quote -> SO fails 409
    const convDup = await rawReq(ctx.port, `/api/quotes/${quoteId}/convert`, {
      method: 'POST',
      headers: ctx.ceoHeaders,
    });
    expect(convDup.status).toBe(409);

    // First conversion SO -> Invoice succeeds
    const inv1 = await rawReq(ctx.port, `/api/sales-orders/${soId}/create-invoice`, {
      method: 'POST',
      headers: ctx.ceoHeaders,
    });
    expect(inv1.status).toBe(200);

    // Duplicate conversion SO -> Invoice fails 409
    const invDup = await rawReq(ctx.port, `/api/sales-orders/${soId}/create-invoice`, {
      method: 'POST',
      headers: ctx.ceoHeaders,
    });
    expect(invDup.status).toBe(409);
  });

  it('validates balanced positive journal entries and rejects unbalanced or zero-sum entries', async () => {
    const ctx = await bootConfiguredApp();

    // Unbalanced rejected
    const badBalance = await rawReq(ctx.port, '/api/finance/journal-entries', {
      method: 'POST',
      headers: ctx.ceoHeaders,
      body: {
        description: 'Unbalanced JE',
        lines: [
          { accountCode: '1000', accountName: 'Cash', debit: 500, credit: 0 },
          { accountCode: '4000', accountName: 'Revenue', debit: 0, credit: 400 },
        ],
      },
    });
    expect(badBalance.status).toBe(400);

    // Zero-sum rejected
    const zeroSum = await rawReq(ctx.port, '/api/finance/journal-entries', {
      method: 'POST',
      headers: ctx.ceoHeaders,
      body: {
        description: 'Zero JE',
        lines: [
          { accountCode: '1000', accountName: 'Cash', debit: 0, credit: 0 },
          { accountCode: '4000', accountName: 'Revenue', debit: 0, credit: 0 },
        ],
      },
    });
    expect(zeroSum.status).toBe(400);

    // Balanced positive accepted
    const good = await rawReq(ctx.port, '/api/finance/journal-entries', {
      method: 'POST',
      headers: ctx.ceoHeaders,
      body: {
        description: 'Balanced JE',
        lines: [
          { accountCode: '1000', accountName: 'Cash', debit: 750, credit: 0 },
          { accountCode: '4000', accountName: 'Revenue', debit: 0, credit: 750 },
        ],
      },
    });
    expect(good.status).toBe(200);
  });

  it('updates stock and posts balanced GL (1400/2000) when receiving a purchase order', async () => {
    const ctx = await bootConfiguredApp();

    const prod = await rawReq(ctx.port, '/api/products', {
      method: 'POST',
      headers: ctx.ceoHeaders,
      body: {
        sku: 'PO-SKU-1',
        name: 'Steel Bolt',
        category: 'Parts',
        currentQuantity: 10,
        minimumStock: 2,
        costPrice: 4,
        unitPrice: 10,
      },
    });
    expect(prod.status).toBe(200);

    const po = await rawReq(ctx.port, '/api/purchase-orders', {
      method: 'POST',
      headers: ctx.ceoHeaders,
      body: {
        supplier: 'Steel Supply Inc',
        totalAmount: 200,
        lineItems: [{ productId: prod.json.id, name: 'Steel Bolt', quantity: 50, unitPrice: 4 }],
      },
    });
    expect(po.status).toBe(200);

    const receive = await rawReq(ctx.port, `/api/purchase-orders/${po.json.id}/receive`, {
      method: 'POST',
      headers: ctx.ceoHeaders,
    });
    expect(receive.status).toBe(200);

    const inv = await rawReq(ctx.port, '/api/products', { headers: ctx.ceoHeaders });
    expect(inv.json[0].currentQuantity).toBe(60);

    const fin = await rawReq(ctx.port, '/api/finance', { headers: ctx.ceoHeaders });
    const receiptJe = fin.json.journalEntries.find((je: any) => String(je.description || '').includes(po.json.poNumber));
    expect(receiptJe).toBeTruthy();
    const debit1400 = receiptJe.lines.find((l: any) => l.accountCode === '1400')?.debit;
    const credit2000 = receiptJe.lines.find((l: any) => l.accountCode === '2000')?.credit;
    expect(debit1400).toBe(200);
    expect(credit2000).toBe(200);
  });

  it('enforces read-only mode after trial expiry while still allowing export and license entry', async () => {
    let fakeNow = Date.parse('2026-01-01T00:00:00.000Z');
    const ctx = await bootConfiguredApp(() => fakeNow);

    // Advance 16 days past the 14-day trial
    fakeNow += 16 * 24 * 60 * 60 * 1000;

    // Creating a product is blocked with 403 READ_ONLY_MODE
    const blocked = await rawReq(ctx.port, '/api/products', {
      method: 'POST',
      headers: ctx.ceoHeaders,
      body: {
        sku: 'RO-1',
        name: 'Blocked Item',
        category: 'Test',
        quantity: 1,
        minQuantity: 1,
        costPrice: 1,
        unitPrice: 2,
      },
    });
    expect(blocked.status).toBe(403);
    expect(blocked.json.code).toBe('READ_ONLY_MODE');

    // Viewing and exporting remain allowed
    const viewOk = await rawReq(ctx.port, '/api/products', { headers: ctx.ceoHeaders });
    expect(viewOk.status).toBe(200);

    const exportOk = await rawReq(ctx.port, '/api/system/backups/export-all', { headers: ctx.ceoHeaders });
    expect(exportOk.status).toBe(200);
  });
});
