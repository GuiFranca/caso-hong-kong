// Dois "celulares" (contextos isolados) conectados via sinalização PeerJS local.
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:4300';
const Q = '?signal=127.0.0.1:9000';
(async () => {
  const browser = await chromium.launch();
  const host = await (await browser.newContext()).newPage();
  const phone = await (await browser.newContext()).newPage();
  for (const p of [host, phone]) p.on('console', (m) => m.type() === 'error' && console.log('[console]', m.text()));
  await host.goto(BASE + '/host' + Q);
  await host.getByTestId('host-status').filter({ hasText: 'online' }).waitFor({ timeout: 15000 });
  const code = (await host.getByTestId('room-code').textContent()).trim();
  console.log('code', code);
  await phone.goto(`${BASE}/j/${code}${Q}`);
  await phone.getByTestId('player-status').filter({ hasText: 'connected' }).waitFor({ timeout: 20000 });
  await host.getByText('Ping todos').click();
  await phone.getByTestId('pings').filter({ hasText: '1' }).waitFor({ timeout: 5000 });
  await host.getByText('1 pings').waitFor({ timeout: 5000 });
  console.log('OK: 2 aparelhos conectados, ping/pong ida e volta');
  await browser.close();
})().catch((e) => { console.error('FALHOU', e.message); process.exit(1); });
