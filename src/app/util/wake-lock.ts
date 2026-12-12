/** Mantém a tela ligada enquanto a página está visível (Screen Wake Lock API). */
export class ScreenAwake {
  private sentinel: WakeLockSentinel | null = null;
  private active = false;

  async enable(): Promise<boolean> {
    this.active = true;
    document.addEventListener('visibilitychange', this.reacquire);
    return this.acquire();
  }

  private async acquire(): Promise<boolean> {
    if (!('wakeLock' in navigator)) return false;
    try {
      this.sentinel = await navigator.wakeLock.request('screen');
      return true;
    } catch {
      return false; // sem permissão / economia de bateria: segue sem travar a tela
    }
  }

  private reacquire = () => {
    if (this.active && document.visibilityState === 'visible') void this.acquire();
  };

  disable(): void {
    this.active = false;
    document.removeEventListener('visibilitychange', this.reacquire);
    void this.sentinel?.release();
    this.sentinel = null;
  }
}
