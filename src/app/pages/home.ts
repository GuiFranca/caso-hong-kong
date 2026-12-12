import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { normalizeCode } from '../net/config';

@Component({
  selector: 'app-home',
  template: `
    <main class="wrap">
      <h1>Deception<br /><small>Sorteio de papéis</small></h1>
      <button class="primary" (click)="host()">Criar sala (anfitrião)</button>
      <form class="card" (submit)="$event.preventDefault(); join()">
        <label for="code">Código da sala</label>
        <input id="code" [value]="code()" (input)="code.set($any($event.target).value)"
               autocomplete="off" autocapitalize="characters" maxlength="8" placeholder="ABCDE" />
        <button type="submit" [disabled]="normalized().length < 4">Entrar</button>
      </form>
    </main>
  `,
})
export class HomePage {
  private router = inject(Router);
  code = signal('');
  normalized = computed(() => normalizeCode(this.code()));
  host() {
    void this.router.navigate(['/host']);
  }
  join() {
    void this.router.navigate(['/j', this.normalized()]);
  }
}
