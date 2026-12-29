// Partida completa entre vários "celulares" (contextos isolados do Chromium),
// com sinalização PeerJS local (node e2e/signal-server.cjs) e o app em BASE.
//   SIGNAL=public  usa o servidor público do PeerJS (0.peerjs.com), como em produção.
//   SHOTS=pasta    tira prints de cada etapa e grava pasta/resultado.json (para o relatório).
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:4300';
const Q = process.env.SIGNAL === 'public' ? '' : '?signal=127.0.0.1:9000';
const SHOTS = process.env.SHOTS;
const T = 20000;

const result = {
  base: BASE,
  signal: process.env.SIGNAL === 'public' ? '0.peerjs.com (público)' : '127.0.0.1:9000 (local)',
  startedAt: new Date().toISOString(),
  scenarios: [],
};
let scenario;

function begin(title) {
  scenario = { title, checks: [], shots: [], log: [] };
  result.scenarios.push(scenario);
}
const log = (...a) => {
  const line = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ');
  console.log('·', line);
  scenario?.log.push(line);
};
function assert(cond, msg) {
  scenario.checks.push({ msg, ok: !!cond });
  if (!cond) throw new Error('Falhou: ' + msg);
}
/** Espera algo aparecer na tela e registra como verificação. */
async function expectVisible(locator, msg, timeout = T) {
  try {
    await locator.first().waitFor({ timeout });
    scenario.checks.push({ msg, ok: true });
  } catch (e) {
    scenario.checks.push({ msg, ok: false });
    throw new Error('Falhou: ' + msg);
  }
}
let shotN = 0;
async function shot(page, caption) {
  if (!SHOTS) return;
  const file = `${String(++shotN).padStart(2, '0')}.jpg`;
  await page.screenshot({ path: path.join(SHOTS, file), type: 'jpeg', quality: 78 });
  scenario.shots.push({ file, caption, device: page.label });
}

async function newPhone(browser, label) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const page = await ctx.newPage();
  page.label = label;
  page.on('dialog', (d) => d.accept());
  page.on('pageerror', (e) => console.log(`[${label} pageerror]`, e.message));
  page.on('console', (m) => m.type() === 'error' && !/PeerJS|WebSocket|ERR_CONNECTION/.test(m.text()) && console.log(`[${label}]`, m.text()));
  return page;
}

/** Segura o dedo na área secreta e lê o papel e as linhas secretas (com print opcional, segurando). */
async function peek(page, caption) {
  const hold = page.getByTestId('hold-reveal');
  await hold.waitFor({ timeout: T });
  await hold.dispatchEvent('pointerdown', { pointerId: 1 });
  const role = (await page.getByTestId('my-role').textContent()).trim();
  const lines = await page.getByTestId('secret-line').allTextContents();
  if (caption) await shot(page, caption);
  await hold.dispatchEvent('pointerup', { pointerId: 1 });
  return { role, lines };
}

async function createRoom(browser, { hostName, plays }) {
  const host = await newPhone(browser, plays ? `Anfitrião (${hostName})` : 'Anfitrião observador');
  await host.goto(BASE + '/' + Q);
  if (plays) await host.getByTestId('host-name').fill(hostName);
  else await host.getByTestId('mode-observer').check();
  await shot(host, plays ? 'Tela inicial: anfitrião vai criar a sala e jogar' : 'Tela inicial: anfitrião escolhe "Só observar"');
  await host.getByTestId('create-room').click();
  await expectVisible(host.getByTestId('host-status').filter({ hasText: 'Sala aberta' }), 'Sala aberta no servidor de sinalização');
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
  begin('Partida com anfitrião jogador e 6 pessoas (Cúmplice e Testemunha ligados)');
  const { host, code } = await createRoom(browser, { hostName: 'Ana', plays: true });
  log('sala', code);
  const names = ['Bia', 'Caio', 'Duda', 'Edu', 'Fê'];
  const players = await joinPlayers(browser, code, names);
  assert(players.length === 5, '5 jogadores entraram pelo link /j/CÓDIGO');
  await expectVisible(host.getByTestId('ready-count').filter({ hasText: '6 conectados' }), 'Lobby do anfitrião mostra 6 conectados');
  await shot(players[0], 'Jogador no lobby: lista ao vivo, aguardando o sorteio');

  // Nome repetido é recusado.
  const dup = await newPhone(browser, 'Duplicado');
  await dup.goto(`${BASE}/j/${code}${Q}`);
  await dup.getByTestId('player-name').fill('bia');
  await dup.getByTestId('enter').click();
  await expectVisible(dup.getByText('Já tem alguém com esse nome'), 'Nome repetido ("bia") é recusado');
  await shot(dup, 'Nome repetido recusado: pede outro nome');
  await dup.context().close();

  await host.getByTestId('opt-accomplice').check();
  await host.getByTestId('opt-witness').check();
  await host.getByTestId('cards-off').click();
  await shot(host, 'Lobby do anfitrião: QR, código, 6 conectados, Cúmplice e Testemunha ligados');
  await host.getByTestId('start').click();

  const all = [host, ...players];
  const byRole = {};
  const nameOf = new Map([[host, 'Ana'], ...players.map((p, i) => [p, names[i]])]);
  for (const p of all) {
    const { role } = await peek(p);
    (byRole[role] ??= []).push(p);
  }
  log('papéis:', Object.fromEntries(Object.entries(byRole).map(([r, ps]) => [r, ps.map((p) => nameOf.get(p))])));
  for (const r of ['Perito Forense', 'Assassino', 'Cúmplice', 'Testemunha']) assert(byRole[r]?.length === 1, `Sorteio: exatamente 1 ${r}`);
  assert(byRole['Investigador']?.length === 2, 'Sorteio: os outros 2 são Investigadores');

  const murderer = byRole['Assassino'][0];
  const accomplice = byRole['Cúmplice'][0];
  const witness = byRole['Testemunha'][0];
  const forensic = byRole['Perito Forense'][0];
  const investigators = byRole['Investigador'];
  const other = investigators.find((p) => p !== host) ?? players.find((p) => p !== forensic);

  await shot(other, 'Durante a partida: papel escondido; só a lista e o Perito (público) aparecem');

  // Só papéis: nenhuma carta, escolha de crime ou acusação no app.
  let noCards = true;
  for (const p of players) noCards &&= (await p.locator('.c, [data-testid=choose-crime], [data-testid=open-accuse]').count()) === 0;
  assert(noCards, 'Nenhum celular mostra cartas, escolha do crime ou acusação (ficam na mesa)');

  // Visões secretas.
  const acc = await peek(accomplice, `Cúmplice (${nameOf.get(accomplice)}) segurando: vê o Assassino`);
  assert(acc.lines.some((l) => l.includes(`O Assassino é ${nameOf.get(murderer)}`)), 'Cúmplice vê quem é o Assassino');
  const mur = await peek(murderer, `Assassino (${nameOf.get(murderer)}) segurando: vê o Cúmplice`);
  assert(mur.lines.some((l) => l.includes(nameOf.get(accomplice))), 'Assassino vê quem é o Cúmplice');
  const wit = await peek(witness, `Testemunha (${nameOf.get(witness)}) segurando: vê os dois suspeitos`);
  const sus = wit.lines.join(' ');
  assert(sus.includes(nameOf.get(murderer)) && sus.includes(nameOf.get(accomplice)), 'Testemunha vê Assassino e Cúmplice');
  assert(!/Assassino é|Cúmplice:/.test(sus), 'Testemunha não sabe quem é quem');
  if (forensic === host) await host.getByTestId('tab-me').click();
  const per = await peek(forensic, `Perito (${nameOf.get(forensic)}) segurando: vê todos os papéis`);
  for (const [r, p] of [['Assassino', murderer], ['Cúmplice', accomplice], ['Testemunha', witness]]) {
    assert(per.lines.some((l) => l.includes(`${r}: ${nameOf.get(p)}`)), `Perito vê o ${r}`);
  }
  assert(!acc.lines.concat(per.lines).join(' ').includes('escolhendo o crime'), 'Sem avisos de crime no app (modo só papéis)');
  let firstInv = true;
  for (const i of investigators) {
    const v = await peek(i, firstInv ? `Investigador (${nameOf.get(i)}) segurando: só o próprio papel` : undefined);
    firstInv = false;
    assert(v.lines.length === 0, `Investigador (${nameOf.get(i)}) não vê segredos`);
  }
  await expectVisible(other.getByTestId('table').getByText('Perito Forense'), 'O Perito aparece para todos na mesa');

  // Jogador recarrega: mesmo papel.
  const reloader = players.find((p) => p !== forensic);
  const roleBefore = (await peek(reloader)).role;
  await reloader.reload();
  const after = await peek(reloader, `${nameOf.get(reloader)} depois de recarregar a página: mesmo papel`);
  assert(after.role === roleBefore, `Jogador recarregou e voltou com o mesmo papel (${roleBefore})`);

  // Anfitrião recarrega: sala restaurada, jogadores reconectam.
  const hostWasRole = (await peek(host)).role;
  await host.reload();
  await expectVisible(host.getByTestId('host-status').filter({ hasText: 'Sala aberta' }), 'Anfitrião recarregou e a sala reabriu', 40000);
  assert((await host.getByTestId('room-code').textContent()).trim() === code, `Mesmo código de sala após recarregar (${code})`);
  assert((await peek(host)).role === hostWasRole, 'Anfitrião manteve o próprio papel');
  for (const p of players) {
    await expectVisible(p.getByTestId('player-status').filter({ hasText: 'Conectado' }), `${nameOf.get(p)} reconectou sozinho`, 40000);
  }
  await shot(host, 'Anfitrião depois de recarregar: mesma sala, partida continua');
  await shot(other, 'Jogador reconectado automaticamente ao anfitrião');

  // Partida 1: o Perito encerra. Todos veem o papel de cada um.
  if (forensic === host) await host.getByTestId('tab-me').click();
  await forensic.getByTestId('end-time-up').click();
  for (const p of players) {
    if (p === forensic) continue;
    await expectVisible(p.getByTestId('game-over').getByText('Partida encerrada'), `${nameOf.get(p)} vê "Partida encerrada"`);
    await expectVisible(p.locator('.role[data-role=murderer]').filter({ hasText: 'Assassino' }), `${nameOf.get(p)} vê o papel de cada um`);
  }
  await shot(other, 'Partida encerrada: todos veem quem era quem');
  await expectVisible(host.getByTestId('start-again'), 'Anfitrião vê "Nova partida com os mesmos jogadores" no topo');
  await shot(host, 'Anfitrião: botão "Nova partida com os mesmos jogadores" logo acima de quem era quem');

  // Partida 2: sorteio de novo com as mesmas 6 pessoas, sem ninguém entrar de novo.
  await host.getByTestId('start-again').click();
  const roles2 = new Map();
  for (const p of all) roles2.set(p, (await peek(p)).role);
  const r2 = [...roles2.values()];
  assert(r2.length === 6 && r2.filter((r) => r === 'Perito Forense').length === 1 && r2.filter((r) => r === 'Assassino').length === 1,
    'Partida 2 sorteada para as mesmas 6 pessoas (1 Perito, 1 Assassino)');
  for (const p of players) assert((await p.getByTestId('player-name').count()) === 0, `${nameOf.get(p)} não precisou digitar o nome de novo`);

  // O anfitrião encerra pela própria tela "Eu" (sem trocar de aba), a menos que seja o Perito (aí usa o botão do Perito).
  const hostRole2 = roles2.get(host);
  await host.getByTestId('tab-me').click();
  if (hostRole2 === 'Perito Forense') {
    await host.getByTestId('end-time-up').click();
  } else {
    await expectVisible(host.getByTestId('host-end'), 'Botão "Encerrar partida" visível na aba "Eu" do anfitrião');
    await shot(host, 'Anfitrião jogando: "Encerrar partida e mostrar papéis" na própria tela');
    await host.getByTestId('host-end').click();
  }
  for (const p of players) {
    await expectVisible(p.getByTestId('game-over').getByText('Partida encerrada'), `Partida 2 encerrada para ${nameOf.get(p)}`);
  }

  // Partida 3: de novo, mesmos jogadores.
  await host.getByTestId('start-again').click();
  for (const p of all) await p.getByTestId('hold-reveal').waitFor({ timeout: T });
  const r3 = [];
  for (const p of all) r3.push((await peek(p)).role);
  assert(r3.filter((r) => r === 'Perito Forense').length === 1 && r3.filter((r) => r === 'Assassino').length === 1,
    'Partida 3 sorteada com as mesmas 6 pessoas');
  const holder = (list) => nameOf.get(all[list.indexOf('Perito Forense')]);
  const peritos = [nameOf.get(forensic), holder(r2), holder(r3)];
  assert(new Set(peritos).size === 3, `Perito não repetiu em 3 partidas: ${peritos.join(', ')}`);
  await host.getByTestId('tab-table').click();
  await host.getByTestId('host-end').click();
  await expectVisible(host.getByTestId('past-forensics').getByText(peritos.join(', ')), 'Anfitrião vê quem já foi Perito');
  await host.getByTestId('past-forensics').scrollIntoViewIfNeeded();
  await shot(host, 'Rodízio do Perito: quem já foi e a opção de desligar');
  await expectVisible(host.getByTestId('ready-count'), 'Sala continua a mesma');

  for (const p of all) await p.context().close();
}

async function observerGame(browser) {
  begin('Anfitrião observador (hub) com 13 jogadores');
  const { host, code } = await createRoom(browser, { plays: false });
  const names = Array.from({ length: 13 }, (_, i) => `G${i + 1}`);
  const players = await joinPlayers(browser, code, names);
  await expectVisible(host.getByTestId('ready-count').filter({ hasText: '13 conectados' }), 'Hub mostra 13 conectados (anfitrião fora da lista)');
  await host.getByTestId('cards-off').click();
  await host.getByTestId('start').click();
  await host.getByTestId('table').waitFor({ timeout: T });
  const roles = [];
  for (const p of players) roles.push((await peek(p)).role);
  const count = (r) => roles.filter((x) => x === r).length;
  assert(count('Perito Forense') === 1 && count('Assassino') === 1 && count('Investigador') === 11, '13 jogadores: 1 Perito, 1 Assassino e 11 Investigadores');
  assert((await host.locator('.role[data-role=murderer]').count()) === 0, 'Hub não marca o Assassino');
  assert(!/Assassino/.test(await host.locator('main').textContent()), 'Hub não mostra nenhum segredo');
  await shot(host, 'Hub durante a partida: lista e Perito, sem segredos');

  await host.getByTestId('host-end').click();
  await expectVisible(host.getByTestId('round-result').getByText('Partida encerrada'), 'Hub encerrou a partida');
  await expectVisible(host.locator('.role[data-role=murderer]'), 'Hub revela os papéis no fim');
  await shot(host, 'Hub depois de encerrar: papéis revelados');
  for (const p of [host, ...players]) await p.context().close();
}

async function cardsGame(browser) {
  begin('Cartas no app: 6 pessoas, 5 Meios + 5 Pistas cada, crime e acusações');
  const { host, code } = await createRoom(browser, { hostName: 'Ana', plays: true });
  const names = ['Bia', 'Caio', 'Duda', 'Edu', 'Fê'];
  const players = await joinPlayers(browser, code, names);
  await expectVisible(host.getByTestId('ready-count').filter({ hasText: '6 conectados' }), '6 conectados');
  await host.getByTestId('opt-accomplice').check();
  await host.getByTestId('opt-witness').check();
  await host.getByTestId('cards-per-type').scrollIntoViewIfNeeded();
  await shot(host, 'Opções: cartas no app, 5 de cada tipo');
  await host.getByTestId('start').click();

  const all = [host, ...players];
  const nameOf = new Map(all.map((p, i) => [p, ['Ana', ...names][i]]));
  const by = {};
  for (const p of all) (by[(await peek(p)).role] ??= []).push(p);
  const [mur] = by['Assassino'], [per] = by['Perito Forense'], [acc] = by['Cúmplice'], [wit] = by['Testemunha'];
  const [inv1, inv2] = by['Investigador'];
  const holders = all.filter((p) => p !== per);

  for (const p of all) {
    const t = p.getByTestId('table');
    assert((await t.locator('.c.means').count()) === 25 && (await t.locator('.c.clue').count()) === 25,
      `${nameOf.get(p)} vê as cartas de todos (5 + 5 para cada um dos 5 jogadores)`);
  }
  const cards = await per.getByTestId('table').locator('.c').allTextContents();
  assert(new Set(cards).size === 50, 'Nenhuma carta repetida na mesa');

  // Mesma tela de escolha para todos os que têm cartas.
  const shape = (p) => p.getByTestId('choose-crime').evaluate((e) => [e.querySelector('h2').textContent, e.querySelector('p').textContent, e.querySelectorAll('button.pick').length].join('|'));
  const shapes = new Set();
  for (const p of holders) shapes.add(await shape(p));
  assert(shapes.size === 1, 'Tela de escolha igual para todos: não entrega o Assassino');
  await expectVisible(per.getByTestId('waiting-crime'), 'Perito aguarda a escolha');

  const pick = async (p) => {
    const c = p.getByTestId('choose-crime');
    const m = c.locator('button.pick.means').nth(1), k = c.locator('button.pick.clue').nth(2);
    const r = [(await m.textContent()).trim(), (await k.textContent()).trim()];
    await m.click(); await k.click();
    if (p === mur) await shot(p, 'Escolha de 1 Meio e 1 Pista (a tela é igual para todos)');
    await c.getByText('Confirmar escolha').click();
    return r;
  };
  await pick(inv1);
  await expectVisible(inv1.getByTestId('waiting-crime'), 'Escolha de disfarce não define o crime');
  const [meansName, clueName] = await pick(mur);
  await expectVisible(inv2.getByTestId('open-accuse'), 'Escolha do Assassino abre a investigação');
  const crime = `${meansName} + ${clueName}`;
  assert((await peek(per, 'Perito segurando: papéis e o crime escolhido')).lines.join(' ').includes(crime), 'Perito vê o crime escolhido');
  assert((await peek(acc)).lines.join(' ').includes(crime), 'Cúmplice vê o crime (regra do jogo)');
  for (const p of [inv1, inv2, wit]) {
    assert(!(await peek(p)).lines.join(' ').includes(meansName) && (await p.locator('.c.sol').count()) === 0, `${nameOf.get(p)} não vê o crime`);
  }
  await shot(inv1, 'Investigação: cartas de todos abertas, sem indicar o crime');

  const accuse = async (p, target, m, k) => {
    await p.getByTestId('open-accuse').click();
    const sh = p.getByTestId('accuse-sheet');
    await sh.getByRole('button', { name: target, exact: true }).click();
    await (m ? sh.getByRole('button', { name: m, exact: true }) : sh.locator('.pick.means').first()).click();
    await (k ? sh.getByRole('button', { name: k, exact: true }) : sh.locator('.pick.clue').first()).click();
    await sh.getByText('Confirmar acusação').click();
  };
  await accuse(inv1, nameOf.get(wit));
  await expectVisible(per.getByTestId('accusations').getByText('errou'), 'Acusação errada aparece para todos');
  assert((await inv1.getByTestId('open-accuse').count()) === 0, 'Quem errou não acusa de novo');
  await accuse(inv2, nameOf.get(mur), meansName, clueName);
  await expectVisible(mur.getByTestId('guess-witness'), 'Acerto abre a chance de achar a Testemunha');
  await mur.getByTestId('guess-witness').getByRole('button', { name: nameOf.get(inv1), exact: true }).click();
  for (const p of players) await expectVisible(p.getByTestId('game-over').getByText('Os investigadores venceram'), `${nameOf.get(p)} vê o resultado`);
  await shot(players[0], 'Fim: vencedor, crime e papéis');

  await host.getByTestId('start-again').click();
  for (const p of all) await p.getByTestId('hold-reveal').waitFor({ timeout: T });
  const again = await players[0].getByTestId('table').locator('.c').allTextContents();
  assert(again.length === 50 && again.join() !== cards.join(), 'Nova partida: cartas distribuídas de novo');

  // Mesma sala: o anfitrião troca para "Sem cartas" e depois volta para "Com cartas".
  const endNow = async () => {
    if ((await peek(host)).role === 'Perito Forense') await host.getByTestId('end-time-up').click();
    else await host.getByTestId('host-end').click();
    await host.getByTestId('start-again').waitFor({ timeout: T });
  };
  for (const p of players) await p.getByTestId('hold-reveal').waitFor({ timeout: T });
  // Na fase do crime, o anfitrião encerra pela tela "Eu", seja qual for o papel dele.
  await expectVisible(host.getByTestId('host-end'), 'Anfitrião pode encerrar durante a escolha do crime');
  await host.getByTestId('host-end').click();
  await host.getByTestId('start-again').waitFor({ timeout: T });
  await host.getByTestId('cards-off').click();
  await host.getByTestId('cards-mode').scrollIntoViewIfNeeded();
  await shot(host, 'Anfitrião escolhe "Sem cartas"');
  await host.getByTestId('start-again').click();
  for (const p of players) {
    await expectVisible(p.getByTestId('hold-reveal'), `${nameOf.get(p)} recebeu papel na partida sem cartas`);
    await p.locator('.c').first().waitFor({ state: 'detached', timeout: T });
    assert((await p.locator('.c').count()) === 0 && (await p.getByTestId('choose-crime').count()) === 0, `${nameOf.get(p)}: sem cartas nem escolha de crime`);
  }
  await endNow();
  await host.getByTestId('cards-on').click();
  await host.getByTestId('start-again').click();
  await expectVisible(players[0].locator('.c').first(), 'De volta para "Com cartas" na mesma sala');
  assert((await players[0].locator('.c.means').count()) === 25, 'Continua com 5 cartas de cada tipo');
  for (const p of all) await p.context().close();
}

(async () => {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  result.browser = `Chromium ${browser.version()}`;
  try {
    if (!process.env.ONLY || process.env.ONLY === 'fullGame') await fullGame(browser);
    if (!process.env.ONLY || process.env.ONLY === 'observerGame') await observerGame(browser);
    if (!process.env.ONLY || process.env.ONLY === 'cardsGame') await cardsGame(browser);
    result.ok = true;
    console.log('OK: todos os cenários passaram');
  } catch (e) {
    result.ok = false;
    result.error = e.message;
    throw e;
  } finally {
    result.finishedAt = new Date().toISOString();
    if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'resultado.json'), JSON.stringify(result, null, 2));
    await browser.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
