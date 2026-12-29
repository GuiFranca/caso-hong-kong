# Caso Hong Kong

Sorteio secreto de papéis para o jogo de tabuleiro **Deception: Murder in Hong Kong**, direto no celular.

- App web estático (Angular, standalone + signals), sem backend.
- O celular do anfitrião é o "servidor": os jogadores se conectam a ele por WebRTC (PeerJS), entrando por código ou QR.
- O app sorteia os papéis e distribui cartas de Meio e Pista (3, 4 ou 5 de cada por jogador), com baralho próprio. O anfitrião pode desligar as cartas e usar as físicas.
- Ninguém repete como Perito até todos na sala terem sido (o anfitrião pode desligar).

No ar: https://caso-hong-kong.vercel.app/

Plano da v1: [docs/PLANO.md](docs/PLANO.md) · Roteiro de teste em celulares: [docs/ROTEIRO-TESTE.md](docs/ROTEIRO-TESTE.md) · Relatório de validação: [docs/validacao/RELATORIO-VALIDACAO.pdf](docs/validacao/RELATORIO-VALIDACAO.pdf).

## Desenvolvimento

```bash
npm install
npm start                       # http://localhost:4200
```

## Testes

```bash
npm run test:core               # núcleo (sorteio, visões, acusação, sala): tipos + 66 testes
```

Partida completa com vários "celulares" (contextos separados do Chromium). O servidor público de sinalização
do PeerJS pode ser trocado por um local com `?signal=host:porta`:

```bash
npm run signal                  # sinalização em 127.0.0.1:9000
npx ng serve --port 4300
npm run e2e                     # anfitrião + 5 jogadores, recarregamentos, observador com 13
SIGNAL=public npm run e2e       # o mesmo, pelo servidor público do PeerJS (como em produção)
BASE=https://caso-hong-kong.vercel.app SIGNAL=public npm run e2e   # contra o site publicado
npm run validate                # tudo acima contra o site publicado + PDF em docs/validacao/
```

## Estrutura

- `src/app/core/` — núcleo em TypeScript puro (regras, sala, protocolo, baralho em `cartas.json`).
- `src/app/net/` — transporte PeerJS (anfitrião e jogador, com reconexão).
- `src/app/state/` — serviços com signals: `HostRoomService` (a sala no celular do anfitrião) e `PlayerSessionService`.
- `src/app/ui/`, `src/app/pages/` — telas.

## Publicação

Site estático (`dist/caso-hong-kong/browser`). `vercel.json` (Vercel) e `public/_redirects` (Cloudflare Pages)
mandam qualquer rota para `index.html`.

Este projeto não é afiliado à editora do jogo.
