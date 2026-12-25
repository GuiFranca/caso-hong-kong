import { Role, Winner } from '../core/types';

export const ROLE_NAME: Record<Role, string> = {
  forensic: 'Perito Forense',
  murderer: 'Assassino',
  accomplice: 'Cúmplice',
  witness: 'Testemunha',
  investigator: 'Investigador',
};

export const ROLE_HINT: Record<Role, string> = {
  forensic: 'Você conhece o crime. Conduza a investigação com as peças de cena, sem falar.',
  murderer: 'Escolha 1 Meio e 1 Pista da sua mão. Despiste os investigadores.',
  accomplice: 'Você sabe quem é o Assassino e qual foi o crime. Ajude sem se entregar.',
  witness: 'Você viu dois suspeitos: um é o Assassino, o outro o Cúmplice. Não se exponha.',
  investigator: 'Descubra o Assassino, o Meio e a Pista. Você tem 1 acusação.',
};

export const WINNER_TEXT: Record<Winner, string> = {
  investigators: 'Os investigadores venceram',
  murderer: 'O Assassino venceu',
};

export const END_REASON: Record<string, string> = {
  'murderer-caught': 'O Assassino foi pego com o Meio e a Pista certos.',
  'witness-found': 'O Assassino foi pego, mas encontrou a Testemunha.',
  'time-up': 'O tempo acabou sem ninguém resolver o crime.',
  cancelled: 'A partida foi encerrada antes de o crime ser escolhido.',
  'round-over': 'Papéis revelados. O resultado foi decidido na mesa.',
};

export const REJECT_TEXT: Record<string, string> = {
  'name-taken': 'Já tem alguém com esse nome na sala. Escolha outro.',
  'game-in-progress': 'Tem uma partida em andamento. Você entra na próxima partida.',
  'room-full': 'A sala está cheia.',
  'bad-version': 'Versão do app diferente da do anfitrião. Recarregue a página.',
};
