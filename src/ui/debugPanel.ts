/** Text readout for the debug overlay. */
export class DebugPanel {
  private readonly el = document.getElementById('debug-panel')!;

  set visible(v: boolean) {
    this.el.classList.toggle('hidden', !v);
  }

  update(lines: string[]): void {
    this.el.textContent = lines.join('\n');
  }
}
