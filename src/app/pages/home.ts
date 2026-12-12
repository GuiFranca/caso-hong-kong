import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { normalizeCode } from '../net/config';
import { HostRoomService } from '../state/host-room';
import { PlayerSessionService } from '../state/player-session';
import { KEYS } from '../state/storage';

@Component({
  selector: 'app-home',
  template: `
    <main class="wrap">
      <header class="hero">
        <h1 class="brand"><span class="tape">Caso</span> Hong Kong</h1>
        <p class="muted">Sorteio de papéis para Deception: Murder in Hong Kong. As cartas ficam na mesa.</p>
      </header>

      @if (savedRoom(); as code) {
        <section class="banner ok row">
          <span class="grow">Você tem uma sala aberta: <strong>{{ code }}</strong></span>
          <button class="small" (click)="resume()" data-testid="resume-room">Voltar</button>
        </section>
      }

      <form class="card" (submit)="$event.preventDefault(); join()">
        <h2>Entrar numa sala</h2>
        <label for="code">Código da sala</label>
        <input id="code" [value]="code()" (input)="code.set($any($event.target).value)" data-testid="join-code"
               autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="8" placeholder="ABCDE" />
        <button class="primary" type="submit" [disabled]="normalized().length < 4">Entrar</button>
      </form>

      <form class="card" (submit)="$event.preventDefault(); create()">
        <h2>Criar sala</h2>
        <p class="muted small">Este celular vira o anfitrião: mantenha o app aberto durante a partida.</p>
        <label for="hostname">Seu nome</label>
        <input id="hostname" [value]="name()" (input)="name.set($any($event.target).value)" data-testid="host-name"
               autocomplete="nickname" maxlength="30" placeholder="Como te chamam na mesa" />
        <label class="switch"><input type="radio" name="mode" [checked]="plays()" (change)="plays.set(true)" />
          <span>Vou jogar neste celular</span></label>
        <label class="switch"><input type="radio" name="mode" [checked]="!plays()" (change)="plays.set(false)" data-testid="mode-observer" />
          <span>Só observar (celular no centro da mesa)</span></label>
        <button type="submit" [disabled]="plays() && !name().trim()" data-testid="create-room">Criar sala</button>
      </form>

      <p class="muted small center">Os celulares se conectam direto, sem cadastro. Funciona melhor com todos no mesmo Wi-Fi.</p>
    </main>
  `,
  styles: `.hero{padding:24px 0 4px;display:flex;flex-direction:column;gap:8px}.hero h1{font-size:2rem}.center{text-align:center}`,
})
export class HomePage {
  private router = inject(Router);
  private host = inject(HostRoomService);
  code = signal('');
  normalized = computed(() => normalizeCode(this.code()));
  name = signal(PlayerSessionService.savedName());
  plays = signal(true);
  savedRoom = signal(HostRoomService.hasSaved());

  create() {
    if (this.savedRoom() && !confirm('Criar uma sala nova fecha a sala aberta. Continuar?')) return;
    this.host.create(this.name() || 'Anfitrião', this.plays());
    if (this.plays()) localStorage.setItem(KEYS.playerName, this.name().trim());
    void this.router.navigate(['/host']);
  }
  resume() {
    void this.router.navigate(['/host']);
  }
  join() {
    void this.router.navigate(['/j', this.normalized()]);
  }
}
