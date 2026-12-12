import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PlayerStatus, PlayerTransport } from '../net/player-transport';
import { normalizeCode } from '../net/config';
import { clientId } from '../util/client-id';
import { ScreenAwake } from '../util/wake-lock';

type Msg = { t: 'ping'; n: number } | { t: 'pong'; n: number } | { t: 'hello'; name: string };

@Component({
  selector: 'app-join',
  template: `
    <main class="wrap">
      <h1>Sala {{ code }}</h1>
      <p data-testid="player-status">Status: {{ status() }}</p>
      <p data-testid="pings">Pings recebidos: {{ pings() }}</p>
    </main>
  `,
})
export class JoinPage implements OnInit, OnDestroy {
  code = normalizeCode(inject(ActivatedRoute).snapshot.paramMap.get('code') ?? '');
  status = signal<PlayerStatus>('connecting');
  pings = signal(0);
  private t?: PlayerTransport<Msg, Msg>;
  private awake = new ScreenAwake();

  ngOnInit() {
    void this.awake.enable();
    this.t = new PlayerTransport<Msg, Msg>(this.code, clientId(), {
      onStatus: (s) => this.status.set(s),
      onMessage: (m) => {
        if (m.t === 'ping') {
          this.pings.update((p) => p + 1);
          this.t?.send({ t: 'pong', n: m.n });
        }
      },
    });
    this.t.helloFactory = () => ({ t: 'hello', name: 'Jogador ' + clientId().slice(0, 4) });
    this.t.start();
  }

  ngOnDestroy() {
    this.t?.destroy();
    this.awake.disable();
  }
}
