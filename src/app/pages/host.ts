import { Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { CARDS_PER_TYPE, HostRoomService } from '../state/host-room';
import { END_REASON, WINNER_TEXT } from '../state/labels';
import { QrComponent } from '../ui/qr';
import { TableComponent } from '../ui/table';
import { PlayerGameComponent } from '../ui/player-game';
import { ScreenAwake } from '../util/wake-lock';
import { joinUrl, shareInvite } from '../util/share';
import { PlayerId, Solution } from '../core/types';
import { PROTOCOL_VERSION } from '../core/protocol';

const STATUS_TEXT = {
  starting: 'Abrindo a sala…',
  online: 'Sala aberta',
  reconnecting: 'Reconectando ao servidor…',
  error: 'Erro de conexão',
} as const;

@Component({
  selector: 'app-host',
  imports: [QrComponent, TableComponent, PlayerGameComponent],
  template: `
    @if (svc.room(); as room) {
      <main class="wrap">
        <header class="row">
          <div class="grow">
            <p class="muted small">Sala</p>
            <p class="code-sm" data-testid="room-code">{{ room.roomCode }}</p>
          </div>
          <span class="pill" data-testid="host-status">
            <span class="dot" [class.on]="svc.status() === 'online'" [class.off]="svc.status() !== 'online'"></span>
            {{ statusText() }}
          </span>
        </header>

        @if (svc.error(); as e) { <p class="banner error" (click)="svc.error.set(null)">{{ e }}</p> }

        @if (svc.running()) {
          @if (room.hostPlays) {
            <nav class="tabs">
              <button [class.active]="tab() === 'me'" (click)="tab.set('me')" data-testid="tab-me">Eu</button>
              <button [class.active]="tab() === 'table'" (click)="tab.set('table')" data-testid="tab-table">Mesa</button>
            </nav>
          }
          @if (room.hostPlays && tab() === 'me' && svc.myView(); as v) {
            <app-player-game [view]="v" (choose)="choose($event)" (accuse)="accuse($event)"
              (guess)="guess($event)" (endTimeUp)="svc.play({ v: 1, type: 'end-time-up' })" />
          } @else if (svc.tableView(); as t) {
            <p class="banner">{{ phaseText() }}</p>
            <section class="row wrap-row">
              @for (p of room.lobby; track p.id) {
                @if (inGame(p.id)) {
                  <span class="pill"><span class="dot" [class.on]="room.connected.includes(p.id)" [class.off]="!room.connected.includes(p.id)"></span>{{ p.name }}</span>
                }
              }
            </section>
            <app-table [seats]="t.table" [accusations]="t.accusations" />
          }
          @if (!(tab() === 'me' && forensicCanEnd())) {
            <section class="card host-controls">
              <p class="muted small">Controles do anfitrião</p>
              <button class="danger" (click)="endGame()" data-testid="host-end">Encerrar partida e mostrar papéis</button>
            </section>
          }
        } @else {
          @if (svc.tableView(); as t) {
            <section class="card end" data-testid="round-result">
              <h2>{{ winnerText() }}</h2>
              <p>{{ endText() }}</p>
              <button class="primary big" [disabled]="!svc.canStart()" (click)="start()" data-testid="start-again">
                Nova partida com os mesmos jogadores ({{ svc.readyPlayers().length }})
              </button>
              @if (missing().length) {
                <p class="muted small" data-testid="missing">Fora da próxima partida (desconectados): {{ missing().join(', ') }}.</p>
              }
              @if (svc.readyPlayers().length < 4) { <p class="muted small">São precisos pelo menos 4 jogadores conectados.</p> }
            </section>
            <details open>
              <summary>Quem era quem</summary>
              <app-table [seats]="t.table" [roles]="t.allRoles" [solution]="t.solution" [accusations]="t.accusations" />
            </details>
          }

          <section class="card invite">
            <app-qr [url]="url()" />
            <p class="code" data-testid="invite-code">{{ room.roomCode }}</p>
            <button (click)="share()">{{ shareLabel() }}</button>
          </section>

          <section class="card">
            <div class="row"><h2 class="grow">Jogadores</h2><span class="pill" data-testid="ready-count">{{ svc.readyPlayers().length }} conectados</span></div>
            @if (!room.lobby.length) { <p class="muted small">Ninguém entrou ainda. Mostre o QR ou o código.</p> }
            <ul class="players" data-testid="lobby-list">
              @for (p of room.lobby; track p.id) {
                <li class="row">
                  <span class="dot" [class.on]="room.connected.includes(p.id)" [class.off]="!room.connected.includes(p.id)"></span>
                  <span class="grow">{{ p.name }} @if (p.id === room.hostId) {<span class="muted small">(você)</span>}</span>
                  @if (p.id !== room.hostId) {
                    <button class="ghost small" (click)="remove(p.id, p.name)" [attr.aria-label]="'Remover ' + p.name">Remover</button>
                  }
                </li>
              }
            </ul>
          </section>

          <section class="card" data-testid="cards-mode">
            <h2>Armas e evidências</h2>
            <div class="modes" role="group" aria-label="Armas e evidências">
              <button [class.primary]="withCards()" [attr.aria-pressed]="withCards()" (click)="svc.setCards(room.config.cardsPerType ?? 5)" data-testid="cards-on">Com cartas</button>
              <button [class.primary]="!withCards()" [attr.aria-pressed]="!withCards()" (click)="svc.setCards(null)" data-testid="cards-off">Sem cartas</button>
            </div>
            @if (withCards()) {
              <p class="muted small">O app distribui as cartas, e o Assassino escolhe o crime no celular.</p>
              <div class="row" data-testid="cards-per-type">
                <span class="grow small muted">Cartas de cada tipo por jogador</span>
                @for (n of cardOptions; track n) {
                  <button class="small" [class.primary]="room.config.cardsPerType === n" [attr.aria-pressed]="room.config.cardsPerType === n" (click)="svc.setCards(n)">{{ n }}</button>
                }
              </div>
            } @else {
              <p class="muted small">O app sorteia só os papéis. Use as cartas físicas do jogo.</p>
            }
          </section>

          <section class="card">
            <h2>Opções</h2>
            <label class="switch"><input type="checkbox" [checked]="room.hostPlays" (change)="svc.setHostPlays(!room.hostPlays)" data-testid="host-plays" />
              <span>Eu também jogo neste celular</span></label>
            <label class="switch"><input type="checkbox" [checked]="room.config.useAccomplice" [disabled]="!svc.canUseAccomplice()"
              (change)="svc.setOptions(!room.config.useAccomplice, room.config.useWitness)" data-testid="opt-accomplice" />
              <span>Cúmplice</span></label>
            <label class="switch"><input type="checkbox" [checked]="room.config.useWitness" [disabled]="!svc.canUseAccomplice() || !room.config.useAccomplice"
              (change)="svc.setOptions(room.config.useAccomplice, !room.config.useWitness)" data-testid="opt-witness" />
              <span>Testemunha</span></label>
            <label class="switch"><input type="checkbox" [checked]="rotates()" (change)="svc.setRotateForensic(!rotates())" data-testid="opt-rotate" />
              <span>Não repetir o Perito até todos terem sido</span></label>
            @if (rotates() && pastForensics().length) {
              <p class="muted small" data-testid="past-forensics">Já foram Perito: {{ pastForensics().join(', ') }}.</p>
            }
            @if (!svc.canUseAccomplice()) { <p class="muted small">Cúmplice e Testemunha a partir de 6 jogadores.</p> }
          </section>

          @if (!svc.game()) {
            <button class="primary big" [disabled]="!svc.canStart()" (click)="start()" data-testid="start">
              {{ withCards() ? 'Sortear papéis e cartas' : 'Sortear papéis' }} ({{ svc.readyPlayers().length }} jogadores)
            </button>
            @if (svc.readyPlayers().length < 4) { <p class="muted small center">São precisos pelo menos 4 jogadores conectados.</p> }
          }

          <button class="ghost small" (click)="closeRoom()">Fechar a sala</button>
        }

        <p class="muted small center">Mantenha esta tela aberta: este celular é o servidor da partida.</p>
      </main>
    }
  `,
  styles: `
    .code-sm{font-family:ui-monospace,Menlo,monospace;font-size:1.4rem;font-weight:800;letter-spacing:.15em}
    .invite{align-items:center}
    .host-controls{gap:6px}
    .modes{display:grid;grid-template-columns:1fr 1fr;gap:8px}
    .players{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
    .players li{min-height:40px}
    .big{min-height:56px;font-size:1.1rem}
    .center{text-align:center}
    details summary{cursor:pointer;color:var(--muted);padding:8px 0}
    .end h2{font-family:Georgia,serif}
  `,
})
export class HostPage implements OnInit, OnDestroy {
  svc = inject(HostRoomService);
  private router = inject(Router);
  private awake = new ScreenAwake();
  tab = signal<'me' | 'table'>('me');
  shareLabel = signal('Compartilhar convite');
  rotates = computed(() => this.svc.room()?.config.rotateForensic !== false);
  /** Nomes de quem já foi Perito no rodízio e continua na sala. */
  pastForensics = computed(() => {
    const r = this.svc.room();
    return r ? r.pastForensics.flatMap((id) => r.lobby.find((p) => p.id === id)?.name ?? []) : [];
  });
  cardOptions = CARDS_PER_TYPE;
  withCards = computed(() => this.svc.room()?.config.withCards !== false);
  url = computed(() => joinUrl(this.svc.code()));
  statusText = computed(() => STATUS_TEXT[this.svc.status()]);
  winnerText = computed(() => {
    const w = this.svc.game()?.winner;
    return w ? WINNER_TEXT[w] : 'Partida encerrada';
  });
  endText = computed(() => END_REASON[this.svc.game()?.endReason ?? ''] ?? '');
  phaseText = computed(() => {
    switch (this.svc.game()?.phase) {
      case 'crime': return 'O Assassino está escolhendo o crime no celular.';
      case 'investigation': return this.withCards()
        ? 'Investigação em andamento. As cartas de todos estão abaixo.'
        : 'Partida em andamento. Meio, Pista, crime e acusações ficam na mesa.';
      case 'witness-guess': return 'O Assassino foi pego e tenta achar a Testemunha.';
      default: return '';
    }
  });

  ngOnInit() {
    if (!this.svc.resume()) {
      void this.router.navigate(['/']);
      return;
    }
    void this.awake.enable();
  }

  ngOnDestroy() {
    this.awake.disable();
  }

  @HostListener('window:beforeunload', ['$event'])
  warnLeave(e: BeforeUnloadEvent) {
    if (this.svc.running()) e.preventDefault();
  }

  /** O Perito já tem o botão de encerrar na tela "Eu", mas só na investigação. */
  forensicCanEnd = computed(() => {
    const v = this.svc.myView();
    return v?.role === 'forensic' && v.phase === 'investigation';
  });
  /** Quem estava na sala mas está desconectado e ficaria fora da nova partida. */
  missing = computed(() => {
    const r = this.svc.room();
    return r ? r.lobby.filter((p) => !r.connected.includes(p.id)).map((p) => p.name) : [];
  });

  inGame(id: PlayerId) {
    return !!this.svc.game()?.roles[id];
  }

  start() {
    this.svc.start();
    this.tab.set('me');
  }
  remove(id: PlayerId, name: string) {
    if (confirm(`Remover ${name} da sala?`)) this.svc.remove(id);
  }
  endGame() {
    const lost = this.withCards() && this.svc.game()?.phase !== 'crime';
    const msg = lost
      ? 'Encerrar a partida e mostrar os papéis? Ninguém resolveu o crime e o Assassino vence.'
      : 'Encerrar a partida e mostrar os papéis para todos?';
    if (confirm(msg)) this.svc.endTimeUp();
  }
  closeRoom() {
    if (!confirm('Fechar a sala? Todos serão desconectados.')) return;
    this.svc.close();
    void this.router.navigate(['/']);
  }
  async share() {
    const r = await shareInvite(this.svc.code());
    if (r === 'copied') this.shareLabel.set('Link copiado!');
    else if (r === 'failed') this.shareLabel.set(this.url());
  }

  choose(solution: Solution) {
    this.svc.play({ v: PROTOCOL_VERSION, type: 'choose-solution', solution });
  }
  accuse(a: { targetId: PlayerId; pick: Solution }) {
    this.svc.play({ v: PROTOCOL_VERSION, type: 'accuse', targetId: a.targetId, pick: a.pick });
  }
  guess(id: PlayerId) {
    this.svc.play({ v: PROTOCOL_VERSION, type: 'guess-witness', guessId: id });
  }
}
