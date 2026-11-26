export type PopupStyle = 'penalty' | 'police' | 'bonus';

const CLASS: Record<PopupStyle, string> = { penalty: 'popup', police: 'popup police', bonus: 'popup bonus' };

/** Floating text at a screen position, rising and fading: penalties (−5 / −10) and time bonuses (+16.0). */
export class Popups {
  private readonly layer = document.getElementById('popup-layer')!;

  constructor(private readonly duration: number) {}

  show(text: string, x: number, y: number, style: PopupStyle): void {
    const el = document.createElement('div');
    el.className = CLASS[style];
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.setProperty('--duration', `${this.duration}s`);
    el.addEventListener('animationend', () => el.remove());
    this.layer.appendChild(el);
  }
}
