export const ENV = {
  GOOGLE_CLIENT_ID: (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim(),
  APPS_SCRIPT_URL: (import.meta.env.VITE_APPS_SCRIPT_URL || '').trim(),
};

/**
 * Frontend allowlist gate (UI-level).
 * SECURITY NOTE: The real security enforcement lives in Apps Script `verifyIdToken()`,
 * which cryptographically verifies the Google ID token and checks the "Allowlist" sheet tab
 * on every single API request.
 */
export const ALLOWED_EMAILS = [
  'easg@hicksindia.com',
  'yatharth@hicksindia.com',
  'sg@hicksindia.com',
  'mis@hicksindia.com',
] as const;

export function isConfiguredValue(val: string): boolean {
  return Boolean(val) && !val.includes('<<REPLACE_ME>>');
}

export function getConfigIssues(): string[] {
  const issues: string[] = [];
  if (!isConfiguredValue(ENV.GOOGLE_CLIENT_ID)) {
    issues.push('VITE_GOOGLE_CLIENT_ID is not configured.');
  }
  if (!isConfiguredValue(ENV.APPS_SCRIPT_URL)) {
    issues.push('VITE_APPS_SCRIPT_URL is not configured.');
  }
  return issues;
}
