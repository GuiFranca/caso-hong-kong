import { Component, input, signal } from '@angular/core';

/** Esconde o conteúdo até a pessoa segurar o dedo na área (para ninguém espiar por cima do ombro). */
@Component({
  selector: 'app-hold-reveal',
  template: `
    <button type="button" class="hold" [class.open]="open()"
      (pointerdown)="show($event)" (pointerup)="hide()" (pointerleave)="hide()" (pointercancel)="hide()"
      (keydown.space)="open.set(true)" (keyup.space)="hide()" (contextmenu)="$event.preventDefault()"
      [attr.aria-pressed]="open()" data-testid="hold-reveal">
      @if (open()) {
        <div class="content"><ng-content /></div>
      } @else {
        <div class="cover">
          <span class="eye">◉</span>
          <strong>{{ label() }}</strong>
          <span class="muted small">Segure para ver. Solte para esconder.</span>
        </div>
      }
    </button>
  `,
  styles: `
    .hold{width:100%;min-height:150px;padding:16px;text-align:left;user-select:none;-webkit-user-select:none;
      -webkit-touch-callout:none;background:repeating-linear-gradient(135deg,#1d1816 0 14px,#231d1a 14px 28px);
      border:1px dashed var(--line);font-weight:400}
    .hold.open{background:var(--panel);border-style:solid;border-color:var(--accent)}
    .cover{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center}
    .eye{font-size:1.8rem;color:var(--accent)}
    .content{display:flex;flex-direction:column;gap:8px}
  `,
})
export class HoldRevealComponent {
  label = input('Seu papel secreto');
  open = signal(false);
  show(e: PointerEvent) {
    (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
    this.open.set(true);
  }
  hide() {
    this.open.set(false);
  }
}
