export interface KeyboardCallbacks {
  onDriveKey: () => void;
  onConfirm: () => void;
  onPauseToggle: () => void;
  onDebugToggle: () => void;
}

const DRIVE_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/** Tracks WASD / arrow keys and dispatches menu shortcuts. */
export class Keyboard {
  private readonly down = new Set<string>();

  constructor(callbacks: KeyboardCallbacks) {
    window.addEventListener('keydown', (e) => {
      if (DRIVE_CODES.has(e.code) || e.code === 'Space') e.preventDefault();
      if (DRIVE_CODES.has(e.code)) {
        this.down.add(e.code);
        callbacks.onDriveKey();
      }
      if (e.repeat) return;
      if (e.code === 'Enter' || e.code === 'Space') callbacks.onConfirm();
      else if (e.code === 'Escape' || e.code === 'KeyP') callbacks.onPauseToggle();
      else if (e.code === 'Backquote') callbacks.onDebugToggle();
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
  }

  get throttle(): boolean {
    return this.down.has('KeyW') || this.down.has('ArrowUp');
  }

  get brake(): boolean {
    return this.down.has('KeyS') || this.down.has('ArrowDown');
  }

  get steerLeft(): boolean {
    return this.down.has('KeyA') || this.down.has('ArrowLeft');
  }

  get steerRight(): boolean {
    return this.down.has('KeyD') || this.down.has('ArrowRight');
  }
}
