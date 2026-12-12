import { Component, effect, input, signal } from '@angular/core';
import QRCode from 'qrcode';

@Component({
  selector: 'app-qr',
  template: `@if (src()) {<img [src]="src()" [alt]="'QR para entrar: ' + url()" width="220" height="220" />}`,
  styles: `:host{display:flex;justify-content:center} img{background:#fff;border-radius:12px;padding:8px;width:220px;height:220px}`,
})
export class QrComponent {
  url = input.required<string>();
  src = signal('');
  constructor() {
    effect(() => {
      const u = this.url();
      QRCode.toDataURL(u, { margin: 1, width: 440, errorCorrectionLevel: 'M' }).then((d) => this.src.set(d));
    });
  }
}
