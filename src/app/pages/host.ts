import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { HostStatus, HostTransport } from '../net/host-transport';
import { randomCode } from '../net/config';
import { ScreenAwake } from '../util/wake-lock';

type Msg = { t: 'ping'; n: number } | { t: 'pong'; n: number } | { t: 'hello'; name: string };

@Component({
  selector: 'app-host',
  template: `
    <main class="wrap">
      <h1>Sala <span class="code" data-testid="room-code">{{ code() }}</span></h1>
      <p data-testid="host-status">Status: {{ status() }}</p>
      <ul data-testid="clients">
        @for (c of clients(); track c.id) {
          <li>{{ c.name }} — {{ c.pings }} pings</li>
        }
      </ul>
      <button (click)="pingAll()">Ping todos</button>
    </main>
  `,
})
export class HostPage implements OnInit, OnDestroy {
  code = signal(randomCode());
  status = signal<HostStatus>('starting');
  clients = signal<{ id: string; name: string; pings: number }[]>([]);
  private t?: HostTransport<Msg, Msg>;
  private awake = new ScreenAwake();
  private n = 0;

  ngOnInit() {
    void this.awake.enable();
    this.start();
  }

  private start() {
    this.t = new HostTransport<Msg, Msg>(this.code(), {
      onStatus: (s, d) => {
        if (s === 'error' && d === 'unavailable-id') {
          this.t?.destroy();
          this.code.set(randomCode());
          return this.start();
        }
        this.status.set(s);
      },
      onOpen: (id) => this.clients.update((cs) => (cs.some((c) => c.id === id) ? cs : [...cs, { id, name: '…', pings: 0 }])),
      onMessage: (id, m) => {
        if (m.t === 'hello') this.clients.update((cs) => cs.map((c) => (c.id === id ? { ...c, name: m.name } : c)));
        if (m.t === 'pong') this.clients.update((cs) => cs.map((c) => (c.id === id ? { ...c, pings: c.pings + 1 } : c)));
      },
      onClose: (id) => this.clients.update((cs) => cs.filter((c) => c.id !== id)),
    });
    this.t.start();
  }

  pingAll() {
    this.t?.broadcast({ t: 'ping', n: ++this.n });
  }

  ngOnDestroy() {
    this.t?.destroy();
    this.awake.disable();
  }
}
