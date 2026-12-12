/** Chaves do localStorage, num lugar só. */
export const KEYS = {
  hostRoom: 'chk.hostRoom',
  playerName: 'chk.playerName',
  playerSession: (code: string) => `chk.player.${code}`,
} as const;

export function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* armazenamento cheio ou bloqueado: segue sem salvar */
  }
}
