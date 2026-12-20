import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatCurrency as formatFiscalCurrency } from './utils';

import { getDesktopUpdater } from './desktop';

export interface ApiErrorDetails {
  status: number;
  code?: string;
  limit?: string;
  current?: number;
  max?: number;
  requiredTier?: string;
  feature?: string;
  recovery?: unknown;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly limit?: string;
  public readonly current?: number;
  public readonly max?: number;
  public readonly requiredTier?: string;
  public readonly feature?: string;
  public readonly recovery?: unknown;

  constructor(message: string, details: ApiErrorDetails) {
    super(message);
    this.name = 'ApiError';
    this.status = details.status;
    this.code = details.code;
    this.limit = details.limit;
    this.current = details.current;
    this.max = details.max;
    this.requiredTier = details.requiredTier;
    this.feature = details.feature;
    this.recovery = details.recovery;
  }
}

const SESSION_TOKEN_KEY = 'tpb_session_token';
let activeApiBaseUrl = '';
let onUnauthorizedCallback: (() => void) | null = null;
let onLicenseBlockCallback: ((err: ApiError) => void) | null = null;

function getLaunchSecretHeader(): string {
  try {
    return getDesktopUpdater()?.getLaunchSecret?.() || '';
  } catch {
    return '';
  }
}

export function setApiBaseUrl(url: string) {
  const trimmed = String(url || '').trim().replace(/\/+$/, '');
  activeApiBaseUrl = /^https?:\/\//i.test(trimmed) ? trimmed : '';
}

export function getApiBaseUrl(): string {
  return activeApiBaseUrl;
}

export function getSessionToken(): string {
  try {
    return localStorage.getItem(SESSION_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setSessionToken(token: string) {
  try {
    if (token) {
      localStorage.setItem(SESSION_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(SESSION_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearSessionToken() {
  setSessionToken('');
}

export function setUnauthorizedHandler(cb: (() => void) | null) {
  onUnauthorizedCallback = cb;
}

export function setLicenseBlockHandler(cb: ((err: ApiError) => void) | null) {
  onLicenseBlockCallback = cb;
}

export function resolveApiUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/api/network')) return url;
  return activeApiBaseUrl ? `${activeApiBaseUrl}${url}` : url;
}

export function buildSseUrl(path: string): string {
  const base = resolveApiUrl(path);
  const params = new URLSearchParams();
  const token = getSessionToken();
  if (token) params.set('token', token);
  const secret = !activeApiBaseUrl ? getLaunchSecretHeader() : '';
  if (secret) params.set('secret', secret);
  const qs = params.toString();
  if (!qs) return base;
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}${qs}`;
}

function buildAuthHeaders(extra?: HeadersInit, includeAuth = true, includeSecret = true): HeadersInit {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (includeSecret && !activeApiBaseUrl) {
    const secret = getLaunchSecretHeader();
    if (secret) {
      headers['X-TPB-Secret'] = secret;
    }
  }
  if (includeAuth) {
    const token = getSessionToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }
  if (extra) {
    if (extra instanceof Headers) {
      extra.forEach((v, k) => {
        headers[k] = v;
      });
    } else if (Array.isArray(extra)) {
      extra.forEach(([k, v]) => {
        headers[k] = v;
      });
    } else {
      Object.assign(headers, extra);
    }
  }
  return headers;
}

function makeApiError(status: number, data: any): ApiError {
  return new ApiError(data?.error || `Request failed (${status})`, {
    status,
    code: data?.code,
    limit: data?.limit,
    current: data?.current,
    max: data?.max,
    requiredTier: data?.requiredTier,
    feature: data?.feature,
    recovery: data?.recovery,
  });
}

export async function localApi<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: buildAuthHeaders(options?.headers, !url.startsWith('/api/network'), true),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw makeApiError(res.status, data);
  }
  return data as T;
}

export async function apiAt<T>(baseUrl: string, path: string, options?: RequestInit): Promise<T> {
  const cleanBase = String(baseUrl || '').trim().replace(/\/+$/, '');
  const target = cleanBase ? `${cleanBase}${path}` : path;
  const res = await fetch(target, {
    ...options,
    headers: buildAuthHeaders(options?.headers, false, !cleanBase),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw makeApiError(res.status, data);
  }
  return data as T;
}

export async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const isNetworkLocal = url.startsWith('/api/network');
  const res = await fetch(resolveApiUrl(url), {
    ...options,
    headers: buildAuthHeaders(options?.headers, !isNetworkLocal, isNetworkLocal || !activeApiBaseUrl),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = makeApiError(res.status, data);
    if (
      res.status === 401 &&
      !isNetworkLocal &&
      !url.startsWith('/api/auth/login') &&
      !url.startsWith('/api/auth/accept-invite') &&
      !url.startsWith('/api/auth/me')
    ) {
      clearSessionToken();
      onUnauthorizedCallback?.();
    }
    if (
      res.status === 403 &&
      (err.code === 'LIMIT_REACHED' || err.code === 'FEATURE_LOCKED' || err.code === 'READ_ONLY_MODE')
    ) {
      onLicenseBlockCallback?.(err);
    }
    throw err;
  }
  return data as T;
}

export function formatCurrency(val: number | undefined | null): string {
  return formatFiscalCurrency(Number(val ?? 0));
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const escape = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface PdfTableSection {
  heading?: string;
  headers: string[];
  rows: (string | number | null | undefined)[][];
}

export interface PdfExportOptions {
  filename: string;
  title: string;
  subtitle?: string;
  companyName?: string;
  orientation?: 'portrait' | 'landscape';
  summaryItems?: { label: string; value: string }[];
  headers?: string[];
  rows?: (string | number | null | undefined)[][];
  sections?: PdfTableSection[];
}

export function downloadPdf(options: PdfExportOptions) {
  const orientation = options.orientation ?? 'portrait';
  const doc = new jsPDF({ orientation, unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  let cursorY = 42;

  // Header band (Steel Blue)
  doc.setFillColor(59, 130, 246);
  doc.rect(0, 0, pageWidth, 8, 'F');

  if (options.companyName) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(37, 99, 235);
    doc.text(options.companyName.toUpperCase(), margin, cursorY);
    cursorY += 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(options.title, margin, cursorY);
  cursorY += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  const generatedText = `Generated ${new Date().toLocaleString()}${options.subtitle ? `  •  ${options.subtitle}` : ''}`;
  doc.text(generatedText, margin, cursorY);
  cursorY += 18;

  // Summary strip
  if (options.summaryItems && options.summaryItems.length > 0) {
    const items = options.summaryItems.slice(0, 4);
    const gap = 10;
    const boxW = (pageWidth - margin * 2 - gap * (items.length - 1)) / items.length;
    const boxH = 44;

    items.forEach((item, idx) => {
      const x = margin + idx * (boxW + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(x, cursorY, boxW, boxH, 6, 6, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(item.label.toUpperCase(), x + 10, cursorY + 15);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(15, 23, 42);
      doc.text(String(item.value), x + 10, cursorY + 33);
    });

    cursorY += boxH + 18;
  }

  const sections: PdfTableSection[] =
    options.sections && options.sections.length > 0
      ? options.sections
      : options.headers && options.rows
        ? [{ headers: options.headers, rows: options.rows }]
        : [];

  sections.forEach((section, index) => {
    if (section.heading) {
      if (index > 0) cursorY += 8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(section.heading, margin, cursorY);
      cursorY += 8;
    }

    autoTable(doc, {
      startY: cursorY,
      head: [section.headers],
      body: section.rows.map((row) => row.map((cell) => String(cell ?? ''))),
      margin: { left: margin, right: margin },
      theme: 'striped',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: 6,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.25,
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8.5,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
    });

    const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
    cursorY = (finalY ?? cursorY + 40) + 18;
  });

  // Footer with page numbers
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    const pageH = doc.internal.pageSize.getHeight();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text('Offline Report Export', margin, pageH - 20);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, pageH - 20, { align: 'right' });
  }

  doc.save(options.filename);
}

