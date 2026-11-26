import { neutralInput, type InputMode, type InputState } from './inputState';
import { Keyboard, type KeyboardCallbacks } from './keyboard';
import { Touch } from './touch';

/** Merges keyboard and touch into one InputState; mode follows the last-used device. */
export class InputManager {
  mode: InputMode;
  private readonly keyboard: Keyboard;
  private readonly touch: Touch;
  /** Reused result of read(): valid until the next call. */
  private readonly state: InputState = neutralInput();

  constructor(touchZone: HTMLElement, callbacks: Omit<KeyboardCallbacks, 'onDriveKey'>) {
    this.mode = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard';
    this.keyboard = new Keyboard({ ...callbacks, onDriveKey: () => (this.mode = 'keyboard') });
    this.touch = new Touch(touchZone, () => (this.mode = 'touch'));
  }

  /** Current actions. The returned object is reused by the next call (read it, do not keep it). */
  read(): InputState {
    const s = this.state;
    if (this.mode === 'touch') {
      const left = this.touch.left;
      const right = this.touch.right;
      const both = left && right;
      s.throttle = !both;
      s.brake = both;
      s.steerLeft = left && !both;
      s.steerRight = right && !both;
      s.mode = 'touch';
      return s;
    }
    s.throttle = this.keyboard.throttle;
    s.brake = this.keyboard.brake;
    s.steerLeft = this.keyboard.steerLeft;
    s.steerRight = this.keyboard.steerRight;
    s.mode = 'keyboard';
    return s;
  }
}
