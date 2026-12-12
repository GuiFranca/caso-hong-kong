import { Component, computed, input } from '@angular/core';
import { AccusationRecord, PlayerId, PublicSeat, Role, Solution } from '../core/types';
import { ROLE_NAME } from '../state/labels';

/** A mesa: as cartas de todos ficam abertas, como no jogo físico. */
@Component({
  selector: 'app-table',
  template: `
    <section class="stack" data-testid="table">
      @for (s of seats(); track s.id) {
        <article class="seat" [class.me]="s.id === you()" [class.culprit]="roles()?.[s.id] === 'murderer'">
          <header class="row">
            <h3 class="grow">{{ s.name }} @if (s.id === you()) {<span class="muted small">(você)</span>}</h3>
            @if (roles(); as r) {
              <span class="pill role" [attr.data-role]="r[s.id]">{{ roleName(r[s.id]) }}</span>
            } @else if (s.isForensic) {
              <span class="pill role" data-role="forensic">Perito Forense</span>
            }
            @if (s.hand) {
              <span class="pill" [title]="s.badgeUsed ? 'Já acusou' : 'Ainda pode acusar'">{{ s.badgeUsed ? 'já acusou' : 'pode acusar' }}</span>
            }
          </header>
          @if (s.hand; as h) {
            <div class="cards">
              @for (c of h.means; track c.id) {
                <span class="c means" [class.sol]="c.id === solution()?.meansId">{{ c.name }}</span>
              }
            </div>
            <div class="cards">
              @for (c of h.clues; track c.id) {
                <span class="c clue" [class.sol]="c.id === solution()?.clueId">{{ c.name }}</span>
              }
            </div>
          } @else if (s.isForensic) {
            <p class="muted small">Conduz a investigação com as peças de cena.</p>
          }
        </article>
      }
    </section>

    @if (accusations().length) {
      <section class="card" data-testid="accusations">
        <h2>Acusações</h2>
        @for (a of accusations(); track $index) {
          <p class="small">
            <strong>{{ nameOf(a.accuserId) }}</strong> acusou <strong>{{ nameOf(a.targetId) }}</strong>:
            {{ cardName(a.pick.meansId) }} + {{ cardName(a.pick.clueId) }}
            — @if (a.correct) {<span class="hit">acertou</span>} @else {<span class="miss">errou</span>}
          </p>
        }
      </section>
    }
  `,
  styles: `
    .seat{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:10px 12px;display:flex;flex-direction:column;gap:6px}
    .seat.me{border-color:#6b5a50}
    .seat.culprit{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent) inset}
    .cards{display:flex;flex-wrap:wrap;gap:5px}
    .c{font-size:.82rem;padding:3px 8px;border-radius:6px;border:1px solid transparent}
    .means{background:var(--means-bg);border-color:#26446d;color:#cfe0ff}
    .clue{background:var(--clue-bg);border-color:#6d2a26;color:#ffd6d3}
    .c.sol{outline:2px solid #ffd166;outline-offset:1px;font-weight:700}
    .role[data-role=forensic]{color:#c9b8ff;border-color:#5b4a99}
    .role[data-role=murderer]{color:#ff8a84;border-color:var(--accent)}
    .role[data-role=accomplice]{color:#ffb37a;border-color:#8a5a2a}
    .role[data-role=witness]{color:#9fe0ff;border-color:#2a6a8a}
    .hit{color:var(--ok);font-weight:700}.miss{color:var(--muted)}
  `,
})
export class TableComponent {
  seats = input.required<PublicSeat[]>();
  you = input<PlayerId | null>(null);
  /** Só para quem pode ver papéis (Perito ou fim de partida). */
  roles = input<Record<PlayerId, Role> | undefined>(undefined);
  solution = input<Solution | null | undefined>(undefined);
  accusations = input<AccusationRecord[]>([]);

  private cards = computed(() => {
    const m = new Map<string, string>();
    for (const s of this.seats()) for (const c of [...(s.hand?.means ?? []), ...(s.hand?.clues ?? [])]) m.set(c.id, c.name);
    return m;
  });

  roleName(r: Role | undefined) {
    return r ? ROLE_NAME[r] : '';
  }
  nameOf(id: PlayerId) {
    return this.seats().find((s) => s.id === id)?.name ?? '?';
  }
  cardName(id: string) {
    return this.cards().get(id) ?? id;
  }
}
