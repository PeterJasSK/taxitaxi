export type InputMode = 'keyboard' | 'touch';

/** Abstract driving actions; the simulation never reads raw devices. */
export interface InputState {
  throttle: boolean;
  brake: boolean;
  steerLeft: boolean;
  steerRight: boolean;
  mode: InputMode;
}

export const neutralInput = (mode: InputMode = 'keyboard'): InputState => ({
  throttle: false,
  brake: false,
  steerLeft: false,
  steerRight: false,
  mode,
});
