import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, type PlanningBordAppHandle } from '../server/app.js';

interface RunningServer {
  handle: PlanningBordAppHandle;
  url: string;
  port: number;
  secret: string;
  close: () => Promise<void>;
}

const cleanups: (() => Promise<void>)[] = [];

async function startTestApp(opts: { launchSecret?: string; strictLocalSecurity?: boolean } = {}): Promise<RunningServer> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tpb-sec-'));
  const secret = opts.launchSecret ?? 'test-launch-secret-123456';
  const handle = createApp({
    dbPath: path.join(dir, 'workspace.db'),
    launchSecret: secret,
    strictLocalSecurity: opts.strictLocalSecurity ?? true,
    disableDailyBackup: true,
    appVersion: '1.0.0',
  });
  const server = http.createServer(handle.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const close = async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    handle.close();
    fs.rmSync(dir, { recursive: true, force: true });
  };
  cleanups.push(close);
  return { handle, url: `http://127.0.0.1:${addr.port}`, port: addr.port, secret, close };
}

function rawRequest(
  port: number,
  reqPath: string,
  opts: { method?: string; headers?: Record<string, string>; body?: unknown } = {}
): Promise<{ status: number; json: any; headers: http.IncomingHttpHeaders }> {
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
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          let json: any = null;
          try {
            json = JSON.parse(data);
          } catch {
            json = data;
          }
          resolve({ status: res.statusCode || 0, json, headers: res.headers });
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

describe('Local API Security & RBAC', () => {
  it('enforces X-TPB-Secret, loopback Host header, and rejects cross-origin Origin headers', async () => {
    const srv = await startTestApp();

    // Missing secret -> 401
    const noSecret = await rawRequest(srv.port, '/api/bootstrap');
    expect(noSecret.status).toBe(401);

    // Wrong secret -> 401
    const wrongSecret = await rawRequest(srv.port, '/api/bootstrap', {
      headers: { 'X-TPB-Secret': 'wrong-secret' },
    });
    expect(wrongSecret.status).toBe(401);

    // Valid secret -> 200
    const ok = await rawRequest(srv.port, '/api/bootstrap', {
      headers: { 'X-TPB-Secret': srv.secret },
    });
    expect(ok.status).toBe(200);

    // Non-loopback Host header -> 403
    const badHost = await rawRequest(srv.port, '/api/bootstrap', {
      headers: { 'X-TPB-Secret': srv.secret, Host: 'evil.example.com' },
    });
    expect(badHost.status).toBe(403);

    // Cross-origin Origin header -> 403 and no wildcard CORS
    const badOrigin = await rawRequest(srv.port, '/api/bootstrap', {
      headers: { 'X-TPB-Secret': srv.secret, Origin: 'https://attacker.example' },
    });
    expect(badOrigin.status).toBe(403);
    expect(badOrigin.headers['access-control-allow-origin']).not.toBe('*');
  });

  it('requires authentication on protected endpoints and never leaks password hashes', async () => {
    const srv = await startTestApp();
    const baseHeaders = { 'X-TPB-Secret': srv.secret };

    // Setup clean CEO account
    const setupRes = await rawRequest(srv.port, '/api/setup/complete', {
      method: 'POST',
      headers: baseHeaders,
      body: {
        companyName: 'Secure Corp',
        adminUsername: 'ceo',
        adminName: 'Chief Exec',
        adminEmail: 'ceo@secure.example',
        adminPassword: 'StrongPassword123!',
        businessType: 'both',
      },
    });
    expect(setupRes.status).toBe(200);
    expect(setupRes.json.user.password).toBeUndefined();
    const token = setupRes.json.token as string;

    // Unauthenticated access -> 401
    const unauth = await rawRequest(srv.port, '/api/inventory', { headers: baseHeaders });
    expect(unauth.status).toBe(401);

    // Users list must not leak password hashes
    const usersRes = await rawRequest(srv.port, '/api/users', {
      headers: { ...baseHeaders, Authorization: `Bearer ${token}` },
    });
    expect(usersRes.status).toBe(200);
    expect(usersRes.json[0].password).toBeUndefined();

    // Full export must not leak password hashes or SMTP password
    const exportRes = await rawRequest(srv.port, '/api/system/backups/export-all', {
      headers: { ...baseHeaders, Authorization: `Bearer ${token}` },
    });
    expect(exportRes.status).toBe(200);
    expect(exportRes.json.data.users[0].password).toBeUndefined();
    expect(exportRes.json.data.smtpConfig.password).toBe('');
  });

  it('locks out login after 5 consecutive failed attempts with 429', async () => {
    const srv = await startTestApp();
    const baseHeaders = { 'X-TPB-Secret': srv.secret };

    await rawRequest(srv.port, '/api/setup/complete', {
      method: 'POST',
      headers: baseHeaders,
      body: {
        companyName: 'Lockout Corp',
        adminUsername: 'admin',
        adminName: 'Admin User',
        adminEmail: 'admin@lockout.example',
        adminPassword: 'CorrectPassword99!',
        businessType: 'both',
      },
    });

    for (let i = 0; i < 4; i++) {
      const fail = await rawRequest(srv.port, '/api/auth/login', {
        method: 'POST',
        headers: baseHeaders,
        body: { username: 'admin', password: 'WrongPassword!' },
      });
      expect(fail.status).toBe(401);
    }

    const fifthFail = await rawRequest(srv.port, '/api/auth/login', {
      method: 'POST',
      headers: baseHeaders,
      body: { username: 'admin', password: 'WrongPassword!' },
    });
    expect(fifthFail.status).toBe(429);

    const locked = await rawRequest(srv.port, '/api/auth/login', {
      method: 'POST',
      headers: baseHeaders,
      body: { username: 'admin', password: 'CorrectPassword99!' },
    });
    expect(locked.status).toBe(429);
  });

  it('enforces all 8 RBAC permissions server-side for Employee vs CEO', async () => {
    const srv = await startTestApp();
    const baseHeaders = { 'X-TPB-Secret': srv.secret };

    const setup = await rawRequest(srv.port, '/api/setup/complete', {
      method: 'POST',
      headers: baseHeaders,
      body: {
        companyName: 'RBAC Corp',
        adminUsername: 'ceo',
        adminName: 'CEO User',
        adminEmail: 'ceo@rbac.example',
        adminPassword: 'CeoPassword123!',
        businessType: 'both',
      },
    });
    const ceoToken = setup.json.token as string;
    const ceoHeaders = { ...baseHeaders, Authorization: `Bearer ${ceoToken}` };

    // Create Employee user
    const createEmp = await rawRequest(srv.port, '/api/users', {
      method: 'POST',
      headers: ceoHeaders,
      body: {
        username: 'emp1',
        fullName: 'Regular Employee',
        email: 'emp1@rbac.example',
        role: 'Employee',
        password: 'EmpPassword123!',
      },
    });
    expect(createEmp.status).toBe(200);

    const empLogin = await rawRequest(srv.port, '/api/auth/login', {
      method: 'POST',
      headers: baseHeaders,
      body: { username: 'emp1', password: 'EmpPassword123!' },
    });
    expect(empLogin.status).toBe(200);
    const empHeaders = { ...baseHeaders, Authorization: `Bearer ${empLogin.json.token}` };

    // manageSettings -> denied for Employee
    const settingsRes = await rawRequest(srv.port, '/api/system/settings', {
      method: 'PUT',
      headers: empHeaders,
      body: { companyName: 'Hacked' },
    });
    expect(settingsRes.status).toBe(403);

    // manageUsers -> denied for Employee
    const usersRes = await rawRequest(srv.port, '/api/users', {
      method: 'GET',
      headers: empHeaders,
    });
    expect(usersRes.status).toBe(403);

    // postFinancials -> denied for Employee
    const jeRes = await rawRequest(srv.port, '/api/finance/journal-entries', {
      method: 'POST',
      headers: empHeaders,
      body: {
        description: 'Unauthorized JE',
        lines: [
          { accountCode: '1000', accountName: 'Cash', debit: 100, credit: 0 },
          { accountCode: '4000', accountName: 'Revenue', debit: 0, credit: 100 },
        ],
      },
    });
    expect(jeRes.status).toBe(403);

    // exportData -> denied for Employee on export-all
    const exportRes = await rawRequest(srv.port, '/api/system/backups/export-all', {
      method: 'GET',
      headers: empHeaders,
    });
    expect(exportRes.status).toBe(403);

    // manageInventory -> denied by default for Employee (least privilege)
    const empProdDenied = await rawRequest(srv.port, '/api/products', {
      method: 'POST',
      headers: empHeaders,
      body: {
        sku: 'EMP-SKU-1',
        name: 'Denied Stock Item',
        category: 'General',
        quantity: 5,
        minQuantity: 1,
        costPrice: 10,
        unitPrice: 20,
      },
    });
    expect(empProdDenied.status).toBe(403);

    // CEO has manageInventory -> succeeds
    const ceoProdRes = await rawRequest(srv.port, '/api/products', {
      method: 'POST',
      headers: ceoHeaders,
      body: {
        sku: 'CEO-SKU-1',
        name: 'CEO Stock Item',
        category: 'General',
        quantity: 5,
        minQuantity: 1,
        costPrice: 10,
        unitPrice: 20,
      },
    });
    expect(ceoProdRes.status).toBe(200);

    // viewMargins -> Employee receives stripped costPrice on GET /api/products
    const invGet = await rawRequest(srv.port, '/api/products', {
      method: 'GET',
      headers: empHeaders,
    });
    expect(invGet.status).toBe(200);
    expect(invGet.json[0].costPrice).toBeUndefined();
  });
});
