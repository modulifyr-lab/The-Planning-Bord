export interface ParsedInviteCode {
  serverUrl: string;
  token: string;
}

export function normalizeUrlInput(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return '';
  }
}

/**
 * Formats a shareable invite code embedding the host/cloud server address.
 * - LAN HTTP host:  tpb://192.168.1.25:3000#INV-XXXX-XXXX
 * - Cloud HTTPS:    tpbs://erp.company.com#INV-XXXX-XXXX
 * - Standalone:     INV-XXXX-XXXX
 */
export function formatInviteCode(shareUrl: string, token: string): string {
  const cleanToken = String(token || '').trim().toUpperCase();
  const cleanUrl = normalizeUrlInput(shareUrl);
  if (!cleanUrl) return cleanToken;
  if (cleanUrl.toLowerCase().startsWith('https://')) {
    return `tpbs://${cleanUrl.slice('https://'.length)}#${cleanToken}`;
  }
  return `tpb://${cleanUrl.slice('http://'.length)}#${cleanToken}`;
}

/**
 * Parses a pasted invite code into { serverUrl, token }.
 * Supports:
 *  - tpb://192.168.1.25:3000#INV-XXXX-XXXX
 *  - tpbs://erp.company.com#INV-XXXX-XXXX
 *  - http(s)://host:port#INV-XXXX-XXXX
 *  - Plain INV-XXXX-XXXX token (serverUrl left empty)
 */
export function parseInviteCode(rawInput: string): ParsedInviteCode {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return { serverUrl: '', token: '' };

  if (trimmed.includes('#')) {
    const hashIdx = trimmed.indexOf('#');
    const left = trimmed.slice(0, hashIdx).trim();
    const token = trimmed.slice(hashIdx + 1).trim().toUpperCase();
    let candidate = left;
    if (/^tpbs:\/\//i.test(left)) {
      candidate = `https://${left.slice('tpbs://'.length)}`;
    } else if (/^tpb:\/\//i.test(left)) {
      const rest = left.slice('tpb://'.length);
      candidate = /^https?:\/\//i.test(rest) ? rest : `http://${rest}`;
    }
    return {
      serverUrl: normalizeUrlInput(candidate),
      token,
    };
  }

  return { serverUrl: '', token: trimmed.toUpperCase() };
}
