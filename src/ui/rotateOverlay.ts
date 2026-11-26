/**
 * Touch devices in portrait: show the landscape instructions and report the change so the
 * game can pause. Desktop never shows it.
 */
export class RotateOverlay {
  private readonly el = document.getElementById('rotate-overlay')!;
  private readonly touchDevice = window.matchMedia('(pointer: coarse)').matches;
  private portrait = false;

  constructor(private readonly onChange: (portrait: boolean) => void) {
    const check = (): void => this.check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    window.matchMedia('(orientation: portrait)').addEventListener('change', check);
    this.check();
  }

  get isPortrait(): boolean {
    return this.portrait;
  }

  private check(): void {
    const portrait = this.touchDevice && window.innerHeight > window.innerWidth;
    if (portrait === this.portrait) return;
    this.portrait = portrait;
    this.el.classList.toggle('hidden', !portrait);
    this.onChange(portrait);
  }
}
