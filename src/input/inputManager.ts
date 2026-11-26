import type { InputMode, InputState } from './inputState';
import { Keyboard, type KeyboardCallbacks } from './keyboard';
import { Touch } from './touch';

/** Merges keyboard and touch into one InputState; mode follows the last-used device. */
export class InputManager {
  mode: InputMode;
  private readonly keyboard: Keyboard;
  private readonly touch: Touch;

  constructor(touchZone: HTMLElement, callbacks: Omit<KeyboardCallbacks, 'onDriveKey'>) {
    this.mode = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard';
    this.keyboard = new Keyboard({ ...callbacks, onDriveKey: () => (this.mode = 'keyboard') });
    this.touch = new Touch(touchZone, () => (this.mode = 'touch'));
  }

  read(): InputState {
    if (this.mode === 'touch') {
      const both = this.touch.left && this.touch.right;
      return {
        throttle: !both,
        brake: both,
        steerLeft: this.touch.left && !both,
        steerRight: this.touch.right && !both,
        mode: 'touch',
      };
    }
    return {
      throttle: this.keyboard.throttle,
      brake: this.keyboard.brake,
      steerLeft: this.keyboard.steerLeft,
      steerRight: this.keyboard.steerRight,
      mode: 'keyboard',
    };
  }
}
