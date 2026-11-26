/** Floating penalty text (−5 / −10) at a screen position, rising and fading. */
export class Popups {
  private readonly layer = document.getElementById('popup-layer')!;

  constructor(private readonly duration: number) {}

  show(text: string, x: number, y: number, police: boolean): void {
    const el = document.createElement('div');
    el.className = police ? 'popup police' : 'popup';
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.setProperty('--duration', `${this.duration}s`);
    el.addEventListener('animationend', () => el.remove());
    this.layer.appendChild(el);
  }
}
