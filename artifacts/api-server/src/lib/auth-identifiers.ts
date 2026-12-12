export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidEmailIdentifier(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value);
}

export function normalizeIdentityNumber(value: string): string | null {
  const normalized = value.trim();
  return /^\d{5,9}$/u.test(normalized) ? normalized : null;
}

export function internalIdentityEmail(identityNumber: string): string {
  return `${identityNumber}@stepupapp.co`;
}
