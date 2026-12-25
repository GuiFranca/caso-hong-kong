import { Component, computed, effect, input, output, signal } from '@angular/core';
import { PlayerId, PlayerView, PublicSeat, Solution } from '../core/types';
import { END_REASON, ROLE_HINT, ROLE_NAME, WINNER_TEXT } from '../state/labels';
import { HoldRevealComponent } from './hold-reveal';
import { TableComponent } from './table';

/** Tela de jogo de um jogador (celular do jogador ou aba "Eu" do anfitrião que joga). */
@Component({
  selector: 'app-player-game',
  imports: [HoldRevealComponent, TableComponent],
  template: `
    @let v = view();

    @if (v.phase === 'ended') {
      <section class="card end" data-testid="game-over">
        <h2>{{ winnerText() }}</h2>
        <p>{{ endText() }}</p>
        @if (v.solution; as s) {
          <p>Crime: <strong>{{ nameOf(murdererId()) }}</strong> com
            <span class="tag means">{{ cardName(s.meansId) }}</span> +
            <span class="tag clue">{{ cardName(s.clueId) }}</span></p>
        }
        <p class="muted small">Você era {{ roleName() }}. Aguarde o anfitrião sortear a nova partida.</p>
      </section>
    } @else {
      <app-hold-reveal label="Seu papel secreto">
        <p class="muted small">Você é</p>
        <h2 class="role-title" data-testid="my-role">{{ roleName() }}</h2>
        <p class="small">{{ roleHint() }}</p>
        @for (line of secretLines(); track $index) {
          <p data-testid="secret-line">{{ line }}</p>
        }
      </app-hold-reveal>
    }

    @switch (v.phase) {
      @case ('crime') {
        @if (v.role !== 'forensic' && !picked()) {
          <!-- Mesma tela para todos, de propósito: quem olhar de lado não descobre o Assassino. -->
          <section class="card" data-testid="choose-crime">
            <h2>Escolha 1 Meio e 1 Pista</h2>
            <p class="muted small">Todos escolhem ao mesmo tempo, da própria mão. Só a escolha do Assassino vale; a dos outros é disfarce.</p>
            <label>Meio</label>
            <div class="picks">
              @for (c of myHand()?.means ?? []; track c.id) {
                <button type="button" class="pick means" [class.on]="pickMeans() === c.id" (click)="pickMeans.set(c.id)">{{ c.name }}</button>
              }
            </div>
            <label>Pista</label>
            <div class="picks">
              @for (c of myHand()?.clues ?? []; track c.id) {
                <button type="button" class="pick clue" [class.on]="pickClue() === c.id" (click)="pickClue.set(c.id)">{{ c.name }}</button>
              }
            </div>
            <button class="primary" [disabled]="!pickMeans() || !pickClue()" (click)="confirmCrime()">Confirmar escolha</button>
          </section>
        } @else {
          <p class="banner" data-testid="waiting-crime">Aguardando o Assassino escolher o crime no celular.</p>
        }
      }
      @case ('investigation') {
        @if (v.role === 'forensic') {
          <section class="card">
            @if (hasCards()) {
              <label class="switch"><input type="checkbox" [checked]="highlight()" (change)="highlight.set(!highlight())" />
                <span>Destacar o crime na mesa</span></label>
            } @else {
              <p class="muted small">Quando a partida acabar na mesa, encerre para mostrar os papéis a todos.</p>
            }
            <button class="danger" (click)="askEnd()" data-testid="end-time-up">{{ endLabel() }}</button>
          </section>
        } @else if (v.canAccuse) {
          <button class="primary" (click)="openAccuse()" data-testid="open-accuse">Acusar (você tem 1 crachá)</button>
        } @else if (hasCards()) {
          <p class="muted small">Você já usou seu crachá.</p>
        } @else {
          <p class="banner" data-testid="round-running">Partida em andamento. Meio, Pista e acusações ficam na mesa.</p>
        }
      }
      @case ('witness-guess') {
        @if (v.role === 'murderer') {
          <section class="card" data-testid="guess-witness">
            <h2>Última chance: quem é a Testemunha?</h2>
            <p class="muted small">Combine com o Cúmplice. Se acertar, o Assassino vence.</p>
            @for (s of witnessCandidates(); track s.id) {
              <button (click)="askGuess(s)">{{ s.name }}</button>
            }
          </section>
        } @else {
          <p class="banner">O Assassino foi pego! Agora ele tenta descobrir quem é a Testemunha.</p>
        }
      }
    }

    <app-table [seats]="v.table" [you]="v.you" [accusations]="v.accusations"
      [roles]="showRolesOnTable() ? v.allRoles : undefined"
      [solution]="showRolesOnTable() ? v.solution : undefined" />

    @if (accusing()) {
      <div class="sheet-backdrop" (click)="closeAccuse()">
        <div class="sheet" (click)="$event.stopPropagation()" data-testid="accuse-sheet">
          <div class="row"><h2 class="grow">Acusar</h2><button class="ghost small" (click)="closeAccuse()">Cancelar</button></div>
          <label>Quem?</label>
          <div class="picks">
            @for (s of targets(); track s.id) {
              <button type="button" class="pick" [class.on]="target() === s.id" (click)="setTarget(s.id)">{{ s.name }}</button>
            }
          </div>
          @if (targetSeat()?.hand; as h) {
            <label>Com qual Meio?</label>
            <div class="picks">
              @for (c of h.means; track c.id) {
                <button type="button" class="pick means" [class.on]="pickMeans() === c.id" (click)="pickMeans.set(c.id)">{{ c.name }}</button>
              }
            </div>
            <label>E qual Pista?</label>
            <div class="picks">
              @for (c of h.clues; track c.id) {
                <button type="button" class="pick clue" [class.on]="pickClue() === c.id" (click)="pickClue.set(c.id)">{{ c.name }}</button>
              }
            </div>
          }
          <button class="primary" [disabled]="!target() || !pickMeans() || !pickClue()" (click)="confirmAccuse()">Confirmar acusação</button>
          <p class="muted small">Você só pode acusar uma vez na partida.</p>
        </div>
      </div>
    }
  `,
  styles: `
    :host{display:flex;flex-direction:column;gap:14px}
    .role-title{font-size:1.6rem;font-family:Georgia,serif}
    .picks{display:flex;flex-wrap:wrap;gap:6px}
    .pick{min-height:42px;font-weight:500}
    .pick.means{background:var(--means-bg);border-color:#26446d;color:#cfe0ff}
    .pick.clue{background:var(--clue-bg);border-color:#6d2a26;color:#ffd6d3}
    .pick.on{outline:3px solid #ffd166;outline-offset:1px;font-weight:700}
    .tag{padding:1px 6px;border-radius:6px}
    .tag.means{background:var(--means-bg)}.tag.clue{background:var(--clue-bg)}
    .end h2{font-family:Georgia,serif;font-size:1.4rem}
  `,
})
export class PlayerGameComponent {
  view = input.required<PlayerView>();
  choose = output<Solution>();
  accuse = output<{ targetId: PlayerId; pick: Solution }>();
  guess = output<PlayerId>();
  endTimeUp = output<void>();

  pickMeans = signal<string | null>(null);
  pickClue = signal<string | null>(null);
  target = signal<PlayerId | null>(null);
  accusing = signal(false);
  highlight = signal(false);
  /** Já confirmou a escolha (real ou disfarce) nesta partida. */
  picked = signal(false);
  private phase = computed(() => this.view().phase);

  constructor() {
    // Mudou a fase (ou começou outra partida): nada escolhido antes pode sobrar na tela.
    effect(() => {
      this.phase();
      this.picked.set(false);
      this.highlight.set(false);
      this.closeAccuse();
    });
  }

  /** false quando o anfitrião escolheu jogar com as cartas físicas (só papéis no app). */
  hasCards = computed(() => this.view().table.some((s) => !!s.hand));
  endLabel = computed(() => (this.hasCards() ? 'Encerrar: tempo esgotado' : 'Encerrar partida e mostrar papéis'));
  roleName = computed(() => ROLE_NAME[this.view().role]);
  roleHint = computed(() => ROLE_HINT[this.view().role]);
  myHand = computed(() => this.seat(this.view().you)?.hand ?? null);
  targets = computed(() => this.view().table.filter((s) => s.hand && s.id !== this.view().you));
  targetSeat = computed(() => (this.target() ? this.seat(this.target()!) : undefined));
  murdererId = computed(() => {
    const r = this.view().allRoles;
    return r ? (Object.keys(r).find((id) => r[id] === 'murderer') ?? '') : '';
  });
  showRolesOnTable = computed(() => this.view().phase === 'ended' || (this.view().role === 'forensic' && this.highlight()));
  winnerText = computed(() => {
    const w = this.view().winner;
    return w ? WINNER_TEXT[w] : 'Partida encerrada';
  });
  endText = computed(() => END_REASON[this.view().endReason ?? ''] ?? '');
  witnessCandidates = computed(() => {
    const v = this.view();
    const partners = new Set(v.partnerIds ?? []);
    return v.table.filter((s) => s.id !== v.you && !s.isForensic && !partners.has(s.id));
  });

  /** O que o papel permite saber, em frases (só aparece segurando o dedo). */
  secretLines = computed(() => {
    const v = this.view();
    const lines: string[] = [];
    const crime = v.solution ? `Crime: ${this.cardName(v.solution.meansId)} + ${this.cardName(v.solution.clueId)}.` : null;
    if (v.role === 'murderer') {
      if (v.partnerIds?.length) lines.push(`Seu Cúmplice: ${v.partnerIds.map((id) => this.nameOf(id)).join(', ')}.`);
      if (crime) lines.push(crime);
    } else if (v.role === 'accomplice') {
      if (v.partnerIds?.length) lines.push(`O Assassino é ${this.nameOf(v.partnerIds[0])}.`);
      if (this.hasCards()) lines.push(crime ?? 'O Assassino ainda está escolhendo o crime.');
    } else if (v.role === 'witness') {
      if (v.suspectIds?.length) lines.push(`Suspeitos: ${v.suspectIds.map((id) => this.nameOf(id)).join(' e ')}. Um é o Assassino, o outro o Cúmplice.`);
    } else if (v.role === 'forensic' && v.allRoles) {
      for (const role of ['murderer', 'accomplice', 'witness'] as const) {
        const id = Object.keys(v.allRoles).find((p) => v.allRoles![p] === role);
        if (id) lines.push(`${ROLE_NAME[role]}: ${this.nameOf(id)}.`);
      }
      if (this.hasCards()) lines.push(crime ?? 'O Assassino ainda está escolhendo o crime.');
    }
    return lines;
  });

  seat(id: PlayerId): PublicSeat | undefined {
    return this.view().table.find((s) => s.id === id);
  }
  nameOf(id: PlayerId): string {
    return this.seat(id)?.name ?? '?';
  }
  cardName(id: string): string {
    for (const s of this.view().table) {
      const c = [...(s.hand?.means ?? []), ...(s.hand?.clues ?? [])].find((x) => x.id === id);
      if (c) return c.name;
    }
    return id;
  }

  confirmCrime() {
    const m = this.pickMeans(), c = this.pickClue();
    if (!m || !c) return;
    if (this.view().role === 'murderer') this.choose.emit({ meansId: m, clueId: c });
    else this.picked.set(true);
    this.resetPicks();
  }

  openAccuse() {
    this.resetPicks();
    this.accusing.set(true);
  }
  closeAccuse() {
    this.accusing.set(false);
    this.resetPicks();
  }
  setTarget(id: PlayerId) {
    if (this.target() !== id) {
      this.target.set(id);
      this.pickMeans.set(null);
      this.pickClue.set(null);
    }
  }
  confirmAccuse() {
    const t = this.target(), m = this.pickMeans(), c = this.pickClue();
    if (!t || !m || !c) return;
    if (!confirm(`Acusar ${this.nameOf(t)} com ${this.cardName(m)} + ${this.cardName(c)}? Você só acusa uma vez.`)) return;
    this.accuse.emit({ targetId: t, pick: { meansId: m, clueId: c } });
    this.closeAccuse();
  }

  askGuess(s: PublicSeat) {
    if (confirm(`Apontar ${s.name} como a Testemunha?`)) this.guess.emit(s.id);
  }
  askEnd() {
    const msg = this.hasCards()
      ? 'Encerrar a partida? Ninguém resolveu o crime e o Assassino vence.'
      : 'Encerrar a partida e mostrar os papéis para todos?';
    if (confirm(msg)) this.endTimeUp.emit();
  }

  private resetPicks() {
    this.pickMeans.set(null);
    this.pickClue.set(null);
    this.target.set(null);
  }
}
