// A long page action's pause (Archive X's, xArchive.ts). Made with the action, as its AbortController
// is (PageActionsContext.tsx), and set by the status line's pause and resume. The action reads `paused`
// at each step and hears each change (a 'change' event), to say so at once.
export class PauseControl extends EventTarget {
  private value = false;

  get paused(): boolean {
    return this.value;
  }

  setPaused(paused: boolean): void {
    if (paused === this.value) return;
    this.value = paused;
    this.dispatchEvent(new Event('change'));
  }
}
