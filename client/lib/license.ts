// Matches expected product license key structure
export const LICENSE_KEY_FORMAT_REGEX = /^[A-Z0-9]{2,12}-[A-Z0-9]{2,12}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export function normalizeLicenseKey(raw: string): string {
  return String(raw || '').trim().toUpperCase();
}

export function validateLicenseKeyFormatClient(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeLicenseKey(raw);
  if (!normalized) {
    return { valid: false, normalized, error: 'Enter a license key.' };
  }
  if (!LICENSE_KEY_FORMAT_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Please enter a valid license key.',
    };
  }
  return { valid: true, normalized };
}
