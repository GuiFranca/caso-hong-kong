// Partida completa entre vários "celulares" (contextos isolados do Chromium),
// com sinalização PeerJS local (node e2e/signal-server.cjs) e o app em BASE.
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:4300';
// SIGNAL=public usa o servidor público do PeerJS (0.peerjs.com), como em produção.
const Q = process.env.SIGNAL === 'public' ? '' : '?signal=127.0.0.1:9000';
const T = 20000;

const log = (...a) => console.log('·', ...a);
function assert(cond, msg) {
  if (!cond) throw new Error('Falhou: ' + msg);
}

async function newPhone(browser, label) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.label = label;
  page.on('dialog', (d) => d.accept());
  page.on('pageerror', (e) => console.log(`[${label} pageerror]`, e.message));
  page.on('console', (m) => m.type() === 'error' && !/PeerJS|WebSocket|ERR_CONNECTION/.test(m.text()) && console.log(`[${label}]`, m.text()));
  return page;
}

/** Segura o dedo na área secreta e lê o papel e as linhas secretas. */
async function peek(page) {
  const hold = page.getByTestId('hold-reveal');
  await hold.waitFor({ timeout: T });
  await hold.dispatchEvent('pointerdown', { pointerId: 1 });
  const role = (await page.getByTestId('my-role').textContent()).trim();
  const lines = await page.getByTestId('secret-line').allTextContents();
  await hold.dispatchEvent('pointerup', { pointerId: 1 });
  return { role, lines };
}

async function createRoom(browser, { hostName, plays }) {
  const host = await newPhone(browser, 'host');
  await host.goto(BASE + '/' + Q);
  if (plays) await host.getByTestId('host-name').fill(hostName);
  else await host.getByTestId('mode-observer').check();
  await host.getByTestId('create-room').click();
  await host.getByTestId('host-status').filter({ hasText: 'Sala aberta' }).waitFor({ timeout: T });
  const code = (await host.getByTestId('room-code').textContent()).trim();
  return { host, code };
}

async function joinPlayers(browser, code, names) {
  const pages = [];
  for (const n of names) {
    const p = await newPhone(browser, n);
    await p.goto(`${BASE}/j/${code}${Q}`);
    await p.getByTestId('player-name').fill(n);
    await p.getByTestId('enter').click();
    await p.getByTestId('waiting-lobby').waitFor({ timeout: T });
    pages.push(p);
  }
  return pages;
}

async function fullGame(browser) {
  const { host, code } = await createRoom(browser, { hostName: 'Ana', plays: true });
  log('sala', code);
  const names = ['Bia', 'Caio', 'Duda', 'Edu', 'Fê'];
  const players = await joinPlayers(browser, code, names);
  await host.getByTestId('ready-count').filter({ hasText: '6 conectados' }).waitFor({ timeout: T });
  log('lobby com 6 conectados');

  // Nome repetido é recusado.
  const dup = await newPhone(browser, 'dup');
  await dup.goto(`${BASE}/j/${code}${Q}`);
  await dup.getByTestId('player-name').fill('bia');
  await dup.getByTestId('enter').click();
  await dup.getByText('Já tem alguém com esse nome').waitFor({ timeout: T });
  await dup.context().close();
  log('nome repetido recusado');

  await host.getByTestId('opt-accomplice').check();
  await host.getByTestId('opt-witness').check();
  await host.getByTestId('start').click();

  const all = [host, ...players];
  const byRole = {};
  const nameOf = new Map([[host, 'Ana'], ...players.map((p, i) => [p, names[i]])]);
  for (const p of all) {
    const { role } = await peek(p);
    (byRole[role] ??= []).push(p);
  }
  log('papéis:', Object.fromEntries(Object.entries(byRole).map(([r, ps]) => [r, ps.map((p) => nameOf.get(p))])));
  for (const r of ['Perito Forense', 'Assassino', 'Cúmplice', 'Testemunha']) assert(byRole[r]?.length === 1, `1 ${r}`);
  assert(byRole['Investigador']?.length === 2, '2 investigadores');

  const murderer = byRole['Assassino'][0];
  const accomplice = byRole['Cúmplice'][0];
  const witness = byRole['Testemunha'][0];
  const forensic = byRole['Perito Forense'][0];
  const investigators = byRole['Investigador'];

  // Só papéis: nenhuma carta, escolha de crime ou acusação no app.
  for (const p of players) {
    assert((await p.locator('.c, [data-testid=choose-crime], [data-testid=open-accuse]').count()) === 0, `sem cartas/crime/acusação (${p.label})`);
  }
  if (investigators.includes(host) === false) await investigators[0].getByTestId('round-running').waitFor({ timeout: T });
  log('sem cartas no app');

  // Visões secretas.
  const acc = await peek(accomplice);
  assert(acc.lines.some((l) => l.includes(`O Assassino é ${nameOf.get(murderer)}`)), 'Cúmplice vê o Assassino');
  const mur = await peek(murderer);
  assert(mur.lines.some((l) => l.includes(nameOf.get(accomplice))), 'Assassino vê o Cúmplice');
  const wit = await peek(witness);
  const sus = wit.lines.join(' ');
  assert(sus.includes(nameOf.get(murderer)) && sus.includes(nameOf.get(accomplice)), 'Testemunha vê os dois suspeitos');
  assert(!/Assassino é|Cúmplice:/.test(sus), 'Testemunha não sabe quem é quem');
  assert(!acc.lines.join(' ').includes('escolhendo o crime'), 'sem aviso de crime no app');
  const per = await peek(forensic);
  assert(!per.lines.join(' ').includes('escolhendo o crime'), 'Perito sem aviso de crime no app');
  for (const [r, p] of [['Assassino', murderer], ['Cúmplice', accomplice], ['Testemunha', witness]]) {
    assert(per.lines.some((l) => l.includes(`${r}: ${nameOf.get(p)}`)), `Perito vê ${r}`);
  }
  for (const i of investigators) assert((await peek(i)).lines.length === 0, 'Investigador não vê segredos');
  // O Perito é público na mesa.
  const other = investigators.find((p) => p !== host) ?? players[0];
  await other.getByTestId('table').getByText('Perito Forense').waitFor({ timeout: T });
  log('visões por papel ok');

  // Jogador recarrega: mesmo papel.
  const reloader = players.find((p) => p !== forensic);
  const roleBefore = (await peek(reloader)).role;
  await reloader.reload();
  assert((await peek(reloader)).role === roleBefore, 'papel mantido após recarregar');
  log('jogador recarregou e voltou com o mesmo papel');

  // Anfitrião recarrega: sala restaurada, jogadores reconectam.
  const hostWasRole = (await peek(host)).role;
  await host.reload();
  await host.getByTestId('host-status').filter({ hasText: 'Sala aberta' }).waitFor({ timeout: 40000 });
  assert((await host.getByTestId('room-code').textContent()).trim() === code, 'mesmo código após recarregar');
  assert((await peek(host)).role === hostWasRole, 'papel do anfitrião mantido');
  for (const p of players) {
    await p.getByTestId('player-status').filter({ hasText: 'Conectado' }).waitFor({ timeout: 40000 });
  }
  log('anfitrião recarregou; sala restaurada e jogadores reconectados');

  // O Perito encerra a rodada: todos veem os papéis revelados.
  if (forensic === host) await host.getByTestId('tab-me').click();
  await forensic.getByTestId('end-time-up').click();
  for (const p of players) {
    if (p === forensic) continue;
    const over = p.getByTestId('game-over');
    await over.getByText('Rodada encerrada').waitFor({ timeout: T });
    await p.locator('.role[data-role=murderer]').filter({ hasText: 'Assassino' }).waitFor({ timeout: T });
  }
  log('rodada encerrada pelo Perito; papéis revelados para todos');

  await host.getByTestId('start').filter({ hasText: 'Nova rodada' }).waitFor({ timeout: T });
  await host.getByTestId('start').click();
  for (const p of all) await p.getByTestId('hold-reveal').waitFor({ timeout: T });
  log('nova rodada sorteada');

  for (const p of all) await p.context().close();
}

async function observerGame(browser) {
  const { host, code } = await createRoom(browser, { plays: false });
  const names = Array.from({ length: 13 }, (_, i) => `G${i + 1}`);
  const players = await joinPlayers(browser, code, names);
  await host.getByTestId('ready-count').filter({ hasText: '13 conectados' }).waitFor({ timeout: T });
  await host.getByTestId('start').click();
  await host.getByTestId('table').waitFor({ timeout: T });
  const roles = [];
  for (const p of players) roles.push((await peek(p)).role);
  const count = (r) => roles.filter((x) => x === r).length;
  assert(count('Perito Forense') === 1 && count('Assassino') === 1 && count('Investigador') === 11, '13 jogadores: Perito, Assassino e 11 investigadores');
  assert((await host.locator('.role[data-role=murderer]').count()) === 0, 'hub não marca o Assassino');
  assert(!/Assassino/.test(await host.locator('main').textContent()), 'hub não mostra o Assassino');
  log('observador com 13 jogadores: anfitrião fora do sorteio, mesa sem segredos');

  await host.getByTestId('host-end').click();
  await host.getByTestId('round-result').getByText('Rodada encerrada').waitFor({ timeout: T });
  await host.locator('.role[data-role=murderer]').waitFor({ timeout: T });
  log('hub encerrou a rodada e revelou os papéis');
  for (const p of [host, ...players]) await p.context().close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await fullGame(browser);
    await observerGame(browser);
    console.log('OK: todos os cenários passaram');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
