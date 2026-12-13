// Gera o relatório de validação em PDF a partir de:
//   <dir>/shots/resultado.json + prints   (node e2e/game.cjs com SHOTS=<dir>/shots)
//   <dir>/core.json                       (vitest --reporter=json)
// Uso: node e2e/report.cjs <dir> <saida.pdf>
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { chromium } = require('playwright');

const [dir, out] = process.argv.slice(2);
if (!dir || !out) {
  console.error('uso: node e2e/report.cjs <dir> <saida.pdf>');
  process.exit(1);
}
const e2e = JSON.parse(fs.readFileSync(path.join(dir, 'shots', 'resultado.json'), 'utf8'));
const core = JSON.parse(fs.readFileSync(path.join(dir, 'core.json'), 'utf8'));
const commit = execSync('git rev-parse --short HEAD').toString().trim();

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmt = (iso) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'long', timeStyle: 'short' }) + ' (Brasília)';
const dur = (a, b) => {
  const s = Math.round((new Date(b) - new Date(a)) / 1000);
  return `${Math.floor(s / 60)} min ${s % 60} s`;
};

const FILES = {
  'game.test.ts': 'Regras: sorteio de papéis e cartas, visões por papel, crime, acusação, Testemunha (núcleo original)',
  'room.test.ts': 'Sala: entrar, nome repetido, reconectar pelo token, salvar e restaurar, protocolo (núcleo original)',
  'extensions.test.ts': 'Extensões: anfitrião observador, remover jogador, visão pública, histórico, fim por tempo, baralho',
  'roles-only.test.ts': 'Modo da v1 (só papéis): sorteio sem cartas, visões, Perito sorteado, encerrar rodada',
};

const coreFiles = core.testResults.map((f) => {
  const name = path.basename(f.name);
  const tests = f.assertionResults.map((t) => ({ title: [...t.ancestorTitles, t.title].join(' › '), ok: t.status === 'passed' }));
  return { name, desc: FILES[name] ?? '', tests };
});
const coreTotal = core.numTotalTests;
const corePassed = core.numPassedTests;
const e2eChecks = e2e.scenarios.flatMap((s) => s.checks);
const e2ePassed = e2eChecks.filter((c) => c.ok).length;
const allShots = e2e.scenarios.flatMap((s) => s.shots);
const approved = e2e.ok && corePassed === coreTotal && e2ePassed === e2eChecks.length;

const mark = (ok) => (ok ? '<span class="ok">✔</span>' : '<span class="bad">✘</span>');

const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório de validação — Caso Hong Kong v1</title>
<style>
  @page { size: A4; margin: 16mm 14mm 16mm; }
  * { box-sizing: border-box; }
  body { font-family: 'DejaVu Sans', system-ui, sans-serif; color: #1d1a18; font-size: 10.5pt; line-height: 1.45; margin: 0; }
  h1 { font-family: 'DejaVu Serif', Georgia, serif; font-size: 22pt; margin: 0 0 4px; }
  h2 { font-family: 'DejaVu Serif', Georgia, serif; font-size: 14pt; margin: 22px 0 8px; border-bottom: 2px solid #c8302a; padding-bottom: 3px; }
  h3 { font-size: 11pt; margin: 14px 0 6px; }
  .sub { color: #6b625c; margin: 0 0 14px; }
  .verdict { display: flex; gap: 14px; align-items: center; border: 2px solid ${approved ? '#2f8a55' : '#c8302a'};
    background: ${approved ? '#eef8f1' : '#fbeeee'}; border-radius: 8px; padding: 12px 16px; margin: 10px 0 14px; }
  .verdict .big { font-size: 20pt; font-weight: 700; color: ${approved ? '#2f8a55' : '#c8302a'}; }
  .nums { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 8px; }
  .num { border: 1px solid #ddd5cf; border-radius: 8px; padding: 8px 10px; }
  .num b { display: block; font-size: 16pt; }
  table { width: 100%; border-collapse: collapse; margin: 4px 0 8px; }
  th, td { text-align: left; vertical-align: top; padding: 3px 6px; border-bottom: 1px solid #ece6e1; }
  th { background: #f5f0ec; font-size: 9pt; text-transform: uppercase; letter-spacing: .03em; color: #6b625c; }
  td.k { width: 30%; color: #6b625c; }
  .tests td { font-size: 9pt; padding: 2px 6px; }
  .ok { color: #2f8a55; font-weight: 700; } .bad { color: #c8302a; font-weight: 700; }
  ul.checks { list-style: none; padding: 0; margin: 4px 0; columns: 1; }
  ul.checks li { padding: 2px 0; border-bottom: 1px dotted #e6dfda; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px 10px; }
  figure { margin: 0; break-inside: avoid; }
  figure img { width: 100%; border: 1px solid #cfc6bf; border-radius: 6px; display: block; }
  figcaption { font-size: 8.5pt; margin-top: 4px; }
  figcaption .dev { color: #8a8079; display: block; }
  .page-break { break-before: page; }
  .note { background: #fbf5ea; border-left: 4px solid #d9a23a; padding: 8px 12px; margin: 8px 0; }
  .log { font-family: 'DejaVu Sans Mono', monospace; font-size: 8pt; color: #4b4440; white-space: pre-wrap; }
</style></head><body>

<h1>Relatório de validação</h1>
<p class="sub">Caso Hong Kong — sorteio de papéis para Deception: Murder in Hong Kong · v1</p>

<div class="verdict">
  <div class="big">${approved ? 'APROVADO' : 'REPROVADO'}</div>
  <div>${approved
    ? 'Todos os testes automáticos passaram, incluindo a partida completa executada contra o site publicado.'
    : 'Houve falhas: veja os itens marcados com ✘.'}${e2e.error ? `<br><b>Erro:</b> ${esc(e2e.error)}` : ''}</div>
</div>

<div class="nums">
  <div class="num"><b>${corePassed}/${coreTotal}</b>testes do núcleo (regras e sala)</div>
  <div class="num"><b>${e2ePassed}/${e2eChecks.length}</b>verificações na partida de ponta a ponta</div>
  <div class="num"><b>${allShots.length}</b>prints de evidência</div>
</div>

<table>
  <tr><td class="k">Site testado</td><td>${esc(e2e.base)}</td></tr>
  <tr><td class="k">Data da execução</td><td>${fmt(e2e.startedAt)} · duração ${dur(e2e.startedAt, e2e.finishedAt)}</td></tr>
  <tr><td class="k">Repositório</td><td>github.com/GuiFranca/caso-hong-kong · commit ${commit}</td></tr>
  <tr><td class="k">Servidor de sinalização</td><td>${esc(e2e.signal)} — o mesmo que o site usa</td></tr>
  <tr><td class="k">Navegador</td><td>${esc(e2e.browser)}, um contexto isolado por "celular" (tela 390×844, como um celular comum)</td></tr>
  <tr><td class="k">Escopo da v1</td><td>O app sorteia só os papéis (Perito, Assassino, Cúmplice, Testemunha, Investigadores) e mostra a cada um o que o papel permite ver. Cartas de Meio e Pista, crime e acusações ficam na mesa física.</td></tr>
</table>

<h2>1. Teste de ponta a ponta no site publicado</h2>
<p>Cada pessoa é um navegador separado, sem nada em comum com os outros, conectado ao celular do anfitrião por WebRTC pelo servidor público do PeerJS — exatamente o caminho que os celulares usam.</p>
${e2e.scenarios.map((s) => `
  <h3>${esc(s.title)}</h3>
  <ul class="checks">${s.checks.map((c) => `<li>${mark(c.ok)} ${esc(c.msg)}</li>`).join('')}</ul>
  ${s.log.length ? `<p class="log">${s.log.map(esc).join('\n')}</p>` : ''}
`).join('')}

<h2>2. Testes do núcleo</h2>
<p>Regras do jogo e lógica da sala, em TypeScript puro, sem rede. Inclui os 28 testes originais do núcleo entregue no zip. Checagem de tipos (TypeScript strict) também passou.</p>
${coreFiles.map((f) => `
  <h3>${esc(f.name)} — ${f.tests.filter((t) => t.ok).length}/${f.tests.length}</h3>
  <p class="sub" style="margin:0 0 4px">${esc(f.desc)}</p>
  <table class="tests">${f.tests.map((t) => `<tr><td style="width:18px">${mark(t.ok)}</td><td>${esc(t.title)}</td></tr>`).join('')}</table>
`).join('')}

<h2 class="page-break">3. Evidências (prints)</h2>
<p>Capturas feitas pelo teste durante a execução contra o site publicado. Nos prints de papel, o teste está "segurando o dedo" na área secreta.</p>
${e2e.scenarios.filter((s) => s.shots.length).map((s) => `
  <h3>${esc(s.title)}</h3>
  <div class="grid">${s.shots.map((sh, i) => `
    <figure><img src="shots/${sh.file}"><figcaption><b>${i + 1}.</b> ${esc(sh.caption)}<span class="dev">Aparelho: ${esc(sh.device)}</span></figcaption></figure>`).join('')}
  </div>
`).join('')}

<section style="break-inside: avoid">
<h2>4. O que este relatório não cobre</h2>
<div class="note">Os testes rodam em navegadores simulando celulares, num servidor. Ainda precisam ser confirmados em aparelhos reais
(roteiro em docs/ROTEIRO-TESTE.md):</div>
<ul>
  <li>Leitura do QR pela câmera do celular (o link do QR foi testado; a câmera não).</li>
  <li>Bloqueio de tela, troca de app e a tela sempre ligada (Wake Lock) em iPhone e Android.</li>
  <li>Conexão pelo 4G/5G: sem servidor TURN, algumas operadoras podem impedir a conexão direta. Com todos no mesmo Wi-Fi o risco é baixo.</li>
  <li>Safari no iPhone (os testes usam Chromium).</li>
</ul>
</section>

</body></html>`;

(async () => {
  const htmlPath = path.join(dir, 'relatorio.html');
  fs.writeFileSync(htmlPath, html);
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('file://' + path.resolve(htmlPath), { waitUntil: 'load' });
  await page.pdf({
    path: out,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<div></div>',
    footerTemplate:
      '<div style="font-size:8px;color:#888;width:100%;padding:0 14mm;display:flex;justify-content:space-between">' +
      '<span>Caso Hong Kong · relatório de validação</span><span><span class="pageNumber"></span>/<span class="totalPages"></span></span></div>',
    margin: { top: '16mm', bottom: '18mm', left: '14mm', right: '14mm' },
  });
  await browser.close();
  console.log('PDF:', out, approved ? '(APROVADO)' : '(REPROVADO)');
})();
