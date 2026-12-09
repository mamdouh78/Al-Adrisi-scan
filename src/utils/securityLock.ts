const PIN_STORAGE_KEY = 'al_idrisi_pin_lock_v1';

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const bytes = new TextEncoder().encode(`al-idrisi-salt:${input}`);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv-${(h >>> 0).toString(16)}`;
}

export function isPinConfigured(): boolean {
  try {
    return Boolean(localStorage.getItem(PIN_STORAGE_KEY));
  } catch {
    return false;
  }
}

export async function saveNewPin(pin: string): Promise<void> {
  const hash = await sha256Hex(pin.trim());
  try {
    localStorage.setItem(PIN_STORAGE_KEY, hash);
  } catch {
    // ignore storage limits
  }
}

export function removePinLock(): void {
  try {
    localStorage.removeItem(PIN_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export async function verifyPinCode(pin: string): Promise<boolean> {
  try {
    const stored = localStorage.getItem(PIN_STORAGE_KEY);
    if (!stored) return true;
    const hash = await sha256Hex(pin.trim());
    return hash === stored;
  } catch {
    return false;
  }
}
