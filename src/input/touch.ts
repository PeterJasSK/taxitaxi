/**
 * Multi-touch steering zones: left half = steer left, right half = steer right, both = brake.
 * Only touches that start on the zone element count, so HUD buttons never steer.
 */
export class Touch {
  private readonly pointers = new Map<number, 'left' | 'right'>();

  constructor(zone: HTMLElement, onTouch: () => void) {
    const side = (e: PointerEvent): 'left' | 'right' => (e.clientX < window.innerWidth / 2 ? 'left' : 'right');

    zone.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      e.preventDefault();
      zone.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, side(e));
      onTouch();
    });
    zone.addEventListener('pointermove', (e) => {
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, side(e));
    });
    const release = (e: PointerEvent): void => {
      this.pointers.delete(e.pointerId);
    };
    zone.addEventListener('pointerup', release);
    zone.addEventListener('pointercancel', release);
    zone.addEventListener('lostpointercapture', release);
    window.addEventListener('blur', () => this.pointers.clear());

    // iOS: block pinch-zoom, double-tap zoom and rubber-band scrolling.
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
    document.addEventListener('dblclick', (e) => e.preventDefault());
  }

  get left(): boolean {
    return this.has('left');
  }

  get right(): boolean {
    return this.has('right');
  }

  private has(side: 'left' | 'right'): boolean {
    for (const s of this.pointers.values()) if (s === side) return true;
    return false;
  }
}
