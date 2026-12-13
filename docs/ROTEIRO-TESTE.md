# Roteiro de teste em celulares reais

Site: https://caso-hong-kong.vercel.app/
Ideal: 4 a 6 aparelhos, pelo menos 1 iPhone e 1 Android. Marque cada item.

## 1. Entrar
- [ ] Anfitrião: abrir o site, digitar o nome, "Vou jogar neste celular", **Criar sala**. Aparece "Sala aberta" com ponto verde.
- [ ] Jogador A entra **lendo o QR** com a câmera; jogador B **digitando o código** na tela inicial.
- [ ] A lista do anfitrião mostra todos com ponto verde; a tela dos jogadores mostra a mesma lista.
- [ ] Alguém tenta entrar com um nome que já existe → recebe aviso e escolhe outro.

## 2. Sortear (4–5 jogadores, depois 6+)
- [ ] Com menos de 4 conectados o botão de sortear fica desligado.
- [ ] Com 6+: ligar Cúmplice e Testemunha e sortear.
- [ ] Cada um segura o dedo no cartão e vê o papel; ao soltar, esconde.
- [ ] Cúmplice vê o nome do Assassino; Assassino vê o do Cúmplice.
- [ ] Testemunha vê dois nomes, sem dizer quem é quem.
- [ ] Perito vê Assassino, Cúmplice e Testemunha. Todos veem quem é o Perito na lista.
- [ ] Investigador não vê nada além do próprio papel.

## 3. Quedas e volta
- [ ] Um jogador **recarrega a página** → volta com o mesmo papel.
- [ ] Um jogador **bloqueia a tela** por 1 minuto e desbloqueia → volta a "Conectado" sozinho.
- [ ] Um jogador **troca de app** (WhatsApp) e volta → idem.
- [ ] O **anfitrião recarrega** → mesma sala, mesmo código; em até ~30 s todos voltam a "Conectado".
- [ ] A tela do anfitrião **não apaga sozinha** durante a partida (Wake Lock).

## 4. Encerrar e nova rodada
- [ ] O Perito toca **Encerrar a rodada e revelar papéis** → todos veem os papéis.
- [ ] Anfitrião toca **Nova rodada** → novo sorteio, papéis diferentes.
- [ ] Anfitrião remove um jogador na lista entre rodadas → o celular dele mostra "Você saiu da sala".

## 5. Modo observador (hub)
- [ ] Criar sala com "Só observar". O celular do anfitrião não recebe papel e não mostra segredos durante a rodada.
- [ ] Encerrar pela tela do hub → os papéis aparecem no hub e nos celulares.

## 6. Rede
- [ ] Todos no mesmo Wi-Fi: tudo acima funciona.
- [ ] **Teste do TURN sem sair do Wi-Fi**: anfitrião abre `https://caso-hong-kong.vercel.app/?relay=1` e cria a sala;
  um jogador abre `https://caso-hong-kong.vercel.app/?relay=1`, digita o código e entra. Se entrar, o servidor de
  retransmissão (TURN) está funcionando. (Feche as abas depois: o `relay=1` vale até fechar a aba.)
- [ ] Um jogador **só no 4G/5G** (Wi-Fi desligado) entra pelo QR e recebe o papel.
  - Se não conectar em 20 s aparece o aviso "Não conseguimos falar com o celular do anfitrião". Anote a operadora.
  - Saída imediata para a noite do jogo: o jogador entra no Wi-Fi do anfitrião, ou o anfitrião roteia a internet.

Anote aparelho, sistema, navegador e o que aconteceu em cada falha.
