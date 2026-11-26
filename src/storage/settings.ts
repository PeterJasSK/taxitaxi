// Player settings (sound / music on-off) in localStorage. Same pattern as bestScore.ts: every
// access is guarded and the in-memory value is the fallback when storage is unavailable.

export interface Settings {
  sound: boolean;
  music: boolean;
}

const DEFAULTS: Settings = { sound: true, music: true };
let memoryValue: Settings = { ...DEFAULTS };

export function loadSettings(key: string): Settings {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw !== null) {
      const parsed = JSON.parse(raw) as Partial<Settings>;
      memoryValue = {
        sound: typeof parsed.sound === 'boolean' ? parsed.sound : DEFAULTS.sound,
        music: typeof parsed.music === 'boolean' ? parsed.music : DEFAULTS.music,
      };
    }
  } catch {
    // Storage unavailable or corrupt: keep the in-memory value.
  }
  return { ...memoryValue };
}

export function saveSettings(key: string, settings: Settings): void {
  memoryValue = { ...settings };
  try {
    window.localStorage.setItem(key, JSON.stringify(settings));
  } catch {
    // Storage unavailable: the choice survives only until reload.
  }
}
