import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { normalizeCode } from '../net/config';
import { PlayerSessionService } from '../state/player-session';
import { REJECT_TEXT } from '../state/labels';
import { PlayerGameComponent } from '../ui/player-game';
import { ScreenAwake } from '../util/wake-lock';

@Component({
  selector: 'app-join',
  imports: [PlayerGameComponent],
  template: `
    <main class="wrap">
      <header class="row">
        <div class="grow">
          <p class="muted small">Sala</p>
          <p class="code-sm">{{ code }}</p>
        </div>
        @if (started()) {
          <span class="pill" data-testid="player-status">
            <span class="dot" [class.on]="s.status() === 'connected'" [class.off]="s.status() !== 'connected'"></span>
            {{ statusText() }}
          </span>
        }
      </header>

      @if (s.kicked()) {
        <section class="card">
          <h2>Você saiu da sala</h2>
          <p class="muted">O anfitrião removeu você desta sala.</p>
          <button (click)="home()">Voltar ao início</button>
        </section>
      } @else if (!started() || s.rejected() === 'name-taken') {
        <form class="card" (submit)="$event.preventDefault(); enter()">
          <h2>Qual é o seu nome?</h2>
          @if (s.rejected() === 'name-taken') { <p class="banner error">{{ rejectText() }}</p> }
          <input [value]="name()" (input)="name.set($any($event.target).value)" maxlength="30"
                 autocomplete="nickname" placeholder="Como te chamam na mesa" data-testid="player-name" />
          <button class="primary" type="submit" [disabled]="!name().trim()" data-testid="enter">Entrar</button>
        </form>
      } @else {
        @if (s.error(); as e) { <p class="banner error" (click)="s.error.set(null)">{{ e }}</p> }
        @if (toast(); as t) { <p class="banner" data-testid="toast">{{ t }}</p> }

        @if (slow()) {
          <section class="banner error" data-testid="slow-connect">
            <p><strong>Não conseguimos falar com o celular do anfitrião.</strong></p>
            <p class="small">Se você está no 4G/5G, entre no mesmo Wi-Fi do anfitrião (ou peça para ele rotear a internet) e toque em Tentar de novo. Continuamos tentando sozinhos.</p>
            <button class="small" (click)="retry()">Tentar de novo</button>
          </section>
        }
        @if (s.status() === 'not-found' && !s.view()) {
          <section class="card">
            <h2>Sala não encontrada</h2>
            <p class="muted">Confira o código. O anfitrião precisa estar com o app aberto. Continuamos tentando…</p>
            <button (click)="home()">Voltar</button>
          </section>
        } @else if (s.view(); as v) {
          @if (s.status() !== 'connected') { <p class="banner">Reconectando ao anfitrião… sua mão está guardada.</p> }
          <app-player-game [view]="v" (choose)="s.chooseSolution($event)" (accuse)="s.accuse($event.targetId, $event.pick)"
            (guess)="s.guessWitness($event)" (endTimeUp)="s.endTimeUp()" />
        } @else if (s.lobby(); as l) {
          @if (s.rejected() === 'game-in-progress') { <p class="banner">{{ rejectText() }}</p> }
          <section class="card" data-testid="waiting-lobby">
            <h2>Você está na sala</h2>
            <p class="muted">Aguardando o anfitrião sortear os papéis.</p>
            <ul class="players">
              @for (p of l.players; track p.id) {
                <li class="row">
                  <span class="dot" [class.on]="p.connected" [class.off]="!p.connected"></span>
                  <span class="grow">{{ p.name }} @if (p.id === s.playerId()) {<span class="muted small">(você)</span>}
                    @if (p.id === l.hostId) {<span class="muted small">(anfitrião)</span>}</span>
                </li>
              }
            </ul>
          </section>
          <button class="ghost small" (click)="leave()">Sair da sala</button>
        } @else {
          <section class="card"><p class="muted">Conectando à sala…</p></section>
        }
      }
    </main>
  `,
  styles: `
    .code-sm{font-family:ui-monospace,Menlo,monospace;font-size:1.4rem;font-weight:800;letter-spacing:.15em}
    .players{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
  `,
})
export class JoinPage implements OnInit, OnDestroy {
  s = inject(PlayerSessionService);
  private router = inject(Router);
  private awake = new ScreenAwake();
  code = normalizeCode(inject(ActivatedRoute).snapshot.paramMap.get('code') ?? '');
  name = signal(PlayerSessionService.saved(this.code)?.name ?? PlayerSessionService.savedName());
  started = signal(false);
  toast = signal<string | null>(null);
  /** Sem conexão há mais de SLOW_MS: mostra o aviso de rede. */
  slow = signal(false);
  private toastTimer?: ReturnType<typeof setTimeout>;
  private slowTimer?: ReturnType<typeof setTimeout>;

  rejectText = computed(() => REJECT_TEXT[this.s.rejected() ?? ''] ?? '');
  statusText = computed(() => {
    switch (this.s.status()) {
      case 'connected': return 'Conectado';
      case 'connecting': return 'Conectando…';
      case 'retrying': return 'Reconectando…';
      case 'not-found': return 'Sala não encontrada';
    }
  });

  constructor() {
    // Se a conexão não fecha em 20 s (típico do 4G sem retransmissão), avisa em vez de ficar parado.
    effect(() => {
      const ok = this.s.status() === 'connected';
      if (!this.started()) return;
      clearTimeout(this.slowTimer);
      if (ok) this.slow.set(false);
      else this.slowTimer = setTimeout(() => this.slow.set(true), 20_000);
    });
    // Aviso de acusação para todos, por alguns segundos.
    effect(() => {
      const a = this.s.lastAccusation();
      const v = this.s.view();
      if (!a || !v) return;
      const n = (id: string) => v.table.find((t) => t.id === id)?.name ?? '?';
      this.showToast(`${n(a.accuserId)} acusou ${n(a.targetId)}: ${a.correct ? 'ACERTOU!' : 'errou.'}`);
      this.s.lastAccusation.set(null);
    });
  }

  ngOnInit() {
    // Quem já entrou nesta sala neste aparelho volta direto (mesma mão).
    if (PlayerSessionService.saved(this.code)) this.enter();
  }

  ngOnDestroy() {
    this.s.leave();
    this.awake.disable();
    clearTimeout(this.toastTimer);
    clearTimeout(this.slowTimer);
  }

  retry() {
    location.reload();
  }

  enter() {
    const n = this.name().trim();
    if (!n) return;
    if (this.started()) {
      this.s.rename(n);
      return;
    }
    this.started.set(true);
    void this.awake.enable();
    this.s.connect(this.code, n);
  }

  leave() {
    if (!confirm('Sair da sala?')) return;
    this.s.forget();
    this.home();
  }

  home() {
    void this.router.navigate(['/']);
  }

  private showToast(t: string) {
    this.toast.set(t);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), 6000);
  }
}
