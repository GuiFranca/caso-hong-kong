# Caso Hong Kong

Sorteio de papéis e cartas para o jogo de tabuleiro **Deception: Murder in Hong Kong**, direto no celular.

- App web estático (Angular, standalone + signals), sem backend.
- O celular do anfitrião é o "servidor": os jogadores se conectam a ele por WebRTC (PeerJS), entrando por código ou QR.
- Papéis e solução ficam secretos; as cartas de Meio e Pista ficam abertas para todos.

Plano da v1: [docs/PLANO.md](docs/PLANO.md).

## Desenvolvimento

```bash
npm install
npm start                       # http://localhost:4200
```

### Teste com dois "celulares" sem internet

O servidor público de sinalização do PeerJS pode ser trocado por um local com `?signal=host:porta`:

```bash
node e2e/signal-server.cjs      # sinalização em 127.0.0.1:9000
npx ng serve --port 4300
node e2e/step1.cjs              # anfitrião + jogador em contextos separados do Chromium
```

Este projeto não é afiliado à editora do jogo.
