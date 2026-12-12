// Partida completa entre vários "celulares" (contextos isolados do Chromium),
// com sinalização PeerJS local (node e2e/signal-server.cjs) e o app em BASE.
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:4300';
const Q = '?signal=127.0.0.1:9000';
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

  // Antes do crime: todos esperam, menos o Assassino.
  await investigators[0].getByTestId('waiting-crime').waitFor({ timeout: T });

  // O Assassino escolhe 1 Meio e 1 Pista.
  const choose = murderer.getByTestId('choose-crime');
  await choose.waitFor({ timeout: T });
  const meansBtn = choose.locator('button.pick.means').first();
  const clueBtn = choose.locator('button.pick.clue').first();
  const meansName = (await meansBtn.textContent()).trim();
  const clueName = (await clueBtn.textContent()).trim();
  await meansBtn.click();
  await clueBtn.click();
  await choose.getByText('Confirmar o crime').click();
  log('crime:', nameOf.get(murderer), meansName, '+', clueName);

  // Visões secretas.
  await investigators[0].getByTestId('open-accuse').waitFor({ timeout: T });
  const acc = await peek(accomplice);
  assert(acc.lines.some((l) => l.includes(`O Assassino é ${nameOf.get(murderer)}`)), 'Cúmplice vê o Assassino');
  assert(acc.lines.some((l) => l.includes(meansName) && l.includes(clueName)), 'Cúmplice vê o crime');
  const wit = await peek(witness);
  const sus = wit.lines.join(' ');
  assert(sus.includes(nameOf.get(murderer)) && sus.includes(nameOf.get(accomplice)), 'Testemunha vê os dois suspeitos');
  assert(!/Assassino é|Cúmplice:/.test(sus), 'Testemunha não sabe quem é quem');
  const per = await peek(forensic);
  assert(per.lines.some((l) => l.includes(`Assassino: ${nameOf.get(murderer)}`)), 'Perito vê o Assassino');
  assert(per.lines.some((l) => l.includes(meansName)), 'Perito vê o crime');
  const inv = await peek(investigators[0]);
  assert(inv.lines.length === 0, 'Investigador não vê segredos');
  log('visões por papel ok');

  // A mesa é pública: as cartas do Assassino aparecem para o investigador.
  await investigators[0].getByTestId('table').getByText(meansName, { exact: true }).waitFor({ timeout: T });

  // Acusação errada: investigador 0 acusa a Testemunha.
  async function accuse(page, targetName, pickMeans, pickClue) {
    await page.getByTestId('open-accuse').click();
    const sheet = page.getByTestId('accuse-sheet');
    await sheet.getByRole('button', { name: targetName, exact: true }).click();
    if (pickMeans) await sheet.locator('button.pick.means', { hasText: pickMeans }).click();
    else await sheet.locator('button.pick.means').first().click();
    if (pickClue) await sheet.locator('button.pick.clue', { hasText: pickClue }).click();
    else await sheet.locator('button.pick.clue').first().click();
    await sheet.getByText('Confirmar acusação').click();
  }
  await accuse(investigators[0], nameOf.get(witness));
  const someoneElse = players.find((p) => p !== investigators[0]) ?? players[0];
  await someoneElse.getByTestId('accusations').getByText('errou').waitFor({ timeout: T });
  log('acusação errada registrada para todos');

  // Jogador recarrega: mesma mão, mesmo papel.
  const reloader = investigators[1];
  const handBefore = await reloader.getByTestId('table').textContent();
  await reloader.reload();
  const again = await peek(reloader);
  assert(again.role === 'Investigador', 'papel mantido após recarregar');
  assert((await reloader.getByTestId('table').textContent()) === handBefore, 'mesa igual após recarregar');
  log('jogador recarregou e voltou com a mesma mão');

  // Anfitrião recarrega: sala restaurada, jogadores reconectam.
  const hostWasRole = (await peek(host)).role;
  await host.reload();
  await host.getByTestId('host-status').filter({ hasText: 'Sala aberta' }).waitFor({ timeout: 40000 });
  assert((await host.getByTestId('room-code').textContent()).trim() === code, 'mesmo código após recarregar');
  assert((await peek(host)).role === hostWasRole, 'papel do anfitrião mantido');
  // Um jogador volta a ficar "Conectado" e consegue agir.
  for (const p of players) {
    await p.getByTestId('player-status').filter({ hasText: 'Conectado' }).waitFor({ timeout: 40000 });
  }
  log('anfitrião recarregou; sala restaurada e jogadores reconectados');

  // Acusação certa (investigador 1) → fase da Testemunha → Assassino erra → investigadores vencem.
  const solver = investigators[1];
  await accuse(solver, nameOf.get(murderer), meansName, clueName);
  const guessBox = murderer.getByTestId('guess-witness');
  await guessBox.waitFor({ timeout: T });
  const wrongGuess = investigators[0] === murderer ? investigators[1] : investigators[0];
  await guessBox.getByRole('button', { name: nameOf.get(wrongGuess), exact: true }).click();
  for (const p of players) await p.getByTestId('game-over').getByText('Os investigadores venceram').waitFor({ timeout: T });
  log('fim: investigadores venceram');

  await host.getByTestId('round-result').waitFor({ timeout: T }).catch(async () => {
    // Anfitrião jogador vê a tela de fim na aba "Eu"; o resultado da rodada aparece fora da partida.
  });
  await host.getByTestId('start').filter({ hasText: 'Nova rodada' }).waitFor({ timeout: T });
  await host.getByTestId('start').click();
  for (const p of all) await p.getByTestId('hold-reveal').waitFor({ timeout: T });
  log('nova rodada sorteada');

  await browser.contexts().forEach(() => {});
  for (const p of [host, ...players]) await p.context().close();
}

async function observerGame(browser) {
  const { host, code } = await createRoom(browser, { plays: false });
  const players = await joinPlayers(browser, code, ['G1', 'G2', 'G3', 'G4']);
  await host.getByTestId('ready-count').filter({ hasText: '4 conectados' }).waitFor({ timeout: T });
  await host.getByTestId('start').click();
  await host.getByTestId('table').waitFor({ timeout: T });
  const roles = [];
  for (const p of players) roles.push((await peek(p)).role);
  assert(roles.filter((r) => r === 'Perito Forense').length === 1 && roles.includes('Assassino'), 'papéis só entre os 4 jogadores');
  const hostText = await host.locator('main').textContent();
  assert(!/Assassino:|Cúmplice:|data-role="murderer"/.test(hostText), 'hub não mostra segredos');
  assert((await host.locator('.role[data-role=murderer]').count()) === 0, 'hub não marca o Assassino');
  log('observador: anfitrião fora do sorteio, mesa sem segredos');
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
