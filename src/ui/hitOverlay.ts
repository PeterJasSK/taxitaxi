/** Full-screen flash: red edge vignette on a penalised hit, longer red/blue pulse on police. */
export class HitOverlay {
  private readonly el = document.getElementById('hit-overlay')!;

  constructor(private readonly hitDuration: number, private readonly policeDuration: number) {}

  flash(police: boolean): void {
    this.el.classList.remove('hit', 'police');
    void this.el.offsetWidth; // restart the CSS animation
    this.el.style.setProperty('--duration', `${police ? this.policeDuration : this.hitDuration}s`);
    this.el.classList.add(police ? 'police' : 'hit');
  }

  clear(): void {
    this.el.classList.remove('hit', 'police');
  }
}
