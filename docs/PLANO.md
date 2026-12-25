# Deception: Murder in Hong Kong — Sorteio de papéis · Plano da v1

Prazo: **pronto para uso até 23/12/2026** (hoje: 12/12 → 11 dias).
Base de código: o núcleo TypeScript do `deception-app.zip` (28 testes). A etapa 1 já feita (Angular + PeerJS) entra como referência e é reaproveitada.

---

## 1. Objetivo

Substituir o baralho de papéis e o sorteio das cartas na mesa. Cada pessoa usa o próprio celular. O celular do anfitrião sorteia e distribui; os outros recebem só o que podem ver. Não há backend: o app é estático e a comunicação é direta entre celulares (WebRTC).

## Cartas no app (25/12)

As cartas de Meio e Pista voltam ao app, por opção do anfitrião: 3, 4 ou 5 de cada tipo por jogador (padrão 5), ou cartas físicas (só papéis). O baralho do app (`cartas.json`) é próprio, não é a lista do jogo original. O crime escolhido só chega a Assassino, Cúmplice e Perito. Substitui o trecho abaixo onde ele diz `WITH_CARDS = false`.

## Mudança de escopo (12/12)

**A v1 sorteia só os papéis.** As cartas de Meio e Pista, a escolha do crime pelo Assassino e as acusações continuam no jogo físico, na mesa. O app:
- sorteia os papéis (inclusive o Perito), com Cúmplice e Testemunha opcionais a partir de 6 e sem limite de jogadores (acima de 12, só mais investigadores);
- mostra a cada um, segurando o dedo, o que o papel permite ver: Cúmplice vê o Assassino (e vice-versa), Testemunha vê os dois sem saber quem é quem, Perito vê todos;
- deixa o Perito público na mesa;
- encerra a rodada (Perito ou anfitrião) revelando os papéis a todos, sem declarar vencedor — o resultado é decidido na mesa.

O núcleo continua sabendo distribuir cartas, escolher crime e acusar (`withCards: true`), com testes, para uma versão futura; o app usa `WITH_CARDS = false`. Itens abaixo que falam de cartas, crime e acusação no app ficam para depois da v1.

## 2. Escopo da v1

**Dentro**
- Criar sala (anfitrião) e entrar por código ou QR.
- Lobby com lista ao vivo, renomear/remover jogador, reordenar não (ordem = entrada).
- Configurar a partida: incluir Cúmplice e/ou Testemunha (só com 6+ jogadores).
- Sorteio de papéis e de 4 cartas de Meio + 4 de Pista por jogador.
- Mesa pública: as cartas de todos ficam visíveis para todos.
- Tela secreta de papel (tocar e segurar para revelar).
- Assassino escolhe 1 Meio + 1 Pista da própria mão.
- Visões por papel: Cúmplice vê o Assassino; Testemunha vê Assassino e Cúmplice sem saber quem é quem; Perito vê tudo (papéis e solução).
- Acusação: cada investigador acusa uma vez (jogador + Meio + Pista); o app diz se acertou e encerra a partida se acertar.
- Fim de partida: revela tudo para todos; "Nova rodada" com os mesmos jogadores.
- Reconexão: recarregar a página devolve a mesma mão; anfitrião que recarrega restaura a sala do localStorage.
- Tela sempre ligada (Wake Lock).
- Interface em português, pensada para celular em pé.

**Fora da v1**
- Peças de cena do Perito (causa da morte, local, etc.): continuam físicas na mesa.
- Fase de "assassinato ao vivo" com olhos fechados, cronômetro de rodadas, chat.
- Contas, histórico de partidas, várias salas por anfitrião, outros idiomas.
- Servidor TURN próprio (ver Riscos).

## 3. Regras assumidas (conferir)

| Jogadores | Perito | Assassino | Cúmplice | Testemunha | Investigadores |
|---|---|---|---|---|---|
| 4–5 | 1 | 1 | — | — | o resto |
| 6–12 | 1 | 1 | opcional | opcional | o resto |
| 13+ | 1 | 1 | opcional | opcional | o resto (regra da casa) |

- Mínimo de 4 jogadores.
- **Tudo é sorteado**: o papel de Perito também (ninguém escolhe), e as cartas de Meio e Pista são sorteadas aleatoriamente do baralho.
- O Perito é anunciado a todos assim que o sorteio sai (no jogo ele conduz a partida às claras) e **não recebe cartas**; os demais recebem 4 Meio + 4 Pista. Se o núcleo do zip tratar diferente, sigo o núcleo e aviso.
- Cartas sem repetição na partida. As cartas de exemplo do núcleo bastam para 12+ jogadores? *Conferir ao abrir o zip; se faltar, ampliar a lista.*
- **Todos, exceto o Perito, podem acusar uma vez** (o Assassino e o Cúmplice também, para disfarçar); acusação errada só gasta o crachá.

## 4. Arquitetura

- **Angular estático** (standalone + signals, sem zone.js), publicado na Vercel ou Cloudflare Pages.
- **Anfitrião autoritativo**: o celular do anfitrião guarda o estado (sala, papéis, solução) e roda o núcleo. Jogadores só mandam intenções (entrar, escolher solução, acusar) e recebem **a própria visão** já filtrada pelo núcleo. Papéis e solução nunca vão para quem não pode ver.
- **PeerJS** com o servidor público de sinalização (0.peerjs.com). Id do anfitrião = prefixo + código da sala. STUN do Google.
- **Persistência**
  - Jogador: `clientId` (aparelho) + `playerCode` (vaga na sala) no localStorage → volta com a mesma mão.
  - Anfitrião: estado completo da sala no localStorage a cada mudança → ao recarregar, reabre com o mesmo código e os jogadores reconectam sozinhos.
- **Protocolo**: os tipos de mensagem host↔jogador do núcleo; o transporte só serializa JSON.
- **Pastas**: `src/app/core/` (núcleo do zip, sem Angular), `net/` (transporte), `state/` (serviços com signals: HostRoom, PlayerSession), `pages/`, `ui/` (componentes de carta, QR, revelar).

## 5. Telas e fluxo

```
Início ──► Criar sala ──► Lobby do anfitrião ──► Configurar ──► Sortear ──► Mesa (anfitrião joga também)
   │                                                                          │
   └──► Entrar (código/QR) ──► Nome ──► Lobby do jogador ──► Meu papel ──► Mesa ──► Acusar ──► Fim
```

1. **Início** — "Criar sala" / campo de código + "Entrar". Se há sala salva: "Voltar para a sala ABCDE".
2. **Lobby do anfitrião** — modo (jogador/observador), código grande, QR, link para copiar/compartilhar, lista ao vivo (conectado/desconectado), remover jogador, opções Cúmplice/Testemunha (habilitadas a partir de 6), botão "Sortear" (habilitado a partir de 4).
3. **Entrar** — nome (lembrado no aparelho) → lobby do jogador: "Aguardando o anfitrião", lista de quem já entrou.
4. **Meu papel** — tela escura, "segure para ver", mostra papel e o que o papel permite ver (Cúmplice: quem é o Assassino; Testemunha: os dois nomes embaralhados).
5. **Assassino: escolher solução** — sua mão com seleção de 1 Meio + 1 Pista, confirmar. Os outros veem "Aguardando o Assassino".
6. **Mesa** — lista de jogadores com as 8 cartas de cada um (Meio em azul, Pista em vermelho); botão discreto "Meu papel" para revisar.
7. **Perito** — mesma mesa + painel secreto: papéis de todos, solução destacada nas cartas do Assassino, status das acusações.
8. **Acusar** — escolher jogador → Meio → Pista dele → confirmar. Resultado para todos: "Fulano acusou X com A + B: errou" (sem revelar a solução) ou acerto → Fim.
9. **Fim** — revela papéis e solução; "Nova rodada" (anfitrião) mantém os jogadores.

**Dois modos de anfitrião**, escolhidos ao criar a sala (dá para trocar no lobby):
- **Anfitrião jogador** (padrão): entra no sorteio como qualquer um. A tela tem uma aba "Sala" (gerenciar, QR, mesa) e uma aba "Eu" com a própria visão de jogador, inclusive o papel secreto com "segure para ver".
- **Anfitrião observador (hub)**: não entra no sorteio. O celular fica no centro da mesa mostrando QR, lista de jogadores, a mesa pública com as cartas de todos e o placar de acusações; nunca mostra papéis nem solução até o fim da partida.

Observação: o estado completo (com os segredos) fica na memória do celular do anfitrião; quem abrir as ferramentas de desenvolvedor dele consegue ver. Para um jogo de mesa entre amigos isso é aceitável.

## 6. Etapas

Cada etapa termina com build ok, testes do núcleo passando, teste automático com 2+ navegadores e commit.

| # | Etapa | Entrega / critério de aceite | Data-alvo |
|---|---|---|---|
| 0 | Plano + repositório | Plano aprovado; repositório público `caso-hong-kong` no GitHub; núcleo do zip no projeto com os 28 testes rodando (Vitest) | 13/12 |
| 1 | Projeto Angular e 2 celulares conectados | Reaproveita a etapa já feita: anfitrião e jogador trocam mensagens; Wake Lock | 13/12 |
| 2 | Lobby | Código, QR, link, lista ao vivo, nome, remover jogador, modo anfitrião jogador/observador | 14/12 |
| 3 | Ligar o núcleo | Sorteio de papéis e cartas via núcleo; cada jogador recebe só a própria visão | 15/12 |
| 4 | Tela do jogador | Revelar papel, mesa com as cartas de todos, Assassino escolhe solução | 16–17/12 |
| 5 | Perito e acusação | Painel do Perito, acusar, resultado, fim, nova rodada | 17–18/12 |
| 6 | Reconexão e restauração | Recarregar jogador → mesma mão; recarregar anfitrião → sala restaurada; celular bloqueado e desbloqueado | 19/12 |
| 7 | Publicar e testar | **Só com sua autorização**: deploy (Vercel ou Cloudflare Pages), teste em celulares reais (Android + iPhone, Wi-Fi e 4G) | 20–21/12 |
| — | Folga para correções | | 22/12 |

## Andamento (12/12)

- [x] Etapa 0 — repositório `GuiFranca/caso-hong-kong`; núcleo em `src/app/core` com os 28 testes originais.
- [x] Extensões do núcleo (+10 testes): anfitrião observador, remover jogador, histórico de acusações, visão pública da mesa, fim por tempo (Perito ou anfitrião), baralho próprio de 90 Meios + 90 Pistas.
- [x] Etapa 1 — Angular + 2 celulares conectados.
- [x] Etapa 2 — lobby com código, QR, convite, lista ao vivo, remover jogador, modo jogador/observador, opções.
- [x] Etapa 3 — núcleo ligado: sorteio no anfitrião, cada jogador recebe só a própria visão.
- [x] Etapa 4 — tela do jogador: papel com "segure para ver", escolha do crime, mesa pública.
- [x] Etapa 5 — Perito (segredos + destacar crime + encerrar), acusação, chute da Testemunha, fim, nova rodada.
- [x] Etapa 6 — reconexão (token por sala, ping/pong, volta do bloqueio de tela) e restauração do anfitrião.
- [x] Mudança de escopo: só papéis (+11 testes no núcleo; e2e refeito, inclusive 13 jogadores com observador).
- [x] Etapa 7a — publicado em https://caso-hong-kong.vercel.app/ (Vercel, deploy a cada push na `main`); partida automática completa passou contra o site publicado, com o servidor público do PeerJS.
- [ ] Etapa 7b — teste em celulares reais: [ROTEIRO-TESTE.md](ROTEIRO-TESTE.md).

Teste automático cobrindo 2 a 6: `npm run e2e` (também passou pelo servidor público do PeerJS com `SIGNAL=public`).

## 7. Testes

- Núcleo: os 28 testes do zip + novos casos que surgirem (Vitest).
- Integração: script Playwright com vários contextos (anfitrião + N jogadores) usando um servidor de sinalização local — o público não é acessível deste ambiente.
- Manual em celulares reais na etapa 7, com roteiro de checagem (entrar por QR, recarregar, bloquear tela, anfitrião recarregar, partida completa com 6+).

## 8. Riscos

- **4G / redes com NAT restrito**: sem servidor TURN algumas conexões podem não fechar. Mitigação: jogar todos no mesmo Wi-Fi; se falhar no teste real, adicionar um TURN gratuito.
- **Servidor público do PeerJS fora do ar**: sem plano B na v1; a reconexão automática tenta de novo.
- **Celular do anfitrião bloqueado ou app em segundo plano (iPhone)**: derruba as conexões. Mitigação: Wake Lock + aviso na tela "mantenha esta tela aberta"; jogadores reconectam sozinhos quando ele volta.
- **Prazo**: etapas 6–7 são as que mais costumam surpreender; por isso vêm antes da folga do dia 22.

## 9. Perguntas em aberto

Respondidas em 12/12: Perito sorteado e todas as cartas sorteadas; anfitrião joga no mesmo celular, com modo observador (hub) opcional; todos menos o Perito acusam; repositório público `caso-hong-kong`.

Pendente: o zip do núcleo (`deception-app.zip`).
