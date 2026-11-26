// Best score in localStorage. Every access is guarded so the game still works when storage is
// unavailable (private mode, blocked site data); the in-memory value is the fallback.

let memoryValue = 0;

export function loadBestScore(key: string): number {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw === null ? 0 : Number.parseInt(raw, 10);
    memoryValue = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    // Storage unavailable: keep the in-memory value.
  }
  return memoryValue;
}

export function saveBestScore(key: string, score: number): void {
  memoryValue = score;
  try {
    window.localStorage.setItem(key, String(score));
  } catch {
    // Storage unavailable: the score survives only until reload.
  }
}
