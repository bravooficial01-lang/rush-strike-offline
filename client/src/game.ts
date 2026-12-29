// Motor do Bravo Arena (mesmo visual e gameplay do jogo original),
// adaptado pro online: mundo fixo 720×1280 (os dois celulares veem o
// mesmo mapa), cada jogador controla o seu soldado (sempre o azul, em
// baixo da tela dele — quem entrou na sala vê o mundo girado 180°) e o
// rival é desenhado a partir dos snapshots que chegam do servidor.
//
// Dano é autoritativo de quem apanha: tiro do rival só tira
// vida no celular de quem foi atingido. Paredes de tijolo têm vida
// compartilhada via eventos (quem atira avisa o dano). O escudo é
// uma parede curvada sempre virada pro adversário (gira atrás dele
// sozinha), com vida própria: os tiros do adversário vão
// destruindo ele (racha conforme apanha), mas dura o bastante pra
// dar tempo de usar 2 kits antes de quebrar. Também desliga
// quando o próprio jogador atira — e aí é só apertar o
// botão de novo pra ligar outra vez com a vida que sobrou (ele
// recarrega aos poucos desligado). Quebrou, espera recarregar um
// pouco pra religar. Sem velocidade nenhuma.
// Nos modos robô e X1 no mesmo celular tudo é simulado local, igual ao
// jogo original: no mesmo celular o azul joga da ponta de baixo e o
// vermelho da ponta de cima, cada um com seus botões na sua ponta.
// Contra o Bot é 100% local, sem rede durante a partida (ping 0ms).
// No online vale a predição local: meu movimento, tiro, escudo,
// granada e cura acontecem na hora neste aparelho, sem esperar o
// servidor; a posição vai no máximo 20x/s e o rival é desenhado
// projetado/suavizado a partir dos snapshots dele, sem teleporte.

import { shotDataUri as shotUrl } from "./assets/shot-data";
import { gruntMaleDataUri as gruntUrl } from "./assets/grunt-male-data";
import { farmeiAuraDataUri as auraUrl } from "./assets/farmei-aura-data";
import type { ControlsLayout } from "./layout";

// Armas do jogo: o Fuzil AK e a Escopeta de sempre, mais as
// submetralhadoras que o dono pediu — P40, MP5, P90 e Thompson —
// cada uma com cadência, dano, espalhamento, alcance e desenho
// próprios (ver WEAPONS e drawWeapon).
export type WeaponId =
  | "fuzil"
  | "escopeta"
  | "p40"
  | "mp5"
  | "p90"
  | "thompson";
export const WEAPON_IDS: WeaponId[] = [
  "fuzil",
  "escopeta",
  "p40",
  "mp5",
  "p90",
  "thompson",
];
export function isWeaponId(v: unknown): v is WeaponId {
  return (
    v === "fuzil" ||
    v === "escopeta" ||
    v === "p40" ||
    v === "mp5" ||
    v === "p90" ||
    v === "thompson"
  );
}
// desenho jogável: todos os visuais da tela Personagens —
// Soldado Bravo, Soldado Verde de roupa verde, os animais
// (o Gatinho Preto que o dono mandou, olhos
// amarelos, orelha rosa, cara de bravo), a Gatinha Branca, o
// Panda, a Raposa Brava (laranjinha de rabo peludo com ponta
// branca), o Robô Neon (metal com visor e luzes ciano
// brilhando), o Ninja Yoru (skin de quem chega no
// Diamante, 2.900+: roupa preta, faixa azul com gema e
// katana nas costas) e a Dourada do Mestre. "dourado" é só a
// prévia da Dourada; na partida ela usa a base "soldado". O
// desenho vale em todos os modos e vai no snapshot online
// pro adversário ver quem tá do outro lado.
export type CharacterId =
  | "soldado"
  | "soldado-verde"
  | "gato-preto"
  | "gata-branca"
  | "panda"
  | "raposa"
  | "robo"
  | "ninja"
  | "dourado";
export const CHARACTER_IDS: CharacterId[] = [
  "soldado",
  "soldado-verde",
  "gato-preto",
  "gata-branca",
  "panda",
  "raposa",
  "robo",
  "ninja",
  "dourado",
];
// emojis pra se comunicar com o adversário na partida ONLINE
// (contra jogador real e contra o Bot da busca ranqueada):
// toca no botão de emoji, escolhe um e ele
// aparece numa bolhinha em cima do personagem, pros dois verem
// — e cada emoji tem seu som, pros dois ouvirem: 😡 raiva
// (rosnado), 😎 voz falando "farmei aura", 😭 chorando e
// 🤣 rindo (ver sEmoji)
export const MATCH_EMOJIS = ["😡", "😎", "😭", "🤣"] as const;
export type MatchEmoji = (typeof MATCH_EMOJIS)[number];
export function isMatchEmoji(v: unknown): v is MatchEmoji {
  return v === "😡" || v === "😎" || v === "😭" || v === "🤣";
}
export function isCharacterId(v: unknown): v is CharacterId {
  return (
    v === "soldado" ||
    v === "soldado-verde" ||
    v === "gato-preto" ||
    v === "gata-branca" ||
    v === "panda" ||
    v === "raposa" ||
    v === "robo" ||
    v === "ninja" ||
    v === "dourado"
  );
}
// "skin" guardada no perfil/snapshot: na tela Personagens os
// visuais são os animais (vão no desenho, CharacterId) e a Dourada
// do Mestre (só libera com 3.500+ pontos, igual ao prêmio;
// equipada, troca o visual pro Soldado Dourado). Neon, Fogo,
// Gelo e Sombria eram as auras da lista antiga: continuam no
// tipo só pra celular antigo não quebrar e a aura dele ainda
// desenhar na partida.
export type SkinId =
  | "padrao"
  | "neon"
  | "fogo"
  | "gelo"
  | "sombria"
  | "dourada";
export const SKIN_IDS: SkinId[] = [
  "padrao",
  "neon",
  "fogo",
  "gelo",
  "sombria",
  "dourada",
];
export function isSkinId(v: unknown): v is SkinId {
  return (
    v === "padrao" ||
    v === "neon" ||
    v === "fogo" ||
    v === "gelo" ||
    v === "sombria" ||
    v === "dourada"
  );
}
// efeito de cada skin na partida: aura pulsante atrás do
// personagem, aro brilhando e faíscas girando ao redor
// (Padrão não tem efeito nenhum)
export const SKIN_FX: Record<
  SkinId,
  { glow: string; ring: string; spark: string } | null
> = {
  padrao: null,
  neon: { glow: "rgba(34,211,238,.55)", ring: "#22d3ee", spark: "#f0abfc" },
  fogo: { glow: "rgba(249,115,22,.55)", ring: "#fb923c", spark: "#fde68a" },
  gelo: { glow: "rgba(125,211,252,.55)", ring: "#7dd3fc", spark: "#ffffff" },
  sombria: { glow: "rgba(168,85,247,.55)", ring: "#a855f7", spark: "#e9d5ff" },
  dourada: { glow: "rgba(250,204,21,.6)", ring: "#facc15", spark: "#fff7d6" },
};
// prêmio de patente visível na partida: 0 = nenhum, 1 = Diamante
// (arma azul brilhante), 2 = Mestre (personagem dourado com coroa
// + arma dourada). Vale enquanto estiver na patente ou acima.
export type RewardTier = 0 | 1 | 2;
// quatro arenas: a clássica (paredes/caixas), o ferro-velho
// (carcaças de carros velhos), o pós-apocalipse (cidade destruída:
// prédios quebrados, escombros e carros queimados) e o porto
// pirata (v208, no lugar do faroeste a pedido do dono: navio
// atravessado no centro, plataformas de madeira, canhões,
// barris e caixotes como cobertura, azul/dourado)
export type ArenaId = "classica" | "ferro-velho" | "pos-apocalipse" | "porto-pirata";
// id antigo da arena que saiu: sala salva, ajuste salvo no
// perfil ou servidor ainda na versão anterior mandando
// "faroeste" cai na Porto Pirata, que ocupou o lugar dela na
// roda — ninguém perde a escolha nem cai numa arena quebrada
export function normalizeArenaId(value: unknown): ArenaId {
  if (value === "faroeste" || value === "porto-pirata") return "porto-pirata";
  if (value === "ferro-velho" || value === "pos-apocalipse") return value;
  return "classica";
}
// A arena MUDA A CADA RODADA, rodando pelas 4: a escolhida no menu
// (ou a de quem criou a sala / de quem esperava na busca) é a da
// rodada 1, a rodada 2 é a próxima da lista, a 3 a seguinte, a 4 a
// última — nas 4 primeiras rodadas, uma arena diferente em cada.
// Se a partida passar da 4ª (primeiro a 4 pode ir até a 7ª), a
// roda continua do começo, nunca repetindo a arena da rodada
// anterior. Vale em todos os modos: Contra Bot, X1 Local, sala por
// código e busca online (no online o servidor manda a arena da
// rodada no sync, calculada do mesmo jeito, pros dois celulares
// caírem sempre na mesma arena).
export const ARENA_ROTATION: ArenaId[] = [
  "classica",
  "ferro-velho",
  "pos-apocalipse",
  "porto-pirata",
];
export const ARENA_NAME: Record<ArenaId, string> = {
  classica: "Arena Neon",
  "ferro-velho": "Ferro-Velho",
  "pos-apocalipse": "Pós-Apocalipse",
  "porto-pirata": "Porto Pirata",
};
export function arenaForRound(start: ArenaId, round: number): ArenaId {
  const i = ARENA_ROTATION.indexOf(normalizeArenaId(start));
  const at = (i < 0 ? 0 : i) + Math.max(1, Math.floor(round) || 1) - 1;
  return ARENA_ROTATION[at % ARENA_ROTATION.length] ?? "classica";
}
// níveis do bot: fácil, normal e difícil — sem meio-termo
// (pedido do dono: no Ouro da ranqueada o bot vem no fácil de
// verdade, igual ao Bronze e à Prata)
export type Difficulty = "facil" | "normal" | "dificil";
export type Phase = "menu" | "waiting" | "countdown" | "play" | "roundEnd" | "matchEnd";

export interface Snapshot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  aim: number;
  hp: number;
  dead: boolean;
  firing: boolean;
  locked: boolean;
  // vida do escudo em 0..40 (40 = cheio, 0 = desligado/quebrado).
  // Celular com a versão antiga lê como "segundos restantes x10" e,
  // com o snapshot renovando toda hora, o escudo dele fica até virar 0.
  shield: number;
  // versão antiga do jogo ainda manda gelo; ignorado, só não quebra
  gelo?: number;
  // granadas restantes no round (3 por round): vai no
  // snapshot pro adversário saber quantas tu ainda tem;
  // celular antigo não manda e entra o padrão
  grenades?: number;
  kits: number;
  weapon: WeaponId;
  // prêmio de patente do dono do snapshot (0/1/2), pro adversário
  // ver a arma azul do Diamante / o dourado com coroa do Mestre
  reward?: number;
  // skin escolhida pelo dono do snapshot, pro adversário ver
  // o gatinho/panda/dourada dele na partida
  character?: CharacterId;
  // Dourada do Mestre equipada pelo dono do snapshot, pro
  // adversário ver a aura dela também; celular antigo não
  // manda e entra sem aura
  skin?: SkinId;
}

// Eventos da partida online, cada um com os campos próprios
// dele — o mesmo formato tipado que o servidor aceita, limpa
// e devolve pro rival. Nada de dado livre/genérico.
export interface NetBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  homing: boolean;
  home: number;
  speed: number;
  dmg: number;
  wdmg: number;
}
// `at` é a hora do servidor em que ele recebeu o evento (só
// vem no evento que volta do servidor): com ela o jogo adianta
// a bala/granada do rival pelo tempo que ela levou na rede, em
// vez de ela nascer atrasada na boca da arma dele
export type NetEvent =
  | { type: "shot"; at?: number; data: { bullets: NetBullet[] } }
  | {
      type: "grenade";
      at?: number;
      data: { x: number; y: number; tx: number; ty: number; dur: number };
    }
  | {
      type: "wallHit";
      at?: number;
      data: { kind: "brick"; id: number; dmg: number; x: number; y: number };
    }
  | { type: "shield"; at?: number; data: { hp: number } }
  | { type: "emoji"; at?: number; data: { emoji: MatchEmoji } }
  | { type: "shieldOff"; at?: number; data: Record<string, never> }
  | { type: "shieldBreak"; at?: number; data: Record<string, never> }
  | { type: "nextRound"; at?: number; data: Record<string, never> }
  | { type: "rematch"; at?: number; data: Record<string, never> }
  | { type: "death"; at?: number; data: Record<string, never> };

export interface RoomStateIn {
  phase: Phase;
  round: number;
  score0: number;
  score1: number;
  phaseAt: number;
  serverNow: number;
  winner: number | null;
}

interface Obstacle {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  type?: "brick" | "sand" | "concrete" | "car" | "tires" | "ruin" | "rubble" | "ship" | "platform" | "cannon" | "crate" | "barrel";
  // carro velho: cor da pintura, frente virada e se é a van do centro
  paint?: number;
  flip?: boolean;
  van?: boolean;
  hp: number;
  maxHp: number;
  dead: boolean;
}

interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  owner: number;
  life: number;
  homing: boolean;
  home: number;
  speed: number;
  dmg: number;
  wdmg: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  t: number;
  color: string;
  r: number;
  // desenho/física da partícula (v188, realismo leve):
  // spark = faísca em risquinho, dust = poeira macia que
  // cresce e sobe, smoke = fumaça cinza, debris = pedacinho
  // sólido (lasca, cápsula, entulho). Sem kind = debris.
  kind?: "spark" | "dust" | "smoke" | "debris";
}

interface Floater {
  x: number;
  y: number;
  t: number;
  dur?: number;
  text: string;
  color: string;
  // número de dano: maior, com contorno e um pulinho ao nascer
  big?: boolean;
}

interface Player {
  slot: number;
  // time no modo Duo (0 azul, 1 vermelho); nos modos x1, me=0/opp=1
  team: 0 | 1;
  // nome do bot no modo Duo (parceiro e rivais), pra mostrar na cabeça
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  score: number;
  angle: number;
  aim: number;
  locked: boolean;
  // tempo de graça da mira grudenta: atirando, ela não solta na
  // hora se o adversário passar um instante atrás da beirada de
  // uma cobertura (senão o tiro sai na direção do movimento)
  lockGrace: number;
  cool: number;
  flash: number;
  dead: boolean;
  keyFire: boolean;
  // escudo (parede curvada sempre virada pro adversário, com vida
  // própria): ligado ou não, pra onde a parede tá virada (acompanha
  // o adversário sozinha, não segue a mira), vida restante (tiro do
  // adversário destrói; desligado recarrega aos poucos depois de
  // uma pausa), há quanto tempo ligou (animação de nascer), flash do
  // botão, flash ao bloquear e as ondulações dos impactos recentes
  // (ângulo no aro + idade). Atirar cancela; apertar o botão de novo
  // religa com a vida que sobrou — quebrou de vez, só religa depois
  // de recarregar um pouco.
  shieldOn: boolean;
  shieldAngle: number;
  shieldHp: number;
  shieldRegenT: number;
  shieldAge: number;
  shieldFlash: number;
  shieldHit: number;
  shieldRipples: { a: number; t: number }[];
  // direção do último dano tomado (pro arco vermelho do impacto)
  hitAngle: number;
  kits: number;
  kitCool: number;
  kitFlash: number;
  // granadas do round (3 por round, botão próprio): arremesso
  // preciso mirado no adversário, com marcador de onde cai
  grenades: number;
  grenadeCool: number;
  grenadeFlash: number;
  color: string;
  dark: string;
  joy: { active: boolean; id: number | null; ox: number; oy: number; dx: number; dy: number };
  firing: boolean;
  fireId: number | null;
  weapon: WeaponId;
  muzzle: number;
  reward: RewardTier;
  character: CharacterId;
  // Dourada do Mestre equipada: aura/aro/faíscas douradas,
  // sem mudar vida, arma nem escudo
  skin: SkinId;
  // emoji mandado na partida online e quanto tempo falta pra
  // bolhinha sumir (só no online)
  emoji: string;
  emojiT: number;
  ai: {
    tx: number; ty: number; strafe: number; strafeT: number; strafeOn: boolean;
    losT: number; phaseT: number; firingPhase: boolean; err: number;
    shieldThink: number; shieldHold: number; kitT: number; grenadeT: number; mode: string; coverT: number;
    // posição ATUAL do adversário: pra NAVEGAÇÃO o bot tem a
    // mesma visão de cima da arena inteira que o jogador (pedido
    // do dono, 2026-12-27: "ele deve ter a mesma visão por cima
    // igual eu"), então seenX/seenY acompanham o adversário o
    // tempo todo e a rota mira sempre nele. O combate continua
    // justo: atirar/mirar grudado exige linha de tiro livre.
    // O erro de mira anda até errGoal e re-sorteia de tempos em
    // tempos (errT); strafeOn é o sorteio chanceStrafe da
    // decisão atual; decisão de cobertura tem espera própria
    // (coverRollT) pra chance ser por decisão, não por frame.
    // coverX/coverY é o ponto atrás da cobertura pra onde ele
    // tá recuando, coverAge há quanto tempo ele tá nela e
    // coverEmergency se entrou por escudo quebrado/vida baixa.
    seenX: number; seenY: number;
    errGoal: number; errT: number; coverRollT: number;
    coverX: number; coverY: number; coverAge: number; coverEmergency: boolean;
    // navegação A*: a rota guardada (path/pathCells, passo
    // atual pathI, destino pathGoalX/Y, tx/ty é o próximo
    // ponto dela), recalculada a cada ~0,4s ou quando o
    // destino anda; anti-travamento: âncora stuckX/Y da janela
    // de 0,7s, fuga escapeT na direção escapeX/Y, disco de
    // custo avoidX/Y/avoidR por avoidT pra forçar outra
    // abertura, e flankX/Y/flankT como destino intermediário
    // (abertura central/lateral) se travar de novo
    path: { x: number; y: number }[]; pathCells: number[]; pathI: number;
    pathGoalX: number; pathGoalY: number; repathT: number;
    stuckX: number; stuckY: number; stuckWinT: number; stuckCount: number;
    escapeT: number; escapeX: number; escapeY: number;
    avoidX: number; avoidY: number; avoidR: number; avoidT: number;
    flankX: number; flankY: number; flankT: number; flankCoolT: number;
  };
}

export const AW = 720;
export const AH = 1280;
const U = 411; // unidade de medida das coberturas (proporção do original)
const WIN_SCORE = 4; // partida é primeiro a 4 rodadas
// faixa reservada no topo (e espelhada embaixo) só pra barrinha de
// nomes/placar/vidas: a arena encolhe pra nunca entrar nela, então
// "VOCÊ × ROBÔ" não fica mais por cima da área de jogo
const HUD_SPACE = 62;
// pontos pegando fogo no pós-apocalipse (carros queimados e
// escombros): brilho tremulando, fumaça subindo e brasas voando,
// desenhados por cima da camada estática sem custar quase nada
const APOC_FIRES: [number, number][] = [
  [105, 520], [AW - 105, AH - 520], [AW - 105, 520], [105, AH - 520],
  [255, 448], [AW - 255, AH - 448],
];

const WEAPONS: Record<
  WeaponId,
  {
    cool: number; dmg: number; wdmg: number; speed: number;
    pellets: number; spread: number; life: number; muzzle: number;
    // distância que o robô prefere manter e alcance dele com a arma
    botPref: number; botRange: number;
    // tom do som do tiro (1 = som da AK do dono, sem mudar)
    soundRate: number;
  }
> = {
  fuzil: { cool: 0.12, dmg: 7, wdmg: 12, speed: 1200, pellets: 1, spread: 0, life: 1.8, muzzle: 54, botPref: 540, botRange: 1150, soundRate: 1 },
  // escopeta: alcance de ~580 — o robô mantém ~540 de distância
  // atirando de fuzil, e com o alcance antigo (~450) os bagos
  // morriam antes de chegar nele: o robô não tomava dano nenhum
  // de escopeta. De longe o espalhamento já deixa o dano fraco;
  // de perto continua devastadora.
  escopeta: { cool: 0.85, dmg: 8, wdmg: 7, speed: 1000, pellets: 7, spread: 0.26, life: 0.58, muzzle: 46, botPref: 245, botRange: 430, soundRate: 1 },
  // P40: rajada firme e controlada, dano médio, boa de média distância
  p40: { cool: 0.1, dmg: 5, wdmg: 9, speed: 1150, pellets: 1, spread: 0.035, life: 1.5, muzzle: 50, botPref: 430, botRange: 950, soundRate: 1.15 },
  // MP5: a mais rápida e precisa das submetralhadoras
  mp5: { cool: 0.085, dmg: 5, wdmg: 10, speed: 1250, pellets: 1, spread: 0.02, life: 1.6, muzzle: 50, botPref: 460, botRange: 1000, soundRate: 1.25 },
  // P90: spray veloz de perto, espalha mais e perde de longe
  p90: { cool: 0.065, dmg: 4, wdmg: 8, speed: 1200, pellets: 1, spread: 0.055, life: 1.35, muzzle: 48, botPref: 370, botRange: 850, soundRate: 1.35 },
  // Thompson: tiro pesado, dano alto por bala, cadência mais lenta
  thompson: { cool: 0.11, dmg: 7, wdmg: 11, speed: 1100, pellets: 1, spread: 0.045, life: 1.45, muzzle: 52, botPref: 410, botRange: 900, soundRate: 0.9 },
};

// Perfil dos bots do jeito que o dono passou (2026-12-27): a
// mesma IA lê esses valores em todo nível — tempoReacao =
// segundos pra reagir ao ver o jogador (só atira/escuda depois
// disso); erroMiraGraus = margem de erro da mira em graus (o
// erro sorteia dentro dela e muda durante a rajada);
// preverMovimento = mira onde o jogador vai estar quando a bala
// chegar (só o difícil); cadenciaTiro = segundos sem atirar
// entre uma rajada e outra; chanceStrafe/chanceUsarEscudo/
// chanceUsarGranada = chance por decisão (não por frame);
// vidaParaCurar = fração da vida em que ele lembra do kit;
// buscaCoberturaParaCurar = se protege atrás de cobertura antes
// de curar (o fácil cura exposto mesmo); recuaSemEscudo = com o
// escudo quebrado/recarregando, recua e procura cobertura em vez
// de ficar trocando tiro exposto. chanceUsarCobertura vem da
// tabela anterior do dono e continua valendo junto do perfil
// novo. Não há limite de distância de visão: pra navegação o
// bot enxerga a arena inteira de cima igual ao jogador e a
// rota A* mira sempre na posição atual dele; pra atirar ele
// precisa de linha de tiro livre (e do tempoReacao do nível).
const PERFIL_BOT = {
  // v213 (pedido do dono: Bronze/Prata/Ouro no fácil, mas
  // "nem tão fácil nem tão difícil, não deixa muito bobo que
  // fica chato"): o fácil sobe um pouco em relação ao perfil
  // antigo (reação 0,9s, erro 18°, pausa 1,0s, chances
  // 0,15–0,25) sem virar meio-termo — cada número continua
  // claramente abaixo do normal (reação 0,5s, erro 8°, pausa
  // 0,65s, chances 0,4–0,6) e ele segue ingênuo: não prevê
  // movimento, cura exposto e não recua sem escudo. Dano e
  // vida iguais em todos os níveis, como sempre.
  facil: {
    tempoReacao: 0.75,
    erroMiraGraus: 14,
    preverMovimento: false,
    cadenciaTiro: 0.85, // segundos entre rajadas/tiros
    chanceStrafe: 0.38,
    chanceUsarEscudo: 0.38,
    chanceUsarGranada: 0.25,
    vidaParaCurar: 0.32, // 32%
    buscaCoberturaParaCurar: false,
    recuaSemEscudo: false,
    chanceUsarCobertura: 0.32,
  },
  normal: {
    tempoReacao: 0.5,
    erroMiraGraus: 8,
    preverMovimento: false,
    cadenciaTiro: 0.65,
    chanceStrafe: 0.6,
    chanceUsarEscudo: 0.6,
    chanceUsarGranada: 0.4,
    vidaParaCurar: 0.45,
    buscaCoberturaParaCurar: true,
    recuaSemEscudo: true,
    chanceUsarCobertura: 0.5,
  },
  // v190 (pedido do dono: "deixa o nível difícil só um pouco
  // mais difícil que o normal, se não fica impossível ganhar"),
  // v191 ("tá muito apelação ainda, só mais um pouco") e v192
  // ("almenta um pouco, ficou muito fácil"): a v192 volta
  // metade do caminho entre a v191 e a v190, sem voltar pra
  // apelação — cada número continua só um pouco acima do
  // normal. Antes o salto era grande (reação 0,22s, erro 3°,
  // chances de 0,85–0,9) e o bot ficava apelão.
  // Fácil e normal não mudaram; dano e vida são os mesmos em
  // todos os níveis.
  dificil: {
    tempoReacao: 0.44,
    erroMiraGraus: 7,
    preverMovimento: true, // prevê só um pouco (ver DIFF)
    cadenciaTiro: 0.57,
    chanceStrafe: 0.68,
    chanceUsarEscudo: 0.68,
    chanceUsarGranada: 0.48,
    vidaParaCurar: 0.49,
    buscaCoberturaParaCurar: true,
    recuaSemEscudo: true,
    chanceUsarCobertura: 0.58,
  },
};

// O resto do comportamento (velocidade, duração da rajada,
// quanto a bala curva atrás do alvo — home — e ritmo de trocar
// de lado do strafe) acompanha o nível: o fácil anda
// devagar e troca de direção raramente; o difícil anda um
// pouco mais rápido que o normal e troca de lado um pouco
// mais seguido (v190: só um degrau acima do normal). O dano do tiro é cheio em todos os níveis (o
// mesmo do jogador): o que muda é o perfil acima.
const DIFF: Record<
  Difficulty,
  {
    speed: number; react: number; burst: number; pause: number; err: number;
    cover: number; lead: number;
    home: number; shield: number; strafe: number; strafeAmp: number;
    strafeChance: number; grenadeChance: number; healHp: number;
    coverHeal: boolean; retreatNoShield: boolean;
  }
> = {
  facil: {
    // v213: anda e desvia um pouco melhor que o fácil antigo
    // (speed 0,62, home 0,35, strafe 1,9/0,45), ainda bem
    // abaixo do normal (0,92 / 1,1 / 1,1 / 0,8)
    speed: 0.72, burst: 0.85, home: 0.55, strafe: 1.65, strafeAmp: 0.55,
    react: PERFIL_BOT.facil.tempoReacao,
    err: (PERFIL_BOT.facil.erroMiraGraus * Math.PI) / 180,
    lead: PERFIL_BOT.facil.preverMovimento ? 0.95 : 0,
    pause: PERFIL_BOT.facil.cadenciaTiro,
    strafeChance: PERFIL_BOT.facil.chanceStrafe,
    shield: PERFIL_BOT.facil.chanceUsarEscudo,
    grenadeChance: PERFIL_BOT.facil.chanceUsarGranada,
    healHp: PERFIL_BOT.facil.vidaParaCurar * 100,
    coverHeal: PERFIL_BOT.facil.buscaCoberturaParaCurar,
    retreatNoShield: PERFIL_BOT.facil.recuaSemEscudo,
    cover: PERFIL_BOT.facil.chanceUsarCobertura,
  },
  normal: {
    speed: 0.92, burst: 1.0, home: 1.1, strafe: 1.1, strafeAmp: 0.8,
    react: PERFIL_BOT.normal.tempoReacao,
    err: (PERFIL_BOT.normal.erroMiraGraus * Math.PI) / 180,
    lead: PERFIL_BOT.normal.preverMovimento ? 0.95 : 0,
    pause: PERFIL_BOT.normal.cadenciaTiro,
    strafeChance: PERFIL_BOT.normal.chanceStrafe,
    shield: PERFIL_BOT.normal.chanceUsarEscudo,
    grenadeChance: PERFIL_BOT.normal.chanceUsarGranada,
    healHp: PERFIL_BOT.normal.vidaParaCurar * 100,
    coverHeal: PERFIL_BOT.normal.buscaCoberturaParaCurar,
    retreatNoShield: PERFIL_BOT.normal.recuaSemEscudo,
    cover: PERFIL_BOT.normal.chanceUsarCobertura,
  },
  dificil: {
    // só um pouco acima do normal (v192, metade do caminho
    // de volta da v191 pra v190): anda um pouco abaixo da
    // velocidade do jogador (antes era mais rápido que ele),
    // rajada um pouco maior que a do normal, bala curva um
    // pouco mais e troca de lado um pouco mais seguido que o
    // normal. A previsão de movimento é fraca (0,3 do caminho
    // da bala; já foi quase total, 0,4 na v190 e 0,15 na
    // v191): ele antecipa um pouco do desvio, sem grudar a
    // mira onde o jogador vai estar.
    speed: 0.96, burst: 1.08, home: 1.25, strafe: 0.95, strafeAmp: 0.82,
    react: PERFIL_BOT.dificil.tempoReacao,
    err: (PERFIL_BOT.dificil.erroMiraGraus * Math.PI) / 180,
    lead: PERFIL_BOT.dificil.preverMovimento ? 0.3 : 0,
    pause: PERFIL_BOT.dificil.cadenciaTiro,
    strafeChance: PERFIL_BOT.dificil.chanceStrafe,
    shield: PERFIL_BOT.dificil.chanceUsarEscudo,
    grenadeChance: PERFIL_BOT.dificil.chanceUsarGranada,
    healHp: PERFIL_BOT.dificil.vidaParaCurar * 100,
    coverHeal: PERFIL_BOT.dificil.buscaCoberturaParaCurar,
    retreatNoShield: PERFIL_BOT.dificil.recuaSemEscudo,
    cover: PERFIL_BOT.dificil.chanceUsarCobertura,
  },
};

// números da dificuldade com a força do robô aplicada: skill 1 não
// muda nada; skill menor deixa o robô mais lento pra reagir,
// com rajadas mais curtas, pausas maiores, mira pior, menos
// chances de strafe/escudo/granada/cobertura e kit
// lembrado mais tarde
function scaledDiff(difficulty: Difficulty, skill: number) {
  const d = DIFF[difficulty];
  if (skill >= 1) return d;
  const s = Math.max(0.3, skill);
  return {
    speed: d.speed * (0.55 + 0.45 * s),
    react: d.react / s,
    burst: d.burst * s,
    pause: d.pause / s,
    err: d.err * (2 - s),
    cover: d.cover * s,
    lead: d.lead * s,
    home: d.home * s,
    shield: d.shield * s,
    strafe: d.strafe / s,
    strafeAmp: d.strafeAmp,
    strafeChance: d.strafeChance * s,
    grenadeChance: d.grenadeChance * s,
    healHp: d.healHp * (0.55 + 0.45 * s),
    coverHeal: d.coverHeal,
    retreatNoShield: d.retreatNoShield,
  };
}

// velocidade que a mira (e o corpo desenhado nela) gira até o alvo:
// rápida, mas sem estalo — o soldado nunca vira de repente sozinho
const AIM_TURN = 18; // rad/s
// 8 direções da grade de navegação do bot (pares dc,dr)
const NAV_DIRS = [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, 1, -1, -1, 1, -1, -1];

function dist(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x1 - x2;
  const dy = y1 - y2;
  return Math.sqrt(dx * dx + dy * dy);
}
function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

// aleatório com semente (mulberry32): detalhe desenhado igual em todo
// frame e nos dois celulares, sem piscar
function seededRand(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- áudio (mesmos sons do jogo original) ----------
let AC: AudioContext | null = null;
let master: DynamicsCompressorNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let shotBuf: AudioBuffer | null = null;
let shotLoading = false;
let shotLastTry = 0;
let gruntBuf: AudioBuffer | null = null;
let gruntLoading = false;
let gruntLastTry = 0;
let auraBuf: AudioBuffer | null = null;
let auraLoading = false;
let auraLastTry = 0;
let auraSource: AudioBufferSourceNode | null = null;

// gemido de dano: só o "uuu" do segundo gemido (o masculino)
// do vídeo que o dono mandou, recortado em
// assets/grunt-male.mp3. Toca pelo WebAudio (buffer decodificado,
// igual ao som do tiro), NÃO por elemento <audio>: elemento que
// nunca tocou dentro de um toque tem o play() bloqueado pelo
// celular quando o dano acontece no meio da partida (sem toque
// na hora) — era isso que tinha calado o gemido nas partidas,
// o mesmo bloqueio que já tinha calado a música da partida na
// Ranqueada. Buffer no AudioContext já destravado pelos toques
// toca na hora, em qualquer modo.
function loadGrunt() {
  if (!AC || gruntBuf || gruntLoading) return;
  const now = performance.now();
  if (now - gruntLastTry < 5000) return;
  gruntLastTry = now;
  gruntLoading = true;
  fetch(musicSrc(gruntUrl as string))
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.arrayBuffer();
    })
    .then((ab) => {
      if (!AC) {
        gruntLoading = false;
        return;
      }
      AC.decodeAudioData(
        ab,
        (buf) => {
          gruntBuf = buf;
          gruntLoading = false;
        },
        () => {
          gruntLoading = false;
        },
      );
    })
    .catch(() => {
      gruntLoading = false;
    });
}

// voz do emoji 😎 falando "farmei aura" (assets/farmei-aura.mp3,
// gravada pro jogo): mesmo esquema do gemido — buffer no
// WebAudio, pra tocar também no celular do adversário, onde o
// emoji chega sem toque nenhum na hora
function loadAura() {
  if (!AC || auraBuf || auraLoading) return;
  const now = performance.now();
  if (now - auraLastTry < 5000) return;
  auraLastTry = now;
  auraLoading = true;
  fetch(musicSrc(auraUrl as string))
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.arrayBuffer();
    })
    .then((ab) => {
      if (!AC) {
        auraLoading = false;
        return;
      }
      AC.decodeAudioData(
        ab,
        (buf) => {
          auraBuf = buf;
          auraLoading = false;
        },
        () => {
          auraLoading = false;
        },
      );
    })
    .catch(() => {
      auraLoading = false;
    });
}

// som de tiro da AK-47 que o dono mandou (assets/shot.mp3, o
// mesmo sample de sempre): buffer no WebAudio igual ao gemido,
// buscado como arquivo do próprio jogo — sem base64 embutido no
// código, o pacote de publicação fica menor
function loadShot() {
  if (!AC || shotBuf || shotLoading) return;
  const now = performance.now();
  if (now - shotLastTry < 5000) return;
  shotLastTry = now;
  shotLoading = true;
  fetch(musicSrc(shotUrl as string))
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.arrayBuffer();
    })
    .then((ab) => {
      if (!AC) {
        shotLoading = false;
        return;
      }
      AC.decodeAudioData(
        ab,
        (buf) => {
          shotBuf = buf;
          shotLoading = false;
        },
        () => {
          shotLoading = false;
        },
      );
    })
    .catch(() => {
      shotLoading = false;
    });
}

export function unlockAudio(fromGesture = true) {
  // toque na tela também libera a música do menu (autoplay bloqueado):
  // o play() sai síncrono dentro do gesto, que é o que o celular exige.
  // Sem gesto (abertura do jogo, retries, voltar pro app) tenta o
  // autoplay audível do mesmo jeito — onde o aparelho permite, a
  // música já começa sozinha ao entrar, sem tocar em nada.
  if (musicWanted === "menu") {
    playMenuMusic(fromGesture);
    // o mesmo toque destrava o elemento da música da partida:
    // na Ranqueada BR a partida começa sozinha depois da busca
    // (sem toque na hora), e elemento que nunca tocou dentro de
    // um gesto é bloqueado pelo celular nessa hora
    if (fromGesture) primeMatchMusic();
  } else if (musicWanted === "match") playMatchMusic(fromGesture);
  if (!AC) {
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      AC = new Ctor();
      master = AC.createDynamicsCompressor();
      master.threshold.value = -14;
      master.knee.value = 24;
      master.ratio.value = 8;
      master.attack.value = 0.002;
      master.release.value = 0.12;
      master.connect(AC.destination);
      noiseBuf = AC.createBuffer(1, Math.floor(AC.sampleRate * 0.4), AC.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // quando o som liberar (autoplay permitido ou primeiro toque),
      // a trilha pedida pela tela começa na hora
      AC.onstatechange = () => {
        if (AC && AC.state === "running") kickMusic();
      };
      loadShot();
      loadGrunt();
      loadAura();
    } catch {
      AC = null;
    }
  }
  if (!AC) return;
  loadShot();
  loadGrunt();
  loadAura();
  if (AC.state !== "running") {
    // buffer mudo de 1 amostra dentro do toque: alguns celulares só
    // destravam o áudio quando um som é disparado no gesto
    try {
      const src = AC.createBufferSource();
      src.buffer = AC.createBuffer(1, 1, AC.sampleRate);
      src.connect(AC.destination);
      src.start(0);
    } catch {
      /* ok */
    }
    // o resume é assíncrono: quando liberar de verdade, kickMusic
    // garante que a trilha pedida (menu/partida) esteja tocando
    void AC.resume()
      .then(() => kickMusic())
      .catch(() => {});
  } else {
    kickMusic();
  }
}

function beep(freq: number, dur: number, type: OscillatorType, vol: number, slide?: number) {
  if (!AC) return;
  const o = AC.createOscillator();
  const g = AC.createGain();
  const t = AC.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(master ?? AC.destination);
  o.start(t);
  o.stop(t + dur);
}

// ---------- música: menu + ação na partida ----------
// No menu toca a música que o dono do jogo mandou (arquivo
// assets/menu-music.mp3), em loop e sem botão: tenta começar
// sozinha ao entrar e, onde o celular bloqueia som sem toque,
// começa no toque de abrir o perfil ou no primeiro toque no
// menu. Na partida entra a outra música que o dono mandou
// (assets/match-music.mp3), em loop, mais baixinha e abaixando
// sozinha quando sai tiro/explosão pra nunca atrapalhar os sons
// do jogo. Nas Configurações dá pra desligar a música (menu e
// partida); os sons do jogo continuam.
export type MusicTrack = "menu" | "match";

// música do menu (arquivo do dono): elemento de áudio em loop,
// pausando quando sai do menu ou o jogo vai pra segundo plano e
// retomando de onde parou ao voltar. SEM botão de música.
//
// Como ela começa: ao abrir o jogo o elemento já carrega o
// arquivo (preload na tela de carregamento) e, assim que o menu
// aparece, tenta tocar AUDÍVEL sozinha. Onde o aparelho permite
// autoplay com som, começa ao entrar, sem tocar em nada. Onde o
// Android bloqueia som antes de qualquer toque na página (regra
// do sistema, nenhum site fura), o primeiro toque natural já
// libera: entrar no perfil com o nome de jogador, tocar num modo,
// numa arena, nas Configurações — qualquer toque no menu chama
// playMenuMusic síncrono dentro do gesto.
//
// O que NÃO fazemos mais (era o bug de "a música não toca"):
// tocar mudo pra "bufferizar" e desmutar depois. No Chrome do
// Android, elemento que começou mudo pode ser pausado ao
// desmutar, e a tentativa recusada de autoplay remutava o
// elemento mesmo depois de o toque do jogador já ter liberado
// o som — a música ficava tocando muda pra sempre. Agora o
// elemento nunca fica mudo: ou toca com som, ou fica pausado
// esperando o toque, e nenhuma tentativa recusada mexe no
// volume/mudo de uma tentativa mais nova (contador de geração).
// As músicas do dono não vão mais embutidas no pacote do jogo
// (eram 7,1 MB dos 9,6 MB e travavam a sincronização do link
// público): os arquivos exatos moram no servidor do jogo e a
// tela pede as URLs na abertura (getMusicUrls), entregando aqui
// via setMusicUrls. Sem URL ainda, o elemento espera sem tocar;
// quando a URL chega, carrega e toca se a tela já pediu.
let menuMusicUrl: string | null = null;
let matchMusicUrl: string | null = null;
export function setMusicUrls(menuUrl: string | null, matchUrl: string | null) {
  if (menuUrl && menuUrl !== menuMusicUrl) {
    menuMusicUrl = menuUrl;
    menuMusicReloaded = false;
    if (menuAudio) {
      menuAudio.src = menuUrl;
      menuAudio.load();
      if (musicWanted === "menu") playMenuMusic(false);
    }
  }
  if (matchUrl && matchUrl !== matchMusicUrl) {
    matchMusicUrl = matchUrl;
    matchMusicReloaded = false;
    if (matchAudio) {
      matchAudio.src = matchUrl;
      matchAudio.load();
      if (musicWanted === "match") playMatchMusic(false);
    }
  }
}

const MENU_MUSIC_VOL = 0.9;
let menuAudio: HTMLAudioElement | null = null;
// true depois que o som audível foi aceito uma vez: daí em diante
// as retomadas (voltar pro menu/app) tocam com som direto
let menuMusicUnlocked = false;
let menuMusicRetryTimer: number | null = null;
let menuMusicRetryCount = 0;
// geração da tentativa de play mais recente: a recusa de uma
// tentativa antiga nunca pode calar uma tentativa mais nova
let menuMusicPlaySeq = 0;
let menuMusicReloaded = false;

function menuMusicAudible(): boolean {
  return (
    !!menuAudio &&
    !menuAudio.paused &&
    !menuAudio.muted &&
    menuAudio.volume > 0 &&
    menuAudio.readyState >= 2
  );
}

// URL do arquivo resolvida a partir do script do jogo (que fica
// na mesma pasta assets/ da música), não da página: assim toca
// igual abrindo dentro da Muse ou pelo link público, com ou sem
// barra no fim do endereço.
function musicSrc(raw: string): string {
  if (raw.startsWith("data:")) return raw;
  try {
    return new URL(raw.replace(/^\.\/assets\//, "./"), import.meta.url).href;
  } catch {
    return raw;
  }
}

function ensureMenuAudio(): HTMLAudioElement {
  if (!menuAudio) {
    menuAudio = new Audio();
    if (menuMusicUrl) menuAudio.src = menuMusicUrl;
    menuAudio.loop = true;
    menuAudio.preload = "auto";
    menuAudio.muted = false;
    menuAudio.volume = MENU_MUSIC_VOL;
    menuAudio.setAttribute("playsinline", "");
    menuAudio.setAttribute("aria-hidden", "true");
    // preso no DOM (invisível): alguns WebViews do Android só
    // carregam/tocam mídia que está na página
    menuAudio.style.cssText =
      "position:fixed;width:0;height:0;opacity:0;pointer-events:none";
    document.body.appendChild(menuAudio);
    // arquivo pronto pra tocar: se o menu já pediu a música e ela
    // ainda não tá soando, tenta de novo na hora
    menuAudio.addEventListener("canplay", () => {
      if (musicWanted === "menu" && !menuMusicAudible()) playMenuMusic(false);
    });
    // erro de rede/decodificação: recarrega uma vez furando o
    // cache (arquivo velho/corrompido guardado no celular não
    // pode calar a música pra sempre)
    menuAudio.addEventListener("error", () => {
      if (!menuAudio || menuMusicReloaded) return;
      menuMusicReloaded = true;
      if (!menuMusicUrl) return;
      const src = menuMusicUrl;
      menuAudio.src = src + (src.includes("?") ? "&" : "?") + "retry=1";
      menuAudio.load();
      if (musicWanted === "menu") playMenuMusic(false);
    });
    menuAudio.load();
    document.addEventListener("visibilitychange", () => {
      if (!menuAudio) return;
      if (document.hidden) {
        if (!menuAudio.paused) menuAudio.pause();
      } else if (musicWanted === "menu") {
        playMenuMusic(false);
      }
    });
  }
  return menuAudio;
}

// Carrega a música já na tela de carregamento do jogo, só
// baixando o arquivo (sem tocar, nem mudo): quando o menu
// aparece, o play audível entra na hora, sem esperar baixar.
// Quem desligou a música nas Configurações não ouve nada: o
// menu nunca pede a trilha e o elemento fica pausado.
export function preloadMenuMusic() {
  const a = ensureMenuAudio();
  if (menuMusicUrl && a.readyState === 0 && !a.error) a.load();
}

function scheduleMenuMusicRetry() {
  if (menuMusicRetryTimer !== null || menuMusicUnlocked || menuMusicRetryCount >= 12)
    return;
  const delays = [400, 1000, 2200, 4500];
  const delay = delays[Math.min(menuMusicRetryCount, delays.length - 1)] ?? 4500;
  menuMusicRetryCount += 1;
  menuMusicRetryTimer = window.setTimeout(() => {
    menuMusicRetryTimer = null;
    if (musicWanted === "menu" && !document.hidden && !menuMusicAudible()) {
      playMenuMusic(false);
    }
  }, delay);
}

function playMenuMusic(fromGesture: boolean, attempt = 0) {
  if (document.hidden || musicWanted !== "menu" || !menuMusicUrl) return;
  const a = ensureMenuAudio();
  a.muted = false;
  a.volume = MENU_MUSIC_VOL;
  if (menuMusicAudible()) return; // já tocando com som: não mexe
  const seq = ++menuMusicPlaySeq;
  let p: Promise<void> | undefined;
  try {
    p = a.play();
  } catch {
    p = undefined;
  }
  if (!p) {
    menuMusicUnlocked = true;
    menuMusicRetryCount = 0;
    return;
  }
  p.then(() => {
    if (seq !== menuMusicPlaySeq) return;
    menuMusicUnlocked = true;
    menuMusicRetryCount = 0;
    a.muted = false;
    a.volume = MENU_MUSIC_VOL;
  }).catch(() => {
    // Tentativa recusada. Se uma tentativa mais nova já assumiu
    // (ex.: o toque de abrir o perfil liberou o som enquanto o
    // autoplay ainda tava pendente), esta recusa não mexe em
    // nada — era ela que remutava a música depois do toque.
    if (seq !== menuMusicPlaySeq || menuMusicAudible()) return;
    if (fromGesture && attempt < 3) {
      // toque recusado costuma ser AbortError (load/seek no meio
      // do play): tenta de novo rapidinho, ainda dentro da
      // janela de ativação do toque
      window.setTimeout(
        () => {
          if (musicWanted === "menu" && !document.hidden)
            playMenuMusic(true, attempt + 1);
        },
        120 * (attempt + 1),
      );
      return;
    }
    // sem toque o aparelho pode recusar: fica pausado (nunca
    // mudo) e segue tentando sozinho; qualquer toque libera
    scheduleMenuMusicRetry();
  });
}

// Toque que pede a música do menu já tocando dentro do gesto:
// entrar no perfil com o nome de jogador e o "Ativada" das
// Configurações chamam isto síncrono no toque, então a música
// começa assim que abre o perfil, sem botão de música nenhum.
export function startMenuMusicFromTap() {
  musicWanted = "menu";
  stopMatchMusic();
  menuMusicRetryCount = 0;
  playMenuMusic(true);
}

function pauseMenuMusic() {
  // invalida tentativa pendente: a recusa dela não pode
  // ressuscitar nem calar a música depois
  menuMusicPlaySeq += 1;
  if (!menuAudio) return;
  if (!menuAudio.paused) menuAudio.pause();
}

// música da partida (arquivo que o dono mandou,
// assets/match-music.mp3): elemento de áudio em loop, com
// volume mais baixo que o do menu e abaixando sozinha a cada
// tiro/explosão (ducking), pra nunca cobrir os sons de tiro,
// do gemido de dano e do resto do jogo. Pausa ao sair da
// partida ou quando o jogo vai pra segundo plano e retoma de
// onde parou ao voltar.
const MATCH_MUSIC_VOL = 0.62;
const MATCH_MUSIC_DUCK_VOL = 0.28;
let musicWanted: MusicTrack | null = null; // o que a tela pede
let matchAudio: HTMLAudioElement | null = null;
// geração da tentativa de play mais recente: a recusa de uma
// tentativa antiga nunca pode calar uma tentativa mais nova
let matchMusicPlaySeq = 0;
let matchMusicReloaded = false;
// true depois que o elemento já tocou (mudo, rapidinho) dentro
// de um toque: daí o celular deixa ele começar sozinho quando
// a partida da Ranqueada BR começa depois da busca, sem toque
let matchMusicPrimed = false;
let matchMusicRetryTimer: number | null = null;
let matchMusicRetryCount = 0;
let matchFadeTimer: number | null = null;
let matchFadeTarget = 0;
let matchDuckTimer: number | null = null;
let lastDuckAt = 0;

function matchMusicAudible(): boolean {
  return (
    !!matchAudio &&
    !matchAudio.paused &&
    !matchAudio.muted &&
    matchAudio.volume > 0 &&
    matchAudio.readyState >= 2
  );
}

// sobe/desce o volume da música da partida aos poucos, pra
// troca menu <-> partida não cortar de repente
function rampMatchVolume(target: number, ms: number, done?: () => void) {
  matchFadeTarget = target;
  if (matchFadeTimer !== null) {
    clearInterval(matchFadeTimer);
    matchFadeTimer = null;
  }
  if (!matchAudio) {
    done?.();
    return;
  }
  const a = matchAudio;
  const from = a.volume;
  if (ms <= 0 || Math.abs(from - target) < 0.01) {
    a.volume = target;
    done?.();
    return;
  }
  const started = performance.now();
  matchFadeTimer = window.setInterval(() => {
    const f = Math.min(1, (performance.now() - started) / ms);
    a.volume = from + (target - from) * f;
    if (f >= 1) {
      if (matchFadeTimer !== null) clearInterval(matchFadeTimer);
      matchFadeTimer = null;
      done?.();
    }
  }, 30);
}

function ensureMatchAudio(): HTMLAudioElement {
  if (!matchAudio) {
    matchAudio = new Audio();
    if (matchMusicUrl) matchAudio.src = matchMusicUrl;
    matchAudio.loop = true;
    matchAudio.preload = "auto";
    matchAudio.muted = false;
    matchAudio.volume = 0;
    matchAudio.setAttribute("playsinline", "");
    matchAudio.setAttribute("aria-hidden", "true");
    // preso no DOM (invisível), igual à música do menu: alguns
    // WebViews do Android só carregam/tocam mídia que está na página
    matchAudio.style.cssText =
      "position:fixed;width:0;height:0;opacity:0;pointer-events:none";
    document.body.appendChild(matchAudio);
    // arquivo pronto pra tocar: se a partida já pediu a música e
    // ela ainda não tá soando, tenta de novo na hora
    matchAudio.addEventListener("canplay", () => {
      if (musicWanted === "match" && matchAudio?.paused) playMatchMusic(false);
    });
    // erro de rede/decodificação: recarrega uma vez furando o cache
    matchAudio.addEventListener("error", () => {
      if (!matchAudio || matchMusicReloaded) return;
      matchMusicReloaded = true;
      if (!matchMusicUrl) return;
      const src = matchMusicUrl;
      matchAudio.src = src + (src.includes("?") ? "&" : "?") + "retry=1";
      matchAudio.load();
      if (musicWanted === "match") playMatchMusic(false);
    });
    matchAudio.load();
    document.addEventListener("visibilitychange", () => {
      if (!matchAudio) return;
      if (document.hidden) {
        matchMusicPlaySeq += 1;
        if (matchFadeTimer !== null) {
          clearInterval(matchFadeTimer);
          matchFadeTimer = null;
        }
        if (matchDuckTimer !== null) {
          clearTimeout(matchDuckTimer);
          matchDuckTimer = null;
        }
        if (!matchAudio.paused) matchAudio.pause();
        matchAudio.volume = 0;
      } else if (musicWanted === "match") {
        playMatchMusic(false);
      }
    });
  }
  return matchAudio;
}

// Baixa a música da partida já na tela de carregamento, igual
// à do menu: quando a partida começar (na Ranqueada BR, sozinha
// depois da busca), o arquivo já tá no aparelho e o play entra
// na hora, sem esperar baixar 1,6 MB no meio da contagem.
export function preloadMatchMusic() {
  const a = ensureMatchAudio();
  if (matchMusicUrl && a.readyState === 0 && !a.error) a.load();
}

// Destrava o elemento da música da partida dentro de um toque
// qualquer no menu (abrir o perfil, tocar em JOGAR ONLINE,
// escolher arena...): toca com volume zero e pausa na hora,
// sem ninguém ouvir. Era o que faltava na Ranqueada BR: lá a
// partida começa sozinha depois da busca de até 20s — sem
// toque na hora — e o celular bloqueia play() de elemento que
// nunca tocou dentro de um gesto, então a música da partida
// não entrava (no Contra Bot/X1 Local a partida começa no
// próprio toque, por isso lá ela tocava). Elemento já
// destravado uma vez pode começar sozinho depois.
function primeMatchMusic() {
  // leitura sem estreitamento de tipo: o valor muda entre o
  // toque e a resposta do play()
  const wantedNow = (): MusicTrack | null => musicWanted;
  if (matchMusicPrimed || wantedNow() === "match" || !matchMusicUrl) return;
  const a = ensureMatchAudio();
  if (!a.paused) {
    matchMusicPrimed = true;
    return;
  }
  a.muted = false;
  a.volume = 0;
  const seq = ++matchMusicPlaySeq;
  let p: Promise<void> | undefined;
  try {
    p = a.play();
  } catch {
    p = undefined;
  }
  if (!p) {
    matchMusicPrimed = true;
    if (wantedNow() !== "match") a.pause();
    return;
  }
  p.then(() => {
    matchMusicPrimed = true;
    // outra tentativa assumiu (a partida já começou): não pausa
    // nem mexe no volume dela
    if (seq !== matchMusicPlaySeq) return;
    if (wantedNow() !== "match") {
      a.pause();
      a.volume = 0;
      try {
        a.currentTime = 0;
      } catch {
        /* ok */
      }
    } else {
      rampMatchVolume(MATCH_MUSIC_VOL, 700);
    }
  }).catch(() => {
    // recusado neste toque: o próximo toque no menu tenta de novo
  });
}

// Play recusado sem toque (partida da Ranqueada começando
// sozinha): segue tentando sozinho por um tempo, igual à
// música do menu, em vez de ficar calado até o próximo toque.
function scheduleMatchMusicRetry() {
  if (matchMusicRetryTimer !== null || matchMusicRetryCount >= 16) return;
  matchMusicRetryCount += 1;
  matchMusicRetryTimer = window.setTimeout(() => {
    matchMusicRetryTimer = null;
    if (musicWanted === "match" && !document.hidden && !matchMusicAudible()) {
      playMatchMusic(false);
    }
  }, 700);
}

function playMatchMusic(fromGesture: boolean, attempt = 0) {
  if (document.hidden || musicWanted !== "match" || !matchMusicUrl) return;
  const a = ensureMatchAudio();
  a.muted = false;
  if (!a.paused) {
    // já tocando: garante o volume de volta — inclusive se um
    // fade de saída pro menu ainda tava descendo o volume
    // quando a partida (re)começou, senão ela ficava tocando
    // muda em volume zero. Só não desfaz o ducking de um tiro
    // que acabou de sair.
    if (
      matchDuckTimer === null &&
      a.volume < MATCH_MUSIC_VOL - 0.01 &&
      (matchFadeTimer === null || matchFadeTarget < MATCH_MUSIC_VOL - 0.01)
    ) {
      rampMatchVolume(MATCH_MUSIC_VOL, 350);
    }
    return;
  }
  if (matchDuckTimer !== null) {
    clearTimeout(matchDuckTimer);
    matchDuckTimer = null;
  }
  a.volume = 0;
  const seq = ++matchMusicPlaySeq;
  let p: Promise<void> | undefined;
  try {
    p = a.play();
  } catch {
    p = undefined;
  }
  if (!p) {
    matchMusicPrimed = true;
    matchMusicRetryCount = 0;
    rampMatchVolume(MATCH_MUSIC_VOL, 700);
    return;
  }
  p.then(() => {
    matchMusicPrimed = true;
    if (seq !== matchMusicPlaySeq || musicWanted !== "match") return;
    matchMusicRetryCount = 0;
    a.muted = false;
    rampMatchVolume(MATCH_MUSIC_VOL, 700);
  }).catch(() => {
    if (seq !== matchMusicPlaySeq || matchMusicAudible()) return;
    if (fromGesture && attempt < 3) {
      // toque recusado costuma ser AbortError (load/seek no meio
      // do play): tenta de novo rapidinho, ainda dentro da
      // janela de ativação do toque
      window.setTimeout(
        () => {
          if (musicWanted === "match" && !document.hidden)
            playMatchMusic(true, attempt + 1);
        },
        120 * (attempt + 1),
      );
      return;
    }
    // sem toque o aparelho pode recusar (partida da Ranqueada
    // começando sozinha depois da busca): fica pausado (nunca
    // mudo) e segue tentando sozinho; o canplay e o próximo
    // toque (unlockAudio) também tentam de novo
    scheduleMatchMusicRetry();
  });
}

function stopMatchMusic() {
  // invalida tentativa pendente: a recusa dela não pode
  // ressuscitar nem calar a música depois
  matchMusicPlaySeq += 1;
  if (matchDuckTimer !== null) {
    clearTimeout(matchDuckTimer);
    matchDuckTimer = null;
  }
  if (!matchAudio || matchAudio.paused) {
    if (matchAudio) matchAudio.volume = 0;
    return;
  }
  rampMatchVolume(0, 240, () => {
    if (matchAudio && musicWanted !== "match") {
      matchAudio.pause();
      matchAudio.volume = 0;
    }
  });
}

// Som liberado e trilha pedida: garante que ela esteja tocando.
// Chamado quando o áudio destrava (autoplay ou primeiro toque).
function kickMusic() {
  if (musicWanted === "menu") playMenuMusic(false);
  else if (musicWanted === "match") playMatchMusic(false);
}

// A tela diz o que quer ouvir (menu/partida/nada); a troca faz
// fade pra não cortar a música de repente.
export function setMusic(track: MusicTrack | null) {
  musicWanted = track;
  if (track === "menu") {
    stopMatchMusic();
    playMenuMusic(false);
    return;
  }
  pauseMenuMusic();
  if (track === "match") {
    matchMusicRetryCount = 0;
    playMatchMusic(false);
  } else stopMatchMusic();
}

// tiro/explosão abaixa a música por um instante (ducking): ela
// fica bem baixinha enquanto o tiroteio dura e volta sozinha
// logo depois, pra nunca atrapalhar os sons do jogo. Som mais
// longo (emoji) pede um tempo maior abaixada, pra dar pra
// ouvir a voz/risada inteira por cima da música.
function duckMusic(holdMs = 190) {
  if (musicWanted !== "match" || !matchAudio || matchAudio.paused) return;
  const now = performance.now();
  if (now - lastDuckAt < 70) return;
  lastDuckAt = now;
  if (matchFadeTimer !== null) {
    clearInterval(matchFadeTimer);
    matchFadeTimer = null;
  }
  matchFadeTarget = MATCH_MUSIC_DUCK_VOL;
  matchAudio.volume = MATCH_MUSIC_DUCK_VOL;
  if (matchDuckTimer !== null) clearTimeout(matchDuckTimer);
  matchDuckTimer = window.setTimeout(() => {
    matchDuckTimer = null;
    if (musicWanted === "match" && matchAudio && !matchAudio.paused) {
      rampMatchVolume(MATCH_MUSIC_VOL, 320);
    }
  }, holdMs);
}

// Tiro idêntico ao som da AK-47 que o Jhon mandou, sem mudar tom nem cortar.
function sShoot(rate = 1) {
  if (!AC) return;
  duckMusic();
  if (!shotBuf) {
    loadShot();
    sShootSynth();
    return;
  }
  const t = AC.currentTime;
  const src = AC.createBufferSource();
  src.buffer = shotBuf;
  src.playbackRate.value = rate;
  const g = AC.createGain();
  g.gain.setValueAtTime(0.95, t);
  src.connect(g);
  g.connect(master ?? AC.destination);
  src.start(t);
}
function sShootSynth() {
  if (!AC || !noiseBuf) return;
  const t = AC.currentTime;
  const rate = 1.5 + Math.random() * 0.12;
  const noiseBurst = (start: number, dur: number, vol: number, fromHz: number, toHz: number, type: BiquadFilterType = "lowpass") => {
    if (!AC || !noiseBuf) return;
    const src = AC.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = rate;
    const f = AC.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(fromHz, start);
    f.frequency.exponentialRampToValueAtTime(Math.max(60, toHz), start + dur);
    const g = AC.createGain();
    g.gain.setValueAtTime(vol, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master ?? AC.destination);
    src.start(start);
    src.stop(start + dur + 0.02);
  };
  noiseBurst(t, 0.11, 0.85, 7500, 700);
  noiseBurst(t, 0.035, 0.45, 2600, 1900, "highpass");
  noiseBurst(t + 0.04, 0.09, 0.13, 1600, 350);
  const o = AC.createOscillator();
  const g = AC.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(185, t);
  o.frequency.exponentialRampToValueAtTime(48, t + 0.09);
  g.gain.setValueAtTime(0.55, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  o.connect(g);
  g.connect(master ?? AC.destination);
  o.start(t);
  o.stop(t + 0.11);
}
function sShotgun() {
  if (!AC || !noiseBuf) return;
  duckMusic();
  const t = AC.currentTime;
  const burstN = (start: number, dur: number, vol: number, fromHz: number, toHz: number) => {
    if (!AC || !noiseBuf) return;
    const src = AC.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 0.8;
    const f = AC.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(fromHz, start);
    f.frequency.exponentialRampToValueAtTime(Math.max(50, toHz), start + dur);
    const g = AC.createGain();
    g.gain.setValueAtTime(vol, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master ?? AC.destination);
    src.start(start);
    src.stop(start + dur + 0.02);
  };
  burstN(t, 0.3, 1.0, 1100, 110);
  burstN(t, 0.06, 0.5, 3200, 900);
  burstN(t + 0.09, 0.22, 0.16, 700, 140);
  const o = AC.createOscillator();
  const g = AC.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(130, t);
  o.frequency.exponentialRampToValueAtTime(38, t + 0.26);
  g.gain.setValueAtTime(0.8, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
  o.connect(g);
  g.connect(master ?? AC.destination);
  o.start(t);
  o.stop(t + 0.3);
}
// gemido de dor do personagem ao tomar dano: só o "uuu" do
// segundo gemido (o masculino) do vídeo que o dono mandou,
// recortado em assets/grunt-male.mp3, sem o resto do áudio do
// vídeo. Dano maior = gemido mais alto; tiros seguidos não
// empilham gemido em cima de gemido. Se o arquivo ainda não
// carregou, cai no gemido sintetizado de reserva.
let lastGruntAt = 0;
function sGrunt(amount: number) {
  if (!AC) unlockAudio(false);
  if (!AC) return;
  const now = performance.now();
  if (now - lastGruntAt < 170) return;
  lastGruntAt = now;
  if (AC.state !== "running") void AC.resume().catch(() => {});
  // abaixa a música um pouquinho mais tempo que o tiro, pra o
  // gemido aparecer por cima da música e do tiroteio
  duckMusic(340);
  if (!gruntBuf) {
    loadGrunt();
    sGruntSynth(amount);
    return;
  }
  const strength = clamp(amount / 40, 0.25, 1);
  const src = AC.createBufferSource();
  src.buffer = gruntBuf;
  const g = AC.createGain();
  g.gain.value = 0.8 + strength * 0.55;
  src.connect(g);
  g.connect(master ?? AC.destination);
  src.start();
}
// reserva: gemido sintetizado com WebAudio (voz grave caindo
// de tom, formantes de vogal e sopro), usado só enquanto o
// arquivo do gemido não carregou
function sGruntSynth(amount: number) {
  if (!AC) return;
  const strength = clamp(amount / 40, 0.25, 1);
  const t = AC.currentTime;
  const dur = 0.16 + strength * 0.14;
  const base = (138 + Math.random() * 32) * (1 - strength * 0.12);
  const vol = 0.22 + strength * 0.16;
  const o = AC.createOscillator();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(base * 1.25, t);
  o.frequency.exponentialRampToValueAtTime(base * 0.72, t + dur);
  // tremor rápido na voz, pra não soar robô
  const lfo = AC.createOscillator();
  lfo.type = "sine";
  lfo.frequency.value = 27;
  const lfoGain = AC.createGain();
  lfoGain.gain.value = base * 0.045;
  lfo.connect(lfoGain);
  lfoGain.connect(o.frequency);
  const g = AC.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.setValueAtTime(vol, t + dur * 0.45);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  // saturação leve: aspereza de voz forçada, sem virar distorção
  const shaper = AC.createWaveShaper();
  const curve = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const x = i / 128 - 1;
    curve[i] = Math.tanh(2.2 * x);
  }
  shaper.curve = curve;
  o.connect(shaper);
  shaper.connect(g);
  // formantes de vogal ("ãh" grave) varrendo pra baixo conforme
  // o gemido sai + corpo abafado
  for (const [from, to, q, gain] of [
    [720, 460, 1.1, 0.95],
    [1250, 820, 2.0, 0.42],
  ] as const) {
    const f = AC.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    f.Q.value = q;
    const fg = AC.createGain();
    fg.gain.value = gain;
    g.connect(f);
    f.connect(fg);
    fg.connect(master ?? AC.destination);
  }
  const lp = AC.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 1500;
  const lpGain = AC.createGain();
  lpGain.gain.value = 0.35;
  g.connect(lp);
  lp.connect(lpGain);
  lpGain.connect(master ?? AC.destination);
  o.start(t);
  o.stop(t + dur + 0.03);
  lfo.start(t);
  lfo.stop(t + dur + 0.03);
  // sopro de respiração junto do gemido
  if (noiseBuf) {
    const src = AC.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = AC.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(950, t);
    f.frequency.exponentialRampToValueAtTime(480, t + dur);
    f.Q.value = 0.8;
    const ng = AC.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.045 + strength * 0.035, t + 0.03);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(ng);
    ng.connect(master ?? AC.destination);
    src.start(t, Math.random() * 0.3);
    src.stop(t + dur + 0.02);
  }
}
// ---------- sons dos emojis da partida online ----------
// Cada emoji tem seu som, e os dois jogadores ouvem: quem
// mandou ouve na hora do toque e o adversário ouve quando o
// emoji chega nele. 😎 é a voz gravada falando "farmei aura"
// (assets/farmei-aura.mp3); 😡 (raiva/rosnado), 😭 (chorando)
// e 🤣 (rindo) são vozes geradas na hora com WebAudio — mesma
// técnica do gemido de dano (oscilador + formantes de vogal +
// sopro), desenho de som próprio do Rush Strike. Emoji novo
// corta o som do anterior, pra não empilhar voz em cima de voz.
const emojiActive: { out: GainNode; oscs: OscillatorNode[] }[] = [];
function stopEmojiSound() {
  if (AC) {
    const t = AC.currentTime;
    for (const a of emojiActive) {
      try {
        a.out.gain.cancelScheduledValues(t);
        a.out.gain.setValueAtTime(a.out.gain.value, t);
        a.out.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
        for (const o of a.oscs) o.stop(t + 0.06);
      } catch {
        /* ok */
      }
    }
  }
  emojiActive.length = 0;
  if (auraSource) {
    try {
      auraSource.stop();
    } catch {
      /* ok */
    }
    auraSource = null;
  }
}

// uma sílaba/grito de voz: tom que sobe ou desce, formantes da
// vogal, aspereza (saturação), tremor e sopro junto
function emojiVoiceBurst(o: {
  delay: number;
  dur: number;
  from: number;
  to: number;
  vol: number;
  formants: readonly [number, number];
  harsh?: number;
  breath?: number;
  attack?: number;
  vibratoHz?: number;
  vibratoDepth?: number;
  tremoloHz?: number;
}) {
  if (!AC) return;
  const t = AC.currentTime + o.delay;
  const attack = o.attack ?? 0.02;
  const out = AC.createGain();
  out.gain.value = 1;
  out.connect(master ?? AC.destination);
  const oscs: OscillatorNode[] = [];
  const osc = AC.createOscillator();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(o.from, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, o.to), t + o.dur);
  oscs.push(osc);
  if (o.vibratoHz) {
    const lfo = AC.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = o.vibratoHz;
    const lg = AC.createGain();
    lg.gain.value = o.vibratoDepth ?? 12;
    lfo.connect(lg);
    lg.connect(osc.frequency);
    oscs.push(lfo);
  }
  const g = AC.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.vol, t + attack);
  g.gain.setValueAtTime(o.vol, t + Math.max(attack, o.dur * 0.55));
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  if (o.tremoloHz) {
    // tremor rápido do volume: rosnado de raiva / voz tremendo
    const lfo = AC.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = o.tremoloHz;
    const lg = AC.createGain();
    lg.gain.value = o.vol * 0.42;
    lfo.connect(lg);
    lg.connect(g.gain);
    oscs.push(lfo);
  }
  const shaper = AC.createWaveShaper();
  const curve = new Float32Array(256);
  const harsh = o.harsh ?? 1.8;
  for (let i = 0; i < 256; i++) {
    const x = i / 128 - 1;
    curve[i] = Math.tanh(harsh * x);
  }
  shaper.curve = curve;
  osc.connect(shaper);
  shaper.connect(g);
  for (const [i, freq] of o.formants.entries()) {
    const f = AC.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(freq * 0.85, t + o.dur);
    f.Q.value = i === 0 ? 1.1 : 2.1;
    const fg = AC.createGain();
    fg.gain.value = i === 0 ? 1.0 : 0.45;
    g.connect(f);
    f.connect(fg);
    fg.connect(out);
  }
  // corpo abafado da voz por baixo dos formantes
  const lp = AC.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 1600;
  const lpGain = AC.createGain();
  lpGain.gain.value = 0.32;
  g.connect(lp);
  lp.connect(lpGain);
  lpGain.connect(out);
  for (const oscNode of oscs) {
    oscNode.start(t);
    oscNode.stop(t + o.dur + 0.03);
  }
  emojiActive.push({ out, oscs });
  // sopro junto da voz (respiração do grito/risada/choro)
  if (o.breath && noiseBuf) emojiNoiseBurst(o.delay, o.dur, 1050, 520, o.breath);
}

// sopro/fungada: ruído filtrado, sem voz (fungada do choro,
// respiração do rosnado e da risada)
function emojiNoiseBurst(
  delay: number,
  dur: number,
  fromHz: number,
  toHz: number,
  vol: number,
) {
  if (!AC || !noiseBuf) return;
  const t = AC.currentTime + delay;
  const out = AC.createGain();
  out.gain.value = 1;
  out.connect(master ?? AC.destination);
  const src = AC.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = AC.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.setValueAtTime(fromHz, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(80, toHz), t + dur);
  f.Q.value = 0.9;
  const g = AC.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.04, dur * 0.3));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f);
  f.connect(g);
  g.connect(out);
  src.start(t, Math.random() * 0.3);
  src.stop(t + dur + 0.02);
  // entra na lista dos que cortam junto (o src não é oscilador,
  // mas parar pelo ganho já silencia na hora)
  emojiActive.push({ out, oscs: [] });
}

function sEmoji(emoji: MatchEmoji, volScale = 1) {
  if (!AC) unlockAudio(false);
  stopEmojiSound();
  if (emoji === "😎") {
    // voz falando "farmei aura" + brilhinho no final
    duckMusic(1200);
    if (AC && auraBuf) {
      if (AC.state !== "running") void AC.resume().catch(() => {});
      const src = AC.createBufferSource();
      src.buffer = auraBuf;
      const g = AC.createGain();
      g.gain.value = clamp(volScale, 0, 1);
      src.connect(g);
      g.connect(master ?? AC.destination);
      auraSource = src;
      src.onended = () => {
        if (auraSource === src) auraSource = null;
      };
      src.start();
    } else {
      // arquivo ainda não decodificou: pelo menos o brilho toca
      loadAura();
      noteAt(1320, 0, 0.16, "sine", 0.09 * volScale);
      noteAt(1760, 0.1, 0.24, "sine", 0.09 * volScale);
    }
    noteAt(2093, 1.02, 0.2, "sine", 0.035 * volScale);
    return;
  }
  if (!AC) return;
  if (emoji === "😡") {
    // raiva: rosnado grave tremendo que vira grito "ARRR"
    duckMusic(1050);
    emojiVoiceBurst({
      delay: 0, dur: 0.58, from: 108, to: 80, vol: 0.52 * volScale,
      formants: [520, 900], harsh: 3.2, breath: 0.06 * volScale,
      tremoloHz: 26, attack: 0.03,
    });
    emojiVoiceBurst({
      delay: 0.36, dur: 0.64, from: 215, to: 118, vol: 0.44 * volScale,
      formants: [730, 1090], harsh: 2.6, breath: 0.05 * volScale,
      tremoloHz: 17, attack: 0.025,
    });
  } else if (emoji === "😭") {
    // chorando: três soluços descendo de tom, com fungada no meio
    duckMusic(1550);
    const sobs: [number, number, number][] = [
      [0, 565, 365],
      [0.48, 595, 375],
      [0.96, 625, 330],
    ];
    for (const [delay, from, to] of sobs) {
      emojiVoiceBurst({
        delay, dur: delay > 0.9 ? 0.56 : 0.42, from, to,
        vol: 0.31 * volScale, formants: [650, 1100], harsh: 1.5,
        breath: 0.028 * volScale, attack: 0.06,
        vibratoHz: 9, vibratoDepth: 17,
      });
    }
    emojiNoiseBurst(0.41, 0.13, 1500, 750, 0.055 * volScale);
    emojiNoiseBurst(0.89, 0.13, 1500, 750, 0.055 * volScale);
  } else {
    // 🤣 rindo: "ha ha ha ha" acelerando, tom descendo
    duckMusic(1350);
    const has: [number, number][] = [
      [0, 465], [0.17, 445], [0.33, 425],
      [0.49, 402], [0.64, 380], [0.79, 356],
    ];
    for (const [delay, from] of has) {
      emojiVoiceBurst({
        delay, dur: 0.14, from, to: from * 0.72,
        vol: 0.35 * volScale, formants: [730, 1090], harsh: 1.8,
        breath: 0.032 * volScale, attack: 0.014,
      });
    }
    emojiVoiceBurst({
      delay: 0.95, dur: 0.3, from: 338, to: 228, vol: 0.31 * volScale,
      formants: [700, 1050], harsh: 1.7, breath: 0.03 * volScale,
      attack: 0.016,
    });
  }
}

const sDie = () => beep(420, 0.45, "sawtooth", 0.12, -360);
const sCount = (last: boolean) => beep(last ? 880 : 440, last ? 0.28 : 0.14, "sine", 0.12);
// escudo ligando: varredura subindo, parede de energia abrindo
const sShieldUp = () => {
  beep(520, 0.28, "sine", 0.11, 980);
  setTimeout(() => beep(1560, 0.2, "triangle", 0.06, 420), 70);
};
// tiro batendo na parede do escudo: ping metálico curto
const sShieldBlock = () => beep(1900, 0.09, "triangle", 0.055, -900);
// escudo acabando: varredura descendo
const sShieldDown = () => beep(1400, 0.24, "sine", 0.07, -950);
// escudo quebrando de tiro: estalo agudo + varredura caindo
const sShieldBreak = () => {
  beep(2600, 0.16, "square", 0.07, -1900);
  beep(1500, 0.3, "sine", 0.09, -1150);
  setTimeout(() => beep(3200, 0.1, "triangle", 0.05, -2200), 45);
};
const sDenied = () => beep(220, 0.14, "square", 0.06, -70);
// granada voando: assobiozinho subindo e caindo no arco
const sGrenadeThrow = () => {
  beep(700, 0.32, "sine", 0.05, 1250);
  setTimeout(() => beep(1250, 0.3, "sine", 0.04, 650), 300);
};
// explosão da granada: estrondo grave com ruído, abaixando a
// música da partida pra aparecer por cima
function sExplosion() {
  duckMusic(520);
  if (!AC || !noiseBuf) {
    beep(110, 0.4, "sawtooth", 0.16, -70);
    return;
  }
  const t = AC.currentTime;
  const src = AC.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 0.55;
  const f = AC.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.setValueAtTime(1600, t);
  f.frequency.exponentialRampToValueAtTime(90, t + 0.5);
  const g = AC.createGain();
  g.gain.setValueAtTime(1.0, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
  src.connect(f);
  f.connect(g);
  g.connect(master ?? AC.destination);
  src.start(t);
  src.stop(t + 0.6);
  const o = AC.createOscillator();
  const og = AC.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(120, t);
  o.frequency.exponentialRampToValueAtTime(34, t + 0.45);
  og.gain.setValueAtTime(0.9, t);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
  o.connect(og);
  og.connect(master ?? AC.destination);
  o.start(t);
  o.stop(t + 0.52);
}
const sHeal = () => {
  beep(660, 0.12, "sine", 0.1);
  setTimeout(() => beep(990, 0.18, "sine", 0.1), 110);
};

// ---------- som de subir de ponto (tela final online) ----------
// Som próprio do Rush Strike, gerado na hora com WebAudio (sem
// arquivo e sem copiar som de outro jogo): enquanto o número
// perfil, blips curtos sobem de tom acompanhando a contagem; no
// fim, um acorde de confirmação — e se subiu de divisão/patente,
// uma fanfarra curta com tambor. Derrota: blips descendo e nota
// grave no fim (queda de divisão, descida maior).
function noteAt(
  freq: number,
  delay: number,
  dur: number,
  type: OscillatorType,
  vol: number,
  slideTo?: number,
) {
  if (!AC) return;
  const o = AC.createOscillator();
  const g = AC.createGain();
  const t = AC.currentTime + delay;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(master ?? AC.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export function playPointsCountSound(
  delta: number,
  promoted: boolean,
  demoted: boolean,
  instant = false,
) {
  unlockAudio();
  if (!AC) return;
  // a contagem visual espera 0,45s e dura 2,2s: o som anda junto
  const countStart = instant ? 0 : 0.45;
  const countDur = instant ? 0 : 2.2;
  if (!instant && delta !== 0) {
    const ticks = 14;
    for (let i = 0; i < ticks; i++) {
      const t = i / (ticks - 1);
      // ganho: tom sobe uma oitava; perda: desce
      const freq =
        delta > 0 ? 587 * Math.pow(2, t) : 880 * Math.pow(2, -t * 0.7);
      noteAt(freq, countStart + t * countDur * 0.92, 0.09, "triangle", 0.07 + t * 0.05);
      noteAt(freq * 2, countStart + t * countDur * 0.92, 0.05, "sine", 0.02);
    }
  }
  const end = countStart + countDur + 0.04;
  if (promoted) {
    // fanfarra do Rush Strike: Ré–Fá–Lá–Ré subindo com brilho e
    // tambor grave marcando a subida de divisão/patente
    const notes = [587, 698, 880, 1175];
    notes.forEach((freq, i) => {
      noteAt(freq, end + i * 0.11, 0.42, "triangle", 0.16);
      noteAt(freq, end + i * 0.11, 0.42, "sawtooth", 0.045);
      noteAt(freq * 2, end + i * 0.11, 0.3, "sine", 0.05);
    });
    noteAt(146, end, 0.4, "sine", 0.3, 55);
    noteAt(146, end + 0.33, 0.5, "sine", 0.34, 49);
    // brilho final segurando o acorde
    for (const freq of [587, 880, 1175]) {
      noteAt(freq, end + 0.44, 0.7, "triangle", 0.09);
    }
  } else if (delta > 0) {
    // ganhou pontos sem subir de divisão: confirmação curta
    noteAt(880, end, 0.22, "triangle", 0.13);
    noteAt(1175, end + 0.12, 0.38, "triangle", 0.15);
    noteAt(2350, end + 0.12, 0.25, "sine", 0.04);
  } else if (delta < 0) {
    // perdeu pontos: descida grave; caiu de divisão, mais funda
    noteAt(demoted ? 392 : 440, end, 0.3, "triangle", 0.12, demoted ? 196 : 262);
    noteAt(demoted ? 98 : 131, end + 0.08, 0.45, "sine", 0.18, 65);
  } else {
    noteAt(587, end, 0.25, "triangle", 0.1);
  }
}

// ---------- geometria / física ----------
function collideCircleRect(p: Player, r: Obstacle) {
  const nx = Math.max(r.x, Math.min(p.x, r.x + r.w));
  const ny = Math.max(r.y, Math.min(p.y, r.y + r.h));
  const dx = p.x - nx;
  const dy = p.y - ny;
  const d2 = dx * dx + dy * dy;
  if (d2 < p.r * p.r) {
    if (d2 === 0) {
      p.y = r.y - p.r;
      return;
    }
    const d = Math.sqrt(d2);
    p.x = nx + (dx / d) * p.r;
    p.y = ny + (dy / d) * p.r;
  }
}
function pointInRect(x: number, y: number, r: { x: number; y: number; w: number; h: number }): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}
function segHitsRect(
  x1: number, y1: number, x2: number, y2: number,
  r: { x: number; y: number; w: number; h: number },
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - r.x, r.x + r.w - x1, y1 - r.y, r.y + r.h - y1];
  for (let i = 0; i < 4; i++) {
    const pi = p[i] ?? 0;
    const qi = q[i] ?? 0;
    if (pi === 0) {
      if (qi < 0) return false;
    } else {
      const t = qi / pi;
      if (pi < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return true;
}
function rayRectDist(x: number, y: number, dx: number, dy: number, r: { x: number; y: number; w: number; h: number }): number {
  let tmin = 0;
  let tmax = Infinity;
  if (Math.abs(dx) < 1e-9) {
    if (x < r.x || x > r.x + r.w) return Infinity;
  } else {
    let t1 = (r.x - x) / dx;
    let t2 = (r.x + r.w - x) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  if (Math.abs(dy) < 1e-9) {
    if (y < r.y || y > r.y + r.h) return Infinity;
  } else {
    let t1 = (r.y - y) / dy;
    let t2 = (r.y + r.h - y) / dy;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  return tmin;
}
// ---------- o jogo ----------
export type FpsCap = 60 | 90 | 120;
// gráficos (Configurações > Gráficos): Baixo = visual antigo
// (v187), sem luz ambiente nova, sem sombra projetada e sem os
// efeitos de tiro da v188, com resolução interna menor pra
// celular fraco; Alto = visual da v188, com luz, sombra e
// efeitos de tiro em Full HD. Só desenho: gameplay igual.
export type GraphicsMode = "baixo" | "alto";

export interface GameOpts {
  mode: "online" | "bot" | "local" | "duo";
  localSlot: 0 | 1;
  // online: fase já na criação (contagem quando o rival já tá na
  // sala, espera quando ainda vai entrar). Sem isso o jogo nascia
  // em "menu" e HUD/botões só apareciam quando o 1º sync voltava —
  // com servidor longe ou falhando, a partida abria sem HUD e sem
  // controle nenhum (relato do dono contra o amigo, 2026-12-27)
  initialPhase?: "waiting" | "countdown";
  weapon: WeaponId;
  fpsCap?: FpsCap;
  graphics?: GraphicsMode;
  // contador de FPS na partida (Configurações > Taxa de quadros)
  showFps?: boolean;
  robotWeapon?: WeaponId;
  difficulty?: Difficulty;
  // partida da busca online que caiu contra o Bot (ranqueada):
  // os emojis valem igual à partida online contra jogador real
  // — bolhinha e som pro jogador, e o Bot responde com emoji
  rankedBot?: boolean;
  // força do robô dentro do nível: hoje sempre 1 — quem manda é a
  // dificuldade (no fácil ele anda mal, mas o dano é cheio)
  robotSkill?: number;
  // nome do próprio jogador (nome do perfil) pra barrinha da
  // partida no lugar de "VOCÊ"; vazio = ainda não escolheu nome
  myName?: string;
  // selo de verificado de influenciador do jogador: só o perfil
  // do dono do jogo tem, provado pelo servidor (perfil aberto)
  myVerified?: boolean;
  // prêmio de patente do jogador (Diamante/Mestre), desenhado no
  // soldado/arma dele em todos os modos e mandado no snapshot
  // online pro adversário ver também
  myReward?: RewardTier;
  // visual escolhido na tela Personagens do menu (vale em
  // todos os modos; no online vai no snapshot pro rival ver)
  myCharacter?: CharacterId;
  // visual do segundo jogador no mesmo celular (vermelho) ou do
  // Bot; no online a do rival chega pelo snapshot
  oppCharacter?: CharacterId;
  // Rei Dourado equipado (Dourada do Mestre, em Personagens):
  // vale em todos os modos e no online vai no snapshot pro
  // rival ver a aura dela
  mySkin?: SkinId;
  // Dourada do segundo jogador no mesmo celular (vermelho)
  oppSkin?: SkinId;
  // nome do adversário: online chega pelo sync (via setOppName);
  // no mesmo celular, o nome do segundo jogador; contra o bot, o
  // nome brasileiro dele da partida, sem "BOT" (tipo rico)
  oppName?: string;
  // selo de verificado do adversário, provado pelo servidor na
  // sala e atualizado pelo sync (setOppVerified)
  oppVerified?: boolean;
  // modo Duo (2x2 contra bots): nomes, armas e skins do parceiro
  // (azul, contigo) e dos dois rivais (vermelhos), nessa ordem
  duoNames?: [string, string, string];
  duoWeapons?: [WeaponId, WeaponId, WeaponId];
  duoCharacters?: [CharacterId, CharacterId, CharacterId];
  duoSkins?: [SkinId, SkinId, SkinId];
  arena?: ArenaId;
  // layout personalizado dos botões (editor nas Configurações):
  // posição/tamanho de joystick, tiro, escudo e kit.
  // null/ausente = posições e tamanhos padrão de sempre. No mesmo
  // celular o vermelho usa o mesmo layout espelhado pra ponta dele.
  controls?: ControlsLayout | null;
  // transparência dos botões na partida (editor nas Configurações):
  // padrão 70% visível, menor = botões mais transparentes
  controlsOpacity?: number;
  onEvent?: (ev: NetEvent) => void;
  // ação local sem evento próprio (kit médico): já valeu na
  // tela no toque; o aviso só adianta o próximo snapshot
  onLocalAction?: () => void;
  onBotMatchEnd?: (winnerLocal: boolean, scoreLocal: number, scoreOpp: number) => void;
  onLocalMatchEnd?: (winnerSlot: number, score0: number, score1: number) => void;
}

const FIRE_R = 40;
const JOY_R = 58;
const SHIELD_BTN_R = 33;
// escudo curvado sempre virado pro adversário: parede em arco que
// acompanha o rival sozinha (não segue a mira nem é bolha em
// volta), só proteção, mas com vida própria: os tiros do
// adversário vão destruindo ele. 60 de vida aguenta ~1s de fuzil
// acertando tudo (ou 1 tiro cheio de escopeta e quebra no
// segundo) — quebra bem rápido, mas ainda dá tempo de usar 2
// kits (recarga do kit é 0,6s) antes de cair. Atirar cancela;
// apertar de novo religa com a vida que sobrou. Desligado,
// recarrega 17/s depois de 2,2s sem apanhar; quebrou, só religa
// com pelo menos 15 de vida (~3s depois), senão era só apertar
// de novo e nunca morrer. Como a
// parede fica sempre pro lado do adversário, tiro dele sempre bate
// nela; só explosão atrás do arco pega o soldado. Sem velocidade
// de andar nem de atirar.
const SHIELD_R = 50; // borda de fora da parede
const SHIELD_INNER_R = 34; // borda de dentro (16 de grossura)
const SHIELD_HALF = 1.22; // metade do arco: ~70° pra cada lado do adversário
const SHIELD_MAX_HP = 60;
const SHIELD_MIN_HP = 15;
const SHIELD_REGEN = 17;
const SHIELD_REGEN_DELAY = 2.2;
// kit menor e bem embaixo, no meio da borda inferior, pra não
// tampar a arena (pedido do jogador com print marcado)
const KIT_R = 23;
const KIT_COUNT = 5;
const KIT_HEAL = 40;
// granada (voltou a pedido do dono, com mais precisão e sem
// destruir o escudo): 3 por round, botão próprio. O arremesso
// é preciso — mira no adversário já contando o movimento dele
// (lead igual ao tiro grudado), voa em arco por cima das
// coberturas e o marcador no chão mostra onde ela vai cair
// enquanto voa. Explode ao cair: dano cai com a distância do
// centro. Escudo ligado SEGURA a explosão sem perder vida
// nenhuma — a granada nunca destrói o escudo; só pega quem
// tá sem escudo ou com a explosão atrás do arco. Arremessar
// cancela o próprio escudo, igual atirar.
const GRENADE_BTN_R = 27;
const GRENADE_COUNT = 3;
const GRENADE_COOL = 0.9;
const GRENADE_RANGE = 580;
const GRENADE_BLAST_R = 98;
const GRENADE_DMG_MAX = 34;
const GRENADE_DMG_MIN = 10;

interface Grenade {
  sx: number; sy: number; // de onde saiu
  tx: number; ty: number; // onde vai cair (marcador de precisão)
  x: number; y: number; // posição atual no voo
  t: number; dur: number;
  owner: number; // slot de quem arremessou
}

// estado da IA zerado numa posição: rota vazia (o primeiro
// cálculo sai já no começo da rodada, escalonado pela vaga pra
// os bots do Duo não recalcularem todos no mesmo frame)
function makeAi(x: number, y: number, slot = 0): Player["ai"] {
  return {
    tx: x, ty: y, strafe: Math.random() < 0.5 ? -1 : 1, strafeT: 0.01, strafeOn: false,
    losT: 0, phaseT: 0, firingPhase: false, err: 0, shieldThink: 0, shieldHold: 0,
    kitT: 1 + Math.random(), grenadeT: 2.5 + Math.random() * 2, mode: "hunt", coverT: 0,
    seenX: x, seenY: y, errGoal: 0, errT: 0, coverRollT: 0,
    coverX: x, coverY: y, coverAge: 0, coverEmergency: false,
    path: [], pathCells: [], pathI: 0, pathGoalX: x, pathGoalY: y,
    repathT: slot * 0.13,
    stuckX: x, stuckY: y, stuckWinT: 0, stuckCount: 0,
    escapeT: 0, escapeX: 0, escapeY: 0,
    avoidX: 0, avoidY: 0, avoidR: 0, avoidT: 0,
    flankX: x, flankY: y, flankT: 0, flankCoolT: 0,
  };
}

function makePlayer(slot: number, isLocal: boolean): Player {
  // time pela vaga: 0 e 2 azuis (embaixo), 1 e 3 vermelhos (em cima);
  // no online o convidado (slot 1) continua azul pra ele mesmo
  const team: 0 | 1 = slot % 2 === 0 ? 0 : 1;
  return {
    slot, team, name: "", x: 0, y: 0, vx: 0, vy: 0, r: 18, hp: 100, score: 0,
    angle: team === 0 ? -Math.PI / 2 : Math.PI / 2,
    aim: team === 0 ? -Math.PI / 2 : Math.PI / 2,
    locked: false, lockGrace: 0, cool: 0, flash: 0, dead: false, keyFire: false,
    shieldOn: false, shieldAngle: team === 0 ? -Math.PI / 2 : Math.PI / 2,
    shieldHp: SHIELD_MAX_HP, shieldRegenT: 0,
    shieldAge: 0, shieldFlash: 0, shieldHit: 0, shieldRipples: [], hitAngle: 0,
    kits: KIT_COUNT, kitCool: 0, kitFlash: 0,
    grenades: GRENADE_COUNT, grenadeCool: 0, grenadeFlash: 0,
    color: isLocal ? "#38bdf8" : "#fb4d6d",
    dark: isLocal ? "#0369a1" : "#9f1239",
    joy: { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 },
    firing: false, fireId: null, weapon: "fuzil", muzzle: 0, reward: 0,
    character: "gato-preto", skin: "padrao", emoji: "", emojiT: 0,
    ai: makeAi(0, 0, slot),
  };
}

export class Game {
  phase: Phase = "menu";
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private opts: GameOpts;
  private me: Player;
  private opp: Player;
  private players: Player[];
  private mirrored: boolean;
  private W = 0;
  private H = 0;
  private obstacles: Obstacle[] = [];
  // grade de navegação do bot (células livres/bloqueadas +
  // proximidade de parede), refeita só quando a arena muda ou
  // uma cobertura destrutível cai — o A* de cada recálculo lê
  // dela sem remontar nada, leve pro celular fraco
  private navCache = new Map<string, { blocked: Uint8Array; costAdd: Float32Array }>();
  private navG: Float32Array | null = null;
  private navCame: Int32Array | null = null;
  private navClosed: Uint8Array | null = null;
  private navHeapF = new Float32Array(16384);
  private navHeapI = new Int32Array(16384);
  private navOldStamp: Uint32Array | null = null;
  private navStamp = 0;
  // arena da rodada atual e arena da rodada 1 (a escolhida): a de
  // cada rodada sai da roda ARENA_ROTATION a partir dela
  private arena: ArenaId;
  private startArena: ArenaId;
  private bullets: Bullet[] = [];
  private grenades: Grenade[] = [];
  private particles: Particle[] = [];
  private floaters: Floater[] = [];
  private time = 0;
  private shake = 0;
  private countT = 0;
  private lastCount = 4;
  private roundEndT = 0;
  private raf = 0;
  private lastTs = 0;
  // cache do mapa estático (fundo + coberturas): desenhado 1x num canvas
  // fora da tela e só refeito quando uma parede quebra ou a tela muda.
  // Num celular simples isso tira a maior parte do custo de cada frame.
  private bgCanvas: HTMLCanvasElement | null = null;
  private bgDirty = true;
  private bgSoftDirtyAt = 0;
  private dpr = 1;
  // teto de resolução que a qualidade adaptativa já baixou
  // nesta partida: um resize (barrinha do app, tela cheia) não
  // pode ressuscitar a resolução alta, senão ela volta a cair
  // degrau a degrau — e cada degrau redimensiona o canvas,
  // que apaga o desenho pra preto por um quadro (o "pisca
  // preto" na partida relatado pelo dono, 2026-12-27)
  private dprCap = Number.POSITIVE_INFINITY;
  // resize em rajada (animação da barrinha/tela cheia) vira um
  // ajuste só no próximo quadro, não vários seguidos
  private resizePending = false;
  // já desenhou pelo menos um quadro: redimensionar redesenha
  // na hora, pra o canvas apagado nunca aparecer preto
  private started = false;
  private frameMsEma = 16;
  private fpsShown = 0;
  private nextFrameAt = 0;
  private qualityT = 0;
  private particleScale = 1;
  // brasas do pós-apocalipse: acumulador pra soltar pouquinhas por
  // segundo (não pesa no celular, e cai junto com particleScale)
  private emberT = 0;
  private destroyed = false;
  // todos os listeners de entrada morrem junto com o jogo: sem isso cada
  // partida/menu novo empilhava handlers no mesmo canvas e os jogos
  // antigos continuavam recebendo os toques
  private inputAbort: AbortController | null = null;
  private keys: Record<string, boolean> = {};
  // online
  private round = 0;
  private serverOffset = 0; // serverNow - Date.now()
  private phaseAt = 0;
  private nextRoundSentFor = -1;
  // vencedor da partida online dito pelo servidor (slot),
  // pra tela final nunca depender de quem tá marcado morto
  // no snapshot que chegou por último
  private serverWinner: number | null = null;
  // tela final em HTML por cima da arena (pedido do dono,
  // 2026-12-27: "com a arena no fundo"): enquanto ela tá aberta,
  // o canvas desenha só a arena da última rodada e os
  // lutadores — sem o anúncio VITÓRIA!/DERROTA! nem a barrinha
  // do topo, senão o título e o placar aparecem duplicados
  // atrás da faixa da tela final
  private endOverlayShown = false;
  // pausa de verdade só nos modos 100% locais sem rank
  // (treino/Duo/X1 Local): online e Bot da busca ranqueada
  // nunca congelam — o menu da partida é só visual neles
  private paused = false;
  private oppBuffer: { t: number; snap: Snapshot }[] = [];
  // ritmo real de chegada dos snapshots do rival (ms entre um e
  // outro): o atraso da interpolação acompanha a rede em vez de
  // ser fixo — rede rápida mostra o rival mais perto do agora,
  // rede lenta espera um pouco mais pra não tremer
  private oppSnapIntervalEma = 100;
  private lastOppSnapAt = 0;
  private lastShieldPing = 0;
  private oppSeen = false;
  // modo expandido do botão ⛶: quando o app bloqueia a tela cheia de
  // verdade, a arena estica até encostar nas bordas da área que dá
  private expanded = false;

  constructor(canvas: HTMLCanvasElement, opts: GameOpts) {
    this.canvas = canvas;
    // o arrasto do joystick é do jogo: sem isso o navegador pode tomar
    // o gesto (rolagem/zoom) e cancelar o toque no meio do caminho
    canvas.style.touchAction = "none";
    // sem desynchronized: em alguns WebViews Android ele troca
    // latência por tearing/piscada preta no meio da partida
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("canvas 2d indisponível");
    this.ctx = ctx;
    this.opts = opts;
    this.arena = normalizeArenaId(opts.arena ?? "classica");
    this.startArena = this.arena;
    this.mirrored = opts.mode === "online" && opts.localSlot === 1;
    const p0 = makePlayer(0, opts.localSlot === 0);
    const p1 = makePlayer(1, opts.localSlot === 1);
    // mesmo celular: os dois soldados maiores (desenho e área de
    // acerto juntos), porque a arena inteira tem que caber numa
    // tela só pros dois e eles ficavam pequenos demais
    if (opts.mode === "local") {
      p0.r = 22;
      p1.r = 22;
    }
    this.players = [p0, p1];
    this.me = opts.localSlot === 0 ? p0 : p1;
    this.opp = opts.localSlot === 0 ? p1 : p0;
    this.me.weapon = opts.weapon;
    this.me.reward = opts.myReward ?? 0;
    this.me.character = opts.myCharacter ?? "gato-preto";
    this.me.skin = opts.mySkin ?? "padrao";
    if (opts.mode === "local") {
      this.opp.character = opts.oppCharacter ?? "gato-preto";
      this.opp.skin = opts.oppSkin ?? "padrao";
    }
    if (opts.mode !== "online") this.opp.weapon = opts.robotWeapon ?? "fuzil";
    if (opts.mode === "duo") {
      // Duo 2x2: tu + parceiro bot (azul) contra dois bots
      // vermelhos. O placar do time fica no me (azul) e no opp
      // (vermelho); a rodada só acaba quando um duo inteiro cai.
      const ally = makePlayer(2, true);
      const foe2 = makePlayer(3, false);
      const names = opts.duoNames ?? ["biel", "rafa", "vini"];
      const weapons = opts.duoWeapons ?? [
        opts.robotWeapon ?? "fuzil",
        opts.robotWeapon ?? "fuzil",
        opts.robotWeapon ?? "fuzil",
      ];
      const chars = opts.duoCharacters ?? ["gato-preto", "gata-branca", "panda"];
      ally.name = names[0];
      this.opp.name = names[1];
      foe2.name = names[2];
      ally.weapon = weapons[0];
      this.opp.weapon = weapons[1];
      foe2.weapon = weapons[2];
      ally.character = chars[0];
      this.opp.character = chars[1];
      foe2.character = chars[2];
      const duoSkins = opts.duoSkins ?? ["padrao", "padrao", "padrao"];
      ally.skin = duoSkins[0];
      this.opp.skin = duoSkins[1];
      foe2.skin = duoSkins[2];
      this.players = [p0, p1, ally, foe2];
    }
    this.particleScale = opts.graphics === "baixo" ? 0.65 : 1.25;
    this.buildObstacles();
    this.spawnPositions();
    if (opts.mode === "online") {
      // HUD e botões desde o primeiro quadro, sem esperar o sync:
      // a contagem local é só uma estimativa até o servidor mandar
      // o relógio dele (setRoomState corrige fase e contagem, e se
      // a rede cair a contagem termina e os controles respondem)
      this.round = 1;
      this.phase = opts.initialPhase ?? "countdown";
      this.phaseAt = Date.now() + 3400;
      this.countT = 3.4;
      this.lastCount = 4;
    }
    this.bindInput();
    this.applyResize();
  }

  start() {
    this.started = true;
    const frame = (ts: number) => {
      if (this.destroyed) return;
      this.raf = requestAnimationFrame(frame);
      // teto de FPS do menu (60/90/120): pula o frame se ainda não deu o
      // intervalo. 120 = sem teto prático, roda no máximo da tela.
      const interval = 1000 / (this.opts.fpsCap ?? 120);
      if (ts < this.nextFrameAt - 1) return;
      this.nextFrameAt = Math.max(ts, this.nextFrameAt + interval);
      const rawMs = ts - this.lastTs;
      this.lastTs = ts;
      // Sem teto baixo de dt: se o celular cair pra 20 FPS o jogo continua
      // em velocidade normal (antes o teto de 33ms deixava tudo em câmera
      // lenta). Subpassos de até 1/60 mantêm colisão e bala estáveis.
      const dt = Math.min(0.1, rawMs / 1000 || 0);
      if (!this.paused) {
        const steps = Math.max(1, Math.min(6, Math.ceil(dt / (1 / 60))));
        for (let i = 0; i < steps; i++) this.update(dt / steps);
      }
      this.draw();
      if (rawMs > 0 && rawMs < 250) {
        const fps = 1000 / rawMs;
        this.fpsShown = this.fpsShown === 0 ? fps : this.fpsShown * 0.92 + fps * 0.08;
      }
      this.adaptQuality(rawMs);
    };
    this.raf = requestAnimationFrame(frame);
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.inputAbort?.abort();
    this.inputAbort = null;
  }

  // Liga/desliga o modo expandido (botão ⛶ quando a tela cheia de
  // verdade é bloqueada pelo app): a arena passa a ocupar a tela
  // toda, sem faixa vazia em cima/embaixo. O fundo parado é
  // redesenhado porque ele depende do tamanho da arena.
  setExpanded(v: boolean) {
    if (this.expanded === v) return;
    this.expanded = v;
    this.bgDirty = true;
  }

  // Gráficos Alto = luz/sombra/efeitos da v188; Baixo = visual
  // antigo, sem nada disso. Trocar vale na hora, sem reiniciar
  // a partida: o fundo parado (sombras dos covers + luz
  // ambiente) é redesenhado, a resolução interna acompanha e
  // as partículas dos efeitos novos somem na troca pro Baixo.
  private fxHigh(): boolean {
    return this.opts.graphics !== "baixo";
  }

  setGraphics(mode: GraphicsMode) {
    if (this.opts.graphics === mode) return;
    this.opts.graphics = mode;
    this.particleScale = mode === "baixo" ? 0.65 : 1.25;
    // a escolha nova manda na resolução: o teto que a
    // adaptativa baixou na partida não segura o modo novo
    // (se pesar de novo, ela baixa outra vez sozinha)
    this.dprCap = Number.POSITIVE_INFINITY;
    this.qualityT = 0;
    this.frameMsEma = 16;
    if (mode === "baixo") {
      this.particles = this.particles.filter(
        (pt) => !pt.kind || pt.kind === "debris",
      );
    }
    this.bgDirty = true;
    this.applyResize();
  }

  // evento de resize da janela: agrupa a rajada (barrinha do
  // app aparecendo/sumindo, entrada na tela cheia disparam
  // vários seguidos) num ajuste só no próximo quadro
  private resize = () => {
    if (this.resizePending || this.destroyed) return;
    this.resizePending = true;
    requestAnimationFrame(() => {
      this.resizePending = false;
      if (!this.destroyed) this.applyResize();
    });
  };

  private applyResize() {
    // Resolução interna pelos gráficos escolhidos
    // (Configurações): Alto mira 1080 no lado menor (Full HD),
    // Baixo mira 720 pra pesar menos. Num Galaxy A06 (tela
    // 720x1600, ~360px de CSS) o Alto desenha em 1080x2400.
    // Se o aparelho não segurar o ritmo, a qualidade adaptativa
    // baixa a resolução aos poucos pra não travar — e o resize
    // respeita esse teto já baixado (dprCap), pra não voltar a
    // cair degrau a degrau piscando preto a cada degrau.
    const target = this.opts.graphics === "baixo" ? 720 : 1080;
    const shortSide = Math.max(1, Math.min(window.innerWidth, window.innerHeight));
    this.dpr = Math.min(clamp(target / shortSide, 1, 3.25), this.dprCap);
    this.applySize();
  }

  private applySize() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const pixelW = Math.round(W * this.dpr);
    const pixelH = Math.round(H * this.dpr);
    // mesmo tamanho de verdade: não mexe no canvas. Atribuir
    // canvas.width/height (mesmo com o mesmo valor) apaga o
    // desenho pra preto até o próximo quadro — era uma das
    // piscadas pretas na partida
    if (
      this.W === W &&
      this.H === H &&
      this.canvas.width === pixelW &&
      this.canvas.height === pixelH
    ) {
      return;
    }
    this.W = W;
    this.H = H;
    this.canvas.width = pixelW;
    this.canvas.height = pixelH;
    this.canvas.style.width = `${W}px`;
    this.canvas.style.height = `${H}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = this.opts.graphics === "baixo" ? "medium" : "high";
    this.bgDirty = true;
    // o redimensionamento apagou o canvas: redesenha já neste
    // mesmo instante, sem esperar o próximo quadro, pra tela
    // nunca mostrar o preto do canvas vazio
    if (this.started && !this.destroyed) this.draw();
  }

  // Se o aparelho não segura o ritmo, baixa a resolução interna e a
  // quantidade de partículas até o movimento ficar fluido. A
  // checagem é rápida (a cada ~0,9s) e o passo é maior quando tá
  // bem lento: celular fraco sai do lag nos primeiros segundos da
  // partida, em vez de arrastar travando por meio round.
  private adaptQuality(rawMs: number) {
    if (!(rawMs > 0) || rawMs > 250) return;
    this.frameMsEma = this.frameMsEma * 0.92 + rawMs * 0.08;
    this.qualityT += rawMs;
    // primeiro degrau rápido pra sair do lag; os próximos só
    // depois de confirmar que continua lento, pra resolução
    // não ficar pulando (cada degrau redimensiona o canvas)
    const wait = Number.isFinite(this.dprCap) ? 2000 : 900;
    if (this.qualityT < wait) return;
    this.qualityT = 0;
    if (this.frameMsEma > 21) {
      const step = this.frameMsEma > 34 ? 0.5 : 0.25;
      if (this.dpr > 1) {
        this.dpr = Math.max(1, this.dpr - step);
        // guarda o teto: resize nenhum ressuscita a resolução
        // alta nesta partida (ver dprCap)
        this.dprCap = this.dpr;
        this.applySize();
      }
      this.particleScale = Math.max(0.3, this.particleScale - 0.25);
    }
  }

  // ---------- mapa ----------
  private spawnInset() {
    return Math.min(320, AH * 0.15);
  }

  private buildObstacles() {
    if (this.arena === "ferro-velho") {
      this.buildJunkyardObstacles();
      return;
    }
    if (this.arena === "pos-apocalipse") {
      this.buildApocalypseObstacles();
      return;
    }
    if (this.arena === "porto-pirata") {
      this.buildPortObstacles();
      return;
    }
    const cx = AW / 2;
    const cy = AH / 2;
    const bw = U * 0.175;
    const bh = bw * 0.62;
    const sw = U * 0.15;
    const sh = sw * 0.66;
    let nextId = 0;
    const box = (fx: number, fy: number, w: number, h: number): Obstacle => ({
      id: nextId++, x: cx + AW * fx - w / 2, y: cy + AH * fy - h / 2, w, h,
      hp: 9999, maxHp: 9999, dead: false,
    });
    const barrier = (fx: number, fy: number, w: number, h: number, type: Obstacle["type"]): Obstacle => {
      const b = box(fx, fy, w, h);
      b.type = type;
      return b;
    };
    const spawnFy = Math.max(0.2, 0.5 - (this.spawnInset() + 120) / AH);
    const bricks: Obstacle[] = [];
    const wallH = Math.max(28, U * 0.095);
    for (const side of [-1, 1]) {
      const x0 = cx + side * AW * 0.13;
      const x1 = cx + side * AW * 0.4;
      const segW = Math.abs(x1 - x0) / 3;
      for (let i = 0; i < 3; i++) {
        bricks.push({
          id: nextId++, x: Math.min(x0, x1) + i * segW, y: cy - wallH / 2,
          w: segW, h: wallH, type: "brick", hp: 72, maxHp: 72, dead: false,
        });
      }
    }
    const sandW = Math.max(20, U * 0.068);
    const sandH = U * 0.2;
    const concW = U * 0.2;
    const concH = Math.max(22, U * 0.072);
    const extras = [
      barrier(-0.3, -0.17, sandW, sandH, "sand"), barrier(0.3, 0.17, sandW, sandH, "sand"),
      barrier(-0.3, 0.17, sandW, sandH, "sand"), barrier(0.3, -0.17, sandW, sandH, "sand"),
      barrier(-0.16, -0.34, concW, concH, "concrete"), barrier(0.16, 0.34, concW, concH, "concrete"),
      barrier(-0.16, 0.34, concW, concH, "concrete"), barrier(0.16, -0.34, concW, concH, "concrete"),
      barrier(-0.37, -0.12, concW, concH, "concrete"), barrier(0.37, 0.12, concW, concH, "concrete"),
      barrier(-0.37, 0.12, concW, concH, "concrete"), barrier(0.37, -0.12, concW, concH, "concrete"),
      barrier(-0.36, -0.3, sandW, sandH, "sand"), barrier(0.36, 0.3, sandW, sandH, "sand"),
      barrier(-0.36, 0.3, sandW, sandH, "sand"), barrier(0.36, -0.3, sandW, sandH, "sand"),
    ];
    const wallLen = Math.min(U * 0.225, AH * 0.064);
    const wallThick = Math.min(Math.max(26, U * 0.082), AH * 0.024);
    const wallCover = (fx: number, fy: number, vert: boolean): Obstacle => {
      const b = vert ? box(fx, fy, wallThick, wallLen * 1.08) : box(fx, fy, wallLen, wallThick);
      b.type = "brick";
      b.hp = 96;
      b.maxHp = 96;
      return b;
    };
    const wallCovers: Obstacle[] = [];
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        wallCovers.push(wallCover(sx * 0.18, sy * 0.085, false));
        wallCovers.push(wallCover(sx * 0.16, sy * 0.2, false));
        wallCovers.push(wallCover(sx * 0.2, sy * 0.43, false));
        wallCovers.push(wallCover(sx * 0.415, sy * 0.24, true));
        wallCovers.push(wallCover(sx * 0.125, sy * 0.285, true));
      }
    }
    this.obstacles = [
      box(-0.2, -0.26, bh, bw), box(0.2, 0.26, bh, bw),
      box(-0.2, 0.26, bh, bw), box(0.2, -0.26, bh, bw),
      box(-0.34, -0.4, sh, sw), box(0.34, 0.4, sh, sw),
      box(-0.34, 0.4, sh, sw), box(0.34, -0.4, sh, sw),
      box(-0.33, 0, bh, bw), box(0.33, 0, bh, bw),
      box(0, -0.2, bw, bh), box(0, 0.2, bw, bh),
      box(0, spawnFy, bw, bh), box(0, -spawnFy, bw, bh),
      ...bricks, ...extras, ...wallCovers,
    ];
    this.bgDirty = true;
  }

  // Ferro-velho: fileiras de carcaças de carros velhos enferrujados e
  // pilhas de pneus como cobertura. Tudo indestrutível (igual caixa/
  // concreto): bloqueia tiro, visão (mira grudenta/laser) e passagem.
  // Layout com simetria de giro de 180°: os dois lados são iguais, vale
  // pro convidado online (mundo girado) e pro X1 no mesmo celular.
  private buildJunkyardObstacles() {
    let nextId = 0;
    const obs: Obstacle[] = [];
    const put = (
      cx: number, cy: number, w: number, h: number,
      type: "car" | "tires", paint: number, flip: boolean, van = false,
    ) => {
      obs.push({
        id: nextId++, x: cx - w / 2, y: cy - h / 2, w, h, type,
        paint, flip, van, hp: 9999, maxHp: 9999, dead: false,
      });
    };
    // par girado 180° (o outro lado da arena, frente virada ao contrário)
    const pair = (cx: number, cy: number, w: number, h: number, type: "car" | "tires", paint: number, flip: boolean) => {
      put(cx, cy, w, h, type, paint, flip);
      put(AW - cx, AH - cy, w, h, type, paint + 3, !flip);
    };
    // quatro cantos: espelho + giro, cada um com uma pintura
    const quad = (cx: number, cy: number, w: number, h: number, type: "car" | "tires", paint: number, flip: boolean) => {
      put(cx, cy, w, h, type, paint, flip);
      put(AW - cx, cy, w, h, type, paint + 1, !flip);
      put(cx, AH - cy, w, h, type, paint + 2, !flip);
      put(AW - cx, AH - cy, w, h, type, paint + 3, flip);
    };
    // van velha bem no centro, deitada na vertical
    put(AW / 2, AH / 2, 76, 160, "car", 4, false, true);
    // carros deitados na linha do meio, um de cada lado da van
    put(148, AH / 2, 134, 68, "car", 0, true);
    put(AW - 148, AH / 2, 134, 68, "car", 2, false);
    // fileiras de carros deitados (o "estacionamento" do ferro-velho)
    quad(208, 430, 134, 68, "car", 1, false);
    // carro em pé na frente de cada base: cobertura do spawn, longe o
    // bastante pra dar pra sair andando pra frente sem bater de cara
    // nele no primeiro passo (antes ficava colado no soldado)
    pair(AW / 2, 345, 68, 134, "car", 5, true);
    // carros em pé nos cantos de cima/baixo
    quad(104, 300, 68, 134, "car", 3, false);
    // pilhas de pneus entre os carros da fileira de cima/baixo
    quad(232, 300, 58, 58, "tires", 0, false);
    // carros em pé internos, guardando as pistas do centro
    quad(232, 537, 68, 128, "car", 6, true);
    // pneus na boca da pista central
    pair(AW / 2, 470, 58, 58, "tires", 0, false);
    this.obstacles = obs;
    this.bgDirty = true;
  }

  // Pós-apocalipse: cidade destruída — pedaços de prédio quebrado
  // (ruin, destrutível igual parede de tijolo: tiro
  // derrubam), pilhas de escombros (rubble, indestrutível) e carros
  // queimados (car com pintura 8 = carvão). Layout com simetria de
  // giro de 180°, igual ao ferro-velho: os dois lados são iguais,
  // vale pro convidado online e pro X1 no mesmo celular. As pistas
  // são as avenidas: centro, bordas e os vãos entre os quarteirões.
  private buildApocalypseObstacles() {
    let nextId = 0;
    const obs: Obstacle[] = [];
    const put = (
      cx: number, cy: number, w: number, h: number,
      type: "ruin" | "rubble" | "car", paint = 0, flip = false,
    ) => {
      const destructible = type === "ruin";
      obs.push({
        id: nextId++, x: cx - w / 2, y: cy - h / 2, w, h, type,
        paint, flip,
        hp: destructible ? 110 : 9999,
        maxHp: destructible ? 110 : 9999,
        dead: false,
      });
    };
    // par girado 180° (o outro lado da arena)
    const pair = (cx: number, cy: number, w: number, h: number, type: "ruin" | "rubble" | "car", paint = 0, flip = false) => {
      put(cx, cy, w, h, type, paint, flip);
      put(AW - cx, AH - cy, w, h, type, paint, !flip);
    };
    // quatro cantos: espelho + giro
    const quad = (cx: number, cy: number, w: number, h: number, type: "ruin" | "rubble" | "car", paint = 0, flip = false) => {
      put(cx, cy, w, h, type, paint, flip);
      put(AW - cx, cy, w, h, type, paint, !flip);
      put(cx, AH - cy, w, h, type, paint, !flip);
      put(AW - cx, AH - cy, w, h, type, paint, flip);
    };
    // prédio caído atravessado no meio: dois pedaços com um vão no
    // centro (a avenida central passa por ele) e vãos nas bordas
    pair(185, AH / 2, 190, 64, "ruin");
    // torres quebradas nos quatro cantos, guardando as bordas
    quad(105, 320, 88, 176, "ruin");
    // parede de prédio na frente de cada base: cobertura do spawn
    pair(AW / 2, 345, 170, 56, "ruin");
    // pilhas de escombros nos quarteirões do meio
    quad(255, 455, 100, 78, "rubble");
    // escombros menores perto das bases
    quad(255, 235, 76, 64, "rubble");
    // monte de escombros na boca da avenida central
    pair(AW / 2, 475, 88, 66, "rubble");
    // carros queimados em pé nas pistas laterais, ainda pegando fogo
    quad(105, 535, 68, 128, "car", 8, true);
    this.obstacles = obs;
    this.bgDirty = true;
  }

  // Porto Pirata (v208, no lugar do faroeste): cais de madeira
  // sobre a água, navio atravessado bem no centro, plataformas
  // de madeira dos lados (destrutíveis igual parede: tiro
  // derruba), canhões nas pistas laterais, barris e caixotes
  // (caixote também destrutível) como cobertura. Tudo bloqueia
  // tiro, visão (mira grudenta/laser) e passagem, igual às
  // outras arenas — o bot navega nela pelo mesmo A* da grade.
  // Layout com simetria de giro de 180°, igual às outras: os
  // dois lados são iguais, vale pro convidado online (mundo
  // girado) e pro X1 no mesmo celular. Pistas: centro pela
  // cadeia caixote/barril/navio, laterais por plataforma e
  // canhão, e as diagonais entre elas — nenhuma passagem
  // apertada demais pro corpo (conferido na grade do bot).
  private buildPortObstacles() {
    let nextId = 0;
    const obs: Obstacle[] = [];
    const put = (
      cx: number, cy: number, w: number, h: number,
      type: "ship" | "platform" | "cannon" | "crate" | "barrel",
      paint = 0, flip = false,
    ) => {
      const hp = type === "platform" ? 120 : type === "crate" ? 60 : 9999;
      obs.push({
        id: nextId++, x: cx - w / 2, y: cy - h / 2, w, h, type,
        paint, flip, hp, maxHp: hp, dead: false,
      });
    };
    // par girado 180° (o outro lado da arena)
    const pair = (
      cx: number, cy: number, w: number, h: number,
      type: "ship" | "platform" | "cannon" | "crate" | "barrel",
      paint = 0, flip = false,
    ) => {
      put(cx, cy, w, h, type, paint, flip);
      put(AW - cx, AH - cy, w, h, type, paint, !flip);
    };
    // quatro cantos: espelho + giro
    const quad = (
      cx: number, cy: number, w: number, h: number,
      type: "ship" | "platform" | "cannon" | "crate" | "barrel",
      paint = 0, flip = false,
    ) => {
      put(cx, cy, w, h, type, paint, flip);
      put(AW - cx, cy, w, h, type, paint, !flip);
      put(cx, AH - cy, w, h, type, paint, !flip);
      put(AW - cx, AH - cy, w, h, type, paint, flip);
    };
    // navio pirata atravessado bem no meio do cais: o cover
    // grande da arena, com pista larga de cada lado dele
    put(AW / 2, AH / 2, 300, 118, "ship");
    // plataformas de madeira dos lados, guardando as pistas
    // laterais (destrutíveis: derrubar abre a pista)
    quad(150, 415, 150, 92, "platform");
    // caixotes na frente de cada base: cobertura do spawn
    pair(AW / 2, 345, 140, 58, "crate");
    // caixotes perto das bases, guardando a entrada do cais
    quad(255, 252, 66, 66, "crate");
    // pilha de barris no meio da pista central, entre o
    // caixote da base e o navio
    pair(AW / 2, 500, 64, 64, "barrel");
    // barris nos cantos do cais, perto das bases
    quad(150, 252, 64, 64, "barrel");
    // canhões do porto nas pistas laterais, na altura do navio
    pair(96, AH / 2, 76, 76, "cannon");
    this.obstacles = obs;
    this.bgDirty = true;
  }

  private spawnPositions() {
    const cx = AW / 2;
    const inset = this.spawnInset();
    const p0 = this.players[0];
    const p1 = this.players[1];
    if (this.opts.mode === "duo") {
      // duos lado a lado nas pontas: azuis embaixo, vermelhos em cima
      const ally = this.players[2];
      const foe2 = this.players[3];
      if (p0) { p0.x = cx - 130; p0.y = AH - inset; p0.angle = -Math.PI / 2; }
      if (ally) { ally.x = cx + 130; ally.y = AH - inset; ally.angle = -Math.PI / 2; }
      if (p1) { p1.x = cx + 130; p1.y = inset; p1.angle = Math.PI / 2; }
      if (foe2) { foe2.x = cx - 130; foe2.y = inset; foe2.angle = Math.PI / 2; }
      return;
    }
    if (p0) { p0.x = cx; p0.y = AH - inset; p0.angle = -Math.PI / 2; }
    if (p1) { p1.x = cx; p1.y = inset; p1.angle = Math.PI / 2; }
  }

  private resetRound() {
    // rodada nova, arena nova: roda pelas 4 a partir da escolhida.
    // No online o número da rodada vem do servidor; no bot/X1 local
    // ele é o placar somado + 1 (o ponto da rodada passada já entrou
    // quando resetRound é chamado pra rodada seguinte, e na primeira
    // o placar tá zerado).
    const roundNum =
      this.opts.mode === "online"
        ? Math.max(1, this.round)
        : this.me.score + this.opp.score + 1;
    this.arena = arenaForRound(this.startArena, roundNum);
    this.buildObstacles();
    this.spawnPositions();
    for (const p of this.players) {
      p.vx = 0; p.vy = 0; p.hp = 100; p.dead = false; p.cool = 0; p.flash = 0;
      p.muzzle = 0; p.aim = p.angle; p.locked = false; p.lockGrace = 0;
      p.shieldOn = false; p.shieldAngle = p.angle;
      p.shieldHp = SHIELD_MAX_HP; p.shieldRegenT = 0;
      p.shieldAge = 0; p.shieldFlash = 0; p.shieldHit = 0; p.shieldRipples = [];
      p.firing = false;
      p.kits = KIT_COUNT; p.kitCool = 0; p.kitFlash = 0;
      p.grenades = GRENADE_COUNT; p.grenadeCool = 0; p.grenadeFlash = 0;
      p.joy.active = false; p.joy.id = null; p.joy.dx = 0; p.joy.dy = 0;
      p.fireId = null; p.keyFire = false;
      // rodada nova: IA zerada, sem rota — o primeiro A* já mira
      // na posição atual do adversário assim que a rodada abre
      p.ai = makeAi(p.x, p.y, p.slot);
    }
    this.bullets = [];
    this.grenades = [];
    this.particles = [];
    this.floaters = [];
    this.oppBuffer = [];
    this.lastOppSnapAt = 0;
  }

  // ---------- controle externo ----------
  // nome do adversário online pra barrinha e anúncio do round
  setOppName(name: string | null) {
    if (name) this.opts.oppName = name;
  }

  // selos de verificado da barrinha/anúncio do round
  setOppVerified(verified: boolean) {
    this.opts.oppVerified = verified;
  }

  setMyVerified(verified: boolean) {
    this.opts.myVerified = verified;
  }

  // a tela final em HTML entrou (ou saiu, na revanche): com ela
  // aberta o canvas vira só o fundo — arena e lutadores, sem
  // anúncio nem barrinha duplicando a faixa e o placar dela
  setEndOverlayShown(shown: boolean) {
    this.endOverlayShown = shown;
  }

  // menu da partida: congela a simulação só onde isso é justo
  // (treino/Duo/X1 Local). Online contra jogador real e Bot
  // da busca ranqueada ignoram a pausa — abrir o menu nunca
  // para o rival, o relógio da rodada nem a contagem.
  setPaused(v: boolean) {
    const canPause = this.opts.mode !== "online" && !this.opts.rankedBot;
    this.paused = v && canPause;
    if (this.paused) {
      // solta qualquer comando segurado pra nada ficar grudado
      // atirando/andando quando o jogador tocar em Continuar
      this.keys = {};
      for (const pl of this.players) {
        pl.firing = false;
        pl.keyFire = false;
        pl.fireId = null;
        pl.joy.active = false;
        pl.joy.id = null;
        pl.joy.dx = 0;
        pl.joy.dy = 0;
      }
    }
  }

  // nomes da barrinha/anúncio: o jogador pelo nome do perfil dele
  // (sem nome escolhido, volta pro "VOCÊ"/"AZUL" de sempre)
  private myDisplayName(): string {
    const name = this.opts.myName?.trim();
    if (name) return name.toUpperCase();
    return this.opts.mode === "local" ? "AZUL" : "VOCÊ";
  }

  // adversário: jogador real pelo nome dele; IA pelo nome
  // brasileiro dela da partida, sem "BOT" (tipo rico, biel07);
  // mesmo celular sem nome = "VERMELHO"
  private oppDisplayName(): string {
    const name = this.opts.oppName?.trim();
    if (this.opts.mode === "bot") {
      return name ? name.toUpperCase() : "RIVAL";
    }
    if (name) return name.toUpperCase();
    return this.opts.mode === "local" ? "VERMELHO" : "RIVAL";
  }

  // online: o sync manda a arena DA RODADA atual (o servidor roda
  // pelas 4 a partir da arena da sala, igual ao resetRound daqui);
  // se for outra, troca o mapa na hora e empurra os soldados pra
  // fora das coberturas novas. Não mexe na startArena: ela continua
  // sendo a da rodada 1, base da roda.
  setArena(arenaIn: ArenaId) {
    const arena = normalizeArenaId(arenaIn);
    if (arena === this.arena) return;
    this.arena = arena;
    this.buildObstacles();
    for (const pl of this.players) {
      for (const o of this.obstacles) if (!o.dead) collideCircleRect(pl, o);
      pl.x = clamp(pl.x, pl.r, AW - pl.r);
      pl.y = clamp(pl.y, pl.r, AH - pl.r);
    }
    this.bgDirty = true;
  }

  startBotMatch() {
    this.startLocalMatch();
  }

  // robô e X1 no mesmo celular: partida simulada neste aparelho
  startLocalMatch() {
    this.serverWinner = null;
    this.endOverlayShown = false;
    this.me.score = 0;
    this.opp.score = 0;
    this.resetRound();
    this.phase = "countdown";
    this.countT = 3.2;
    this.lastCount = 4;
  }

  setRoomState(s: RoomStateIn, rttMs = 0) {
    // relógio do servidor estimado no instante em que a resposta
    // chegou: serverNow foi carimbado no fim do sync, então soma
    // metade da ida e volta (o caminho de volta). Sem isso o
    // relógio ficava um ping inteiro atrasado e o rival era
    // desenhado ainda mais no passado. Suaviza pra não pular.
    const candidate = s.serverNow + Math.min(400, Math.max(0, rttMs)) / 2 - Date.now();
    this.serverOffset =
      this.serverOffset === 0 || Math.abs(candidate - this.serverOffset) > 1000
        ? candidate
        : this.serverOffset * 0.8 + candidate * 0.2;
    this.phaseAt = s.phaseAt;
    this.serverWinner = s.winner;
    const p0 = this.players[0];
    const p1 = this.players[1];
    if (p0) p0.score = s.score0;
    if (p1) p1.score = s.score1;
    if (s.phase === "countdown" && (s.round !== this.round || this.phase === "waiting" || this.phase === "menu" || this.phase === "matchEnd")) {
      this.round = s.round;
      this.resetRound();
      this.phase = "countdown";
      this.lastCount = 4;
    } else if (s.phase === "play" && this.phase !== "play" && this.phase !== "roundEnd" && this.phase !== "matchEnd") {
      if (s.round !== this.round) {
        this.round = s.round;
        this.resetRound();
      }
      this.phase = "play";
    } else if ((s.phase === "roundEnd" || s.phase === "matchEnd") && this.phase !== s.phase) {
      this.phase = s.phase;
      this.roundEndT = 1.9;
    } else if (s.phase === "waiting") {
      this.phase = "waiting";
    }
    if (this.phase === "countdown") {
      this.countT = (s.phaseAt - (Date.now() + this.serverOffset)) / 1000;
    }
  }

  applyOpponentSnapshot(snap: Snapshot, opponentAt = 0) {
    this.oppSeen = true;
    // o snapshot entra na fila com a hora em que o SERVIDOR o
    // recebeu (opponentAt), não com a hora em que ele chegou
    // aqui: assim a interpolação sabe a idade real dele e
    // projeta o rival até o presente com a velocidade dele.
    // Antes ele era carimbado na chegada e ainda esperava o
    // atraso de interpolação — o rival aparecia um ping inteiro
    // (ou mais) atrás de onde ele estava de verdade.
    const snapAt = opponentAt > 0 ? opponentAt : Date.now() + this.serverOffset;
    const lastBuf = this.oppBuffer[this.oppBuffer.length - 1];
    if (!lastBuf || snapAt > lastBuf.t) {
      if (this.lastOppSnapAt > 0) {
        const gap = snapAt - this.lastOppSnapAt;
        if (gap >= 15 && gap <= 1000) {
          this.oppSnapIntervalEma = this.oppSnapIntervalEma * 0.8 + gap * 0.2;
        }
      }
      this.lastOppSnapAt = snapAt;
      this.oppBuffer.push({ t: snapAt, snap });
      if (this.oppBuffer.length > 30) this.oppBuffer.shift();
    }
    const wasDead = this.opp.dead;
    const prevHp = this.opp.hp;
    this.opp.hp = snap.hp;
    // vida do rival caiu e meu tiro não mostrou o impacto aqui
    // (acertou no celular dele): mostra a piscada vermelha mesmo assim
    if (snap.hp < prevHp && this.phase === "play" && !snap.dead && this.opp.flash <= 0) {
      this.hitFx(this.opp, prevHp - snap.hp, this.opp.x, this.opp.y);
    }
    this.opp.dead = snap.dead;
    this.opp.firing = snap.firing;
    this.opp.locked = snap.locked;
    // escudo do rival: o snapshot traz a vida dele (0..40). Se ligou
    // agora (e o evento se perdeu), mostra a parede nascendo igual;
    // se a vida caiu, as rachaduras acompanham; se desligou com a
    // vida quase zerada, foi meu tiro que quebrou — estilhaça aqui.
    const shieldOn = (snap.shield ?? 0) > 0;
    if (shieldOn) {
      this.opp.shieldHp = (Math.min(40, snap.shield) / 40) * SHIELD_MAX_HP;
      if (!this.opp.shieldOn && this.phase === "play") {
        this.snapShieldToFoe(this.opp);
        this.shieldBurst(this.opp, "#7dd3fc", 18, 190);
        sShieldUp();
        this.opp.shieldAge = 0;
      }
    } else if (this.opp.shieldOn && this.phase === "play") {
      if (this.opp.shieldHp <= SHIELD_MAX_HP * 0.22) this.breakShieldFx(this.opp);
      else this.dropShield(this.opp, false);
    }
    this.opp.shieldOn = shieldOn;
    if (snap.kits < this.opp.kits && this.phase === "play" && !snap.dead) {
      // rival usou um kit: mostra a cura no soldado dele
      this.floaters.push({ x: this.opp.x, y: this.opp.y - this.up() * 44, t: 0, dur: 1.4, text: "🩹 +VIDA", color: "#4ade80" });
      this.burst(this.opp.x, this.opp.y, "#4ade80", 18, 170);
    }
    this.opp.kits = snap.kits;
    if (typeof snap.grenades === "number") {
      this.opp.grenades = clamp(Math.round(snap.grenades), 0, GRENADE_COUNT);
    }
    this.opp.weapon = snap.weapon;
    this.opp.reward = (snap.reward === 1 || snap.reward === 2 ? snap.reward : 0) as RewardTier;
    // desenho e skin do rival (celular antigo não manda:
    // fica o Soldado Bravo sem skin). Os animais são as
    // skins; a Dourada do Mestre usa a base soldado e aura
    // de celular antigo ainda desenha por cima.
    this.opp.skin = isSkinId(snap.skin) ? snap.skin : "padrao";
    const oppChar = isCharacterId(snap.character) ? snap.character : "soldado";
    this.opp.character =
      this.opp.skin === "dourada" || oppChar === "dourado"
        ? "soldado"
        : oppChar;
    if (snap.dead && !wasDead && this.phase === "play") {
      this.burst(this.opp.x, this.opp.y, this.opp.color, 42, 320);
      this.burst(this.opp.x, this.opp.y, "#ffffff", 18, 220);
      this.shake = 12;
      sDie();
    }
  }

  // manda um emoji pro adversário (partida online: contra
  // jogador real ou contra o Bot da busca ranqueada): a
  // bolhinha aparece em cima do meu personagem aqui e, pelo
  // evento que o servidor repassa, em cima dele no celular do
  // rival também. O som do emoji (raiva, "farmei aura", choro,
  // risada) toca aqui na hora do toque e lá quando o emoji
  // chega nele. Contra o Bot da busca, ele responde um
  // pouquinho depois com o emoji fixo que o dono definiu
  // (😎→😡, 🤣→😡, 😭→🤣, 😡→🤣).
  private lastEmojiSentAt = 0;
  private botEmojiReply: { t: number; emoji: MatchEmoji } | null = null;
  sendEmoji(emoji: string) {
    const rankedBot = this.opts.mode === "bot" && this.opts.rankedBot === true;
    if ((this.opts.mode !== "online" && !rankedBot) || !isMatchEmoji(emoji)) return;
    const now = performance.now();
    if (now - this.lastEmojiSentAt < 800) return;
    this.lastEmojiSentAt = now;
    this.me.emoji = emoji;
    this.me.emojiT = 2.4;
    this.burst(this.me.x, this.me.y - 34, "#fde047", 14, 150);
    unlockAudio();
    sEmoji(emoji);
    if (this.opts.mode === "online") {
      this.emit({ type: "emoji", data: { emoji } });
    } else {
      // resposta do Bot, fixa do jeito que o dono pediu
      // (2026-12-27): 😎 → 😡, 🤣 → 😡, 😭 → 🤣, 😡 → 🤣,
      // sempre, com a bolhinha sobre o Bot e o som do emoji
      // que ele fez (raiva no 😡, risada no 🤣, via sEmoji na
      // entrega da resposta)
      const fixed: Record<MatchEmoji, MatchEmoji> = {
        "😎": "😡",
        "🤣": "😡",
        "😭": "🤣",
        "😡": "🤣",
      };
      this.botEmojiReply = {
        t: 0.9 + Math.random() * 0.8,
        emoji: fixed[emoji],
      };
    }
  }

  applyEvent(ev: NetEvent) {
    if (ev.type === "emoji") {
      // emoji que o adversário mandou: bolhinha em cima dele e
      // o som do emoji tocando aqui também (raiva, "farmei
      // aura", choro ou risada), um tiquinho mais baixo
      this.opp.emoji = ev.data.emoji;
      this.opp.emojiT = 2.4;
      this.burst(this.opp.x, this.opp.y - 34, "#fde047", 14, 150);
      sEmoji(ev.data.emoji, 0.9);
      return;
    }
    if (ev.type === "shot") {
      // a bala já voou enquanto o evento viajava (celular dele ->
      // servidor -> aqui): adianta ela por boa parte desse tempo
      // pra ela aparecer onde ela está de verdade, não nascendo
      // atrasada na boca da arma. Teto curto e conferindo cover
      // no caminho: bala que já bateu numa parede não nasce do
      // outro lado dela.
      const ageSec = ev.at
        ? clamp((Date.now() + this.serverOffset - ev.at) / 1000, 0, 0.3)
        : 0;
      const ff = Math.min(ageSec * 0.65, 0.16);
      for (const b of ev.data.bullets) {
        const nx = b.x + b.vx * ff;
        const ny = b.y + b.vy * ff;
        let blocked = false;
        if (ff > 0) {
          const steps = Math.max(1, Math.ceil(dist(b.x, b.y, nx, ny) / 8));
          for (let i = 1; i <= steps && !blocked; i++) {
            const px = b.x + ((nx - b.x) * i) / steps;
            const py = b.y + ((ny - b.y) * i) / steps;
            for (const o of this.obstacles) {
              if (!o.dead && pointInRect(px, py, o)) {
                blocked = true;
                break;
              }
            }
          }
        }
        if (blocked || b.life - ff <= 0) continue;
        this.bullets.push({
          x: nx, y: ny, vx: b.vx, vy: b.vy,
          owner: this.opp.slot, life: b.life - ff, homing: b.homing,
          home: b.home, speed: b.speed, dmg: b.dmg, wdmg: b.wdmg,
        });
      }
      this.opp.muzzle = this.opp.weapon === "escopeta" ? 0.16 : 0.09;
      if (this.opp.weapon === "escopeta") sShotgun();
      else sShoot(WEAPONS[this.opp.weapon].soundRate);
      // ele atirou: o escudo dele cancela na hora, sem esperar o
      // próximo snapshot confirmar
      if (this.opp.shieldOn) this.dropShield(this.opp, false);
    } else if (ev.type === "shield") {
      // rival ligou o escudo: a parede aparece na hora, sem esperar
      // o próximo snapshot (que depois confirma a vida dela).
      if (!this.opp.shieldOn) this.opp.shieldAge = 0;
      this.opp.shieldOn = true;
      this.snapShieldToFoe(this.opp);
      this.opp.shieldHp = clamp(ev.data.hp, 0, 1) * SHIELD_MAX_HP;
      this.shieldBurst(this.opp, "#7dd3fc", 18, 190);
      this.shieldBurst(this.opp, "#ffffff", 8, 120);
      sShieldUp();
    } else if (ev.type === "shieldBreak") {
      // meu tiro destruiu o escudo dele: estilhaça na hora aqui
      if (this.opp.shieldOn) this.breakShieldFx(this.opp);
      this.opp.shieldOn = false;
      this.opp.shieldHp = 0;
    } else if (ev.type === "shieldOff") {
      // rival atirou e o escudo dele cancelou
      if (this.opp.shieldOn) this.dropShield(this.opp, false);
    } else if (ev.type === "grenade") {
      // granada do rival voando: mesmo arco e mesmo marcador
      // de queda aqui, e a explosão resolve no meu celular
      // (dano autoritativo de quem apanha, igual ao tiro)
      const sx = clamp(ev.data.x, 0, AW);
      const sy = clamp(ev.data.y, 0, AH);
      const tx = clamp(ev.data.tx, 0, AW);
      const ty = clamp(ev.data.ty, 0, AH);
      // igual à bala: a granada já voou um pedaço enquanto o
      // evento viajava — entra no arco onde ela já está, com o
      // marcador de queda visível pelo resto do voo
      const dur = clamp(ev.data.dur || 0.7, 0.3, 1.1);
      const ageSec = ev.at
        ? clamp((Date.now() + this.serverOffset - ev.at) / 1000, 0, 0.3)
        : 0;
      const flown = Math.min(ageSec * 0.65, dur * 0.75);
      const f = clamp(flown / dur, 0, 1);
      this.grenades.push({
        sx, sy, tx, ty,
        x: sx + (tx - sx) * f,
        y: sy + (ty - sy) * f,
        t: flown,
        dur,
        owner: this.opp.slot,
      });
      if (this.opp.grenades > 0) this.opp.grenades--;
      if (this.opp.shieldOn) this.dropShield(this.opp, false);
      sGrenadeThrow();
    } else if (ev.type === "wallHit") {
      const o = this.obstacles.find((ob) => ob.id === ev.data.id);
      if (o && !o.dead) {
        this.damageBrick(o, ev.data.dmg, ev.data.x, ev.data.y, false);
      }
    }
  }

  // snapshot enxuto e arredondado, só o que o rival precisa
  // pra me desenhar: posição em pixel inteiro, velocidade
  // inteira, ângulos com 2 casas. Vai no máximo 20x/s (quem
  // limita é o relógio de sync no App).
  getSnapshot(): Snapshot {
    const p = this.me;
    return {
      x: Math.round(p.x), y: Math.round(p.y),
      vx: Math.round(p.vx), vy: Math.round(p.vy),
      angle: Math.round(p.angle * 100) / 100,
      aim: Math.round(p.aim * 100) / 100,
      hp: Math.max(0, Math.round(p.hp)), dead: p.dead,
      firing: p.firing || p.keyFire, locked: p.locked,
      shield: p.shieldOn ? Math.max(1, Math.round((p.shieldHp / SHIELD_MAX_HP) * 40)) : 0,
      kits: p.kits, grenades: p.grenades, weapon: p.weapon, reward: p.reward,
      character: p.character, skin: p.skin,
    };
  }

  private emit(ev: NetEvent) {
    if (this.opts.mode === "online") this.opts.onEvent?.(ev);
  }

  private isRobot(p: Player) {
    if (this.opts.mode === "bot") return p === this.opp;
    // no Duo todo mundo menos tu é bot: parceiro e os dois rivais
    if (this.opts.mode === "duo") return p !== this.me;
    return false;
  }
  // adversário mais perto ainda vivo (no x1 é sempre o outro;
  // no Duo a mira/escudo/IA grudam no rival mais próximo)
  private nearestFoe(p: Player): Player {
    let best: Player | null = null;
    let bestD = Infinity;
    for (const q of this.players) {
      if (q.team === p.team || q.dead) continue;
      const d = dist(p.x, p.y, q.x, q.y);
      if (d < bestD) {
        bestD = d;
        best = q;
      }
    }
    return best ?? (p === this.me ? this.opp : this.me);
  }
  private teamAlive(team: 0 | 1): boolean {
    return this.players.some((q) => q.team === team && !q.dead);
  }
  // simulado neste aparelho (robô ou dois no mesmo celular): os dois
  // soldados existem de verdade aqui, dano e parede valem pros dois
  private isLocalSim() {
    return this.opts.mode !== "online";
  }
  // quem tem dedo na tela: no mesmo celular, os dois
  private isHuman(p: Player) {
    return p === this.me || this.opts.mode === "local";
  }
  private up() {
    return this.mirrored ? 1 : -1;
  }

  // ---------- controles ----------
  // tamanho dos botões: no mesmo celular eles são ~25% maiores pros
  // dois jogadores (dois polegares dividindo a mesma tela); nos
  // outros modos ficam como sempre foram. Por cima disso entra o
  // tamanho que o jogador escolheu no editor de botões (scale de
  // cada botão; 1 = padrão). k* acompanha ícone/rótulo de cada um.
  private controlSizes() {
    const local = this.opts.mode === "local";
    const base = local
      ? { fire: 50, joy: 70, shield: 42, kit: 30, grenade: 34, k: 1.25 }
      : { fire: FIRE_R, joy: JOY_R, shield: SHIELD_BTN_R, kit: KIT_R, grenade: GRENADE_BTN_R, k: 1 };
    const c = this.opts.controls;
    const s = (id: keyof ControlsLayout) => (c ? clamp(c[id].scale, 0.6, 1.8) : 1);
    return {
      fire: base.fire * s("fire"),
      joy: base.joy * s("joy"),
      shield: base.shield * s("shield"),
      kit: base.kit * s("kit"),
      grenade: base.grenade * s("grenade"),
      k: base.k,
      kJoy: base.k * s("joy"),
      kFire: base.k * s("fire"),
      kShield: base.k * s("shield"),
      kKit: base.k * s("kit"),
      kGrenade: base.k * s("grenade"),
    };
  }

  // raio da parede do escudo: no mesmo celular ela acompanha o
  // soldado maior, senão ficava colada no corpo dele
  private shieldR() {
    return this.opts.mode === "local" ? 58 : SHIELD_R;
  }
  private shieldInnerR() {
    return this.opts.mode === "local" ? 40 : SHIELD_INNER_R;
  }

  // Azul (e o jogador online/robô) joga da ponta de baixo: joystick
  // embaixo à esquerda, tiro embaixo à direita, escudo acima do tiro,
  // kit pequeno no meio da borda. No X1 no mesmo celular o vermelho
  // joga da ponta de cima, espelhado (kit logo abaixo do placar, que
  // ocupa o meio da borda de cima).
  private buttonsFor(p: Player) {
    const local = this.opts.mode === "local";
    // layout personalizado do editor de botões: posição em fração
    // da tela, valendo em todos os modos. No mesmo celular o
    // vermelho joga com o mesmo layout girado 180° pra ponta dele
    // (justo pros dois). O centro é preso dentro da tela pelo raio
    // do botão, pra nenhum botão sumir pra fora da borda.
    const c = this.opts.controls;
    if (c) {
      const sz = this.controlSizes();
      const flip = local && p === this.opp;
      const at = (id: keyof ControlsLayout, r: number) => {
        const fx = flip ? 1 - c[id].x : c[id].x;
        const fy = flip ? 1 - c[id].y : c[id].y;
        return {
          x: clamp(fx * this.W, Math.min(r, this.W / 2), Math.max(this.W - r, this.W / 2)),
          y: clamp(fy * this.H, Math.min(r, this.H / 2), Math.max(this.H - r, this.H / 2)),
        };
      };
      const joy = at("joy", sz.joy);
      const fire = at("fire", sz.fire);
      const shield = at("shield", sz.shield);
      const kit = at("kit", sz.kit);
      const grenade = at("grenade", sz.grenade);
      return {
        jx: joy.x, jy: joy.y,
        fx: fire.x, fy: fire.y,
        gx: shield.x, gy: shield.y,
        kx: kit.x, ky: kit.y,
        nx: grenade.x, ny: grenade.y,
      };
    }
    const ix = Math.max(local ? 76 : 72, Math.min(this.W, this.H) * 0.2);
    const iy = Math.max(local ? 90 : 84, Math.min(this.W, this.H) * 0.23);
    // distância do botão de tiro pro de escudo (botões maiores no
    // mesmo celular pedem mais respiro entre eles e os rótulos)
    const shieldGap = local ? 124 : 92;
    // granada na diagonal baixa entre o tiro e o escudo, ao
    // alcance do mesmo polegar e deslocada pra perto do tiro:
    // longe do centro da ponta, pra não cobrir o personagem
    // no spawn inicial (só HUD padrão — layout salvo no perfil
    // entra pelo ramo de cima e nunca é movido)
    const grenadeGap = local ? 92 : 76;
    const grenadeLift = local ? 42 : 34;
    if (local && p === this.opp) {
      return {
        jx: this.W - ix, jy: iy,
        fx: ix, fy: iy,
        gx: ix, gy: iy + shieldGap,
        kx: this.W / 2, ky: 96,
        nx: ix + grenadeGap, ny: iy + grenadeLift,
      };
    }
    return {
      jx: ix, jy: this.H - iy,
      fx: this.W - ix, fy: this.H - iy,
      gx: this.W - ix, gy: this.H - iy - shieldGap,
      kx: this.W / 2, ky: this.H - (local ? 38 : 36),
      nx: this.W - ix - grenadeGap, ny: this.H - iy - grenadeLift,
    };
  }

  private bindInput() {
    this.inputAbort = new AbortController();
    const signal = this.inputAbort.signal;
    window.addEventListener("resize", this.resize, { signal });
    window.addEventListener("keydown", this.onKeyDown, { signal });
    window.addEventListener("keyup", this.onKeyUp, { signal });
    const canvas = this.canvas;
    canvas.addEventListener("pointerdown", (e) => {
      unlockAudio();
      if (this.phase === "menu" || this.phase === "matchEnd" || this.phase === "waiting") return;
      // segura o dedo neste canvas até soltar: o arrasto do joystick
      // continua valendo mesmo se o dedo deslizar pra cima de um botão
      // HTML ou pra fora da borda, em vez de o movimento morrer no meio
      e.preventDefault();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* sem captura, o jogo segue com os eventos normais */
      }
      const x = e.clientX;
      const y = e.clientY;
      // vale o comando mais perto do dedo — o joystick disputa junto,
      // senão um toque pra andar perto do kit cai nele e o
      // soldado não anda. No mesmo celular os botões dos dois disputam.
      const humans = this.opts.mode === "local" ? [this.me, this.opp] : [this.me];
      const sz = this.controlSizes();
      let hit: { p: Player; kind: "fire" | "shield" | "kit" | "grenade" | "joy" } | null = null;
      let hitD = Infinity;
      for (const pl of humans) {
        const b = this.buttonsFor(pl);
        const fd = dist(x, y, b.fx, b.fy);
        const gd = dist(x, y, b.gx, b.gy);
        const kd = dist(x, y, b.kx, b.ky);
        const nd = dist(x, y, b.nx, b.ny);
        const jd = dist(x, y, b.jx, b.jy);
        if (fd < sz.fire + 22 && pl.fireId === null && fd < hitD) { hit = { p: pl, kind: "fire" }; hitD = fd; }
        if (gd < sz.shield + 18 && gd < hitD) { hit = { p: pl, kind: "shield" }; hitD = gd; }
        // área de toque maior que o desenho: botão pequeno, dedo acerta igual
        if (kd < sz.kit + 14 && kd < hitD) { hit = { p: pl, kind: "kit" }; hitD = kd; }
        if (nd < sz.grenade + 16 && nd < hitD) { hit = { p: pl, kind: "grenade" }; hitD = nd; }
        if (jd < sz.joy + 16 && !pl.joy.active && jd < hitD) { hit = { p: pl, kind: "joy" }; hitD = jd; }
      }
      if (hit && hit.kind !== "joy") {
        if (hit.kind === "kit") this.useKit(hit.p);
        else if (hit.kind === "grenade") this.throwGrenade(hit.p);
        else if (hit.kind === "shield") this.activateShield(hit.p);
        else {
          hit.p.firing = true;
          hit.p.fireId = e.pointerId;
        }
        return;
      }
      // toque fora dos botões vira o joystick de quem está naquela
      // metade da tela (embaixo = azul, em cima = vermelho)
      const pl = hit ? hit.p : this.opts.mode === "local" ? (y > this.H / 2 ? this.me : this.opp) : this.me;
      if (!pl.joy.active) {
        pl.joy.active = true;
        pl.joy.id = e.pointerId;
        pl.joy.ox = x;
        pl.joy.oy = y;
        pl.joy.dx = 0;
        pl.joy.dy = 0;
      }
    }, { signal });
    canvas.addEventListener("pointermove", (e) => {
      for (const p of this.players) {
        if (!p.joy.active || p.joy.id !== e.pointerId) continue;
        let dx = e.clientX - p.joy.ox;
        let dy = e.clientY - p.joy.oy;
        let d = Math.sqrt(dx * dx + dy * dy);
        const max = this.controlSizes().joy;
        if (d > max * 1.5) {
          p.joy.ox = e.clientX - (dx / d) * max * 1.5;
          p.joy.oy = e.clientY - (dy / d) * max * 1.5;
          dx = e.clientX - p.joy.ox;
          dy = e.clientY - p.joy.oy;
          d = Math.sqrt(dx * dx + dy * dy);
        }
        if (d > max) {
          dx = (dx / d) * max;
          dy = (dy / d) * max;
        }
        p.joy.dx = dx / max;
        p.joy.dy = dy / max;
      }
    }, { signal });
    const endPointer = (e: PointerEvent) => {
      for (const p of this.players) {
        if (p.joy.id === e.pointerId) {
          p.joy.active = false;
          p.joy.id = null;
          p.joy.dx = 0;
          p.joy.dy = 0;
        }
        if (p.fireId === e.pointerId) {
          p.firing = false;
          p.fireId = null;
        }
      }
    };
    canvas.addEventListener("pointerup", endPointer, { signal });
    canvas.addEventListener("pointercancel", endPointer, { signal });
    // dedo levantado fora do canvas também solta o comando, senão o
    // tiro/joystick fica grudado pra próxima partida
    window.addEventListener("pointerup", endPointer, { signal });
    window.addEventListener("pointercancel", endPointer, { signal });
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (!e.repeat) unlockAudio();
    this.keys[e.key.toLowerCase()] = true;
    if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(e.key.toLowerCase())) {
      e.preventDefault();
    }
    if (!e.repeat && (this.phase === "play" || this.phase === "countdown")) {
      const k = e.key.toLowerCase();
      if (k === "g" || k === "e") this.activateShield(this.me);
      if (k === "h" || k === "c" || k === "r") this.useKit(this.me);
      if (k === "q") this.throwGrenade(this.me);
      if (this.opts.mode === "local") {
        if (k === "k") this.activateShield(this.opp);
        if (k === "o") this.useKit(this.opp);
        if (k === "p") this.throwGrenade(this.opp);
      }
    }
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.keys[e.key.toLowerCase()] = false;
  };

  private keyVec(p: Player): { x: number; y: number } {
    let x = 0;
    let y = 0;
    const k = this.keys;
    if (this.opts.mode === "local" && p === this.opp) {
      // vermelho no teclado: setas andam, L/Enter atira
      if (k["arrowleft"]) x -= 1;
      if (k["arrowright"]) x += 1;
      if (k["arrowup"]) y -= 1;
      if (k["arrowdown"]) y += 1;
      p.keyFire = !!(k["l"] || k["enter"]);
    } else {
      if (k["a"] || (this.opts.mode !== "local" && k["arrowleft"])) x -= 1;
      if (k["d"] || (this.opts.mode !== "local" && k["arrowright"])) x += 1;
      if (k["w"] || (this.opts.mode !== "local" && k["arrowup"])) y -= 1;
      if (k["s"] || (this.opts.mode !== "local" && k["arrowdown"])) y += 1;
      p.keyFire = !!(k["f"] || k[" "]);
    }
    const d = Math.sqrt(x * x + y * y);
    if (d > 0) {
      x /= d;
      y /= d;
    }
    return { x, y };
  }

  // direção da tela -> direção do mundo (quem entrou vê o mundo girado)
  private toWorldVec(x: number, y: number) {
    return this.mirrored ? { x: -x, y: -y } : { x, y };
  }

  // ---------- mira grudenta ----------
  private losClear(x1: number, y1: number, x2: number, y2: number): boolean {
    for (const o of this.obstacles) {
      if (!o.dead && segHitsRect(x1, y1, x2, y2, o)) return false;
    }
    return true;
  }

  // Mira grudenta sem girar o soldado sozinho: o corpo é desenhado
  // virado pra mira, então a mira só gruda no adversário com o
  // jogador no comando (arrastando o joystick, segurando o tiro ou
  // no teclado). Segurando o tiro o cone é bem largo (~115° pra
  // cada lado pra grudar, e ~158° pra continuar grudado): andando
  // de lado ou na diagonal pra trás desviando, os tiros continuam
  // indo no adversário, sem a mira soltar no meio do strafe. E se
  // ele passar um instante atrás da beirada de uma cobertura, a
  // mira segura mais um pouquinho (lockGrace) em vez de virar pra
  // direção do movimento e mandar o tiro pra longe. Sem atirar o
  // cone volta a ser estreito e adversário atrás nunca vira o
  // personagem pra trás sozinho; pra atirar nele, o jogador vira
  // o joystick pra ele. Sem comando, a mira fica pra onde o
  // joystick deixou o soldado. E ela gira suave até o alvo (dt),
  // sem estalo quando gruda ou solta — atirando grudado ela gira
  // bem mais rápido, pra acompanhar o adversário de perto sem
  // atraso. O escudo é outra coisa: a parede acompanha o
  // adversário pelo ângulo dela (shieldAngle), sem mexer no corpo.
  private updateAim(p: Player, dt = 0) {
    const wasLocked = p.locked;
    if (dt > 0 && p.lockGrace > 0) p.lockGrace -= dt;
    let target = p.angle;
    let firingNow = false;
    p.locked = false;
    const e = this.nearestFoe(p);
    if (!p.dead && !e.dead) {
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= 1) {
        const to = Math.atan2(dy, dx);
        const joyMag = p.joy.active ? Math.sqrt(p.joy.dx * p.joy.dx + p.joy.dy * p.joy.dy) : 0;
        const kv = this.isHuman(p) ? this.keyVec(p) : { x: 0, y: 0 };
        const controlling =
          this.isRobot(p) || p.firing || p.keyFire || joyMag > 0.16 || kv.x !== 0 || kv.y !== 0;
        // atirando, o cone abre pra ~115° pra grudar e ~158° pra
        // não soltar: dá pra andar de lado (até na diagonal pra
        // trás) desviando e o tiro continua pegando no adversário
        // (o robô mantém o cone dele, senão ele atira virado de
        // costas saindo da cobertura)
        firingNow = !this.isRobot(p) && (p.firing || p.keyFire);
        const cone =
          Math.atan2(e.r + 16, d) +
          (firingNow ? (wasLocked ? 2.75 : 2.0) : wasLocked ? 0.85 : 0.42);
        const los = this.losClear(p.x, p.y, e.x, e.y);
        // graça só pra quem já tava grudado e continua atirando:
        // piscada de cobertura não solta a mira, mas adversário
        // escondido de verdade solta quando a graça acaba
        const grace = firingNow && wasLocked && p.lockGrace > 0;
        // o bot sabe onde o jogador tá (visão de cima da arena
        // inteira, igual ao jogador), mas a mira só GRUDA com
        // linha de tiro livre: atrás de parede o laser acompanha
        // a direção da rota (robotInput), nunca atravessa a
        // cobertura nem fica travado mirando numa parede
        const robot = this.isRobot(p);
        const botDiff = robot
          ? scaledDiff(this.opts.difficulty ?? "normal", this.opts.robotSkill ?? 1)
          : null;
        const robotSees = !robot || los;
        if (controlling && robotSees && Math.abs(angleDiff(to, p.angle)) <= cone && (los || grace)) {
          if (robot && botDiff) {
            // mira do bot: com preverMovimento (só o difícil, e só
            // parte do caminho — lead parcial) aponta um pouco à
            // frente de onde o jogador vai estar; sem ele, mira
            // onde o jogador tá agora. O
            // erro erroMiraGraus do nível vai por cima
            const travel = d / WEAPONS[p.weapon].speed;
            target =
              Math.atan2(
                e.y + e.vy * travel * botDiff.lead - p.y,
                e.x + e.vx * travel * botDiff.lead - p.x,
              ) + p.ai.err;
          } else {
            target = to;
          }
          p.locked = true;
          if (los) p.lockGrace = 0.18;
        }
      }
    }
    if (dt > 0) {
      const turn = p.locked && firingNow ? AIM_TURN * 2 : AIM_TURN;
      const diff = angleDiff(target, p.aim);
      p.aim += clamp(diff, -turn * dt, turn * dt);
    }
  }

  private burst(
    x: number, y: number, color: string, n: number, speed: number,
    kindIn: Particle["kind"] = "debris",
  ) {
    // Gráficos Baixo: sem faísca/poeira/fumaça da v188 — o
    // efeito volta a ser o pedacinho simples do visual antigo
    const kind = this.fxHigh() ? kindIn : "debris";
    const count = Math.max(2, Math.round(n * this.particleScale));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (0.3 + Math.random() * 0.7) * speed;
      this.particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: kind === "dust" || kind === "smoke"
          ? 0.55 + Math.random() * 0.65
          : 0.35 + Math.random() * 0.4,
        t: 0, color,
        r: kind === "dust" || kind === "smoke" ? 4 + Math.random() * 5 : 2 + Math.random() * 3,
        kind,
      });
    }
    if (this.particles.length > 240) {
      this.particles.splice(0, this.particles.length - 240);
    }
  }

  // jato de partículas numa direção (cone): é o que faz o
  // impacto parecer de verdade — faísca e poeira voam pra
  // trás, contra a bala, não em círculo perfeito
  private spray(
    x: number, y: number, angle: number, spread: number, color: string,
    n: number, speed: number, kind: Particle["kind"] = "spark",
  ) {
    // jato direcional é efeito da v188: no Baixo não sai
    if (!this.fxHigh()) return;
    const count = Math.max(1, Math.round(n * this.particleScale));
    for (let i = 0; i < count; i++) {
      const a = angle + (Math.random() * 2 - 1) * spread;
      const s = (0.35 + Math.random() * 0.85) * speed;
      this.particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: kind === "dust" || kind === "smoke"
          ? 0.5 + Math.random() * 0.6
          : 0.22 + Math.random() * 0.38,
        t: 0, color,
        r: kind === "dust" || kind === "smoke" ? 4 + Math.random() * 5 : 1.4 + Math.random() * 2,
        kind,
      });
    }
    if (this.particles.length > 240) {
      this.particles.splice(0, this.particles.length - 240);
    }
  }

  // impacto de bala em cover/personagem: faíscas rápidas +
  // nuvem de poeira do material, tudo voando pra trás
  // (backAngle = direção contrária à da bala)
  private impactFx(
    x: number, y: number, backAngle: number,
    sparkColor: string, dustColor: string, sparks: number, dust: number,
  ) {
    if (!this.fxHigh()) {
      // Baixo: impacto simples do visual antigo, sem
      // faísca/poeira por material
      this.burst(x, y, dustColor, 7, 150);
      return;
    }
    this.spray(x, y, backAngle, 0.85, sparkColor, sparks, 300, "spark");
    this.spray(x, y, backAngle, 1.15, dustColor, dust, 95, "dust");
    this.spray(x, y, backAngle, 0.7, dustColor, Math.max(2, dust - 2), 190, "debris");
  }

  // luz de cada arena (v188): direção pra onde a sombra cai
  // (dx/dy normalizados), comprimento relativo da sombra e
  // cor da luz ambiente. Neon = luz fria de cima; Ferro-Velho
  // = tarde quente; Apocalipse = sol baixo laranja; Porto
  // Pirata = luz dourada de fim de tarde sobre o cais azul,
  // sombra média. Só desenho.
  private arenaLight(): { dx: number; dy: number; len: number; tint: string } {
    if (this.arena === "ferro-velho")
      return { dx: 0.66, dy: 0.75, len: 1.25, tint: "255,196,120" };
    if (this.arena === "pos-apocalipse")
      return { dx: 0.34, dy: 0.94, len: 1.5, tint: "255,150,70" };
    if (this.arena === "porto-pirata")
      return { dx: 0.62, dy: 0.78, len: 1.15, tint: "255,205,120" };
    return { dx: 0.52, dy: 0.86, len: 1, tint: "150,200,255" };
  }

  // ---------- escudo curvado (sempre pro lado do adversário) ----------
  // Aperta o botão e nasce uma parede curvada virada pro
  // adversário, e ela fica sempre pro lado dele: gira atrás do
  // rival sozinha, não importa pra onde o soldado anda ou mira.
  // Tem vida própria: tiro do adversário vão destruindo
  // ela (racha conforme apanha), mas dura o bastante pra usar 2
  // kits antes de quebrar. Explosão atrás do arco ainda pega o
  // soldado. Atirar cancela (ver shoot) e apertar o botão de novo
  // religa com a vida que sobrou; desligado ele recarrega aos
  // poucos. Quebrou, só religa depois de recarregar um mínimo. Não
  // muda velocidade de andar nem de atirar. No online cada celular
  // gira a parede dos dois soldados pro adversário dele, então os
  // dois veem o mesmo sem precisar sincronizar ângulo.

  // direção do adversário a partir do soldado
  private foeAngle(p: Player): number {
    const e = this.nearestFoe(p);
    return Math.atan2(e.y - p.y, e.x - p.x);
  }

  // parede nasce já virada pro adversário (sem varrer o mapa)
  private snapShieldToFoe(p: Player) {
    p.shieldAngle = this.foeAngle(p);
  }

  // escudo ligado: parede grudada no adversário como um ímã —
  // sempre virada pra ele na hora, mesmo se o personagem virar pra
  // trás. Só a parede gira; o corpo continua pelo joystick.
  private trackShield(p: Player) {
    if (!p.shieldOn || p.dead) return;
    const e = this.nearestFoe(p);
    if (e.dead) return;
    p.shieldAngle = this.foeAngle(p);
  }

  // o ponto tá dentro do arco do escudo (lado do adversário)?
  private shieldCovers(p: Player, x: number, y: number): boolean {
    return Math.abs(angleDiff(Math.atan2(y - p.y, x - p.x), p.shieldAngle)) <= SHIELD_HALF;
  }

  // faíscas saindo da parede curva (nascer, desligar, quebrar):
  // nascem ao longo do arco e voam pra frente, não em volta
  private shieldBurst(p: Player, color: string, n: number, speed: number) {
    const count = Math.max(2, Math.round(n * this.particleScale));
    const r = (this.shieldInnerR() + this.shieldR()) / 2;
    for (let i = 0; i < count; i++) {
      const a = p.shieldAngle + (Math.random() * 2 - 1) * SHIELD_HALF;
      const s = (0.3 + Math.random() * 0.7) * speed;
      this.particles.push({
        x: p.x + Math.cos(a) * r,
        y: p.y + Math.sin(a) * r,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0.35 + Math.random() * 0.4,
        t: 0,
        color,
        r: 2 + Math.random() * 3,
      });
    }
    if (this.particles.length > 200) {
      this.particles.splice(0, this.particles.length - 200);
    }
  }
  private activateShield(p: Player) {
    if ((this.phase !== "play" && this.phase !== "countdown") || p.dead) return;
    p.shieldFlash = 0.25;
    if (p.shieldOn) return; // já tá protegido
    if (p.shieldHp < SHIELD_MIN_HP) {
      // quebrou há pouco: ainda recarregando, não religa na hora
      if (this.isHuman(p)) {
        this.floaters.push({
          x: p.x, y: p.y + this.up() * 52, t: 0, dur: 1.1,
          text: "🛡️ RECARREGANDO…", color: "#fbbf24",
        });
        sDenied();
      }
      return;
    }
    p.shieldOn = true;
    this.snapShieldToFoe(p);
    p.shieldAge = 0;
    p.shieldHit = 0.35;
    this.shieldBurst(p, "#7dd3fc", 22, 210);
    this.shieldBurst(p, "#ffffff", 10, 130);
    this.floaters.push({
      x: p.x, y: p.y + this.up() * 52, t: 0, dur: 1.2,
      text: "🛡️ ESCUDO!", color: "#7dd3fc",
    });
    sShieldUp();
    if (p === this.me) this.emit({ type: "shield", data: { hp: p.shieldHp / SHIELD_MAX_HP } });
  }

  // cancela o escudo porque o próprio jogador atirou: desliga na
  // hora e apertar o botão de novo religa com a vida que sobrou.
  // `mine` = o tiro saiu deste celular (avisa o rival online).
  private dropShield(p: Player, mine: boolean) {
    if (!p.shieldOn) return;
    p.shieldOn = false;
    p.shieldAge = 0;
    if (!p.dead) {
      this.shieldBurst(p, "#7dd3fc", 16, 170);
      this.shieldBurst(p, "#ffffff", 8, 110);
      if (this.isHuman(p)) {
        this.floaters.push({
          x: p.x, y: p.y + this.up() * 52, t: 0, dur: 1.1,
          text: "🛡️ ESCUDO DESLIGOU", color: "#7dd3fc",
        });
        sShieldDown();
      }
    }
    if (mine && p === this.me) this.emit({ type: "shieldOff", data: {} });
  }

  // tiro batendo na parede: brilho e ondulação nascendo no
  // ponto do impacto, faísca e a parede piscando — dá pra ver onde
  // o tiro pegou e que o escudo segurou
  private shieldBlockFx(p: Player, x: number, y: number) {
    p.shieldHit = 0.3;
    p.shieldRipples.push({ a: Math.atan2(y - p.y, x - p.x), t: 0 });
    if (p.shieldRipples.length > 6) p.shieldRipples.shift();
    this.spray(x, y, Math.atan2(y - p.y, x - p.x), 0.9, "#bae6fd", 8, 300, "spark");
    this.burst(x, y, "#ffffff", 4, 130, "spark");
    const now = performance.now();
    if (now - this.lastShieldPing > 90) {
      this.lastShieldPing = now;
      sShieldBlock();
    }
  }

  // estilhaço do escudo destruído: pedaços da parede voando, aviso
  // na tela e som de vidro quebrando. Não mexe no liga/desliga —
  // quem chama decide (snapshot, evento ou dano local).
  private breakShieldFx(p: Player) {
    this.shieldBurst(p, "#7dd3fc", 30, 320);
    this.shieldBurst(p, "#e0f2fe", 18, 230);
    this.shieldBurst(p, "#ffffff", 10, 150);
    if (!p.dead) {
      this.floaters.push({
        x: p.x, y: p.y + this.up() * 52, t: 0, dur: 1.3,
        text: "🛡️ ESCUDO QUEBROU!", color: "#f87171",
      });
    }
    if (this.isHuman(p)) this.shake = Math.max(this.shake, 6);
    sShieldBreak();
  }

  // tiro do adversário destruindo o escudo: tira da vida
  // dele e devolve o dano que sobrou se quebrar (o resto passa pro
  // soldado). Só roda onde o dano é autoritativo: neste celular
  // (meu escudo no online; os dois no robô/mesmo celular).
  private damageShield(p: Player, amount: number, x: number, y: number): number {
    this.shieldBlockFx(p, x, y);
    p.shieldHp -= amount;
    p.shieldRegenT = SHIELD_REGEN_DELAY;
    if (p.shieldHp > 0) return 0;
    const excess = -p.shieldHp;
    p.shieldHp = 0;
    p.shieldOn = false;
    p.shieldAge = 0;
    p.shieldRipples = [];
    this.breakShieldFx(p);
    if (p === this.me) this.emit({ type: "shieldBreak", data: {} });
    return excess;
  }

  private damageBrick(o: Obstacle, dmg: number, x: number, y: number, report: boolean, backAngle?: number) {
    o.hp -= dmg;
    // rachadura nova entra no cache com um atrasinho, pra não redesenhar
    // o mapa inteiro a cada tiro na parede
    this.bgSoftDirtyAt = performance.now();
    if (backAngle !== undefined) {
      // bala no cover: faísca + poeira/lasca do material pra trás
      this.impactFx(
        x, y, backAngle,
        o.type === "platform" || o.type === "crate" ? "#fde68a" : "#ffb37a",
        o.type === "ruin" ? "#a89a8a" : o.type === "platform" || o.type === "crate" ? "#c98d54" : "#d97757",
        6, 6,
      );
    } else {
      this.burst(x, y, o.type === "ruin" ? "#a89a8a" : o.type === "platform" || o.type === "crate" ? "#c98d54" : "#d97757", 7, 140);
    }
    if (report) this.emit({ type: "wallHit", data: { kind: "brick", id: o.id, dmg, x, y } });
    if (o.hp <= 0) {
      o.dead = true;
      this.bgDirty = true;
      this.burst(o.x + o.w / 2, o.y + o.h / 2, o.type === "ruin" ? "#8a7a68" : o.type === "platform" || o.type === "crate" ? "#a06a38" : "#b4532a", 22, 240);
      this.burst(o.x + o.w / 2, o.y + o.h / 2, "#e7c9a9", 10, 160);
      // nuvem de poeira da queda do cover, subindo e desmanchando
      this.burst(o.x + o.w / 2, o.y + o.h / 2, "#cbb59a", 14, 120, "dust");
      this.shake = Math.max(this.shake, 5);
      beep(120, 0.18, "sawtooth", 0.1, -60);
    } else {
      beep(160, 0.08, "square", 0.06, -70);
    }
  }

  // ---------- kit médico (botão, 5 por round) ----------
  private useKit(p: Player) {
    if (this.phase !== "play" || p.dead) return;
    p.kitFlash = 0.25;
    if (p.kits <= 0 || p.kitCool > 0) {
      if (p.kits <= 0 && this.isHuman(p)) {
        this.floaters.push({ x: p.x, y: p.y + this.up() * 38, t: 0, text: "SEM KIT!", color: "#4ade80" });
      }
      if (this.isHuman(p)) sDenied();
      return;
    }
    if (p.hp >= 100) {
      if (this.isHuman(p)) {
        this.floaters.push({ x: p.x, y: p.y + this.up() * 38, t: 0, text: "VIDA CHEIA!", color: "#bbf7d0" });
        sDenied();
      }
      return;
    }
    const healed = Math.min(KIT_HEAL, 100 - p.hp);
    p.hp += healed;
    p.kits--;
    p.kitCool = 0.6;
    const fy = p === this.me ? p.y + this.up() * 44 : p.y - this.up() * 44;
    this.floaters.push({ x: p.x, y: fy, t: 0, dur: 1.4, text: `🩹 +${healed} VIDA`, color: "#4ade80" });
    this.burst(p.x, p.y, "#4ade80", 22, 190);
    this.burst(p.x, p.y, "#ffffff", 10, 120);
    sHeal();
    // online: a cura já valeu aqui no toque (predição local);
    // avisa pra adiantar o snapshot e o rival ver a vida subir
    if (p === this.me && this.opts.mode === "online") {
      this.opts.onLocalAction?.();
    }
  }

  // ---------- granada (precisa, sem destruir o escudo) ----------
  // Aperta o botão e ela voa em arco mirando no adversário:
  // o alvo já perfil o movimento dele durante o voo (lead),
  // então andando de lado ela cai onde ele vai estar — é a
  // precisão que o dono pediu. O marcador no chão mostra o
  // ponto exato da queda enquanto ela voa, pros dois verem.
  // Voa por cima das coberturas. Arremessar cancela o
  // próprio escudo, igual atirar.
  private throwGrenade(p: Player) {
    if (this.phase !== "play" || p.dead) return;
    p.grenadeFlash = 0.25;
    const foe = this.nearestFoe(p);
    if (p.grenades <= 0 || p.grenadeCool > 0 || foe.dead) {
      if (p.grenades <= 0 && this.isHuman(p)) {
        this.floaters.push({
          x: p.x, y: p.y + this.up() * 38, t: 0, dur: 1.1,
          text: "SEM GRANADA!", color: "#fb923c",
        });
      }
      if (this.isHuman(p)) sDenied();
      return;
    }
    if (p.shieldOn) this.dropShield(p, true);
    const d0 = dist(p.x, p.y, foe.x, foe.y);
    const dur = clamp(d0 / 640, 0.38, 0.95);
    // alvo preciso: onde o adversário vai estar quando ela
    // cair, preso no alcance máximo do arremesso
    let tx = foe.x + foe.vx * dur * 0.92;
    let ty = foe.y + foe.vy * dur * 0.92;
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const reach = clamp(d, 110, GRENADE_RANGE);
    tx = clamp(p.x + (dx / d) * reach, 26, AW - 26);
    ty = clamp(p.y + (dy / d) * reach, 26, AH - 26);
    p.grenades--;
    p.grenadeCool = GRENADE_COOL;
    p.aim = Math.atan2(ty - p.y, tx - p.x);
    this.grenades.push({
      sx: p.x, sy: p.y, tx, ty, x: p.x, y: p.y, t: 0, dur,
      owner: p.slot,
    });
    this.floaters.push({
      x: p.x, y: p.y + this.up() * 52, t: 0, dur: 1.1,
      text: "💣 GRANADA!", color: "#fb923c",
    });
    sGrenadeThrow();
    if (p === this.me) {
      this.emit({
        type: "grenade",
        data: {
          x: Math.round(p.x), y: Math.round(p.y),
          tx: Math.round(tx), ty: Math.round(ty), dur,
        },
      });
    }
  }

  private stepGrenades(dt: number) {
    this.grenades = this.grenades.filter((g) => {
      g.t += dt;
      const f = clamp(g.t / g.dur, 0, 1);
      g.x = g.sx + (g.tx - g.sx) * f;
      g.y = g.sy + (g.ty - g.sy) * f;
      if (f >= 1) {
        this.explodeGrenade(g);
        return false;
      }
      return true;
    });
  }

  // explosão ao cair: clarão, anel de choque, fumaça e dano
  // que cai com a distância do centro. O escudo ligado
  // SEGURA a explosão inteira sem perder vida nenhuma — a
  // granada nunca destrói o escudo (pedido do dono); só
  // pega quem tá sem escudo ou com o centro da explosão
  // atrás do arco. Quem arremessou também apanha (metade)
  // se ficar colado; parceiro de Duo não apanha.
  private explodeGrenade(g: Grenade) {
    const ownerP = this.players[g.owner] ?? this.me;
    this.shake = Math.max(this.shake, 9);
    sExplosion();
    this.burst(g.tx, g.ty, "#fde68a", 26, 380, "spark");
    this.burst(g.tx, g.ty, "#fb923c", 22, 280);
    this.burst(g.tx, g.ty, "#78716c", 16, 160, "debris");
    this.burst(g.tx, g.ty, "#ffffff", 10, 220, "spark");
    // fumaça e poeira da explosão subindo depois do clarão
    this.burst(g.tx, g.ty, "#57534e", 12, 110, "smoke");
    this.burst(g.tx, g.ty, "#cbb59a", 10, 140, "dust");
    if (this.phase !== "play") return;
    for (const target of this.players) {
      if (target.dead) continue;
      const isOwner = target === ownerP;
      if (!isOwner && target.team === ownerP.team) continue;
      const d = dist(g.tx, g.ty, target.x, target.y);
      if (d > GRENADE_BLAST_R + target.r * 0.5) continue;
      const f = clamp(d / GRENADE_BLAST_R, 0, 1);
      let dmg = Math.round(
        GRENADE_DMG_MAX + (GRENADE_DMG_MIN - GRENADE_DMG_MAX) * f,
      );
      if (isOwner) dmg = Math.max(1, Math.round(dmg / 2));
      if (
        !isOwner &&
        target.shieldOn &&
        (d <= 64 || this.shieldCovers(target, g.tx, g.ty))
      ) {
        // escudo segurou: ondulação na parede e aviso, mas a
        // vida do escudo não cai nem um ponto
        const a = Math.atan2(g.ty - target.y, g.tx - target.x);
        const r = (this.shieldInnerR() + this.shieldR()) / 2;
        this.shieldBlockFx(
          target,
          target.x + Math.cos(a) * r,
          target.y + Math.sin(a) * r,
        );
        this.floaters.push({
          x: target.x, y: target.y + this.up() * 52, t: 0, dur: 1.2,
          text: "🛡️ ESCUDO SEGUROU!", color: "#7dd3fc",
        });
        continue;
      }
      if (this.isLocalSim() || target === this.me) {
        this.damage(target, dmg, g.owner, g.tx, g.ty);
      } else {
        // explosão no rival na minha tela: impacto visual; a
        // vida dele cai no celular dele, igual ao tiro
        this.hitFx(target, dmg, g.tx, g.ty);
      }
    }
  }

  // ---------- tiro e dano ----------
  private shoot(p: Player) {
    // atirou no adversário: o escudo cancela na hora (apertar o botão
    // de novo religa com a vida que sobrou). Vale pra todo mundo — jogador,
    // amigo no mesmo celular e robô (todos passam por aqui).
    // Kit não cancela.
    if (p.shieldOn) this.dropShield(p, true);
    const w = WEAPONS[p.weapon];
    // à queima-roupa a bala nasce antes do adversário: com a boca
    // da arma a 54 e os soldados podendo ficar a 36 um do outro, a
    // bala nascia atrás dele e o tiro de perto não pegava
    const foe = this.nearestFoe(p);
    const foeDist = dist(p.x, p.y, foe.x, foe.y);
    const spawnDist = Math.min(w.muzzle, Math.max(20, foeDist - 24));
    // mira grudada de jogador de verdade: o corpo aponta pro
    // adversário na hora do tiro (sem o atraso de um frame da
    // mira girando) e a bala sai mirando um pouco na frente dele,
    // onde ele vai estar quando ela chegar — andando de lado
    // atirando, o tiro acerta em vez de passar atrás dele. O
    // robô continua mirando do jeito dele (erro por dificuldade).
    let baseAim = p.aim;
    if (p.locked && !this.isRobot(p) && !foe.dead) {
      p.aim = Math.atan2(foe.y - p.y, foe.x - p.x);
      const travel = foeDist / w.speed;
      const lead = w.pellets > 1 ? 1 : 0.85;
      baseAim = Math.atan2(
        foe.y + foe.vy * travel * lead - p.y,
        foe.x + foe.vx * travel * lead - p.x,
      );
    }
    // a bala nunca nasce do outro lado de uma cobertura: colado
    // num cover fino (parede de ~30, boca da arma a 54), ela
    // nascia atrás dele e pegava quem tava protegido. Se o
    // caminho até a boca da arma cruza um cover, a bala nasce
    // um pouquinho antes da face dele e bate no cover, como
    // qualquer tiro de frente pra parede
    let muzzleDist = spawnDist;
    for (const o of this.obstacles) {
      if (o.dead) continue;
      const d = rayRectDist(p.x, p.y, Math.cos(baseAim), Math.sin(baseAim), o);
      if (d < muzzleDist) muzzleDist = Math.max(6, d - 2);
    }
    const gx = p.x + Math.cos(baseAim) * muzzleDist;
    const gy = p.y + Math.sin(baseAim) * muzzleDist;
    const home = p.locked && w.pellets === 1 ? (this.isRobot(p) ? scaledDiff(this.opts.difficulty ?? "normal", this.opts.robotSkill ?? 1).home : 8.5) : 0;
    const spawned: Bullet[] = [];
    for (let i = 0; i < w.pellets; i++) {
      const a = baseAim + (w.pellets > 1 ? (i / (w.pellets - 1) - 0.5) * w.spread + (Math.random() - 0.5) * 0.03 : (Math.random() - 0.5) * w.spread);
      const bl: Bullet = {
        x: gx, y: gy, vx: Math.cos(a) * w.speed, vy: Math.sin(a) * w.speed,
        owner: p.slot, life: w.life, homing: home > 0, home,
        speed: w.speed, dmg: w.dmg, wdmg: w.wdmg,
      };
      spawned.push(bl);
      this.bullets.push(bl);
    }
    // clarão do disparo: faíscas pra frente, fumacinha saindo
    // do cano e a cápsula ejetada de lado (só visual, leve)
    this.spray(gx, gy, baseAim, 0.5, p.reward === 2 ? "#facc15" : p.reward === 1 ? "#38bdf8" : "#fde68a", p.weapon === "escopeta" ? 12 : 6, p.weapon === "escopeta" ? 300 : 240, "spark");
    this.spray(gx, gy, baseAim, 0.35, "#cbd5e1", p.weapon === "escopeta" ? 5 : 3, 70, "smoke");
    this.spray(p.x + Math.cos(baseAim) * 18, p.y + Math.sin(baseAim) * 18, baseAim + Math.PI / 2 + 0.5, 0.3, "#d4af37", 2, 150, "debris");
    p.muzzle = p.weapon === "escopeta" ? 0.16 : 0.09;
    if (p.weapon === "escopeta") sShotgun();
    else sShoot(w.soundRate);
    if (p === this.me) {
      this.emit({
        type: "shot",
        data: {
          bullets: spawned.map((b) => ({
            x: Math.round(b.x), y: Math.round(b.y),
            vx: Math.round(b.vx), vy: Math.round(b.vy),
            life: b.life, homing: b.homing, home: b.home,
            speed: b.speed, dmg: b.dmg, wdmg: b.wdmg,
          })),
        },
      });
    }
  }

  // impacto no soldado: piscada vermelha, faíscas no ponto do tiro
  // e o número do dano pulando. Leve de propósito (poucas partículas,
  // sem sombra/blur) pra não pesar no celular.
  private hitFx(p: Player, amount: number, x: number, y: number) {
    p.flash = 0.22;
    p.hitAngle = Math.atan2(y - p.y, x - p.x);
    if (!this.fxHigh()) {
      // Baixo: impacto simples do visual antigo
      this.burst(x, y, "#ef4444", 8, 190);
    }
    // impacto espirrando pra fora do corpo + poeira da roupa
    this.spray(x, y, p.hitAngle, 0.9, "#ef4444", 8, 280, "spark");
    this.spray(x, y, p.hitAngle, 1.1, "#fca5a5", 4, 170, "debris");
    this.spray(x, y, p.hitAngle, 1.2, "#d6c7a8", 4, 80, "dust");
    this.burst(x, y, "#ffffff", 3, 150, "spark");
    this.floaters.push({
      x: p.x, y: p.y + this.up() * 38, t: 0, dur: 0.9,
      text: `-${amount}`, color: "#f87171", big: true,
    });
    sGrunt(amount);
  }

  private damage(p: Player, amount: number, from: number, x?: number, y?: number) {
    if (p.dead || this.phase !== "play") return;
    // sem guarda total de escudo aqui: quem decide é a colisão —
    // tiro do adversário morre na parede curva, que fica sempre
    // virada pra ele (stepBullets); explosão atrás do arco ainda
    // pega o soldado mesmo de escudo ligado
    // online: só o meu celular tira a minha vida (o do rival, o dele)
    if (this.opts.mode === "online" && p !== this.me) return;
    // bot que tomou dano troca o lado do desvio, não fica
    // previsível (a posição de quem atirou ele já conhece: a
    // navegação enxerga a arena inteira de cima)
    if (this.isRobot(p)) {
      const attacker = this.players[from];
      if (attacker && attacker.team !== p.team && !attacker.dead) {
        if (this.opts.difficulty !== "facil") p.ai.strafe *= -1;
      }
    }
    p.hp -= amount;
    this.shake = Math.max(this.shake, 4);
    this.hitFx(p, amount, x ?? p.x, y ?? p.y);
    if (p.hp <= 0) {
      p.hp = 0;
      p.dead = true;
      this.shake = 12;
      sDie();
      this.burst(p.x, p.y, p.color, 42, 320);
      this.burst(p.x, p.y, "#ffffff", 18, 220);
      if (this.opts.mode === "online") {
        if (p === this.me) this.emit({ type: "death", data: {} });
      } else if (this.opts.mode === "duo") {
        // Duo: caiu um, o parceiro continua; a rodada só acaba
        // quando um duo inteiro cai, e o ponto vai pro time
        if (!this.teamAlive(p.team)) {
          if (p.team === 1) this.me.score++;
          else this.opp.score++;
          this.phase = "roundEnd";
          this.roundEndT = 1.7;
        } else {
          this.floaters.push({
            x: p.x, y: p.y + this.up() * 52, t: 0, dur: 1.2,
            text: p.team === 0 ? "💀 TEU DUO CAIU!" : "💀 RIVAL CAIU!",
            color: p.team === 0 ? "#f87171" : "#4ade80",
          });
        }
      } else {
        const scorer = this.players[from === p.slot ? 1 - p.slot : from];
        if (scorer) scorer.score++;
        this.phase = "roundEnd";
        this.roundEndT = 1.7;
      }
    }
  }

  // ---------- robô (treino sozinho) ----------
  // Navegação A* na grade do mapa (pedido do dono, 2026-12-27):
  // pra NAVEGAÇÃO o bot tem a mesma visão de cima da arena
  // inteira que o jogador — ele sabe a posição ATUAL do
  // adversário o tempo todo, sem limite de distância de visão
  // nem última posição conhecida/varredura. Sem linha de tiro
  // ele calcula a menor rota contornando tijolos/caixas/
  // barreiras até o adversário e segue a rota, recalculando a
  // cada ~0,4s (e antes se o destino andar muito). O combate
  // continua justo: atirar exige linha de tiro livre, com
  // reação/erro/cadência do nível; sem linha de tiro a mira e
  // o laser acompanham a direção do próximo ponto da rota,
  // nunca travados mirando reto numa parede ou pra borda
  // oposta (o print do dono: bot embaixo da fileira de tijolos
  // do meio com o laser reto pra esquerda e ele em cima à
  // direita). Vale pro Contra Bot, pra queda da Ranqueada
  // contra Bot e pros três bots do Duo, tudo 100% local.
  //
  // Grade de células de 12px (60×107): célula bloqueada se o
  // centro dela fica a menos do raio do corpo de uma cobertura
  // (ou fora da arena) — a rota só passa onde o bot realmente
  // cabe, inclusive na fresta exata da largura do corpo na
  // lateral de um cover. Célula perto de parede paga custo
  // extra no A*, então entre duas aberturas ele prefere a mais
  // larga/central e não raspa quina à toa; a fresta exata só
  // entra quando é o único caminho. A grade fica em cache e
  // só refaz quando a arena muda ou uma parede cai: cada
  // recálculo é um A* leve sobre 6,4 mil células, sem travar
  // celular fraco (os bots do Duo recalculam escalonados).
  private navGrid(p: Player, pad = p.r) {
    const cell = 12;
    const cols = Math.ceil(AW / cell);
    const rows = Math.ceil(AH / cell);
    const dead = this.obstacles.filter((o) => o.dead).map((o) => o.id).join(",");
    const key = `${this.arena}|${pad}|${dead}`;
    const cached = this.navCache.get(key);
    if (cached) return { blocked: cached.blocked, costAdd: cached.costAdd, cols, rows, cell };
    const blocked = new Uint8Array(cols * rows);
    const near = new Uint8Array(cols * rows);
    // borda da arena: centro fora do alcance do corpo é parede
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cell + cell / 2;
        const y = r * cell + cell / 2;
        if (x < p.r || x > AW - p.r || y < p.r || y > AH - p.r) blocked[r * cols + c] = 1;
      }
    }
    // marca um retângulo expandido de `pad` na grade: pad = raio
    // bloqueia (o corpo não cabe), pads maiores só encarecem
    const mark = (pad: number, tier: number) => {
      for (const o of this.obstacles) {
        if (o.dead) continue;
        const c0 = Math.max(0, Math.floor((o.x - pad) / cell));
        const c1 = Math.min(cols - 1, Math.floor((o.x + o.w + pad) / cell));
        const r0 = Math.max(0, Math.floor((o.y - pad) / cell));
        const r1 = Math.min(rows - 1, Math.floor((o.y + o.h + pad) / cell));
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            const x = c * cell + cell / 2;
            const y = r * cell + cell / 2;
            if (x > o.x - pad && x < o.x + o.w + pad && y > o.y - pad && y < o.y + o.h + pad) {
              const i = r * cols + c;
              if (tier === 0) blocked[i] = 1;
              else if (!blocked[i] && (near[i] ?? 0) < tier) near[i] = tier;
            }
          }
        }
      }
    };
    mark(pad + 12, 1);
    mark(pad + 6, 2);
    mark(pad, 0);
    // custo extra por proximidade de parede, pré-computado
    const costAdd = new Float32Array(cols * rows);
    for (let i = 0; i < near.length; i++) {
      costAdd[i] = near[i] === 2 ? 1.4 : near[i] === 1 ? 0.5 : 0;
    }
    if (this.navCache.size > 4) this.navCache.clear();
    this.navCache.set(key, { blocked, costAdd });
    return { blocked, costAdd, cols, rows, cell };
  }

  // célula livre mais perto de um ponto (o bot ou o adversário
  // encostados numa cobertura caem em célula bloqueada): busca
  // em anéis a partir da célula do ponto, sem varrer a grade
  private navNearestFree(
    blocked: Uint8Array, cols: number, rows: number, cell: number, x: number, y: number,
  ): number {
    const cc = clamp(Math.floor(x / cell), 0, cols - 1);
    const cr = clamp(Math.floor(y / cell), 0, rows - 1);
    for (let ring = 0; ring < Math.max(cols, rows); ring++) {
      let best = -1;
      let bestD = Infinity;
      for (let r = cr - ring; r <= cr + ring; r++) {
        for (let c = cc - ring; c <= cc + ring; c++) {
          if (Math.max(Math.abs(c - cc), Math.abs(r - cr)) !== ring) continue;
          if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
          const i = r * cols + c;
          if (blocked[i]) continue;
          const d = dist(x, y, c * cell + cell / 2, r * cell + cell / 2);
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  // o trecho reto cabe pro corpo inteiro? (segmento contra as
  // coberturas expandidas de `grow`: grow >= raio garante que
  // andando reto ele não raspa nem enrosca na quina)
  private navSegClear(x1: number, y1: number, x2: number, y2: number, grow: number): boolean {
    for (const o of this.obstacles) {
      if (o.dead) continue;
      if (
        segHitsRect(x1, y1, x2, y2, {
          x: o.x - grow, y: o.y - grow, w: o.w + grow * 2, h: o.h + grow * 2,
        })
      ) {
        return false;
      }
    }
    return true;
  }

  // A* do bot até o destino (posição atual do adversário,
  // ponto de cobertura ou abertura intermediária): guarda a
  // rota inteira em ai.path pra ele seguir ponto a ponto.
  // Custos: perto de parede encarece (prefere abertura larga),
  // célula da rota anterior barateia um pouco (não fica
  // pingando de um lado pro outro da parede central quando o
  // jogador se mexe) e o disco do anti-travamento encarece
  // muito (força outra abertura, mas sem fechar a única
  // passagem que existe). Sem rota até o destino (adversário
  // num cantinho fechado), a rota vai até a célula alcançável
  // mais perto dele — nunca empurra a parede andando reto.
  private robotPlanPath(p: Player, goalX: number, goalY: number) {
    const ai = p.ai;
    ai.pathGoalX = goalX;
    ai.pathGoalY = goalY;
    ai.repathT = 0.4;
    ai.pathI = 0;
    // campo aberto: reto até o destino, sem grade
    if (this.navSegClear(p.x, p.y, goalX, goalY, p.r + 1)) {
      ai.path = [{ x: goalX, y: goalY }];
      ai.pathCells = [];
      ai.tx = goalX;
      ai.ty = goalY;
      return;
    }
    // uma tentativa de A* com a folga dada; devolve as células
    // da rota (ou até a célula alcançável mais perto do
    // destino, se ele tiver fechado)
    const attempt = (pad: number) => {
      const { blocked, costAdd, cols, rows, cell } = this.navGrid(p, pad);
      const start = this.navNearestFree(blocked, cols, rows, cell, p.x, p.y);
      const goal = this.navNearestFree(blocked, cols, rows, cell, goalX, goalY);
      if (start < 0 || goal < 0) return null;
      const gc = goal % cols;
      const gr = Math.floor(goal / cols);
      const heur = (i: number) => {
        const dc = Math.abs((i % cols) - gc);
        const dr = Math.abs(Math.floor(i / cols) - gr);
        return Math.max(dc, dr) + 0.4142 * Math.min(dc, dr);
      };
      const size = cols * rows;
      if (!this.navG || this.navG.length !== size) {
        this.navG = new Float32Array(size);
        this.navCame = new Int32Array(size);
        this.navClosed = new Uint8Array(size);
        this.navOldStamp = new Uint32Array(size);
      }
      const gScore = this.navG.fill(Infinity);
      const came = (this.navCame as Int32Array).fill(-1);
      const closed = (this.navClosed as Uint8Array).fill(0);
      const oldStamp = this.navOldStamp as Uint32Array;
      const stamp = ++this.navStamp;
      for (const c of ai.pathCells) if (c >= 0 && c < size) oldStamp[c] = stamp;
      // heap binário simples de (f, célula) em arrays tipados
      const heapF = this.navHeapF;
      const heapI = this.navHeapI;
      let heapN = 0;
      const push = (f: number, i: number) => {
        let n = heapN++;
        heapF[n] = f;
        heapI[n] = i;
        while (n > 0) {
          const parent = (n - 1) >> 1;
          if ((heapF[parent] ?? 0) <= (heapF[n] ?? 0)) break;
          const tf = heapF[parent] ?? 0;
          heapF[parent] = heapF[n] ?? 0;
          heapF[n] = tf;
          const ti = heapI[parent] ?? 0;
          heapI[parent] = heapI[n] ?? 0;
          heapI[n] = ti;
          n = parent;
        }
      };
      const pop = (): number => {
        const top = heapI[0] ?? -1;
        heapN--;
        if (heapN > 0) {
          heapF[0] = heapF[heapN] ?? 0;
          heapI[0] = heapI[heapN] ?? 0;
          let n = 0;
          for (;;) {
            const l = n * 2 + 1;
            const r = l + 1;
            let m = n;
            if (l < heapN && (heapF[l] ?? 0) < (heapF[m] ?? 0)) m = l;
            if (r < heapN && (heapF[r] ?? 0) < (heapF[m] ?? 0)) m = r;
            if (m === n) break;
            const tf = heapF[m] ?? 0;
            heapF[m] = heapF[n] ?? 0;
            heapF[n] = tf;
            const ti = heapI[m] ?? 0;
            heapI[m] = heapI[n] ?? 0;
            heapI[n] = ti;
            n = m;
          }
        }
        return top;
      };
      gScore[start] = 0;
      push(heur(start), start);
      let best = start;
      let bestH = heur(start);
      while (heapN > 0) {
        const cur = pop();
        if (cur < 0 || closed[cur]) continue;
        closed[cur] = 1;
        const h = heur(cur);
        if (h < bestH) {
          bestH = h;
          best = cur;
        }
        if (cur === goal) break;
        const cc = cur % cols;
        const cr = Math.floor(cur / cols);
        for (let k = 0; k < 8; k++) {
          const dc = NAV_DIRS[k * 2] ?? 0;
          const dr = NAV_DIRS[k * 2 + 1] ?? 0;
          const nc = cc + dc;
          const nr = cr + dr;
          if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
          const ni = nr * cols + nc;
          if (blocked[ni] || closed[ni]) continue;
          // diagonal não corta o canto da cobertura
          if (dc !== 0 && dr !== 0 && (blocked[cr * cols + nc] || blocked[nr * cols + cc])) continue;
          let cost = (dc !== 0 && dr !== 0 ? 1.4142 : 1) + (costAdd[ni] ?? 0);
          if (ai.avoidT > 0) {
            const ax = nc * cell + cell / 2 - ai.avoidX;
            const ay = nr * cell + cell / 2 - ai.avoidY;
            const ad = Math.sqrt(ax * ax + ay * ay);
            if (ad < ai.avoidR) cost += 4 + 14 * (1 - ad / ai.avoidR);
          }
          if (oldStamp[ni] === stamp) cost *= 0.8;
          const g = (gScore[cur] ?? Infinity) + cost;
          if (g < (gScore[ni] ?? Infinity)) {
            gScore[ni] = g;
            came[ni] = cur;
            const hdc = Math.abs(nc - gc);
            const hdr = Math.abs(nr - gr);
            push(g + Math.max(hdc, hdr) + 0.4142 * Math.min(hdc, hdr), ni);
          }
        }
      }
      const reached = came[goal] !== -1 || goal === start;
      const end = reached ? goal : best;
      const cells: number[] = [];
      for (let cur = end; cur !== -1; cur = came[cur] ?? -1) {
        cells.push(cur);
        if (cur === start) break;
      }
      cells.reverse();
      return { cells, reached, bestH, cols, cell };
    };
    let plan = attempt(p.r);
    if (!plan || (!plan.reached && plan.bestH > 2)) {
      // não alcançou com a folga do corpo inteiro: pode ser um
      // bolso cuja única saída é uma fresta que o corpo passa
      // (ex.: Pós-Apocalipse, entre a ruína da base e os
      // escombros do meio sobram ~43px), mas nenhum centro de
      // célula de 12px cai na faixa livre. Tenta com folga um
      // pouco menor só pra enxergar essa saída — andando, a
      // colisão desliza o corpo pela fresta de verdade. Se
      // nem assim alcançar, fica a rota que chegou mais perto.
      const squeeze = attempt(p.r - 4);
      if (squeeze && (squeeze.reached || !plan || squeeze.bestH < plan.bestH)) {
        plan = squeeze;
      }
    }
    if (!plan) {
      ai.path = [{ x: goalX, y: goalY }];
      ai.pathCells = [];
      ai.tx = goalX;
      ai.ty = goalY;
      return;
    }
    const { cells, reached, cols, cell } = plan;
    const path = cells.map((i) => ({
      x: (i % cols) * cell + cell / 2,
      y: Math.floor(i / cols) * cell + cell / 2,
    }));
    const lastPt = path[path.length - 1];
    if (
      reached &&
      lastPt &&
      (dist(lastPt.x, lastPt.y, goalX, goalY) < 44 ||
        this.navSegClear(lastPt.x, lastPt.y, goalX, goalY, p.r - 2))
    ) {
      path.push({ x: goalX, y: goalY });
    }
    ai.path = path;
    ai.pathCells = cells;
    const first = path[0] ?? { x: goalX, y: goalY };
    ai.tx = first.x;
    ai.ty = first.y;
  }

  // segue a rota guardada até o destino: recalcula a cada
  // ~0,4s, antes se o destino andar >72px, e mira no ponto
  // mais longe da rota que ele alcança andando reto sem raspar
  // cobertura (contorna suave, sem andar de célula em célula).
  // Devolve a direção do movimento e se já chegou.
  private robotNavFollow(
    p: Player, goalX: number, goalY: number,
  ): { mx: number; my: number; arrived: boolean } {
    const ai = p.ai;
    const goalMoved = dist(goalX, goalY, ai.pathGoalX, ai.pathGoalY);
    if (
      ai.path.length === 0 ||
      ai.repathT <= 0 ||
      (goalMoved > 72 && ai.repathT <= 0.22)
    ) {
      this.robotPlanPath(p, goalX, goalY);
    }
    if (dist(p.x, p.y, goalX, goalY) < 40) {
      ai.tx = goalX;
      ai.ty = goalY;
      return { mx: 0, my: 0, arrived: true };
    }
    while (
      ai.pathI < ai.path.length - 1 &&
      dist(p.x, p.y, ai.path[ai.pathI]?.x ?? goalX, ai.path[ai.pathI]?.y ?? goalY) < 26
    ) {
      ai.pathI++;
    }
    let target = ai.path[ai.pathI] ?? { x: goalX, y: goalY };
    for (let j = ai.pathI; j < ai.path.length; j++) {
      const pt = ai.path[j];
      if (!pt || dist(p.x, p.y, pt.x, pt.y) > 160) break;
      if (!this.navSegClear(p.x, p.y, pt.x, pt.y, p.r + 1)) break;
      target = pt;
      ai.pathI = j;
    }
    ai.tx = target.x;
    ai.ty = target.y;
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    const lastPt = ai.path[ai.path.length - 1];
    // chegou de verdade: em cima do último ponto da rota e
    // perto do destino (o último ponto da grade pode ficar a
    // uns 40px do adversário atrás da quina — parar ali sem
    // linha de tiro era o bot travado atrás da parede; nesse
    // caso quem resolve é a espiada, com arrived=true só
    // quando ele já tá em cima desse ponto)
    const atEnd =
      ai.pathI >= ai.path.length - 1 &&
      lastPt !== undefined &&
      dist(p.x, p.y, lastPt.x, lastPt.y) < 10;
    if (d < 8 || atEnd) return { mx: 0, my: 0, arrived: true };
    return { mx: dx / d, my: dy / d, arrived: false };
  }

  // ponto de espiada: chegou do lado do adversário mas a linha
  // de tiro ainda tá tampada pela quina da cobertura — escolhe
  // um ponto livre perto dele de onde a linha abre, em vez de
  // ficar parado atrás da parede
  private robotPeekPoint(p: Player, e: Player): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null;
    let bestScore = Infinity;
    for (const radius of [80, 120, 170]) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const x = clamp(e.x + Math.cos(a) * radius, p.r + 2, AW - p.r - 2);
        const y = clamp(e.y + Math.sin(a) * radius, p.r + 2, AH - p.r - 2);
        if (!this.navSegClear(x, y, x, y, p.r)) continue;
        if (!this.losClear(x, y, e.x, e.y)) continue;
        if (dist(p.x, p.y, x, y) < 42) continue;
        const score = dist(p.x, p.y, x, y) + Math.abs(radius - 110) * 0.3;
        if (score < bestScore) {
          bestScore = score;
          best = { x, y };
        }
      }
    }
    return best;
  }

  // anti-travamento: andando pela rota mas quase sem sair do
  // lugar por ~0,7s (enroscou numa quina/parede) → limpa a
  // rota, afasta ele da parede pra um lado aberto por um
  // instante e força um caminho novo com custo alto onde ele
  // travou, passando por outra abertura (central ou lateral).
  // Travou de novo logo em seguida: o destino intermediário
  // vira a abertura (esquerda/meio/direita) do lado do
  // adversário, e de lá ele retoma a rota até ele.
  private robotUnstuck(p: Player, e: Player) {
    const ai = p.ai;
    ai.stuckCount++;
    ai.avoidX = ai.tx;
    ai.avoidY = ai.ty;
    ai.avoidR = Math.min(150, 75 + ai.stuckCount * 30);
    ai.avoidT = 3;
    ai.path = [];
    ai.pathCells = [];
    ai.pathI = 0;
    ai.repathT = 0;
    // direção de fuga: a mais aberta, levemente a favor do
    // destino e contra a direção em que ele tava empurrando
    const toGoal = Math.atan2(e.y - p.y, e.x - p.x);
    const pushing = Math.atan2(ai.ty - p.y, ai.tx - p.x);
    let bestDir = toGoal;
    let bestScore = -Infinity;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const sx = clamp(p.x + Math.cos(a) * 64, p.r, AW - p.r);
      const sy = clamp(p.y + Math.sin(a) * 64, p.r, AH - p.r);
      let clearance = 80;
      for (const o of this.obstacles) {
        if (o.dead) continue;
        const nx = clamp(sx, o.x, o.x + o.w);
        const ny = clamp(sy, o.y, o.y + o.h);
        clearance = Math.min(clearance, dist(sx, sy, nx, ny));
      }
      const score =
        clearance +
        Math.cos(angleDiff(a, toGoal)) * 18 -
        Math.cos(angleDiff(a, pushing)) * 12;
      if (score > bestScore) {
        bestScore = score;
        bestDir = a;
      }
    }
    ai.escapeX = Math.cos(bestDir);
    ai.escapeY = Math.sin(bestDir);
    ai.escapeT = 0.35;
    ai.stuckX = p.x;
    ai.stuckY = p.y;
    ai.stuckWinT = 0;
    if (ai.stuckCount >= 2 && ai.flankCoolT <= 0 && ai.mode !== "cover") {
      const lanes = [120, AW / 2, AW - 120].filter((lane) => Math.abs(lane - p.x) > 60);
      const lane = lanes.reduce(
        (bestLane, l) =>
          Math.abs(l - e.x) + Math.abs(l - p.x) <
          Math.abs(bestLane - e.x) + Math.abs(bestLane - p.x)
            ? l
            : bestLane,
        lanes[0] ?? AW / 2,
      );
      ai.flankX = lane;
      ai.flankY = clamp(p.y, p.r + 10, AH - p.r - 10);
      ai.flankT = 3.5;
      ai.flankCoolT = 6;
      ai.stuckCount = 0;
    }
  }

  private robotCoverPoint(p: Player, threatX: number, threatY: number) {
    let best: { x: number; y: number } | null = null;
    let bestScore = Infinity;
    for (const o of this.obstacles) {
      if (o.dead) continue;
      const cx = o.x + o.w / 2;
      const cy = o.y + o.h / 2;
      const dx = cx - threatX;
      const dy = cy - threatY;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const px = clamp(cx + (dx / d) * (Math.max(o.w, o.h) / 2 + 48), p.r + 4, AW - p.r - 4);
      const py = clamp(cy + (dy / d) * (Math.max(o.w, o.h) / 2 + 48), p.r + 4, AH - p.r - 4);
      // recuo de verdade: cobertura que deixa ele MAIS perto da
      // ameaça do que ele já tá paga caro — ele quebra a linha
      // de tiro andando pra trás, não avançando pra cima do tiro
      const closerToThreat = Math.max(
        0,
        dist(p.x, p.y, threatX, threatY) - dist(px, py, threatX, threatY),
      );
      const score =
        dist(p.x, p.y, px, py) +
        closerToThreat * 0.9 +
        (this.losClear(threatX, threatY, px, py) ? 600 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = { x: px, y: py };
      }
    }
    return best;
  }

  private robotInput(p: Player, dt: number) {
    const difficulty = this.opts.difficulty ?? "normal";
    const ai = p.ai;
    const e = this.nearestFoe(p);
    // força do robô (patentes baixas < 1): além dos números do
    // scaledDiff, ela também diminui a esperteza dele — fugir pra
    // cobertura e se curar com kit
    const skill = Math.min(1, Math.max(0.3, this.opts.robotSkill ?? 1));
    const D = scaledDiff(difficulty, skill);
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const los = !e.dead && this.losClear(p.x, p.y, e.x, e.y);
    // pra NAVEGAÇÃO ele enxerga a arena inteira de cima igual
    // ao jogador: sabe a posição ATUAL do adversário o tempo
    // todo e a rota A* mira sempre nela. "sees" é outra coisa:
    // linha de tiro livre, que é o que libera atirar/mirar
    // grudado (com o tempoReacao do nível contando desde que a
    // linha abriu) — nada de tiro através da parede. Sem linha
    // o relógio de reação decai em vez de zerar: piscada de
    // quina enquanto ele recua/desvia não apaga a reação toda
    // (senão o fácil nunca atirava), mas escondido de verdade
    // ele volta a precisar reagir do zero
    const sees = los;
    ai.seenX = e.x;
    ai.seenY = e.y;
    ai.losT = sees ? ai.losT + dt : Math.max(0, ai.losT - dt * 1.5);
    ai.repathT -= dt;
    ai.avoidT -= dt;
    ai.escapeT -= dt;
    ai.flankCoolT -= dt;
    if (sees) {
      ai.stuckCount = 0;
      ai.escapeT = 0;
      ai.flankT = 0;
    }
    ai.strafeT -= dt;
    ai.shieldThink -= dt;
    ai.coverT -= dt;
    ai.coverRollT -= dt;
    if (ai.strafeT <= 0) {
      ai.strafe *= -1;
      ai.strafeT = D.strafe * (0.7 + Math.random() * 0.7);
      // chanceStrafe do perfil, sorteada por decisão: o fácil
      // quase nunca desvia de lado, o difícil desvia mais que o normal
      ai.strafeOn = Math.random() < D.strafeChance;
    }
    // erro de mira: sorteia dentro da margem erroMiraGraus do nível
    // (distribuição triangular: a maioria dos tiros erra pouco,
    // o erro máximo é a margem) e muda durante a rajada, então a
    // rajada espalha em volta do alvo em vez de ir toda pro
    // mesmo ponto errado
    ai.errT -= dt;
    if (ai.errT <= 0) {
      ai.errGoal = (Math.random() + Math.random() - 1) * D.err;
      ai.errT = 0.16 + Math.random() * 0.14;
    }
    ai.err += (ai.errGoal - ai.err) * Math.min(1, dt * 10);
    // Regra 1 (dica do dono, 2026-12-27): quebrou o escudo ou a
    // vida tá baixa → recua pra cobertura, igual jogador de
    // verdade, em vez de ficar trocando tiro exposto no mesmo
    // corredor. Vale pra quem tem recuaSemEscudo/
    // buscaCoberturaParaCurar no perfil (normal e difícil; o
    // fácil continua ingênuo, cura exposto e não
    // recua). A chanceUsarCobertura ganha um empurrão no
    // emergência (o difícil, com chance maior no perfil, recua
    // quase sempre — mas não é mais garantido como antes da
    // v190) e, se o sorteio falhar, ele repensa rapidinho
    // (0,9s) em vez de esquecer por 2,5s com o escudo
    // quebrado. Vida baixa recua mesmo
    // sem kit sobrando: quebrar a linha de tiro e esperar o
    // escudo voltar já vale a corrida. Vale também sem linha
    // de tiro: o escudo quebrou na troca e o adversário sumiu
    // atrás da cobertura, ele recua do mesmo jeito.
    const tryCover = (holdT: number, emergency = false) => {
      const cp = this.robotCoverPoint(p, ai.seenX, ai.seenY);
      if (!cp) return false;
      ai.mode = "cover";
      ai.coverT = holdT;
      ai.coverX = cp.x;
      ai.coverY = cp.y;
      ai.coverAge = 0;
      ai.coverEmergency = emergency;
      ai.tx = cp.x;
      ai.ty = cp.y;
      ai.path = [];
      ai.repathT = 0;
      ai.flankT = 0;
      ai.firingPhase = false;
      return true;
    };
    const shieldDown = !p.shieldOn && p.shieldHp < SHIELD_MIN_HP;
    const emergency =
      (D.retreatNoShield && shieldDown) || (D.coverHeal && p.hp <= D.healHp);
    if (ai.mode !== "cover" && emergency && ai.coverRollT <= 0) {
      const chance = Math.min(1, D.cover + 0.35) * (0.7 + 0.3 * skill);
      if (Math.random() < chance) {
        tryCover(1.8 + Math.random() * 0.9, true);
      } else {
        ai.coverRollT = 0.9;
      }
    }
    if (ai.mode === "cover") {
      ai.coverAge += dt;
      // ainda sem escudo (recarregando) ou ainda precisando
      // curar com kit na mão: fica atrás da cobertura mais um
      // pouco em vez de sair no relógio — mas com teto, e se o
      // adversário colar nele ele sai pra lutar, não fica
      // encurralado esperando
      const stillEmergency =
        (D.retreatNoShield && shieldDown) ||
        (D.coverHeal && p.hp <= D.healHp && p.kits > 0);
      if (
        ai.coverEmergency &&
        stillEmergency &&
        ai.coverAge < 4.5 &&
        !(sees && d < 240)
      ) {
        ai.coverT = Math.max(ai.coverT, 0.6);
      }
      // escudo voltou / curou: volta pra troca sem esperar o
      // tempo todo da cobertura acabar
      if (ai.coverEmergency && !stillEmergency && ai.coverAge > 1.0) {
        ai.coverT = Math.min(ai.coverT, 0);
      }
    }
    if (ai.mode === "cover" && ai.coverT <= 0) {
      ai.mode = "hunt";
      ai.coverEmergency = false;
      ai.coverRollT = 1.2;
      ai.path = [];
      ai.repathT = 0;
      // sai da cobertura pelo outro lado: inverte o desvio pra
      // não espiar sempre do mesmo canto (o fácil não lembra)
      if (difficulty !== "facil") ai.strafe *= -1;
    }
    // destino intermediário do anti-travamento (abertura
    // central/lateral): vale por poucos segundos e cancela se
    // a linha de tiro abrir ou ele entrar em cobertura
    if (ai.flankT > 0) {
      ai.flankT -= dt;
      if (sees || ai.mode === "cover") ai.flankT = 0;
    }
    let mx = 0;
    let my = 0;
    let face: number | undefined;
    // seguindo rota sem linha de tiro: é aqui que o
    // anti-travamento vigia (combate e cobertura parada não)
    let navigating = false;
    // parado sem linha de tiro (chegou atrás da cobertura):
    // varre a mira pro lado do adversário, sem laser travado
    // reto numa parede
    const sweepFace = Math.atan2(dy, dx) + Math.sin(this.time * 1.9 + p.slot * 1.7) * 0.6;
    if (ai.escapeT > 0 && !sees) {
      // fuga do anti-travamento: afasta da parede pro lado
      // aberto por um instante, mira acompanhando a fuga
      mx = ai.escapeX;
      my = ai.escapeY;
      face = Math.atan2(my, mx);
    } else if (ai.mode === "cover") {
      // recua pela rota A* que contorna as coberturas, não
      // andando reto e empurrando a parede do Saloon/Banco até
      // o tempo acabar; já quebrou a linha de tiro e tá perto
      // do ponto, para ali mesmo varrendo a mira pro lado do
      // adversário. Sem linha de tiro a mira acompanha a rota;
      // com linha, encara o adversário
      const goalD = dist(p.x, p.y, ai.coverX, ai.coverY);
      const arrived = goalD <= 26 || (!los && goalD < 95);
      if (!arrived) {
        const nav = this.robotNavFollow(p, ai.coverX, ai.coverY);
        mx = nav.mx;
        my = nav.my;
        navigating = !nav.arrived;
        if (mx !== 0 || my !== 0) face = Math.atan2(my, mx);
      }
      if (sees) face = Math.atan2(dy, dx);
      else if (mx === 0 && my === 0) face = sweepFace;
    } else if (sees) {
      // combate: mantém a distância boa da arma dele e desvia de
      // lado quando o sorteio chanceStrafe deixou (strafeOn) —
      // o fácil quase nunca, o difícil mais que o normal. Com
      // recuaSemEscudo e o escudo quebrado/recarregando, ele
      // recua pra longe do adversário até o escudo voltar em vez
      // de ficar trocando tiro exposto (o fácil fica)
      const pref = WEAPONS[p.weapon].botPref;
      let radial = clamp((d - pref) / 230, -1, 1);
      if (D.retreatNoShield && shieldDown && d < pref + 280) radial = -1;
      const ux = dx / d;
      const uy = dy / d;
      const amp = ai.strafeOn ? D.strafeAmp : 0;
      mx = ux * radial - uy * ai.strafe * amp;
      my = uy * radial + ux * ai.strafe * amp;
      face = Math.atan2(dy, dx);
    } else {
      // sem linha de tiro: rota A* até a posição ATUAL do
      // adversário (visão de cima igual à do jogador),
      // recalculando conforme ele se move e contornando
      // tijolos/caixas/barreiras até chegar nele — atrás da
      // parede central ele contorna pela abertura, não fica
      // parado mirando pra borda oposta. A mira/laser acompanha
      // a direção do próximo ponto da rota. Destino
      // intermediário do anti-travamento (abertura) tem
      // prioridade por poucos segundos.
      const flanking = ai.flankT > 0;
      const goal = flanking ? { x: ai.flankX, y: ai.flankY } : { x: e.x, y: e.y };
      if (flanking && dist(p.x, p.y, goal.x, goal.y) < 34) {
        ai.flankT = 0;
        ai.path = [];
        ai.repathT = 0;
      }
      const nav = this.robotNavFollow(p, goal.x, goal.y);
      if (nav.arrived && !flanking) {
        // chegou do lado dele mas a quina ainda tampa a linha
        // de tiro: destino intermediário vira um ponto de
        // espiada de onde a linha abre, e ele anda até lá
        const peek = this.robotPeekPoint(p, e);
        if (peek) {
          ai.flankX = peek.x;
          ai.flankY = peek.y;
          ai.flankT = 2.5;
          ai.path = [];
          ai.repathT = 0;
        }
      }
      mx = nav.mx;
      my = nav.my;
      navigating = !nav.arrived;
      face = mx !== 0 || my !== 0 ? Math.atan2(my, mx) : sweepFace;
    }
    // granada vindo na cabeça dele: ele percebe depois de um
    // tempo ligado ao tempoReacao (o fácil percebe tarde e
    // muitas vezes não sai a tempo, o difícil sai na hora) e
    // corre pra fora do raio da explosão; sem tempo de sair, o
    // normal/difícil levanta o escudo, que segura a explosão
    let dodging = false;
    for (const g of this.grenades) {
      const owner = this.players[g.owner];
      if (!owner || owner.team === p.team) continue;
      const gd = dist(p.x, p.y, g.tx, g.ty);
      if (gd > GRENADE_BLAST_R + 55) continue;
      const noticed = g.t > D.react * 0.55;
      const left = g.dur - g.t;
      if (!noticed || left <= 0.03) continue;
      if (left < 0.28 && gd < GRENADE_BLAST_R * 0.7 && difficulty !== "facil" && !p.shieldOn) {
        this.activateShield(p);
        if (p.shieldOn) {
          ai.shieldHold = Math.max(ai.shieldHold, 0.9);
          ai.shieldThink = Math.max(ai.shieldThink, 2.5);
        }
      }
      const ax = (p.x - g.tx) / (gd || 1);
      const ay = (p.y - g.ty) / (gd || 1);
      mx = ax - ay * ai.strafe * 0.35;
      my = ay + ax * ai.strafe * 0.35;
      dodging = true;
      break;
    }
    // anti-travamento: seguindo a rota mas quase sem sair do
    // lugar por ~0,7s (enroscou em quina/parede) → limpa a
    // rota, foge da parede e força caminho por outra abertura
    // (robotUnstuck). Desviando de granada ou em combate, a
    // janela recomeça da posição atual.
    if (navigating && !dodging && (mx !== 0 || my !== 0)) {
      ai.stuckWinT += dt;
      if (ai.stuckWinT >= 0.7) {
        const moved = dist(p.x, p.y, ai.stuckX, ai.stuckY);
        if (moved < 26 && dist(p.x, p.y, ai.tx, ai.ty) > 24) {
          this.robotUnstuck(p, e);
        } else if (moved > 90) {
          ai.stuckCount = 0;
        }
        ai.stuckX = p.x;
        ai.stuckY = p.y;
        ai.stuckWinT = 0;
      }
    } else {
      ai.stuckX = p.x;
      ai.stuckY = p.y;
      ai.stuckWinT = 0;
    }
    const mag = Math.sqrt(mx * mx + my * my);
    if (mag > 1) {
      mx /= mag;
      my /= mag;
    }
    const range = WEAPONS[p.weapon].botRange;
    let firing = false;
    if (sees && d < range && ai.losT > D.react && ai.mode !== "cover" && !dodging) {
      ai.phaseT -= dt;
      if (ai.phaseT <= 0) {
        ai.firingPhase = !ai.firingPhase;
        if (ai.firingPhase) {
          ai.phaseT = D.burst * (0.85 + Math.random() * 0.3);
          ai.err = ai.errGoal = (Math.random() + Math.random() - 1) * D.err;
          ai.errT = 0.16 + Math.random() * 0.14;
        } else {
          // cadenciaTiro do nível entre uma rajada e outra
          // (com uma variaçãozinha pra não ficar robótico, a
          // média continua sendo a pausa da tabela)
          ai.phaseT = D.pause * (0.85 + Math.random() * 0.3);
          // na pausa, se tá apanhando ou sob pressão, ele pode
          // decidir se proteger atrás de cobertura em vez de
          // ficar exposto esperando (chanceUsarCobertura)
          const underFire = (e.firing || e.keyFire) && e.locked;
          if ((p.hp < 70 || underFire) && ai.coverRollT <= 0 && Math.random() < D.cover * skill) {
            tryCover(ai.phaseT + 0.5 + Math.random() * 0.6);
          } else if (ai.coverRollT <= 0) {
            ai.coverRollT = 1.5;
          }
        }
      }
      firing = ai.firingPhase;
    } else if (!sees) {
      ai.firingPhase = false;
      ai.phaseT = 0;
    }
    // robô também usa o escudo: liga quando tá tomando pressão ou
    // com a vida baixa, igual um jogador faria — mas só depois de
    // reagir (tempoReacao), então o fácil demora pra se proteger.
    // Ele segura o tiro um tempo protegido (se reposiciona/cura)
    // e depois volta a atirar — o primeiro tiro desliga o escudo
    // dele, igual o do jogador. Se os tiros quebrarem o escudo
    // antes, ele volta a atirar e só religa depois que recarregar
    // (activateShield barra).
    if (ai.shieldHold > 0) ai.shieldHold -= dt;
    if (sees && ai.losT > D.react * 0.6 && ai.shieldThink <= 0) {
      ai.shieldThink = 0.25;
      const danger = (e.firing || e.keyFire) && e.locked;
      if (!p.shieldOn && d < 720 && (danger || p.hp < 35) && Math.random() < D.shield) {
        this.activateShield(p);
        if (p.shieldOn) {
          ai.shieldHold = difficulty === "facil" ? 2.6 : difficulty === "normal" ? 2.0 : 1.88;
          // ritmo do robô (não é recarga do jogador): depois de
          // atirar e cancelar, ele troca tiro um tempo antes de
          // pensar em religar, senão ficava liga-desliga sem parar
          ai.shieldThink = ai.shieldHold + 3.5;
          ai.firingPhase = false;
          ai.phaseT = 0;
        }
      }
    }
    // de escudo ligado ele não atira (atirar cancelaria): espera o
    // tempo de segurar acabar pra voltar pra troca de tiro
    if (p.shieldOn && ai.shieldHold > 0) firing = false;
    // robô usa o botão de kit igual ao jogador: 5 kits por round,
    // lembrado quando a vida cai pra vidaParaCurar do perfil
    // (fácil 32%, normal 45%, difícil 49%). Quem tem
    // buscaCoberturaParaCurar se protege atrás de cobertura (ou
    // do escudo) antes de curar e exposto só cura no desespero;
    // o fácil cura exposto mesmo, no meio da troca
    ai.kitT -= dt;
    if (ai.kitT <= 0) {
      ai.kitT = 0.4;
      const safe = ai.mode === "cover" || p.shieldOn || !sees;
      const chance =
        (difficulty === "facil" ? 0.52 : difficulty === "normal" ? 0.75 : 0.8) *
        skill *
        (safe ? 1.4 : 0.55);
      const waitsCover = D.coverHeal && !safe && p.hp >= 15;
      if (
        p.kits > 0 &&
        p.hp <= D.healHp &&
        !waitsCover &&
        Math.random() < Math.min(0.97, chance)
      ) {
        this.useKit(p);
        ai.kitT = 1.2 + Math.random();
      }
    }
    // robô também arremessa granada, mas sem desperdiçar: com o
    // adversário à vista em distância boa e sem escudo ligado
    // (escudo segura a explosão) — ou pra tirar o adversário de
    // trás da cobertura (ele sabe onde o jogador tá e a
    // granada voa por cima do cover). No fácil ele
    // quase não lembra dela; no difícil lembra um pouco mais
    // que no normal.
    ai.grenadeT -= dt;
    const flushCover = !sees && difficulty !== "facil";
    if (
      ai.grenadeT <= 0 &&
      (sees || flushCover) &&
      !e.shieldOn &&
      p.grenades > 0 &&
      d > 230 &&
      d < GRENADE_RANGE - 30 &&
      ai.mode !== "cover" &&
      !dodging
    ) {
      // chanceUsarGranada do perfil, por decisão
      if (Math.random() < D.grenadeChance) this.throwGrenade(p);
      ai.grenadeT = 2.2 + Math.random() * 2.4;
    } else if (ai.grenadeT <= 0) {
      ai.grenadeT = 0.7;
    }
    p.firing = firing;
    return { mx, my, firing, face };
  }

  // ---------- atualização ----------
  private interpolateOpponent(dt: number) {
    if (this.opts.mode !== "online" || this.oppBuffer.length === 0) return;
    // desenha o rival perto do PRESENTE: os snapshots têm a hora
    // do servidor, então o alvo é a posição projetada com a
    // velocidade dele até agora (menos uma folguinha no ritmo da
    // rede, pra correção de um pacote pro outro não tremer).
    // Antes o rival esperava um atraso fixo DEPOIS de chegar —
    // somado ao ping, ele andava centenas de ms no passado e a
    // partida parecia com um atraso bizarro.
    const delay = clamp(this.oppSnapIntervalEma * 0.6, 35, 90);
    const renderT = Date.now() + this.serverOffset - delay;
    const buf = this.oppBuffer;
    const last = buf[buf.length - 1];
    if (!last) return;
    let tx: number;
    let ty: number;
    let tAngle: number;
    let tAim: number;
    let tVx = 0;
    let tVy = 0;
    if (renderT >= last.t) {
      // pacote mais novo já é do passado (sempre, com ping): ele
      // continua andando na velocidade do snapshot, projetado até
      // o presente — teto de 200ms pra rival que caiu não sair
      // andando sozinho pela arena; passou disso o alvo para e
      // a correção suave estaciona ele sem teleporte
      const age = Math.min(renderT - last.t, 200) / 1000;
      const s = last.snap;
      tx = clamp(s.x + (s.dead ? 0 : s.vx * age), this.opp.r, AW - this.opp.r);
      ty = clamp(s.y + (s.dead ? 0 : s.vy * age), this.opp.r, AH - this.opp.r);
      tVx = s.dead ? 0 : s.vx;
      tVy = s.dead ? 0 : s.vy;
      tAngle = s.angle;
      tAim = s.aim;
    } else {
      let a = buf[0];
      let b = last;
      for (let i = 0; i < buf.length - 1; i++) {
        const cur = buf[i];
        const nxt = buf[i + 1];
        if (cur && nxt && cur.t <= renderT && nxt.t >= renderT) {
          a = cur;
          b = nxt;
          break;
        }
      }
      if (!a || !b) return;
      const span = Math.max(1, b.t - a.t);
      const f = clamp((renderT - a.t) / span, 0, 1);
      if (dist(a.snap.x, a.snap.y, b.snap.x, b.snap.y) > 260) {
        tx = b.snap.x;
        ty = b.snap.y;
      } else {
        tx = a.snap.x + (b.snap.x - a.snap.x) * f;
        ty = a.snap.y + (b.snap.y - a.snap.y) * f;
      }
      tVx = b.snap.dead ? 0 : b.snap.vx;
      tVy = b.snap.dead ? 0 : b.snap.vy;
      tAngle = a.snap.angle + angleDiff(b.snap.angle, a.snap.angle) * f;
      tAim = a.snap.aim + angleDiff(b.snap.aim, a.snap.aim) * f;
    }
    // velocidade desenhada também suaviza: pacote novo não troca
    // a direção de uma vez, ela gira deslizando pra rota certa
    const step = Math.max(0.001, dt);
    const kv = 1 - Math.exp(-step * 18);
    this.opp.vx += (tVx - this.opp.vx) * kv;
    this.opp.vy += (tVy - this.opp.vy) * kv;
    // correção suave até o alvo projetado: entre um snapshot e
    // outro (50ms a 20x/s) ele anda pela própria velocidade
    // (dead reckoning) e o erro pro alvo fecha deslizando —
    // pacote novo que muda a rota não teleporta nem faz pular,
    // e sem o arrasto de perseguir o alvo parado no passado.
    // Salto gigante (rodada nova) pula direto.
    if (dist(this.opp.x, this.opp.y, tx, ty) > 260) {
      this.opp.x = tx;
      this.opp.y = ty;
      this.opp.angle = tAngle;
      this.opp.aim = tAim;
    } else {
      const px = this.opp.x + this.opp.vx * step;
      const py = this.opp.y + this.opp.vy * step;
      const k = 1 - Math.exp(-step * 12);
      this.opp.x = px + (tx - px) * k;
      this.opp.y = py + (ty - py) * k;
      const ka = 1 - Math.exp(-step * 16);
      this.opp.angle += angleDiff(tAngle, this.opp.angle) * ka;
      this.opp.aim += angleDiff(tAim, this.opp.aim) * ka;
    }
    // projeção não enfia o rival dentro de cover
    for (const o of this.obstacles) if (!o.dead) collideCircleRect(this.opp, o);
    // limpa snapshots velhos
    while (buf.length > 2 && (buf[1]?.t ?? Infinity) < renderT - 400) buf.shift();
  }

  private movePlayer(p: Player, mx: number, my: number, firing: boolean, face: number | undefined, dt: number) {
    const mag = Math.min(1, Math.sqrt(mx * mx + my * my));
    // o corpo só vira com arrasto de verdade no joystick: toque
    // encostado ou deslizezinho sem querer não gira o soldado
    const wantAngle = face !== undefined ? face : mag > 0.3 ? Math.atan2(my, mx) : undefined;
    if (wantAngle !== undefined) {
      const turn = 1 - Math.exp(-dt * 20);
      p.angle += angleDiff(wantAngle, p.angle) * turn;
    }
    // velocidade máxima já com ~75% do arrasto do joystick: não precisa
    // empurrar o dedo até o fim pra andar rápido
    const moveMag = mag <= 0.08 ? 0 : Math.min(1, (mag - 0.08) / 0.67);
    const speed =
      575 * (firing ? 0.75 : 1) * (this.isRobot(p) ? scaledDiff(this.opts.difficulty ?? "normal", this.opts.robotSkill ?? 1).speed : 1);
    if (mag > 0) {
      p.vx = (mx / mag) * moveMag * speed;
      p.vy = (my / mag) * moveMag * speed;
    } else {
      p.vx = 0;
      p.vy = 0;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.x = clamp(p.x, p.r, AW - p.r);
    p.y = clamp(p.y, p.r, AH - p.r);
    for (const o of this.obstacles) if (!o.dead) collideCircleRect(p, o);
    this.updateAim(p);
    if (firing && p.cool <= 0 && this.phase === "play") {
      this.shoot(p);
      p.cool = WEAPONS[p.weapon].cool;
    }
  }

  private update(dt: number) {
    this.time += dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 34);
    // bolhinha do emoji some sozinha depois de ~2,4s
    for (const p of this.players) {
      if (p.emojiT > 0) p.emojiT -= dt;
    }
    // resposta de emoji do Bot da busca ranqueada
    if (this.botEmojiReply) {
      this.botEmojiReply.t -= dt;
      if (this.botEmojiReply.t <= 0) {
        const reply = this.botEmojiReply.emoji;
        this.botEmojiReply = null;
        if (!this.destroyed && !this.opp.dead && this.phase !== "matchEnd") {
          this.opp.emoji = reply;
          this.opp.emojiT = 2.4;
          this.burst(this.opp.x, this.opp.y - 34, "#fde047", 14, 150);
          sEmoji(reply, 0.9);
        }
      }
    }
    this.particles = this.particles.filter((pt) => {
      pt.t += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.kind === "dust" || pt.kind === "smoke") {
        // poeira/fumaça: freia rápido e sobe devagar
        pt.vx *= 0.94;
        pt.vy *= 0.94;
        pt.vy += this.up() * 34 * dt;
      } else {
        // faísca/pedacinho: cai com gravidade leve
        pt.vx *= 0.92;
        pt.vy *= 0.92;
        pt.vy += -this.up() * 260 * dt;
      }
      return pt.t < pt.life;
    });
    // brasas subindo dos focos de fogo do pós-apocalipse
    if (this.arena === "pos-apocalipse" && this.phase !== "menu") {
      this.emberT += dt * 16 * this.particleScale;
      while (this.emberT >= 1) {
        this.emberT -= 1;
        const fire = APOC_FIRES[Math.floor(Math.random() * APOC_FIRES.length)] ?? APOC_FIRES[0];
        if (!fire) break;
        this.particles.push({
          x: fire[0] + (Math.random() - 0.5) * 44,
          y: fire[1] + (Math.random() - 0.5) * 30,
          vx: (Math.random() - 0.5) * 36,
          vy: this.up() * (150 + Math.random() * 130),
          life: 1.1 + Math.random() * 1.3,
          t: 0,
          color: Math.random() < 0.5 ? "#fb923c" : "#fbbf24",
          r: 1.3 + Math.random() * 1.6,
        });
      }
      if (this.particles.length > 220) {
        this.particles.splice(0, this.particles.length - 220);
      }
    }
    const up = this.up();
    this.floaters = this.floaters.filter((f) => {
      f.t += dt;
      f.y += up * (f.dur ? 15 : 34) * dt;
      return f.t < (f.dur ?? 0.8);
    });
    this.interpolateOpponent(dt);
    // parede do escudo sempre pro lado do adversário: gira atrás
    // dele nos dois soldados (no online, o do rival gira aqui
    // também, virado pra mim, igual no celular dele)
    if (this.phase !== "menu") {
      for (const p of this.players) this.trackShield(p);
    }

    if (this.phase === "play" || this.phase === "roundEnd" || this.phase === "matchEnd") {
      for (const p of this.players) {
        if (p.shieldFlash > 0) p.shieldFlash -= dt;
        if (p.shieldHit > 0) p.shieldHit -= dt;
        if (p.shieldOn) p.shieldAge += dt;
        // ondulações dos impactos na parede somem em ~0,45s
        if (p.shieldRipples.length > 0) {
          p.shieldRipples = p.shieldRipples.filter((r) => (r.t += dt) < 0.45);
        }
      }
      // escudo desligado recarrega aos poucos (depois da pausa sem
      // apanhar). No online só o meu: o do rival vem no snapshot.
      if (this.phase === "play") {
        for (const p of this.isLocalSim() ? this.players : [this.me]) {
          if (!p.shieldOn && p.shieldHp < SHIELD_MAX_HP) {
            if (p.shieldRegenT > 0) p.shieldRegenT -= dt;
            else p.shieldHp = Math.min(SHIELD_MAX_HP, p.shieldHp + SHIELD_REGEN * dt);
          }
        }
      }
      for (const p of this.isLocalSim() ? this.players : [this.me]) {
        if (p.kitCool > 0) p.kitCool -= dt;
        if (p.kitFlash > 0) p.kitFlash -= dt;
        if (p.grenadeCool > 0) p.grenadeCool -= dt;
        if (p.grenadeFlash > 0) p.grenadeFlash -= dt;
      }
    }

    if (this.phase === "countdown") {
      if (this.isLocalSim()) {
        this.countT -= dt;
      } else {
        this.countT = (this.phaseAt - (Date.now() + this.serverOffset)) / 1000;
      }
      const c = Math.ceil(this.countT - 0.2);
      if (c !== this.lastCount && c >= 0) {
        this.lastCount = c;
        sCount(c === 0);
      }
      this.updateAim(this.me, dt);
      if (this.isLocalSim()) {
        for (const p of this.players) if (p !== this.me) this.updateAim(p, dt);
      }
      if (this.countT <= 0) this.phase = "play";
      return;
    }

    if (this.phase === "roundEnd" || this.phase === "matchEnd") {
      this.roundEndT -= dt;
      // balas e granadas terminam de voar (visual)
      this.stepBullets(dt);
      this.stepGrenades(dt);
      if (this.isLocalSim() && this.phase === "roundEnd" && this.roundEndT <= 0) {
        const w = this.me.score >= WIN_SCORE ? this.me : this.opp.score >= WIN_SCORE ? this.opp : null;
        if (w) {
          this.phase = "matchEnd";
          beep(660, 0.18, "sine", 0.12);
          setTimeout(() => beep(880, 0.3, "sine", 0.12), 180);
          if (this.opts.mode === "local") {
            this.opts.onLocalMatchEnd?.(w.slot, this.me.score, this.opp.score);
          } else {
            this.opts.onBotMatchEnd?.(w === this.me, this.me.score, this.opp.score);
          }
        } else {
          this.resetRound();
          this.phase = "countdown";
          this.countT = 3.2;
          this.lastCount = 4;
        }
      }
      if (this.opts.mode === "online" && this.phase === "roundEnd" && this.roundEndT <= 0.15) {
        if (this.nextRoundSentFor !== this.round) {
          this.nextRoundSentFor = this.round;
          this.emit({ type: "nextRound", data: {} });
        }
      }
      return;
    }

    if (this.phase !== "play") return;

    // jogador local
    const me = this.me;
    if (!me.dead) {
      if (me.cool > 0) me.cool -= dt;
      if (me.flash > 0) me.flash -= dt;
      if (me.muzzle > 0) me.muzzle -= dt;
      const kv = this.keyVec(me);
      const screenVec = me.joy.active ? { x: me.joy.dx, y: me.joy.dy } : kv;
      const wv = this.toWorldVec(screenVec.x, screenVec.y);
      this.movePlayer(me, wv.x, wv.y, me.firing || me.keyFire, undefined, dt);
    }
    // robôs (treino e Duo: parceiro + rivais) ou rival humano
    const opp = this.opp;
    for (const p of this.players) {
      if (p === me) continue;
      if (p.flash > 0) p.flash -= dt;
      if (p.muzzle > 0) p.muzzle -= dt;
      if (p.dead) continue;
      if (this.isRobot(p)) {
        if (p.cool > 0) p.cool -= dt;
        const inp = this.robotInput(p, dt);
        this.movePlayer(p, inp.mx, inp.my, inp.firing, inp.face, dt);
      } else if (this.opts.mode === "local" && p === opp) {
        if (p.cool > 0) p.cool -= dt;
        const kv = this.keyVec(p);
        const vec = p.joy.active ? { x: p.joy.dx, y: p.joy.dy } : kv;
        this.movePlayer(p, vec.x, vec.y, p.firing || p.keyFire, undefined, dt);
      }
    }
    this.updateAim(me, dt);
    if (this.isLocalSim()) {
      for (const p of this.players) if (p !== me) this.updateAim(p, dt);
    }
    // empurra um pra fora do outro (sem atravessar ninguém):
    // no Duo vale pra qualquer par, parceiro inclusive
    if (this.oppSeenOrBot()) {
      for (let i = 0; i < this.players.length; i++) {
        for (let j = i + 1; j < this.players.length; j++) {
          const a = this.players[i];
          const b = this.players[j];
          if (!a || !b || a.dead || b.dead) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.sqrt(dx * dx + dy * dy);
          const min = a.r + b.r;
          if (d > 0 && d < min) {
            const push = this.isLocalSim() ? (min - d) / 2 : min - d;
            a.x -= (dx / d) * push;
            a.y -= (dy / d) * push;
            a.x = clamp(a.x, a.r, AW - a.r);
            a.y = clamp(a.y, a.r, AH - a.r);
            if (this.isLocalSim()) {
              b.x += (dx / d) * push;
              b.y += (dy / d) * push;
              b.x = clamp(b.x, b.r, AW - b.r);
              b.y = clamp(b.y, b.r, AH - b.r);
            }
          }
        }
      }
      // o empurrão não pode enfiar ninguém dentro de um cover
      // (de lá de dentro o tiro nascia do outro lado): quem a
      // separação mexeu volta pra fora das coberturas. No
      // online só o meu soldado é meu pra mexer; o rival vem
      // do snapshot do celular dele
      for (const p of this.players) {
        if (p.dead) continue;
        if (!this.isLocalSim() && p !== this.me) continue;
        for (const o of this.obstacles) if (!o.dead) collideCircleRect(p, o);
      }
    }
    if (this.phase !== "play") return;
    // poeira dos pés correndo: baforadinha atrás de quem tá
    // em velocidade, na cor do chão da arena (leve: poucas,
    // e cai junto com a qualidade adaptativa)
    for (const p of this.players) {
      if (p.dead) continue;
      const sp = Math.hypot(p.vx, p.vy);
      if (this.fxHigh() && sp > 300 && Math.random() < dt * 9 * this.particleScale) {
        this.particles.push({
          x: p.x - (p.vx / sp) * 14 + (Math.random() - 0.5) * 10,
          y: p.y - (p.vy / sp) * 14 + 8 + (Math.random() - 0.5) * 8,
          vx: -p.vx * 0.12 + (Math.random() - 0.5) * 30,
          vy: -p.vy * 0.12 + (Math.random() - 0.5) * 30,
          life: 0.45 + Math.random() * 0.4, t: 0,
          color: this.arena === "porto-pirata" ? "#8fb8d8"
            : this.arena === "pos-apocalipse" ? "#a08b74"
            : this.arena === "ferro-velho" ? "#9a8468" : "#7d8fc9",
          r: 4 + Math.random() * 4, kind: "dust",
        });
      }
    }
    if (this.particles.length > 240) {
      this.particles.splice(0, this.particles.length - 240);
    }
    this.stepBullets(dt);
    this.stepGrenades(dt);
  }

  private oppSeenOrBot() {
    return this.isLocalSim() || this.oppSeen;
  }

  private stepBullets(dt: number) {
    this.bullets = this.bullets.filter((bl) => {
      bl.life -= dt;
      if (bl.life <= 0) return false;
      const ownerP = this.players[bl.owner] ?? this.me;
      const targets = this.players.filter(
        (q) => q.team !== ownerP.team && !q.dead,
      );
      // alvo da mira grudenta da bala: o rival vivo mais perto dela
      let target = targets[0] ?? this.opp;
      for (const q of targets) {
        if (dist(bl.x, bl.y, q.x, q.y) < dist(bl.x, bl.y, target.x, target.y)) {
          target = q;
        }
      }
      const mine = bl.owner === this.me.slot;
      // a bala grudenta só curva enquanto enxerga o alvo: atrás
      // de um cover ela segue reto e bate no cover, em vez de
      // contornar a quina e pegar quem tá protegido
      if (
        bl.homing &&
        !target.dead &&
        this.oppSeenOrBot() &&
        this.losClear(bl.x, bl.y, target.x, target.y)
      ) {
        const want = Math.atan2(target.y - bl.y, target.x - bl.x);
        const cur = Math.atan2(bl.vy, bl.vx);
        const turn = clamp(angleDiff(want, cur), -dt * bl.home, dt * bl.home);
        const na = cur + turn;
        bl.vx = Math.cos(na) * bl.speed;
        bl.vy = Math.sin(na) * bl.speed;
      }
      const steps = Math.max(1, Math.ceil((bl.speed * dt) / 6));
      for (let s = 0; s < steps; s++) {
        bl.x += (bl.vx * dt) / steps;
        bl.y += (bl.vy * dt) / steps;
        if (bl.x < 0 || bl.x > AW || bl.y < 0 || bl.y > AH) {
          this.impactFx(bl.x, bl.y, Math.atan2(-bl.vy, -bl.vx), "#fde68a", "#94a3b8", 5, 3);
          return false;
        }
        for (const o of this.obstacles) {
          if (!o.dead && pointInRect(bl.x, bl.y, o)) {
            // impacto por material: faísca/poeira voando pra
            // trás da bala (areia levanta poeira, metal solta
            // faísca, madeira lasca, concreto esfarela)
            const back = Math.atan2(-bl.vy, -bl.vx);
            if (o.type === "brick" || o.type === "ruin" || o.type === "platform" || o.type === "crate") {
              if (mine || this.isLocalSim()) this.damageBrick(o, bl.wdmg, bl.x, bl.y, mine && !this.isLocalSim(), back);
              else this.impactFx(bl.x, bl.y, back, "#ffb37a", o.type === "platform" || o.type === "crate" ? "#c98d54" : "#d97757", 6, 6);
            } else if (o.type === "sand") {
              this.impactFx(bl.x, bl.y, back, "#e7cf9a", "#d6b57c", 2, 9);
              beep(140, 0.06, "triangle", 0.045, -60);
            } else if (o.type === "concrete") {
              this.impactFx(bl.x, bl.y, back, "#ffffff", "#cbd5e1", 7, 6);
              beep(950, 0.05, "square", 0.028, -520);
            } else if (o.type === "car") {
              // bala na lataria do carro velho: faísca e tinido de metal
              this.impactFx(bl.x, bl.y, back, "#fde68a", "#c2703d", 10, 3);
              beep(2100, 0.06, "square", 0.03, -1400);
            } else if (o.type === "tires") {
              this.impactFx(bl.x, bl.y, back, "#9ca3af", "#4b5563", 3, 6);
              beep(130, 0.07, "triangle", 0.05, -50);
            } else if (o.type === "barrel" || o.type === "ship") {
              // bala na madeira do barril/navio: lasca e batida seca
              this.impactFx(bl.x, bl.y, back, "#fde68a", "#c98d54", 4, 7);
              beep(180, 0.06, "square", 0.05, -80);
            } else if (o.type === "cannon") {
              // bala no ferro do canhão: faísca e tinido grave
              this.impactFx(bl.x, bl.y, back, "#fde68a", "#64748b", 9, 3);
              beep(1500, 0.06, "square", 0.03, -900);
            } else {
              this.impactFx(bl.x, bl.y, back, "#ffffff", "#cbd5e1", 6, 5);
            }
            return false;
          }
        }
        for (const target of targets) {
          if (
            target.shieldOn &&
            this.oppSeenOrBot() &&
            dist(bl.x, bl.y, target.x, target.y) < this.shieldR() &&
            this.losClear(bl.x, bl.y, target.x, target.y) &&
            this.shieldCovers(target, bl.x, bl.y) &&
            bl.vx * (target.x - bl.x) + bl.vy * (target.y - bl.y) > 0
          ) {
            // bateu na parede curva: a bala morre nela e vai
            // destruindo o escudo. Onde o dano é autoritativo (meu
            // escudo, ou todos no robô/mesmo celular/Duo) a vida
            // dele cai aqui; no escudo do rival online, cai no
            // celular dele e volta no snapshot — aqui só a ondulação.
            if (this.isLocalSim() || target === this.me) {
              const excess = this.damageShield(target, bl.dmg, bl.x, bl.y);
              if (excess > 0) this.damage(target, excess, bl.owner, bl.x, bl.y);
            } else {
              this.shieldBlockFx(target, bl.x, bl.y);
            }
            return false;
          }
          // acerto só com visão limpa da bala até o centro do
          // soldado: encostado no cover, o centro fica a 18 da
          // face e o raio de acerto é 21, então bala raspando do
          // outro lado pegava através do cover sem entrar nele
          if (
            this.oppSeenOrBot() &&
            dist(bl.x, bl.y, target.x, target.y) < target.r + 3 &&
            this.losClear(bl.x, bl.y, target.x, target.y)
          ) {
            if (this.isLocalSim() || target === this.me) {
              this.damage(target, bl.dmg, bl.owner, bl.x, bl.y);
            } else {
              // meu tiro acertou o rival na minha tela: impacto
              // visual; a vida dele cai no celular dele
              this.hitFx(target, bl.dmg, bl.x, bl.y);
            }
            return false;
          }
        }
      }
      return true;
    });
  }

  // ---------- desenho ----------
  private roundRect(x: number, y: number, w: number, h: number, r: number) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // texto dentro do mundo sem ficar de cabeça pra baixo pro convidado
  private worldText(text: string, x: number, y: number, outline?: string) {
    const ctx = this.ctx;
    if (!this.mirrored) {
      if (outline) {
        ctx.strokeStyle = outline;
        ctx.lineWidth = 4;
        ctx.lineJoin = "round";
        ctx.strokeText(text, x, y);
      }
      ctx.fillText(text, x, y);
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI);
    if (outline) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = 4;
      ctx.lineJoin = "round";
      ctx.strokeText(text, 0, 0);
    }
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  private drawBrick(o: Obstacle) {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(0,0,0,.35)";
    this.roundRect(o.x + 3, o.y + 5, o.w, o.h, 5);
    ctx.fill();
    const g = ctx.createLinearGradient(o.x, o.y, o.x, o.y + o.h);
    g.addColorStop(0, "#c65a33");
    g.addColorStop(1, "#9a3d22");
    ctx.fillStyle = g;
    this.roundRect(o.x, o.y, o.w, o.h, 5);
    ctx.fill();
    ctx.save();
    this.roundRect(o.x, o.y, o.w, o.h, 5);
    ctx.clip();
    ctx.strokeStyle = "rgba(243,220,196,.75)";
    ctx.lineWidth = 2;
    if (o.h > o.w) {
      const cols = 3;
      const colW = o.w / cols;
      const brickH = Math.max(22, o.h / 2.2);
      for (let c1 = 1; c1 < cols; c1++) {
        ctx.beginPath();
        ctx.moveTo(o.x + c1 * colW, o.y);
        ctx.lineTo(o.x + c1 * colW, o.y + o.h);
        ctx.stroke();
      }
      for (let c2 = 0; c2 < cols; c2++) {
        const offY = (c2 % 2) * (brickH / 2);
        for (let by = o.y - brickH + offY; by < o.y + o.h; by += brickH) {
          ctx.beginPath();
          ctx.moveTo(o.x + c2 * colW, by);
          ctx.lineTo(o.x + (c2 + 1) * colW, by);
          ctx.stroke();
        }
      }
    } else {
      const rows = 3;
      const rowH = o.h / rows;
      const brickW = Math.max(22, o.w / 2.2);
      for (let r = 1; r < rows; r++) {
        ctx.beginPath();
        ctx.moveTo(o.x, o.y + r * rowH);
        ctx.lineTo(o.x + o.w, o.y + r * rowH);
        ctx.stroke();
      }
      for (let r2 = 0; r2 < rows; r2++) {
        const off = (r2 % 2) * (brickW / 2);
        for (let bx = o.x - brickW + off; bx < o.x + o.w; bx += brickW) {
          ctx.beginPath();
          ctx.moveTo(bx, o.y + r2 * rowH);
          ctx.lineTo(bx, o.y + (r2 + 1) * rowH);
          ctx.stroke();
        }
      }
    }
    const dmg = 1 - o.hp / o.maxHp;
    if (dmg > 0) {
      ctx.fillStyle = `rgba(60,25,15,${0.18 + dmg * 0.3})`;
      ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.strokeStyle = "rgba(40,16,10,.85)";
      ctx.lineWidth = 1.8;
      const cxm = o.x + o.w / 2;
      const cym = o.y + o.h / 2;
      ctx.beginPath();
      ctx.moveTo(cxm - o.w * 0.28, cym - o.h * 0.3);
      ctx.lineTo(cxm - o.w * 0.08, cym);
      ctx.lineTo(cxm + o.w * 0.12, cym - o.h * 0.18);
      ctx.lineTo(cxm + o.w * 0.3, cym + o.h * 0.25);
      if (dmg > 0.5) {
        ctx.moveTo(cxm, cym);
        ctx.lineTo(cxm - o.w * 0.18, cym + o.h * 0.35);
        ctx.moveTo(cxm + o.w * 0.12, cym - o.h * 0.18);
        ctx.lineTo(cxm + o.w * 0.2, cym - o.h * 0.42);
      }
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = "#6e2a16";
    ctx.lineWidth = 2;
    this.roundRect(o.x, o.y, o.w, o.h, 5);
    ctx.stroke();
  }

  private drawSand(o: Obstacle) {
    const ctx = this.ctx;
    const vert = o.h > o.w;
    const L = vert ? o.h : o.w;
    const T = vert ? o.w : o.h;
    ctx.save();
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
    if (vert) ctx.rotate(Math.PI / 2);
    ctx.fillStyle = "rgba(0,0,0,.35)";
    this.roundRect(-L / 2 + 3, -T / 2 + 5, L, T, 9);
    ctx.fill();
    const g = ctx.createLinearGradient(0, -T / 2, 0, T / 2);
    g.addColorStop(0, "#b08d55");
    g.addColorStop(1, "#7c6238");
    ctx.fillStyle = g;
    this.roundRect(-L / 2, -T / 2, L, T, 9);
    ctx.fill();
    ctx.save();
    this.roundRect(-L / 2, -T / 2, L, T, 9);
    ctx.clip();
    const rows = 2;
    const rowH = T / rows;
    const bagW = L / 3.6;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (bagW / 2);
      for (let bx = -L / 2 - bagW + off; bx < L / 2; bx += bagW) {
        const cxb = bx + bagW / 2;
        const cyb = -T / 2 + r * rowH + rowH / 2;
        ctx.fillStyle = (Math.round(bx / bagW) + r) % 2 ? "#c2a06b" : "#ad8a52";
        ctx.beginPath();
        ctx.ellipse(cxb, cyb, bagW / 2 - 1.2, rowH / 2 - 1, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(74,56,28,.65)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.strokeStyle = "rgba(255,240,205,.5)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cxb - bagW * 0.28, cyb - rowH * 0.18);
        ctx.quadraticCurveTo(cxb, cyb - rowH * 0.34, cxb + bagW * 0.28, cyb - rowH * 0.18);
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.strokeStyle = "#5d4726";
    ctx.lineWidth = 2;
    this.roundRect(-L / 2, -T / 2, L, T, 9);
    ctx.stroke();
    ctx.restore();
  }

  private drawConcrete(o: Obstacle) {
    const ctx = this.ctx;
    const vert = o.h > o.w;
    const L = vert ? o.h : o.w;
    const T = vert ? o.w : o.h;
    ctx.save();
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
    if (!vert) ctx.rotate(Math.PI / 2);
    ctx.fillStyle = "rgba(0,0,0,.35)";
    this.roundRect(-T / 2 + 3, -L / 2 + 5, T, L, 6);
    ctx.fill();
    const g = ctx.createLinearGradient(-T / 2, 0, T / 2, 0);
    g.addColorStop(0, "#c3cede");
    g.addColorStop(0.5, "#94a3b8");
    g.addColorStop(1, "#6b7a90");
    ctx.fillStyle = g;
    this.roundRect(-T / 2, -L / 2, T, L, 6);
    ctx.fill();
    ctx.save();
    this.roundRect(-T / 2, -L / 2, T, L, 6);
    ctx.clip();
    for (const zy of [-L / 2, L / 2 - 15]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(-T / 2, zy, T, 15);
      ctx.clip();
      ctx.fillStyle = "#facc15";
      ctx.fillRect(-T / 2, zy, T, 15);
      ctx.strokeStyle = "#1c2430";
      ctx.lineWidth = 6;
      for (let sx = -T / 2 - L; sx < T / 2 + 15; sx += 15) {
        ctx.beginPath();
        ctx.moveTo(sx, zy + 16);
        ctx.lineTo(sx + 13, zy - 1);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.strokeStyle = "rgba(255,255,255,.4)";
    ctx.lineWidth = 2;
    this.roundRect(-T / 2 + 4.5, -L / 2 + 19, T - 9, L - 38, 4);
    ctx.stroke();
    ctx.strokeStyle = "rgba(51,65,85,.55)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(T * 0.12, -L / 2 + 22);
    ctx.lineTo(-T * 0.08, -L * 0.05);
    ctx.lineTo(T * 0.08, L * 0.16);
    ctx.stroke();
    ctx.fillStyle = "#475569";
    for (const pt of [[-0.2, -L / 2 + 26], [0.2, -L / 2 + 26], [-0.2, L / 2 - 26], [0.2, L / 2 - 26]] as const) {
      ctx.beginPath();
      ctx.arc(T * pt[0], pt[1], 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 2;
    this.roundRect(-T / 2, -L / 2, T, L, 6);
    ctx.stroke();
    ctx.restore();
  }

  // Carcaça de carro velho vista de cima: pintura desbotada, ferrugem,
  // vidro quebrado, farol queimado e roda faltando/murcha. A semente é
  // o id da cobertura, então cada carro tem seu estrago próprio, igual
  // nos dois celulares. Frente do carro aponta pra +x (flip vira).
  private drawCar(o: Obstacle) {
    const ctx = this.ctx;
    const vert = o.h > o.w;
    const L = vert ? o.h : o.w;
    const T = vert ? o.w : o.h;
    const paints: [string, string, string, string][] = [
      ["#b0563a", "#8a3b2e", "#5f271e", "#7c3527"], // vermelho enferrujado
      ["#4d8f88", "#2f6f6a", "#1e4a46", "#285f5a"], // verde-água desbotado
      ["#c49a45", "#a87f2d", "#75571c", "#93702a"], // mostarda
      ["#5d7ba3", "#3d5a80", "#293e59", "#35506f"], // azul empoeirado
      ["#8b939e", "#6b7280", "#4b5158", "#5d646d"], // cinza primer (van)
      ["#7d8455", "#5b6236", "#3f4426", "#4f552f"], // verde oliva
      ["#8f4653", "#6d2f3c", "#4a1f28", "#5f2a35"], // vinho
      ["#c47a45", "#a85f30", "#74401e", "#93552c"], // laranja queimado
      ["#4a4038", "#332b24", "#1d1712", "#28201a"], // queimado: só o carvão (pós-apocalipse)
    ];
    const burnt = (o.paint ?? 0) % paints.length === 8;
    const paint = paints[(o.paint ?? 0) % paints.length] ?? paints[0];
    const [light, body, dark, roof] = paint as [string, string, string, string];
    const rnd = seededRand(1000 + o.id * 77);
    const missingWheel = Math.floor(rnd() * 5); // 4 = nenhuma faltando
    const brokenLight = Math.floor(rnd() * 3); // 2 = os dois acesos
    const noHood = !o.van && rnd() < 0.28;
    const crackedGlass = rnd() < 0.6;
    ctx.save();
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
    if (vert) ctx.rotate(Math.PI / 2);
    if (o.flip) ctx.scale(-1, 1);
    const rad = o.van ? 9 : 15;
    // sombra
    ctx.fillStyle = "rgba(0,0,0,.42)";
    this.roundRect(-L / 2 + 4, -T / 2 + 7, L, T, rad);
    ctx.fill();
    // rodas espiando pra fora da lataria (uma pode faltar ou estar murcha)
    const wheelX = o.van ? L * 0.36 : L * 0.33;
    const wheelPos: [number, number][] = [
      [wheelX, -T / 2 + 2], [wheelX, T / 2 - 2],
      [-wheelX, -T / 2 + 2], [-wheelX, T / 2 - 2],
    ];
    wheelPos.forEach(([wx, wy], i) => {
      if (i === missingWheel) {
        // sem roda: só o cubo enferrujado no chão
        ctx.fillStyle = "#241a14";
        ctx.beginPath();
        ctx.arc(wx, wy, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#8a5a34";
        ctx.lineWidth = 2;
        ctx.stroke();
        return;
      }
      const flat = i === (missingWheel + 2) % 4;
      ctx.fillStyle = "#14161a";
      this.roundRect(wx - 12, wy - (flat ? 4 : 7), 24, flat ? 8 : 14, 4);
      ctx.fill();
      ctx.strokeStyle = "#2c2f36";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = "#565d66";
      ctx.beginPath();
      ctx.arc(wx, wy, 3.4, 0, Math.PI * 2);
      ctx.fill();
    });
    // lataria
    const g = ctx.createLinearGradient(0, -T / 2, 0, T / 2);
    g.addColorStop(0, dark);
    g.addColorStop(0.28, body);
    g.addColorStop(0.5, light);
    g.addColorStop(0.72, body);
    g.addColorStop(1, dark);
    ctx.fillStyle = g;
    this.roundRect(-L / 2, -T / 2, L, T, rad);
    ctx.fill();
    ctx.save();
    this.roundRect(-L / 2, -T / 2, L, T, rad);
    ctx.clip();
    if (o.van) {
      // van: teto enorme com nervuras, cabine só na frente
      ctx.fillStyle = roof;
      this.roundRect(-L * 0.49, -T * 0.4, L * 0.76, T * 0.8, 7);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.35)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,.14)";
      ctx.lineWidth = 2;
      for (let rx = -L * 0.44; rx < L * 0.24; rx += 15) {
        ctx.beginPath();
        ctx.moveTo(rx, -T * 0.38);
        ctx.lineTo(rx, T * 0.38);
        ctx.stroke();
      }
      // estepe jogado no teto
      ctx.fillStyle = "#191c20";
      ctx.beginPath();
      ctx.arc(-L * 0.34, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#3a4048";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-L * 0.34, 0, 8, 0, Math.PI * 2);
      ctx.stroke();
      // para-brisa e janelinhas da cabine
      const vg = ctx.createLinearGradient(L * 0.27, 0, L * 0.47, 0);
      vg.addColorStop(0, "#24344a");
      vg.addColorStop(1, "#101927");
      ctx.fillStyle = vg;
      this.roundRect(L * 0.27, -T * 0.38, L * 0.2, T * 0.76, 6);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.16)";
      ctx.beginPath();
      ctx.moveTo(L * 0.34, -T * 0.38);
      ctx.lineTo(L * 0.42, -T * 0.38);
      ctx.lineTo(L * 0.36, T * 0.38);
      ctx.lineTo(L * 0.3, T * 0.38);
      ctx.closePath();
      ctx.fill();
      // porta lateral corrediça
      ctx.strokeStyle = "rgba(0,0,0,.45)";
      ctx.lineWidth = 2;
      this.roundRect(-L * 0.05, T * 0.3, L * 0.3, T * 0.16, 3);
      ctx.stroke();
    } else {
      // cabine de vidro com teto no meio
      const cg = ctx.createLinearGradient(-L * 0.26, 0, L * 0.26, 0);
      cg.addColorStop(0, "#101927");
      cg.addColorStop(0.5, "#24344a");
      cg.addColorStop(1, "#101927");
      ctx.fillStyle = cg;
      this.roundRect(-L * 0.26, -T * 0.38, L * 0.52, T * 0.76, 12);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.55)";
      ctx.lineWidth = 2;
      ctx.stroke();
      // brilho no para-brisa
      ctx.fillStyle = "rgba(255,255,255,.15)";
      ctx.beginPath();
      ctx.moveTo(L * 0.18, -T * 0.38);
      ctx.lineTo(L * 0.25, -T * 0.38);
      ctx.lineTo(L * 0.2, T * 0.38);
      ctx.lineTo(L * 0.15, T * 0.38);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = roof;
      this.roundRect(-L * 0.17, -T * 0.31, L * 0.34, T * 0.62, 9);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.4)";
      ctx.stroke();
      if (noHood) {
        // sem capô: motor velho aparecendo
        ctx.fillStyle = "#191512";
        this.roundRect(L * 0.29, -T * 0.34, L * 0.18, T * 0.68, 5);
        ctx.fill();
        ctx.fillStyle = "#4b5158";
        this.roundRect(L * 0.33, -T * 0.2, L * 0.1, T * 0.4, 4);
        ctx.fill();
        ctx.fillStyle = "#2c2f36";
        ctx.beginPath();
        ctx.arc(L * 0.38, -T * 0.26, 5, 0, Math.PI * 2);
        ctx.arc(L * 0.38, T * 0.26, 5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // capô
        ctx.strokeStyle = "rgba(0,0,0,.4)";
        ctx.lineWidth = 2;
        this.roundRect(L * 0.29, -T * 0.34, L * 0.17, T * 0.68, 6);
        ctx.stroke();
      }
      // tampa do porta-malas e costuras das portas
      ctx.strokeStyle = "rgba(0,0,0,.4)";
      ctx.lineWidth = 2;
      this.roundRect(-L * 0.47, -T * 0.34, L * 0.16, T * 0.68, 6);
      ctx.stroke();
      for (const sy of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-L * 0.24, sy * T * 0.44);
        ctx.lineTo(L * 0.26, sy * T * 0.44);
        ctx.moveTo(-L * 0.02, sy * T * 0.38);
        ctx.lineTo(-L * 0.02, sy * T * 0.48);
        ctx.moveTo(L * 0.24, sy * T * 0.38);
        ctx.lineTo(L * 0.24, sy * T * 0.48);
        ctx.stroke();
        // maçanetas
        ctx.strokeStyle = "rgba(230,230,230,.55)";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-L * 0.1, sy * T * 0.44);
        ctx.lineTo(-L * 0.04, sy * T * 0.44);
        ctx.moveTo(L * 0.12, sy * T * 0.44);
        ctx.lineTo(L * 0.18, sy * T * 0.44);
        ctx.stroke();
        ctx.strokeStyle = "rgba(0,0,0,.4)";
        ctx.lineWidth = 2;
      }
    }
    if (crackedGlass) {
      // vidro trincado: teia de rachadura no para-brisa
      const gx = o.van ? L * 0.37 : L * 0.21;
      const gy = (rnd() - 0.5) * T * 0.4;
      ctx.strokeStyle = "rgba(226,240,255,.75)";
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + rnd() * 0.5;
        const len = 7 + rnd() * 9;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + Math.cos(a) * len, gy + Math.sin(a) * len * 0.7);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(gx, gy, 5.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    // ferrugem comendo a lataria, mais nas bordas
    const rustColors = burnt
      ? ["10,8,6", "26,20,15", "54,36,22", "16,12,9"]
      : ["146,74,38", "110,52,26", "178,102,52", "90,44,24"];
    for (let i = 0; i < 11; i++) {
      const rx = (rnd() - 0.5) * L * 0.94;
      const edge = rnd() < 0.65;
      const ry = edge
        ? (rnd() < 0.5 ? -1 : 1) * T * (0.3 + rnd() * 0.18)
        : (rnd() - 0.5) * T * 0.7;
      const rr = 3.5 + rnd() * 10;
      ctx.fillStyle = `rgba(${rustColors[i % rustColors.length]},${0.28 + rnd() * 0.3})`;
      ctx.beginPath();
      ctx.ellipse(rx, ry, rr, rr * (0.45 + rnd() * 0.4), rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    if (burnt) {
      // brasas ainda acesas dentro da carcaça queimada
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 ? "rgba(249,115,22,.8)" : "rgba(255,190,80,.85)";
        ctx.beginPath();
        ctx.arc((rnd() - 0.5) * L * 0.7, (rnd() - 0.5) * T * 0.6, 1.3 + rnd() * 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // riscos e poeira no teto
    ctx.strokeStyle = "rgba(240,240,240,.3)";
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 3; i++) {
      const sx = (rnd() - 0.5) * L * 0.8;
      const sy2 = (rnd() - 0.5) * T * 0.8;
      ctx.beginPath();
      ctx.moveTo(sx, sy2);
      ctx.lineTo(sx + 12 + rnd() * 22, sy2 + (rnd() - 0.5) * 8);
      ctx.stroke();
    }
    ctx.restore();
    // para-choques, faróis (um pode estar queimado) e lanternas
    ctx.fillStyle = "#3f454e";
    this.roundRect(L / 2 - 5, -T * 0.42, 6, T * 0.84, 3);
    ctx.fill();
    this.roundRect(-L / 2 - 1, -T * 0.42, 6, T * 0.84, 3);
    ctx.fill();
    [-1, 1].forEach((sy, i) => {
      const broken = burnt || i === brokenLight;
      ctx.fillStyle = broken ? "#23262c" : "#f3e2ac";
      ctx.beginPath();
      ctx.arc(L / 2 - 8, sy * T * 0.3, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = broken ? "#101216" : "#8a7a4a";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = burnt || i === (brokenLight + 1) % 3 ? "#571d1d" : "#b91c1c";
      this.roundRect(-L / 2 + 2, sy * T * 0.3 - 4.5, 5, 9, 2);
      ctx.fill();
    });
    ctx.strokeStyle = "rgba(10,10,12,.65)";
    ctx.lineWidth = 2.5;
    this.roundRect(-L / 2, -T / 2, L, T, rad);
    ctx.stroke();
    ctx.restore();
  }

  // Pilha de pneus velhos: cobertura pequena do ferro-velho
  private drawTires(o: Obstacle) {
    const ctx = this.ctx;
    const rnd = seededRand(5000 + o.id * 31);
    ctx.save();
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
    ctx.fillStyle = "rgba(0,0,0,.4)";
    ctx.beginPath();
    ctx.ellipse(4, 7, o.w * 0.52, o.h * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
    const tire = (tx: number, ty: number, r: number, top: boolean) => {
      ctx.fillStyle = top ? "#22262c" : "#191c20";
      ctx.beginPath();
      ctx.arc(tx, ty, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#33383f";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,.09)";
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(tx, ty, r - 3.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#101216";
      ctx.beginPath();
      ctx.arc(tx, ty, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#3a4048";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#05070a";
      ctx.beginPath();
      ctx.arc(tx, ty, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    };
    tire(-13, -12, 17, false);
    tire(14, -10, 16, false);
    tire(-11, 14, 16, false);
    tire(14, 13, 17, false);
    tire(1, 0, 15.5, true);
    // terra e ferrugem nos pneus
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = `rgba(146,102,58,${0.25 + rnd() * 0.3})`;
      ctx.beginPath();
      ctx.ellipse((rnd() - 0.5) * o.w * 0.8, (rnd() - 0.5) * o.h * 0.8, 2 + rnd() * 4, 1.5 + rnd() * 3, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Pedaço de prédio quebrado visto de cima (pós-apocalipse):
  // laje de concreto rachada, janelas estouradas (umas ainda com
  // fogo dentro), vergalhão torto saindo das bordas e entulho por
  // cima. Destrutível: racha mais conforme apanha, igual tijolo.
  private drawRuin(o: Obstacle) {
    const ctx = this.ctx;
    const rnd = seededRand(7000 + o.id * 53);
    // sombra comprida, como prédio caído no fim da tarde
    ctx.fillStyle = "rgba(0,0,0,.45)";
    this.roundRect(o.x + 6, o.y + 9, o.w, o.h, 5);
    ctx.fill();
    const g = ctx.createLinearGradient(o.x, o.y, o.x + o.w, o.y + o.h);
    g.addColorStop(0, "#7a6a58");
    g.addColorStop(0.55, "#5d5042");
    g.addColorStop(1, "#41372c");
    ctx.fillStyle = g;
    this.roundRect(o.x, o.y, o.w, o.h, 5);
    ctx.fill();
    ctx.save();
    this.roundRect(o.x, o.y, o.w, o.h, 5);
    ctx.clip();
    // laje interna mais clara, deslocada (andar que desabou torto)
    ctx.fillStyle = "rgba(196,178,152,.16)";
    this.roundRect(o.x + 7, o.y + 7, o.w - 20, o.h - 20, 4);
    ctx.fill();
    // grade de vigas/andares
    ctx.strokeStyle = "rgba(30,24,18,.45)";
    ctx.lineWidth = 2;
    const step = 34;
    for (let gx = o.x + step; gx < o.x + o.w - 4; gx += step) {
      ctx.beginPath();
      ctx.moveTo(gx, o.y + 3);
      ctx.lineTo(gx, o.y + o.h - 3);
      ctx.stroke();
    }
    for (let gy = o.y + step; gy < o.y + o.h - 4; gy += step) {
      ctx.beginPath();
      ctx.moveTo(o.x + 3, gy);
      ctx.lineTo(o.x + o.w - 3, gy);
      ctx.stroke();
    }
    // janelas estouradas: buracos escuros, alguns com fogo dentro
    const cols = Math.max(1, Math.floor(o.w / step));
    const rows = Math.max(1, Math.floor(o.h / step));
    for (let cxI = 0; cxI < cols; cxI++) {
      for (let cyI = 0; cyI < rows; cyI++) {
        if (rnd() < 0.38) continue;
        const wx = o.x + 8 + cxI * step + rnd() * 4;
        const wy = o.y + 8 + cyI * step + rnd() * 4;
        const ww = Math.min(18, o.w - 16);
        const wh = Math.min(15, o.h - 16);
        if (ww < 7 || wh < 6) continue;
        const burning = rnd() < 0.3;
        ctx.fillStyle = burning ? "#3a1607" : "#17120e";
        ctx.fillRect(wx, wy, ww, wh);
        if (burning) {
          const fg = ctx.createRadialGradient(
            wx + ww / 2, wy + wh / 2, 1, wx + ww / 2, wy + wh / 2, ww * 0.75,
          );
          fg.addColorStop(0, "rgba(255,190,80,.95)");
          fg.addColorStop(0.55, "rgba(249,115,22,.75)");
          fg.addColorStop(1, "rgba(154,52,18,0)");
          ctx.fillStyle = fg;
          ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
        } else {
          ctx.fillStyle = "rgba(255,255,255,.10)";
          ctx.fillRect(wx, wy, ww, 2.5);
        }
        ctx.strokeStyle = "rgba(20,15,10,.8)";
        ctx.lineWidth = 1.6;
        ctx.strokeRect(wx, wy, ww, wh);
      }
    }
    // manchas de queimado e poeira
    for (let i = 0; i < 7; i++) {
      const px = o.x + rnd() * o.w;
      const py = o.y + rnd() * o.h;
      const pr = 12 + rnd() * 30;
      ctx.fillStyle = i % 2 ? "rgba(12,9,7,.30)" : "rgba(214,196,168,.14)";
      ctx.beginPath();
      ctx.ellipse(px, py, pr, pr * 0.55, rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // rachaduras atravessando a laje
    ctx.strokeStyle = "rgba(24,18,12,.75)";
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 3; i++) {
      let px = o.x + rnd() * o.w;
      let py = o.y + rnd() * o.h;
      ctx.beginPath();
      ctx.moveTo(px, py);
      for (let k = 0; k < 4; k++) {
        px += (rnd() - 0.5) * o.w * 0.45;
        py += (rnd() - 0.5) * o.h * 0.45;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    // entulho jogado por cima da laje
    for (let i = 0; i < 12; i++) {
      const px = o.x + 5 + rnd() * (o.w - 10);
      const py = o.y + 5 + rnd() * (o.h - 10);
      const s = 3 + rnd() * 7;
      ctx.fillStyle = ["#8a7a66", "#6e5f4e", "#9c8a72", "#7c4a2e"][i % 4] as string;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rnd() * Math.PI);
      ctx.fillRect(-s / 2, -s / 3, s, s * 0.66);
      ctx.restore();
    }
    // dano de tiro: escurece e racha mais (igual tijolo)
    const dmg = 1 - o.hp / o.maxHp;
    if (dmg > 0) {
      ctx.fillStyle = `rgba(30,20,12,${0.15 + dmg * 0.35})`;
      ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.strokeStyle = "rgba(15,10,6,.9)";
      ctx.lineWidth = 2.2;
      const cxm = o.x + o.w / 2;
      const cym = o.y + o.h / 2;
      ctx.beginPath();
      ctx.moveTo(cxm - o.w * 0.34, cym - o.h * 0.3);
      ctx.lineTo(cxm - o.w * 0.1, cym + o.h * 0.05);
      ctx.lineTo(cxm + o.w * 0.14, cym - o.h * 0.16);
      ctx.lineTo(cxm + o.w * 0.36, cym + o.h * 0.28);
      if (dmg > 0.5) {
        ctx.moveTo(cxm, cym);
        ctx.lineTo(cxm - o.w * 0.2, cym + o.h * 0.4);
        ctx.moveTo(cxm + o.w * 0.14, cym - o.h * 0.16);
        ctx.lineTo(cxm + o.w * 0.24, cym - o.h * 0.44);
      }
      ctx.stroke();
    }
    ctx.restore();
    // borda quebrada + vergalhões tortos saindo
    ctx.strokeStyle = "#2c241b";
    ctx.lineWidth = 2.5;
    this.roundRect(o.x, o.y, o.w, o.h, 5);
    ctx.stroke();
    ctx.strokeStyle = "#9a5a30";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      const side = Math.floor(rnd() * 4);
      const t = 0.12 + rnd() * 0.76;
      const bx = side === 0 ? o.x + o.w * t : side === 1 ? o.x + o.w * t : side === 2 ? o.x : o.x + o.w;
      const by = side === 0 ? o.y : side === 1 ? o.y + o.h : o.y + o.h * t;
      const dx = side === 2 ? -1 : side === 3 ? 1 : (rnd() - 0.5) * 0.9;
      const dy = side === 0 ? -1 : side === 1 ? 1 : (rnd() - 0.5) * 0.9;
      const len = 7 + rnd() * 9;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + dx * len, by + dy * len);
      ctx.lineTo(bx + dx * len + (rnd() - 0.5) * 7, by + dy * len + (rnd() - 0.5) * 7);
      ctx.stroke();
    }
    ctx.lineCap = "butt";
  }

  // Pilha de escombros (pós-apocalipse): monte de concreto quebrado,
  // tijolo, viga torta e poeira — indestrutível, igual caixa/concreto.
  private drawRubble(o: Obstacle) {
    const ctx = this.ctx;
    const rnd = seededRand(9000 + o.id * 41);
    ctx.save();
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
    // sombra e base do monte
    ctx.fillStyle = "rgba(0,0,0,.45)";
    ctx.beginPath();
    ctx.ellipse(5, 8, o.w * 0.54, o.h * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(-o.w * 0.12, -o.h * 0.16, 6, 0, 0, Math.max(o.w, o.h) * 0.62);
    g.addColorStop(0, "#8d7c66");
    g.addColorStop(0.6, "#66573f");
    g.addColorStop(1, "#453a2c");
    ctx.fillStyle = g;
    ctx.beginPath();
    const bumps = 11;
    for (let i = 0; i <= bumps; i++) {
      const a = (i / bumps) * Math.PI * 2;
      const rr = 0.86 + rnd() * 0.2;
      const px = Math.cos(a) * o.w * 0.5 * rr;
      const py = Math.sin(a) * o.h * 0.5 * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(28,21,14,.8)";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // pedaços de concreto e tijolo espalhados no monte
    const chunkColors = ["#9c8a72", "#7d6c56", "#b09a7c", "#8a5a38", "#6e5f4e", "#a8542f"];
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * 0.82;
      const px = Math.cos(a) * o.w * 0.5 * d;
      const py = Math.sin(a) * o.h * 0.5 * d;
      const s = 5 + rnd() * 13;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rnd() * Math.PI);
      ctx.fillStyle = "rgba(0,0,0,.3)";
      ctx.fillRect(-s / 2 + 1.5, -s / 3 + 2, s, s * 0.66);
      ctx.fillStyle = chunkColors[i % chunkColors.length] as string;
      ctx.fillRect(-s / 2, -s / 3, s, s * 0.66);
      ctx.fillStyle = "rgba(255,244,220,.20)";
      ctx.fillRect(-s / 2, -s / 3, s, s * 0.22);
      ctx.restore();
    }
    // viga de ferro torta atravessada
    ctx.strokeStyle = "#33302c";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    const va = rnd() * Math.PI;
    const vx = Math.cos(va) * o.w * 0.36;
    const vy = Math.sin(va) * o.h * 0.36;
    ctx.beginPath();
    ctx.moveTo(-vx, -vy);
    ctx.quadraticCurveTo((rnd() - 0.5) * 18, (rnd() - 0.5) * 18, vx, vy);
    ctx.stroke();
    ctx.strokeStyle = "rgba(178,102,52,.65)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-vx, -vy - 1.5);
    ctx.quadraticCurveTo(0, -3, vx, vy - 1.5);
    ctx.stroke();
    ctx.lineCap = "butt";
    // centro queimado com brasas acesas
    ctx.fillStyle = "rgba(14,10,7,.5)";
    ctx.beginPath();
    ctx.ellipse(0, 0, o.w * 0.22, o.h * 0.2, rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = i % 2 ? "rgba(249,115,22,.85)" : "rgba(255,190,80,.9)";
      ctx.beginPath();
      ctx.arc((rnd() - 0.5) * o.w * 0.34, (rnd() - 0.5) * o.h * 0.3, 1.4 + rnd() * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Navio pirata atravessado no centro do porto, visto de
  // cima: casco de madeira escura com filete dourado, convés
  // de tábuas, cabine na popa, dois mastros com vergas e vela
  // enrolada, canhões nas laterais e lanternas acesas.
  // Indestrutível: é o cover grande da arena.
  private drawShip(o: Obstacle) {
    const ctx = this.ctx;
    const rnd = seededRand(21000 + o.id * 71);
    const cx = o.x + o.w / 2;
    const cy = o.y + o.h / 2;
    // sombra no cais/água
    ctx.fillStyle = "rgba(0,0,0,.5)";
    ctx.beginPath();
    ctx.ellipse(cx + 8, cy + 12, o.w * 0.52, o.h * 0.54, 0, 0, Math.PI * 2);
    ctx.fill();
    // casco: popa achatada à esquerda, proa apontada à direita
    const hull = (inset: number) => {
      const x0 = o.x + inset;
      const x1 = o.x + o.w - inset;
      const y0 = o.y + inset;
      const y1 = o.y + o.h - inset;
      ctx.beginPath();
      ctx.moveTo(x0 + 26, y0);
      ctx.lineTo(x1 - 64, y0);
      ctx.quadraticCurveTo(x1 - 8, y0 + 8, x1, cy);
      ctx.quadraticCurveTo(x1 - 8, y1 - 8, x1 - 64, y1);
      ctx.lineTo(x0 + 26, y1);
      ctx.quadraticCurveTo(x0, y1 - 14, x0, cy);
      ctx.quadraticCurveTo(x0, y0 + 14, x0 + 26, y0);
      ctx.closePath();
    };
    const hg = ctx.createLinearGradient(o.x, o.y, o.x, o.y + o.h);
    hg.addColorStop(0, "#4a2f1a");
    hg.addColorStop(0.5, "#2e1d10");
    hg.addColorStop(1, "#1d120a");
    ctx.fillStyle = hg;
    hull(2);
    ctx.fill();
    ctx.strokeStyle = "#c9973f";
    ctx.lineWidth = 3.4;
    ctx.stroke();
    // convés de tábuas
    ctx.save();
    hull(15);
    ctx.clip();
    const dg = ctx.createLinearGradient(o.x, o.y, o.x, o.y + o.h);
    dg.addColorStop(0, "#9a6c38");
    dg.addColorStop(0.5, "#7c5327");
    dg.addColorStop(1, "#5d3d1e");
    ctx.fillStyle = dg;
    ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.strokeStyle = "rgba(52,34,16,.55)";
    ctx.lineWidth = 2;
    for (let py = o.y + 13; py < o.y + o.h; py += 13) {
      ctx.beginPath();
      ctx.moveTo(o.x, py);
      ctx.lineTo(o.x + o.w, py);
      ctx.stroke();
    }
    for (let i = 0; i < 22; i++) {
      ctx.fillStyle = `rgba(60,38,18,${0.1 + rnd() * 0.18})`;
      ctx.fillRect(o.x + rnd() * o.w, o.y + rnd() * o.h, 4 + rnd() * 14, 2 + rnd() * 3);
    }
    // canhões enfileirados nas duas laterais do convés
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const px = o.x + 74 + i * 42;
        const py = cy + side * (o.h / 2 - 24);
        ctx.fillStyle = "#171a1f";
        ctx.beginPath();
        ctx.arc(px, py, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#c9973f";
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.fillStyle = "#3a3f46";
        ctx.fillRect(px - 3, py + side * 5, 6, side * 9);
      }
    }
    // carga no convés: barris e caixotes pintados
    for (const [bx, by] of [[0.24, 0.3], [0.3, 0.72], [0.82, 0.68]] as const) {
      ctx.fillStyle = "#8f6535";
      ctx.beginPath();
      ctx.arc(o.x + o.w * bx, o.y + o.h * by, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#3a3f46";
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = "rgba(20,12,6,.9)";
    ctx.lineWidth = 2.4;
    hull(15);
    ctx.stroke();
    // cabine da popa com telhado e janelinhas acesas
    const cabX = o.x + 22;
    const cabW = 58;
    ctx.fillStyle = "rgba(0,0,0,.4)";
    this.roundRect(cabX + 4, o.y + 24, cabW, o.h - 40, 6);
    ctx.fill();
    const cg = ctx.createLinearGradient(cabX, o.y, cabX + cabW, o.y);
    cg.addColorStop(0, "#6e4525");
    cg.addColorStop(1, "#4a2c14");
    ctx.fillStyle = cg;
    this.roundRect(cabX, o.y + 20, cabW, o.h - 40, 6);
    ctx.fill();
    ctx.strokeStyle = "#c9973f";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = "rgba(255,205,110,.95)";
      ctx.fillRect(cabX + 10 + i * 17, cy - 7, 10, 14);
      ctx.strokeStyle = "rgba(30,18,8,.85)";
      ctx.lineWidth = 1.4;
      ctx.strokeRect(cabX + 10 + i * 17, cy - 7, 10, 14);
    }
    // mastros com verga, vela enrolada e cordas até o casco
    for (const fx of [0.42, 0.68]) {
      const mx = o.x + o.w * fx;
      ctx.strokeStyle = "rgba(24,16,10,.75)";
      ctx.lineWidth = 1.6;
      for (const [rx, ry] of [[o.x + 30, o.y + 12], [o.x + 30, o.y + o.h - 12], [o.x + o.w - 34, o.y + 14], [o.x + o.w - 34, o.y + o.h - 14]] as const) {
        ctx.beginPath();
        ctx.moveTo(mx, cy);
        ctx.lineTo(rx, ry);
        ctx.stroke();
      }
      // verga atravessada com a vela creme enrolada nela
      ctx.strokeStyle = "#3d2812";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(mx, o.y + 12);
      ctx.lineTo(mx, o.y + o.h - 12);
      ctx.stroke();
      ctx.lineCap = "butt";
      const sg = ctx.createLinearGradient(mx - 8, 0, mx + 8, 0);
      sg.addColorStop(0, "#d8c8a4");
      sg.addColorStop(0.5, "#f4ecd6");
      sg.addColorStop(1, "#c9b48c");
      ctx.fillStyle = sg;
      this.roundRect(mx - 7, o.y + 18, 14, o.h - 36, 7);
      ctx.fill();
      ctx.strokeStyle = "rgba(130,106,66,.7)";
      ctx.lineWidth = 1.8;
      ctx.stroke();
      for (let py = o.y + 34; py < o.y + o.h - 24; py += 22) {
        ctx.beginPath();
        ctx.moveTo(mx - 7, py);
        ctx.lineTo(mx + 7, py);
        ctx.stroke();
      }
      // mastro e cesto da gávea no centro
      ctx.fillStyle = "#5d3a1e";
      ctx.beginPath();
      ctx.arc(mx, cy, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#c9973f";
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fillStyle = "#2c1c0e";
      ctx.beginPath();
      ctx.arc(mx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    // bandeira preta com âncora dourada no mastro principal
    const flagX = o.x + o.w * 0.42;
    ctx.fillStyle = "#101318";
    ctx.beginPath();
    ctx.moveTo(flagX, cy - 4);
    ctx.quadraticCurveTo(flagX - 30, cy - 16, flagX - 52, cy - 6);
    ctx.quadraticCurveTo(flagX - 30, cy + 4, flagX, cy + 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(201,151,63,.8)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.strokeStyle = "#f5c04e";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(flagX - 30, cy - 8);
    ctx.lineTo(flagX - 30, cy + 3);
    ctx.moveTo(flagX - 36, cy - 4);
    ctx.lineTo(flagX - 24, cy - 4);
    ctx.moveTo(flagX - 38, cy - 1);
    ctx.quadraticCurveTo(flagX - 38, cy + 5, flagX - 30, cy + 5);
    ctx.quadraticCurveTo(flagX - 22, cy + 5, flagX - 22, cy - 1);
    ctx.stroke();
    ctx.lineCap = "butt";
    // lanternas da popa e da proa + nome no casco
    for (const [lx, ly] of [[o.x + 18, cy], [o.x + o.w - 24, cy]] as const) {
      const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 17);
      glow.addColorStop(0, "rgba(255,205,110,.95)");
      glow.addColorStop(1, "rgba(255,170,60,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lx, ly, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffe3a3";
      ctx.beginPath();
      ctx.arc(lx, ly, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#f5c04e";
    ctx.font = "900 14px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("PORTO PIRATA", cx + 18, o.y + o.h - 9);
    ctx.textBaseline = "alphabetic";
  }

  // Plataforma de madeira do cais vista de cima: deck de
  // tábuas com borda dourada, postes nos cantos, corda de
  // proteção e lanterna. Destrutível: escurece e racha
  // conforme apanha, igual parede.
  private drawPlatform(o: Obstacle) {
    const ctx = this.ctx;
    const rnd = seededRand(23000 + o.id * 59);
    const frac = clamp(o.hp / o.maxHp, 0, 1);
    ctx.fillStyle = "rgba(0,0,0,.48)";
    this.roundRect(o.x + 7, o.y + 10, o.w, o.h, 7);
    ctx.fill();
    // postes de sustentação aparecendo nas bordas
    ctx.fillStyle = "#3d2812";
    for (const [px, py] of [[6, 6], [o.w - 6, 6], [6, o.h - 6], [o.w - 6, o.h - 6], [o.w / 2, 5], [o.w / 2, o.h - 5]] as const) {
      ctx.beginPath();
      ctx.arc(o.x + px, o.y + py, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    // deck de tábuas azuladas de madeira molhada
    const g = ctx.createLinearGradient(o.x, o.y, o.x, o.y + o.h);
    g.addColorStop(0, "#7a5a34");
    g.addColorStop(0.5, "#66482a");
    g.addColorStop(1, "#4e3620");
    ctx.fillStyle = g;
    this.roundRect(o.x, o.y, o.w, o.h, 7);
    ctx.fill();
    ctx.save();
    this.roundRect(o.x, o.y, o.w, o.h, 7);
    ctx.clip();
    ctx.strokeStyle = "rgba(38,24,12,.6)";
    ctx.lineWidth = 2;
    for (let px = o.x + 16; px < o.x + o.w; px += 16) {
      ctx.beginPath();
      ctx.moveTo(px, o.y);
      ctx.lineTo(px, o.y + o.h);
      ctx.stroke();
    }
    // brilho molhado azulado do porto sobre as tábuas
    const sheen = ctx.createLinearGradient(o.x, o.y, o.x + o.w, o.y + o.h);
    sheen.addColorStop(0, "rgba(96,165,220,.20)");
    sheen.addColorStop(0.5, "rgba(96,165,220,0)");
    sheen.addColorStop(1, "rgba(30,80,130,.22)");
    ctx.fillStyle = sheen;
    ctx.fillRect(o.x, o.y, o.w, o.h);
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = `rgba(44,28,14,${0.12 + rnd() * 0.2})`;
      ctx.fillRect(o.x + rnd() * o.w, o.y + rnd() * o.h, 3 + rnd() * 12, 2 + rnd() * 3);
    }
    // dano: escurece e racha as tábuas
    if (frac < 0.85) {
      ctx.fillStyle = `rgba(18,12,7,${(0.85 - frac) * 0.55})`;
      ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.strokeStyle = "rgba(14,9,5,.8)";
      ctx.lineWidth = 2;
      const cracks = Math.round((1 - frac) * 8);
      for (let i = 0; i < cracks; i++) {
        let cxp = o.x + rnd() * o.w;
        let cyp = o.y + rnd() * o.h;
        ctx.beginPath();
        ctx.moveTo(cxp, cyp);
        for (let k = 0; k < 3; k++) {
          cxp += (rnd() - 0.5) * 40;
          cyp += (rnd() - 0.5) * 40;
          ctx.lineTo(cxp, cyp);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
    // borda dourada e corda de proteção com postes
    ctx.strokeStyle = "#c9973f";
    ctx.lineWidth = 3;
    this.roundRect(o.x + 2, o.y + 2, o.w - 4, o.h - 4, 6);
    ctx.stroke();
    ctx.strokeStyle = "rgba(232,220,192,.85)";
    ctx.lineWidth = 2.4;
    for (const sideY of [o.y + 10, o.y + o.h - 10]) {
      ctx.beginPath();
      for (let px = o.x + 12; px < o.x + o.w - 12; px += 34) {
        ctx.moveTo(px, sideY);
        ctx.quadraticCurveTo(px + 17, sideY + 6, Math.min(px + 34, o.x + o.w - 12), sideY);
      }
      ctx.stroke();
    }
    ctx.fillStyle = "#3d2812";
    for (let px = o.x + 12; px <= o.x + o.w - 10; px += 34) {
      for (const py of [o.y + 10, o.y + o.h - 10]) {
        ctx.beginPath();
        ctx.arc(px, py, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // lanterna dourada num canto da plataforma
    const lx = o.x + o.w - 18;
    const ly = o.y + 18;
    const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 16);
    glow.addColorStop(0, "rgba(255,205,110,.9)");
    glow.addColorStop(1, "rgba(255,170,60,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lx, ly, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffe3a3";
    ctx.beginPath();
    ctx.arc(lx, ly, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Caixote de madeira do porto: tábuas com reforço em X e
  // pregos nos cantos. Destrutível, racha conforme apanha.
  private drawCrate(o: Obstacle) {
    const ctx = this.ctx;
    const rnd = seededRand(13000 + o.id * 37);
    const frac = clamp(o.hp / o.maxHp, 0, 1);
    ctx.fillStyle = "rgba(0,0,0,.42)";
    this.roundRect(o.x + 4, o.y + 6, o.w, o.h, 5);
    ctx.fill();
    const g = ctx.createLinearGradient(o.x, o.y, o.x, o.y + o.h);
    g.addColorStop(0, "#b07f47");
    g.addColorStop(1, "#8a5f31");
    ctx.fillStyle = g;
    this.roundRect(o.x, o.y, o.w, o.h, 5);
    ctx.fill();
    ctx.save();
    this.roundRect(o.x, o.y, o.w, o.h, 5);
    ctx.clip();
    ctx.strokeStyle = "rgba(70,44,18,.55)";
    ctx.lineWidth = 2;
    const rows = Math.max(2, Math.round(o.h / 18));
    for (let i = 1; i < rows; i++) {
      const py = o.y + (o.h / rows) * i;
      ctx.beginPath();
      ctx.moveTo(o.x, py);
      ctx.lineTo(o.x + o.w, py);
      ctx.stroke();
    }
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = `rgba(84,52,22,${0.14 + rnd() * 0.18})`;
      ctx.fillRect(o.x + rnd() * o.w, o.y + rnd() * o.h, 4 + rnd() * 12, 2 + rnd() * 3);
    }
    if (frac < 0.8) {
      ctx.fillStyle = `rgba(26,16,8,${(0.8 - frac) * 0.6})`;
      ctx.fillRect(o.x, o.y, o.w, o.h);
    }
    ctx.restore();
    // moldura e X de reforço
    ctx.strokeStyle = "#6e4a24";
    ctx.lineWidth = 5;
    this.roundRect(o.x + 3, o.y + 3, o.w - 6, o.h - 6, 4);
    ctx.stroke();
    ctx.strokeStyle = "rgba(110,74,36,.9)";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(o.x + 6, o.y + 6);
    ctx.lineTo(o.x + o.w - 6, o.y + o.h - 6);
    ctx.moveTo(o.x + o.w - 6, o.y + 6);
    ctx.lineTo(o.x + 6, o.y + o.h - 6);
    ctx.stroke();
    ctx.fillStyle = "#3d2812";
    for (const [nx, ny] of [[9, 9], [o.w - 9, 9], [9, o.h - 9], [o.w - 9, o.h - 9]] as const) {
      ctx.beginPath();
      ctx.arc(o.x + nx, o.y + ny, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Pilha de barris do porto vista de cima: tampas de madeira
  // com aro de ferro. Indestrutível, igual pneu/concreto.
  private drawBarrel(o: Obstacle) {
    const ctx = this.ctx;
    const rnd = seededRand(15000 + o.id * 43);
    ctx.save();
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
    ctx.fillStyle = "rgba(0,0,0,.42)";
    ctx.beginPath();
    ctx.ellipse(4, 7, o.w * 0.52, o.h * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
    const barrel = (bx: number, by: number, r: number) => {
      const g = ctx.createRadialGradient(bx - r * 0.3, by - r * 0.3, 2, bx, by, r);
      g.addColorStop(0, "#b5854e");
      g.addColorStop(0.75, "#8f6535");
      g.addColorStop(1, "#6e4a24");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
      // aduelas da tampa
      ctx.save();
      ctx.beginPath();
      ctx.arc(bx, by, r - 1, 0, Math.PI * 2);
      ctx.clip();
      ctx.strokeStyle = "rgba(70,44,18,.55)";
      ctx.lineWidth = 1.8;
      for (let px = bx - r + 7; px < bx + r; px += 7) {
        ctx.beginPath();
        ctx.moveTo(px, by - r);
        ctx.lineTo(px, by + r);
        ctx.stroke();
      }
      ctx.restore();
      // aro de ferro e tampinha
      ctx.strokeStyle = "#3a3f46";
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.arc(bx, by, r - 1.7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#5d3a1e";
      ctx.beginPath();
      ctx.arc(bx + r * 0.34, by - r * 0.3, 3, 0, Math.PI * 2);
      ctx.fill();
    };
    barrel(-14, -13, 17);
    barrel(15, -11, 16);
    barrel(-12, 15, 16);
    barrel(14, 14, 17);
    barrel(1, 0, 15);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = `rgba(120,84,40,${0.25 + rnd() * 0.3})`;
      ctx.beginPath();
      ctx.ellipse((rnd() - 0.5) * o.w * 0.8, (rnd() - 0.5) * o.h * 0.8, 2 + rnd() * 4, 1.5 + rnd() * 3, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Canhão do porto visto de cima: base de madeira, rodas,
  // cano de ferro com anéis dourados apontado pro centro da
  // arena e pilha de balas ao lado. Indestrutível.
  private drawCannon(o: Obstacle) {
    const ctx = this.ctx;
    const cx = o.x + o.w / 2;
    const cy = o.y + o.h / 2;
    // cano apontado pro centro do cais
    const dir = cx < AW / 2 ? 1 : -1;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(dir, 1);
    ctx.fillStyle = "rgba(0,0,0,.45)";
    ctx.beginPath();
    ctx.ellipse(5, 9, o.w * 0.52, o.h * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
    // base redonda de pedra/madeira do posto do canhão
    const bg = ctx.createRadialGradient(-8, -8, 4, 0, 0, o.w * 0.5);
    bg.addColorStop(0, "#5b6b7d");
    bg.addColorStop(0.75, "#3d4a5a");
    bg.addColorStop(1, "#27313e");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(0, 0, o.w * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#c9973f";
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.strokeStyle = "rgba(16,24,34,.55)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * o.w * 0.2, Math.sin(a) * o.w * 0.2);
      ctx.lineTo(Math.cos(a) * o.w * 0.47, Math.sin(a) * o.w * 0.47);
      ctx.stroke();
    }
    // carreta de madeira e rodas
    ctx.fillStyle = "#6e4a24";
    this.roundRect(-26, -17, 44, 34, 6);
    ctx.fill();
    ctx.strokeStyle = "rgba(40,26,12,.85)";
    ctx.lineWidth = 2.4;
    ctx.stroke();
    for (const wy of [-21, 21]) {
      ctx.fillStyle = "#4a3018";
      ctx.beginPath();
      ctx.arc(-8, wy, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#2c1c0e";
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.strokeStyle = "#8a6238";
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        ctx.beginPath();
        ctx.moveTo(-8, wy);
        ctx.lineTo(-8 + Math.cos(a) * 9, wy + Math.sin(a) * 9);
        ctx.stroke();
      }
    }
    // cano de ferro afunilando pra boca, anéis dourados
    const barrelG = ctx.createLinearGradient(0, -11, 0, 11);
    barrelG.addColorStop(0, "#4b5563");
    barrelG.addColorStop(0.45, "#1f242c");
    barrelG.addColorStop(1, "#0d1015");
    ctx.fillStyle = barrelG;
    ctx.beginPath();
    ctx.moveTo(-24, -10);
    ctx.lineTo(30, -6.5);
    ctx.lineTo(30, 6.5);
    ctx.lineTo(-24, 10);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,.8)";
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = "#c9973f";
    for (const [rx, rh] of [[-16, 10.6], [2, 9.2], [24, 7.6]] as const) {
      ctx.fillRect(rx - 2.4, -rh, 4.8, rh * 2);
    }
    // boca do cano e culatra
    ctx.fillStyle = "#05070a";
    ctx.beginPath();
    ctx.ellipse(31, 0, 4.6, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f5c04e";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#2c333d";
    ctx.beginPath();
    ctx.arc(-27, 0, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#c9973f";
    ctx.stroke();
    // pilha de balas de canhão ao lado da carreta
    for (const [bx, by, br] of [[-24, 27, 7], [-10, 29, 7], [-17, 19, 6.4]] as const) {
      const ballG = ctx.createRadialGradient(bx - 2, by - 2, 1, bx, by, br);
      ballG.addColorStop(0, "#6b7684");
      ballG.addColorStop(1, "#14181f");
      ctx.fillStyle = ballG;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // escudo curvado sempre virado pro adversário: parede em arco
  // acompanhando o rival (não é mais bolha em volta), visual de
  // vidro azul brilhando — brilho em camadas de traço (sem
  // shadowBlur, pra não pesar no celular), borda luminosa com
  // núcleo branco e reflexo correndo pela parede — com favos e
  // painéis. Tiro batendo faz brilho e ondulação no ponto do
  // impacto; conforme a vida cai, rachaduras aparecem na parede,
  // ela enfraquece e a borda muda de cor (azul -> amarelo ->
  // vermelho piscando). Barrinha acima do soldado mostra a vida
  // que resta.
  private drawShield(p: Player) {
    if (p.dead || !p.shieldOn) return;
    const ctx = this.ctx;
    const grow = Math.min(1, p.shieldAge / 0.18 + 0.25);
    const ease = 1 - Math.pow(1 - Math.min(1, grow), 3);
    const hit = Math.max(0, p.shieldHit) / 0.3;
    const frac = clamp(p.shieldHp / SHIELD_MAX_HP, 0, 1);
    const blink = frac < 0.25 ? 0.65 + 0.35 * Math.sin(this.time * 14) : 1;
    // nasce abrindo o arco e empurrando pra frente; o impacto
    // empurra um pouquinho mais, como se a parede absorvesse o tiro
    const half = SHIELD_HALF * (0.3 + 0.7 * ease);
    const outer = this.shieldR() * (0.8 + 0.2 * ease) + hit * 2.5;
    const inner = outer - (this.shieldR() - this.shieldInnerR());
    const mid = (outer + inner) / 2;
    const edge =
      hit > 0 ? "#ffffff" : frac > 0.5 ? "#7dd3fc" : frac > 0.25 ? "#fbbf24" : "#f87171";
    const bandPath = () => {
      ctx.beginPath();
      ctx.arc(0, 0, outer, -half, half);
      ctx.arc(0, 0, inner, half, -half, true);
      ctx.closePath();
    };
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalAlpha = blink;
    // sombra da parede no chão
    ctx.save();
    ctx.translate(2, 8);
    ctx.rotate(p.shieldAngle);
    ctx.strokeStyle = "rgba(2,6,23,.35)";
    ctx.lineWidth = outer - inner;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, 0, mid, -half, half);
    ctx.stroke();
    ctx.restore();
    // daqui pra frente, +x é o lado do adversário (parede virada pra ele)
    ctx.rotate(p.shieldAngle);
    // halo luminoso em volta da parede: duas camadas de traço
    // largo e transparente (bem mais leve que shadowBlur),
    // respirando devagar e acendendo forte quando bloqueia tiro
    const pulse = 0.78 + 0.22 * Math.sin(this.time * 3 + p.slot * 1.7);
    ctx.lineCap = "round";
    ctx.strokeStyle = edge;
    for (const [w, a] of [
      [15, 0.09],
      [9, 0.15],
    ] as const) {
      ctx.globalAlpha = blink * a * pulse * (1 + hit * 1.6);
      ctx.lineWidth = w + hit * 7;
      ctx.beginPath();
      ctx.arc(0, 0, outer, -half, half);
      ctx.stroke();
    }
    ctx.globalAlpha = blink;
    // corpo de vidro azul (enfraquece conforme a vida cai): fundo
    // azul profundo por dentro, faixa clara no meio e a beirada
    // de fora quase branca, como vidro grosso pegando luz
    const bodyA = 0.45 + 0.55 * frac;
    const g = ctx.createLinearGradient(inner, 0, outer, 0);
    g.addColorStop(0, `rgba(3,105,180,${(0.4 + hit * 0.2) * bodyA})`);
    g.addColorStop(0.35, `rgba(14,165,233,${(0.36 + hit * 0.22) * bodyA})`);
    g.addColorStop(0.68, `rgba(56,189,248,${(0.46 + hit * 0.25) * bodyA})`);
    g.addColorStop(0.88, `rgba(186,230,253,${(0.58 + hit * 0.28) * bodyA})`);
    g.addColorStop(1, `rgba(240,249,255,${(0.78 + hit * 0.22) * bodyA})`);
    ctx.fillStyle = g;
    bandPath();
    ctx.fill();
    // sombra fina por dentro, dando espessura ao vidro
    ctx.strokeStyle = "rgba(2,60,110,.4)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, inner + 1.5, -half, half);
    ctx.stroke();
    // favos, painéis, rachaduras e ondulações recortados pela parede
    ctx.save();
    bandPath();
    ctx.clip();
    ctx.strokeStyle = "rgba(186,230,253,.34)";
    ctx.lineWidth = 1.4;
    const hr = 11;
    for (let row = -5; row <= 5; row++) {
      for (let col = 1; col <= 4; col++) {
        const hx = col * hr * 1.74 + (row % 2 ? hr * 0.87 : 0);
        const hy = row * hr * 1.5;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 + Math.PI / 6;
          const vx = hx + Math.cos(a) * hr;
          const vy = hy + Math.sin(a) * hr;
          if (i === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }
    // divisões dos painéis da parede
    ctx.strokeStyle = "rgba(224,242,254,.4)";
    ctx.lineWidth = 1.6;
    for (const f of [-0.66, -0.33, 0, 0.33, 0.66]) {
      const a = f * half;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
      ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
      ctx.stroke();
    }
    // rachaduras conforme a vida cai (desenho fixo com semente, igual
    // em todo frame): poucas e curtas no começo, muitas e longas
    // quando tá pra quebrar, sempre dentro da parede
    const crackCount = frac < 0.25 ? 7 : frac < 0.5 ? 5 : frac < 0.75 ? 3 : 0;
    if (crackCount > 0) {
      const rng = seededRand(p.slot * 977 + 41);
      ctx.lineCap = "round";
      for (let i = 0; i < crackCount; i++) {
        const a0 = (rng() * 2 - 1) * half * 0.88;
        const r0 = inner + 2 + rng() * (outer - inner - 4);
        const len = (16 + rng() * 22) * (1.15 - frac);
        let cx = Math.cos(a0) * r0;
        let cy = Math.sin(a0) * r0;
        // rachadura corre ao longo da parede, com desvios
        let dir = a0 + Math.PI / 2 + (rng() - 0.5) * 1.4;
        const segs = 3 + Math.floor(rng() * 3);
        ctx.strokeStyle = "rgba(255,255,255,.85)";
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let k = 0; k < segs; k++) {
          dir += (rng() - 0.5) * 1.1;
          cx += Math.cos(dir) * (len / segs);
          cy += Math.sin(dir) * (len / segs);
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
        // galho saindo do meio da rachadura
        ctx.strokeStyle = "rgba(186,230,253,.65)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx * 0.92, cy * 0.92);
        ctx.lineTo(
          cx * 0.92 + Math.cos(dir + 0.9) * len * 0.32,
          cy * 0.92 + Math.sin(dir + 0.9) * len * 0.32,
        );
        ctx.stroke();
      }
    }
    // ondulação dos tiros recentes: faixa acesa espalhando pela
    // parede a partir do impacto, com brilho forte onde a bala bateu
    for (const rip of p.shieldRipples) {
      const age = rip.t / 0.45;
      const local = clamp(angleDiff(rip.a, p.shieldAngle), -half, half);
      const ix = Math.cos(local) * outer * 0.97;
      const iy = Math.sin(local) * outer * 0.97;
      ctx.globalAlpha = blink * (1 - age) * 0.55;
      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = outer - inner;
      ctx.beginPath();
      ctx.arc(0, 0, mid, local - 0.12 - age * 0.55, local + 0.12 + age * 0.55);
      ctx.stroke();
      ctx.globalAlpha = blink * (1 - age) * 0.9;
      ctx.lineWidth = 2.4 * (1 - age) + 0.8;
      ctx.beginPath();
      ctx.arc(ix, iy, 3 + age * 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = blink * (1 - age);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ix, iy, 5.5 * (1 - age) + 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = blink;
    // reflexo de vidro correndo devagar pela parede: um véu largo
    // e fraco, um fio de luz estreito e forte dentro dele e um
    // segundo reflexo fraquinho do outro lado, como luz batendo
    // numa superfície curvada
    const shine = Math.sin(this.time * 2.2 + p.slot * 2) * half * 0.55;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255,255,255,.13)";
    ctx.lineWidth = outer - inner;
    ctx.beginPath();
    ctx.arc(0, 0, mid, shine - 0.36, shine + 0.36);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.42)";
    ctx.lineWidth = (outer - inner) * 0.5;
    ctx.beginPath();
    ctx.arc(0, 0, mid + 2, shine - 0.02, shine + 0.13);
    ctx.stroke();
    ctx.strokeStyle = "rgba(186,230,253,.16)";
    ctx.lineWidth = (outer - inner) * 0.7;
    ctx.beginPath();
    ctx.arc(0, 0, mid, -shine * 0.75 - 0.2, -shine * 0.75 + 0.2);
    ctx.stroke();
    // fio de luz colado na beirada de fora, acompanhando o reflexo
    ctx.strokeStyle = "rgba(255,255,255,.55)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, outer - 3.2, shine - 0.5, shine + 0.5);
    ctx.stroke();
    ctx.restore();
    // borda de fora luminosa: halo macio, fio colorido e núcleo
    // branco no meio, igual tubo de luz; acende forte quando
    // bloqueia e a cor avisa a vida (azul cheio, amarelo metade,
    // vermelho quase quebrando)
    ctx.lineCap = "round";
    ctx.strokeStyle = edge;
    ctx.globalAlpha = blink * 0.3 * pulse * (1 + hit * 1.4);
    ctx.lineWidth = 8.5 + hit * 5;
    ctx.beginPath();
    ctx.arc(0, 0, outer, -half, half);
    ctx.stroke();
    ctx.globalAlpha = blink * (0.9 + hit * 0.1);
    ctx.lineWidth = 3.6 + hit * 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, outer, -half, half);
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.globalAlpha = blink * (0.75 + hit * 0.25);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, outer, -half, half);
    ctx.stroke();
    // borda de dentro: brilho na cor do soldado com fio de vidro
    // claro por cima, pra saber de quem é o escudo
    ctx.strokeStyle = p.color;
    ctx.globalAlpha = blink * 0.28 * pulse;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, inner, -half, half);
    ctx.stroke();
    ctx.globalAlpha = blink * 0.85;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, inner, -half, half);
    ctx.stroke();
    ctx.strokeStyle = "rgba(224,242,254,.65)";
    ctx.globalAlpha = blink;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, inner + 2, -half, half);
    ctx.stroke();
    // nós luminosos nas pontas do arco
    for (const side of [-1, 1]) {
      const ex = Math.cos(side * half) * mid;
      const ey = Math.sin(side * half) * mid;
      ctx.globalAlpha = blink * 0.3 * pulse;
      ctx.fillStyle = edge;
      ctx.beginPath();
      ctx.arc(ex, ey, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = blink;
      ctx.fillStyle = edge;
      ctx.beginPath();
      ctx.arc(ex, ey, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex, ey, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // barrinha de vida do escudo acima do soldado, na tela de quem vê
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalAlpha = 1;
    const bw = 46;
    const by = this.up() > 0 ? this.shieldR() + 10 : -this.shieldR() - 20;
    ctx.fillStyle = "rgba(2,6,23,.78)";
    this.roundRect(-bw / 2 - 1.5, by, bw + 3, 10, 4);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.55)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = frac > 0.5 ? "#38bdf8" : frac > 0.25 ? "#fbbf24" : "#f87171";
    if (frac > 0) {
      this.roundRect(-bw / 2, by + 1.5, bw * frac, 7, 3);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  private drawLaser(p: Player) {
    const ctx = this.ctx;
    const dx = Math.cos(p.aim);
    const dy = Math.sin(p.aim);
    const sx = p.x + dx * 55;
    const sy = p.y + dy * 55;
    let dist = Infinity;
    if (dx > 0) dist = Math.min(dist, (AW - sx) / dx);
    else if (dx < 0) dist = Math.min(dist, -sx / dx);
    if (dy > 0) dist = Math.min(dist, (AH - sy) / dy);
    else if (dy < 0) dist = Math.min(dist, -sy / dy);
    for (const o of this.obstacles) {
      if (!o.dead) dist = Math.min(dist, rayRectDist(sx, sy, dx, dy, o));
    }
    const foe = this.nearestFoe(p);
    if (!foe.dead && this.oppSeenOrBot()) {
      const cx = foe.x - sx;
      const cy = foe.y - sy;
      const along = cx * dx + cy * dy;
      if (along > 0) {
        const perp2 = cx * cx + cy * cy - along * along;
        // escudo do rival virado pra mim: a mira para na parede
        // curva dele, não no soldado
        const hitR = foe.shieldOn && this.shieldCovers(foe, sx, sy) ? this.shieldR() : foe.r;
        if (perp2 < hitR * hitR) {
          dist = Math.min(dist, along - Math.sqrt(hitR * hitR - perp2));
        }
      }
    }
    const wpn = WEAPONS[p.weapon];
    dist = Math.max(0, Math.min(dist, wpn.speed * wpn.life));
    const ex = sx + dx * dist;
    const ey = sy + dy * dist;
    ctx.lineCap = "round";
    // mira na cor do prêmio: azul brilhante no Diamante, dourada no Mestre
    ctx.strokeStyle = p.reward === 2 ? "#facc15" : p.reward === 1 ? "#38bdf8" : p.color;
    ctx.globalAlpha = p.locked ? 0.22 : 0.1;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    if (p.weapon === "escopeta") {
      ctx.globalAlpha = p.locked ? 0.4 : 0.22;
      ctx.lineWidth = 1.8;
      for (const off of [-0.13, 0.13]) {
        const a = p.aim + off;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.cos(a) * dist * 0.94, sy + Math.sin(a) * dist * 0.94);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = p.locked ? 0.95 : 0.45;
    ctx.lineWidth = p.locked ? 2.6 : 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = p.locked ? "#ffffff" : p.reward === 2 ? "#facc15" : p.reward === 1 ? "#38bdf8" : p.color;
    ctx.beginPath();
    ctx.arc(ex, ey, p.locked ? 4.5 : 3.2, 0, Math.PI * 2);
    ctx.fill();
    if (p.locked && !foe.dead && this.oppSeenOrBot()) {
      const rr = foe.r + 8 + Math.sin(this.time * 9) * 1.6;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(foe.x, foe.y, rr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        ctx.moveTo(foe.x + Math.cos(a) * (rr + 2), foe.y + Math.sin(a) * (rr + 2));
        ctx.lineTo(foe.x + Math.cos(a) * (rr + 8), foe.y + Math.sin(a) * (rr + 8));
      }
      ctx.stroke();
    }
  }



  // Desenho da arma na mão (+x é pra frente, pra onde mira):
  // Fuzil AK e Escopeta de sempre, e as submetralhadoras novas
  // com silhueta própria — P40 de tubo longo e carregador reto,
  // MP5 compacta de carregador curvo, P90 bullpup com carregador
  // por cima e Thompson com tambor redondo e madeira. No
  // Diamante a arma fica azul brilhante e no Mestre dourada,
  // qualquer que seja a arma equipada.
  private drawWeapon(
    p: Player,
    master: boolean,
    diamond: boolean,
    rewardColor: string,
    recoil: number,
    detailed: boolean,
  ) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(-recoil, 0);
    if (p.reward > 0) {
      ctx.shadowColor = rewardColor;
      ctx.shadowBlur = master
        ? 28 + Math.sin(this.time * 6 + p.slot) * 8
        : 14 + Math.sin(this.time * 6 + p.slot) * 5;
    }
    // acabamento por visual (só desenho, mesma arma/dano):
    // Gatinho Preto leva arma metálica com contorno claro
    // pra não sumir no pelo preto; Robô Neon leva arminha
    // ciano/neon na mão, combinando com as luzes dele. O
    // prêmio de patente (Diamante azul, Mestre dourado)
    // continua mandando na cor quando tá ativo.
    const blackCat = p.character === "gato-preto" && !master && !diamond;
    const robot = p.character === "robo" && !master;
    if (blackCat) {
      ctx.shadowColor = "rgba(226,232,240,.95)";
      ctx.shadowBlur = 7;
    } else if (robot && !diamond) {
      ctx.shadowColor = "rgba(34,211,238,.9)";
      ctx.shadowBlur = 10;
    }
    const body = master
      ? "#eab308"
      : diamond
        ? "#0284c7"
        : robot
          ? "#164e63"
          : blackCat
            ? "#454f60"
            : "#22262e";
    const light = master
      ? "#fde68a"
      : diamond
        ? "#7dd3fc"
        : robot
          ? "#67e8f9"
          : blackCat
            ? "#e2e8f0"
            : "#39404d";
    const dark = master
      ? "#b45309"
      : diamond
        ? "#0369a1"
        : robot
          ? "#155e75"
          : blackCat
            ? "#232833"
            : "#161a20";
    const wood = master
      ? "#b45309"
      : diamond
        ? "#0369a1"
        : robot
          ? "#0e7490"
          : blackCat
            ? "#5b6b82"
            : "#92400e";
    const gloss = master
      ? "rgba(255,255,255,.5)"
      : blackCat || robot
        ? "rgba(255,255,255,.45)"
        : "rgba(255,255,255,.22)";
    let muzzleX = 40;
    if (p.weapon === "escopeta") {
      muzzleX = 35;
      ctx.fillStyle = body;
      this.roundRect(1, -4, 11, 8, 2.5);
      ctx.fill();
      this.roundRect(9, -5, 15, 10, 2.5);
      ctx.fill();
      ctx.fillRect(23, -3.2, 11, 6.4);
      ctx.fillStyle = light;
      ctx.fillRect(32.5, -4, 3, 8);
      ctx.fillStyle = wood;
      this.roundRect(17, 2.6, 9.5, 5, 2.4);
      ctx.fill();
      ctx.fillStyle = dark;
      ctx.fillRect(12, -8, 5, 3.4);
      if (detailed) {
        ctx.fillStyle = master ? "#fff3b0" : "#d6d3cd";
        ctx.fillRect(14, -8, 1.6, 3.4);
      }
      ctx.fillStyle = gloss;
      ctx.fillRect(10, -4, 13, 1.8);
      if (detailed) {
        // manchas camufladas deserto na escopeta
        ctx.fillStyle = master ? "rgba(254,243,199,.9)" : diamond ? "rgba(186,230,253,.9)" : "rgba(201,168,106,.8)";
        ctx.beginPath();
        ctx.ellipse(14, 1.5, 3.4, 1.9, 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = master ? "rgba(146,64,14,.85)" : diamond ? "rgba(3,105,161,.85)" : "rgba(124,90,51,.85)";
        ctx.beginPath();
        ctx.ellipse(20, -2, 2.8, 1.6, -0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (p.weapon === "p40") {
      // P40: tubo longo, carregador reto comprido, coronha fina
      muzzleX = 38;
      ctx.strokeStyle = dark;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(2, 1.5);
      ctx.lineTo(-6, 4.5);
      ctx.stroke();
      ctx.fillStyle = body;
      this.roundRect(0, -3.2, 26, 6.4, 3.2);
      ctx.fill();
      ctx.fillRect(25, -1.8, 11, 3.6);
      ctx.fillStyle = light;
      ctx.fillRect(34.5, -2.8, 3, 5.6);
      ctx.fillStyle = dark;
      // carregador reto comprido
      this.roundRect(15, 2.6, 5.4, 13, 1.6);
      ctx.fill();
      ctx.fillRect(20, -6.4, 4, 3.4);
      ctx.fillRect(6, 2.8, 4.6, 6.4);
      ctx.fillStyle = gloss;
      ctx.fillRect(2, -2.6, 22, 1.6);
    } else if (p.weapon === "mp5") {
      // MP5: compacta, carregador curvo, mira redondinha
      muzzleX = 37;
      ctx.fillStyle = body;
      this.roundRect(1, -3.6, 12, 7.2, 2.6);
      ctx.fill();
      this.roundRect(11, -4.2, 15, 8.4, 2.6);
      ctx.fill();
      ctx.fillRect(25, -2, 10, 4);
      ctx.fillStyle = light;
      ctx.fillRect(33.5, -3, 3, 6);
      ctx.fillStyle = dark;
      // carregador curvo pra frente
      ctx.beginPath();
      ctx.moveTo(16, 3.6);
      ctx.quadraticCurveTo(17, 10, 21, 13.4);
      ctx.lineTo(25, 11.4);
      ctx.quadraticCurveTo(21.6, 8, 21, 3.6);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(5, 3.2, 4.6, 6.6);
      // mira de anel
      ctx.strokeStyle = dark;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(23, -6.4, 2.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = gloss;
      ctx.fillRect(12, -3.4, 13, 1.7);
    } else if (p.weapon === "p90") {
      // P90: corpo bullpup arredondado, carregador por cima
      muzzleX = 36;
      ctx.fillStyle = body;
      this.roundRect(0, -5.4, 27, 11.4, 5.4);
      ctx.fill();
      ctx.fillRect(26, -1.9, 8.5, 3.8);
      ctx.fillStyle = light;
      ctx.fillRect(33, -2.9, 3, 5.8);
      // carregador translúcido por cima, com balas dentro
      ctx.fillStyle = master ? "rgba(253,230,138,.85)" : diamond ? "rgba(186,230,253,.85)" : "rgba(148,163,184,.75)";
      this.roundRect(4, -8.6, 19, 3.8, 1.8);
      ctx.fill();
      ctx.fillStyle = master ? "#92400e" : "#b45309";
      for (let i = 0; i < 5; i++) ctx.fillRect(6.5 + i * 3.6, -7.8, 1.7, 2.2);
      ctx.fillStyle = dark;
      // empunhadura com buraco (thumbhole) + gatilho
      ctx.beginPath();
      ctx.moveTo(8, 5.4);
      ctx.lineTo(15, 5.4);
      ctx.lineTo(14, 12);
      ctx.lineTo(9.5, 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(19, 5.2, 4.4, 6);
      ctx.fillStyle = gloss;
      ctx.fillRect(3, -4.2, 20, 1.8);
    } else if (p.weapon === "thompson") {
      // Thompson: madeira, tambor redondo e empunhadura vertical
      muzzleX = 39;
      ctx.fillStyle = wood;
      ctx.beginPath();
      ctx.moveTo(3, -2);
      ctx.lineTo(-5, 1.5);
      ctx.lineTo(-4, 6);
      ctx.lineTo(4, 4.4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = body;
      this.roundRect(2, -4, 20, 8, 2.6);
      ctx.fill();
      ctx.fillRect(21, -2.2, 15, 4.4);
      // aletas do cano + compensador na ponta
      ctx.fillStyle = dark;
      for (let i = 0; i < 3; i++) ctx.fillRect(24 + i * 3.4, -3.4, 1.8, 6.8);
      ctx.fillStyle = light;
      ctx.fillRect(35.5, -3.2, 3.4, 6.4);
      // tambor redondo
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.arc(14.5, 8.6, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = light;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(14.5, 8.6, 4.6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = light;
      ctx.beginPath();
      ctx.arc(14.5, 8.6, 1.8, 0, Math.PI * 2);
      ctx.fill();
      // empunhadura vertical de madeira + mira
      ctx.fillStyle = wood;
      this.roundRect(24.5, 2.4, 4.6, 9.5, 2);
      ctx.fill();
      ctx.fillRect(7, 3.6, 4.4, 6.4);
      ctx.fillStyle = dark;
      ctx.fillRect(9, -7.4, 6, 3.6);
      ctx.fillStyle = gloss;
      ctx.fillRect(4, -3.2, 16, 1.7);
    } else {
      // Fuzil AK de sempre
      ctx.fillStyle = body;
      this.roundRect(2, -3.4, 11, 6.8, 2.5);
      ctx.fill();
      this.roundRect(10, -4, 17, 8, 2.5);
      ctx.fill();
      ctx.fillRect(26, -2.1, 13, 4.2);
      ctx.fillStyle = light;
      ctx.fillRect(37.5, -3, 3, 6);
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.moveTo(17, 3.4);
      ctx.lineTo(21.5, 3.4);
      ctx.lineTo(23, 10.5);
      ctx.lineTo(19, 11);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(14.5, -7.5, 7, 3.6);
      if (detailed) {
        ctx.fillStyle = master ? "#fff3b0" : "#d6d3cd";
        ctx.fillRect(17.4, -7.5, 1.6, 3.6);
      }
      ctx.fillStyle = gloss;
      ctx.fillRect(11, -3.2, 15, 1.7);
      if (detailed) {
        // manchas camufladas deserto no fuzil
        ctx.fillStyle = master ? "rgba(254,243,199,.9)" : diamond ? "rgba(186,230,253,.9)" : "rgba(201,168,106,.8)";
        ctx.beginPath();
        ctx.ellipse(15, 1.2, 3.6, 1.9, 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(24, -1.4, 2.6, 1.5, -0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = master ? "rgba(146,64,14,.85)" : diamond ? "rgba(3,105,161,.85)" : "rgba(124,90,51,.85)";
        ctx.beginPath();
        ctx.ellipse(19.5, -2.2, 2.4, 1.4, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (p.muzzle > 0.03) {
      // clarão do cano em camadas (v188): brilho radial que
      // ilumina em volta, estrela de chamas tremulando a cada
      // tiro, miolo branco quente e chaminha dos respiros
      // laterais. No Baixo fica só a estrela simples antiga,
      // sem o brilho que ilumina em volta.
      const fs = (p.weapon === "escopeta" ? 1.7 : p.weapon === "thompson" ? 1.2 : 0.95) * (master ? 1.3 : 1);
      const flick = 0.82 + Math.random() * 0.4;
      const hot = master ? "#facc15" : diamond ? "#38bdf8" : "#fbbf24";
      const pale = master ? "#fef08a" : diamond ? "#bae6fd" : "#fde68a";
      if (this.fxHigh()) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const glow = ctx.createRadialGradient(muzzleX + 4, 0, 1, muzzleX + 4, 0, 30 * fs);
        glow.addColorStop(0, master ? "rgba(250,204,21,.55)" : diamond ? "rgba(56,189,248,.5)" : "rgba(251,191,36,.5)");
        glow.addColorStop(1, "rgba(251,191,36,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(muzzleX + 4, 0, 30 * fs, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // estrela de chamas: ponta longa pra frente, duas pros
      // lados e duas curtinhas pra trás (respiros do cano)
      const spikes: [number, number, number][] = [
        [0, 17, 4.6], [-0.62, 10.5, 3.4], [0.62, 10.5, 3.4],
        [-2.5, 6.5, 2.6], [2.5, 6.5, 2.6],
      ];
      ctx.fillStyle = hot;
      for (const [ang, len, wid] of spikes) {
        const L = len * fs * flick;
        const Wd = wid * fs;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        ctx.beginPath();
        ctx.moveTo(muzzleX - sa * Wd, ca * Wd);
        ctx.lineTo(muzzleX + ca * L, sa * L);
        ctx.lineTo(muzzleX + sa * Wd, -ca * Wd);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = pale;
      ctx.beginPath();
      ctx.moveTo(muzzleX, -3.4 * fs);
      ctx.lineTo(muzzleX + 10 * fs * flick, 0);
      ctx.lineTo(muzzleX, 3.4 * fs);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#fffbeb";
      ctx.beginPath();
      ctx.arc(muzzleX + 2.5, 0, 3.2 * fs, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  private drawPlayer(p: Player) {
    const ctx = this.ctx;
    const speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
    const moving = speed > 24;
    const walkFreq = 15 * clamp(speed / 440, 0.6, 1.4);
    const walkPhase = this.time * walkFreq + p.slot * 2.4;
    const step = moving ? Math.sin(walkPhase) * 4.5 : 0;
    // bob do andar: corpo sobe quando as pernas se cruzam e desce no
    // apoio (passo), parado é só a respiraçãozinha
    const bob = moving
      ? Math.abs(Math.sin(walkPhase)) * 1.4
      : Math.sin(this.time * 3 + p.slot * 2) * 0.5;
    // balanço dos ombros andando (contra-rotação leve do tronco)
    const sway = moving ? Math.sin(walkPhase) * 0.045 : 0;
    const recoil = p.muzzle > 0 ? Math.min(9, p.muzzle * 60) : 0;
    // os dois soldados iguais ao da foto, de capacete militar
    // camuflado: camiseta e máscara pretas,
    // calça camuflada deserto, cinto e botas marrons, luvas pretas.
    // O que diferencia um do outro é só o anel azul/vermelho na base.
    // No mesmo celular o soldado é desenhado maior, junto com a área
    // de acerto dele (p.r), pros dois enxergarem bem na mesma tela.
    const bodyK = this.opts.mode === "local" ? 1.22 : 1;
    // prêmio de patente: Mestre = personagem bem dourado e
    // brilhando forte, com halo dourado, coroa e arma dourada;
    // Diamante = soldado normal, arma azul brilhante
    const master = p.reward === 2;
    const diamond = p.reward === 1;
    // Soldado Verde: roupa verde inteira (camiseta, calça
    // camuflada da mata, máscara, mochila e botas verdes);
    // no Mestre o dourado do prêmio cobre ele igual ao Bravo.
    // Os dois de capacete militar camuflado: o do Bravo no
    // tom deserto da calça, o do Verde no verde da mata
    // (no Mestre quem aparece é a coroa do prêmio)
    const green = p.character === "soldado-verde";
    const helmet = green ? "#2f6b34" : "#a3905f";
    const helmetDark = green ? "#1e4d24" : "#6e5c3a";
    const helmetLight = green ? "#65a30d" : "#c8b280";
    const helmetBlotch = green ? "#1a3d1e" : "#7c6540";
    const rewardColor = master ? "#facc15" : "#38bdf8";
    // sombra projetada no chão (v188, só no Alto): camadas
    // deslocadas na direção contrária à luz da arena — borda
    // macia sem usar blur (leve no celular) + sombra de contato
    // escura nos pés, que é o que "cola" o personagem no chão.
    // No Baixo o personagem fica sem sombra, como no antigo.
    if (this.fxHigh()) {
      const L = this.arenaLight();
      const rot = Math.atan2(L.dy, L.dx);
      const layers: [number, number, number][] = [
        [24, 25, 0.13], [16, 22, 0.15], [9, 19, 0.17],
      ];
      for (const [off, rx, alpha] of layers) {
        ctx.fillStyle = `rgba(0,0,0,${alpha})`;
        ctx.beginPath();
        ctx.ellipse(
          p.x + L.dx * off * L.len * bodyK,
          p.y + 8 * bodyK + L.dy * off * L.len * bodyK,
          rx * bodyK, rx * 0.46 * bodyK, rot, 0, Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.fillStyle = "rgba(0,0,0,.4)";
      ctx.beginPath();
      ctx.ellipse(p.x + 2 * bodyK, p.y + 12 * bodyK, 19 * bodyK, 8.5 * bodyK, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Dourada do Mestre equipada: aura dourada pulsante atrás
    // dela, aro no chão e faíscas girando em volta, sem mudar
    // vida, arma nem escudo
    const skinFx = SKIN_FX[p.skin];
    if (skinFx) {
      const skinPulse = 0.5 + 0.5 * Math.sin(this.time * 5 + p.slot * 2.2);
      const auraR = (56 + skinPulse * 8) * bodyK;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const aura = ctx.createRadialGradient(p.x, p.y, 4 * bodyK, p.x, p.y, auraR);
      aura.addColorStop(0, skinFx.glow);
      aura.addColorStop(0.55, skinFx.glow);
      aura.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(p.x, p.y, auraR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.shadowColor = skinFx.ring;
      ctx.shadowBlur = 14 + skinPulse * 8;
      ctx.strokeStyle = skinFx.ring;
      ctx.globalAlpha = 0.55 + skinPulse * 0.4;
      ctx.lineWidth = 3 * bodyK;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 4 * bodyK, 30 * bodyK, 19.5 * bodyK, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      for (let i = 0; i < 6; i++) {
        const a = this.time * 2.6 + (i * Math.PI * 2) / 6 + p.slot * 1.3;
        const sx2 = p.x + Math.cos(a) * 31 * bodyK;
        const sy2 = p.y + Math.sin(a) * 20 * bodyK - 6 * bodyK;
        const r2 = (2.2 + Math.sin(this.time * 7 + i * 1.9) * 1) * bodyK;
        ctx.fillStyle = i % 2 ? skinFx.spark : skinFx.ring;
        ctx.beginPath();
        ctx.moveTo(sx2, sy2 - r2 * 1.9);
        ctx.lineTo(sx2 + r2, sy2);
        ctx.lineTo(sx2, sy2 + r2 * 1.9);
        ctx.lineTo(sx2 - r2, sy2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    if (master) {
      // halo dourado forte do Mestre: clarão radial pulsante com
      // raios girando devagar atrás do soldado, bem visível de
      // longe em qualquer arena — é o brilho do prêmio máximo
      const haloPulse = 0.5 + 0.5 * Math.sin(this.time * 4.5 + p.slot * 2);
      const haloR = (60 + haloPulse * 9) * bodyK;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const halo = ctx.createRadialGradient(p.x, p.y, 4 * bodyK, p.x, p.y, haloR);
      halo.addColorStop(0, "rgba(255,240,180,.66)");
      halo.addColorStop(0.3, "rgba(250,204,21,.44)");
      halo.addColorStop(0.62, "rgba(245,158,11,.20)");
      halo.addColorStop(1, "rgba(245,158,11,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(p.x, p.y, haloR, 0, Math.PI * 2);
      ctx.fill();
      // raios dourados girando atrás do personagem
      ctx.translate(p.x, p.y);
      ctx.rotate(this.time * 0.55 + p.slot * 1.7);
      ctx.fillStyle = `rgba(250,204,21,${0.13 + haloPulse * 0.09})`;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const len = (52 + (i % 2) * 13 + haloPulse * 6) * bodyK;
        const half = 0.085;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - half) * 17 * bodyK, Math.sin(a - half) * 17 * bodyK);
        ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        ctx.lineTo(Math.cos(a + half) * 17 * bodyK, Math.sin(a + half) * 17 * bodyK);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    // anel azul/vermelho na base: é o que diferencia os dois soldados
    ctx.strokeStyle = p.color;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2 * bodyK;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 4 * bodyK, 23 * bodyK, 15 * bodyK, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (p.reward > 0) {
      // aro brilhante pulsante do prêmio + faíscas girando em volta,
      // pra patente aparecer de longe na partida. No Mestre o aro é
      // duplo, mais grosso e com glow forte, e são 8 faíscas
      // douradas maiores orbitando o personagem
      const pulse = 0.65 + Math.sin(this.time * 5 + p.slot * 2) * 0.3;
      ctx.save();
      if (master) {
        ctx.shadowColor = "#facc15";
        ctx.shadowBlur = 22 + Math.sin(this.time * 6 + p.slot) * 7;
      }
      ctx.strokeStyle = rewardColor;
      ctx.globalAlpha = master ? Math.min(1, pulse + 0.25) : pulse;
      ctx.lineWidth = (master ? 4.6 : 3) * bodyK;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 4 * bodyK, 28 * bodyK, 18.5 * bodyK, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = pulse * (master ? 0.5 : 0.35);
      ctx.lineWidth = (master ? 10 : 7) * bodyK;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 4 * bodyK, 28 * bodyK, 18.5 * bodyK, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (master) {
        // segundo aro dourado por fora, respirando junto com o halo
        const outer = 35 + Math.sin(this.time * 4.5 + p.slot * 2) * 2.4;
        ctx.strokeStyle = "#fde68a";
        ctx.globalAlpha = 0.55 + pulse * 0.35;
        ctx.lineWidth = 2.6 * bodyK;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 4 * bodyK, outer * bodyK, outer * 0.66 * bodyK, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      const sparkCount = master ? 8 : 4;
      for (let i = 0; i < sparkCount; i++) {
        const a = this.time * 2.2 + (i * Math.PI * 2) / sparkCount + p.slot;
        const orbitX = master ? 34 : 27;
        const orbitY = master ? 22 : 17;
        const sx2 = p.x + Math.cos(a) * orbitX * bodyK;
        const sy2 = p.y + 2 * bodyK + Math.sin(a) * orbitY * bodyK;
        const r2 =
          ((master ? 3 : 2) + Math.sin(this.time * 6 + i * 1.7) * (master ? 1.3 : 0.9)) * bodyK;
        ctx.fillStyle = master ? (i % 2 ? "#fde68a" : "#fff7d6") : "#bae6fd";
        ctx.beginPath();
        ctx.moveTo(sx2, sy2 - r2 * 1.9);
        ctx.lineTo(sx2 + r2, sy2);
        ctx.lineTo(sx2, sy2 + r2 * 1.9);
        ctx.lineTo(sx2 - r2, sy2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    // empurrãozinho visual na direção do tiro que pegou
    const knock = p.flash > 0 ? p.flash * 16 : 0;
    ctx.save();
    ctx.translate(p.x + Math.cos(p.hitAngle) * knock, p.y - bob + Math.sin(p.hitAngle) * knock);
    ctx.rotate(p.aim + sway);
    // corpo magrinho/esguio igual ao da foto: o eixo de lado (y local)
    // é mais fino que o da frente, então o soldado fica estreito sem
    // encolher a arma nem a altura dele na arena
    ctx.scale(1.22 * bodyK, 0.97 * bodyK);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (master) {
      // capa vermelha do Mestre: pano atrás do corpo com borda
      // dourada, ondulando com o andar — é o que faz a skin do
      // Mestre parecer prêmio de verdade na partida
      const wave = Math.sin(this.time * 6 + p.slot * 2) * (moving ? 3.2 : 1.4);
      const capeGrad = ctx.createLinearGradient(0, -18, -38, 18);
      capeGrad.addColorStop(0, "#b91c1c");
      capeGrad.addColorStop(0.55, "#7f1d1d");
      capeGrad.addColorStop(1, "#450a0a");
      ctx.fillStyle = capeGrad;
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(4, -13);
      ctx.quadraticCurveTo(-20, -20 + wave, -36, -13 + wave);
      ctx.quadraticCurveTo(-30, 0, -38, 12 - wave);
      ctx.quadraticCurveTo(-18, 19 - wave, 4, 13);
      ctx.quadraticCurveTo(-6, 0, 4, -13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "rgba(0,0,0,.35)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-4, -10);
      ctx.quadraticCurveTo(-20, -6 + wave * 0.6, -31, -8 + wave);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-4, 10);
      ctx.quadraticCurveTo(-20, 6 - wave * 0.6, -32, 8 - wave);
      ctx.stroke();
    }
    if (p.character === "ninja") {
      // Ninja Yoru: mesma vida, arma e escudo — só o
      // desenho muda (roupa preta, faixa azul, katana)
      this.drawNinja(p, step, recoil, master, diamond, rewardColor);
      ctx.restore();
      this.drawHealthBar(p);
      return;
    }
    if (
      p.character === "gato-preto" ||
      p.character === "gata-branca" ||
      p.character === "panda" ||
      p.character === "raposa" ||
      p.character === "robo"
    ) {
      // bichinho/robô jogável: mesmo tamanho, mesma arma, mesmo
      // escudo e mesma vida do soldado — só o desenho muda
      this.drawAnimal(p, step, recoil, master, diamond, rewardColor);
      ctx.restore();
      this.drawHealthBar(p);
      return;
    }
    // pernas: calça camuflada deserto bege/marrom
    for (const side of [-1, 1]) {
      const footX = -15 + (side < 0 ? step : -step);
      ctx.strokeStyle = master
        ? side < 0
          ? "#d97706"
          : "#facc15"
        : green
          ? side < 0
            ? "#3f6212"
            : "#4d7c0f"
          : side < 0
            ? "#c9b184"
            : "#dfcfa8";
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(-6, side * 8);
      ctx.lineTo(footX, side * 10);
      ctx.stroke();
      const blotches: [number, string][] = master
        ? [
            [0.12, "#fff3b0"],
            [0.3, "#f59e0b"],
            [0.46, "#b45309"],
            [0.62, "#92400e"],
            [0.76, "#fef3c7"],
            [0.88, "#facc15"],
          ]
        : green
          ? [
              [0.12, "#65a30d"],
              [0.3, "#365314"],
              [0.46, "#1a2e05"],
              [0.62, "#84cc16"],
              [0.76, "#4d7c0f"],
              [0.88, "#2f4a0c"],
            ]
          : [
            [0.12, "#c8a165"],
            [0.3, "#a9713f"],
            [0.46, "#7c5a33"],
            [0.62, "#26221c"],
            [0.76, "#d9c08d"],
            [0.88, "#b98a52"],
          ];
      for (const [t, color] of blotches) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(
          -6 + (footX + 6) * t,
          side * (8 + 2 * t),
          3.1,
          2.1,
          side * 0.5,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
    // botas marrons, igual à foto (verdes no Soldado Verde,
    // douradas no Mestre)
    ctx.fillStyle = master ? "#f5c518" : green ? "#365314" : "#b07a45";
    this.roundRect(-22 + step, -14.5, 14, 8.5, 3.5);
    ctx.fill();
    this.roundRect(-22 - step, 6, 14, 8.5, 3.5);
    ctx.fill();
    ctx.fillStyle = master
      ? "rgba(146,64,14,.55)"
      : green
        ? "rgba(5,46,22,.6)"
        : "rgba(70,42,18,.55)";
    this.roundRect(-22 + step, -8.6, 14, 2.6, 1.3);
    ctx.fill();
    this.roundRect(-22 - step, 11.9, 14, 2.6, 1.3);
    ctx.fill();
    ctx.fillStyle = master
      ? "rgba(255,255,255,.55)"
      : green
        ? "rgba(190,242,100,.35)"
        : "rgba(255,235,200,.35)";
    this.roundRect(-22 + step, -14.5, 14, 2.6, 1.3);
    ctx.fill();
    this.roundRect(-22 - step, 6, 14, 2.6, 1.3);
    ctx.fill();
    ctx.fillStyle = master
      ? "rgba(180,83,9,.7)"
      : green
        ? "rgba(26,46,5,.7)"
        : "rgba(84,50,20,.65)";
    this.roundRect(-11 + step, -14.5, 3, 8.5, 1.5);
    ctx.fill();
    this.roundRect(-11 - step, 6, 3, 8.5, 1.5);
    ctx.fill();
    ctx.strokeStyle = master
      ? "rgba(120,53,15,.9)"
      : green
        ? "rgba(5,46,22,.9)"
        : "rgba(58,34,12,.85)";
    ctx.lineWidth = 1.1;
    for (const [bx, by] of [
      [-19 + step, -10.25],
      [-19 - step, 10.25],
    ] as [number, number][]) {
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(bx + i * 3.4, by - 3);
        ctx.lineTo(bx + i * 3.4 + 2.2, by + 3);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(bx + i * 3.4, by + 3);
        ctx.lineTo(bx + i * 3.4 + 2.2, by - 3);
        ctx.stroke();
      }
    }
    // mochila camuflada nas costas + cinto com fivela
    ctx.fillStyle = master ? "#f5c518" : green ? "#4d7c0f" : "#e6d7b4";
    this.roundRect(-19, -11, 13, 22, 5);
    ctx.fill();
    ctx.strokeStyle = master ? "#92400e" : green ? "#365314" : "#8a6f45";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = master ? "#f59e0b" : green ? "#365314" : "#a9713f";
    ctx.beginPath();
    ctx.ellipse(-15, -6.5, 4.4, 3, 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-12, 7, 4.8, 3.2, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = master ? "#b45309" : green ? "#1a2e05" : "#26221c";
    ctx.beginPath();
    ctx.ellipse(-16.5, 3.5, 3.4, 2.4, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-10.5, -3, 3, 2.2, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = master ? "#fde68a" : green ? "#84cc16" : "#c8a165";
    ctx.beginPath();
    ctx.ellipse(-13, -9, 3.2, 2, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = master ? "#92400e" : green ? "#2f4a0c" : "#7c5a33";
    ctx.beginPath();
    ctx.ellipse(-17.5, -2, 2.6, 1.9, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = master ? "#92400e" : green ? "#365314" : "#9a6a38";
    this.roundRect(-8.5, -11.5, 5, 23, 2);
    ctx.fill();
    ctx.strokeStyle = master ? "#78350f" : green ? "#1a2e05" : "#6e4a22";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = master ? "#fde68a" : green ? "#a3e635" : "#3a3f47";
    this.roundRect(-7.8, -3.2, 3.6, 6.4, 1.2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.35)";
    ctx.fillRect(-7.8, -1.8, 3.6, 1.1);
    ctx.fillRect(-7.8, 0.7, 3.6, 1.1);
    // fuzil camuflado nas costas, atravessado na diagonal
    ctx.save();
    ctx.translate(-7, 0);
    ctx.rotate(0.62);
    ctx.fillStyle = master
      ? "#f5c518"
      : diamond
        ? "#38bdf8"
        : green
          ? "#65a30d"
          : "#e0d0a9";
    this.roundRect(-21, -3.1, 15, 6.2, 2.6);
    ctx.fill();
    ctx.fillStyle = master
      ? "#f59e0b"
      : diamond
        ? "#7dd3fc"
        : green
          ? "#365314"
          : "#a9713f";
    ctx.beginPath();
    ctx.ellipse(-17, -0.5, 3.6, 2.2, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = master
      ? "#b45309"
      : diamond
        ? "#0369a1"
        : green
          ? "#1a2e05"
          : "#26221c";
    ctx.beginPath();
    ctx.ellipse(-11.5, 1, 2.8, 1.8, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = master
      ? "#eab308"
      : diamond
        ? "#0284c7"
        : green
          ? "#1a2e05"
          : "#2a2d33";
    this.roundRect(-7, -2.7, 15, 5.4, 2);
    ctx.fill();
    ctx.fillStyle = master ? "#facc15" : diamond ? "#38bdf8" : "#14161a";
    ctx.fillRect(8, -1.5, 12, 3);
    ctx.fillRect(18.5, -2.2, 2.6, 4.4);
    ctx.restore();
    // tronco: camiseta preta (verde no Soldado Verde,
    // armadura dourada brilhante no Mestre)
    if (master) {
      const grad = ctx.createLinearGradient(-14, -16, 14, 16);
      grad.addColorStop(0, "#fffbeb");
      grad.addColorStop(0.28, "#fde68a");
      grad.addColorStop(0.58, "#facc15");
      grad.addColorStop(1, "#d97706");
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = green ? "#166534" : "#1d1f26";
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, 14.5, 16.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = master ? "#92400e" : green ? "#052e16" : "#050607";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = master
      ? "rgba(255,255,255,.65)"
      : green
        ? "rgba(163,230,53,.22)"
        : "rgba(255,255,255,.07)";
    ctx.beginPath();
    ctx.ellipse(3, -7, 8, 5, 0.5, 0, Math.PI * 2);
    ctx.fill();
    // gola da camiseta + dobras do tecido preto
    ctx.strokeStyle = master
      ? "rgba(146,64,14,.85)"
      : green
        ? "rgba(5,46,22,.9)"
        : "rgba(0,0,0,.85)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(7.5, 0, 6.8, -1.15, 1.15);
    ctx.stroke();
    ctx.strokeStyle = master
      ? "rgba(255,255,255,.30)"
      : green
        ? "rgba(163,230,53,.20)"
        : "rgba(255,255,255,.10)";
    ctx.lineWidth = 1.4;
    for (const [fx, fy, fr] of [
      [-2, -11, 5],
      [-5, 9, 6],
      [6, 11, 4],
    ] as [number, number, number][]) {
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0.4, 2.2);
      ctx.stroke();
    }
    // suspensório: alças nos ombros + faixa no peito e na cintura
    ctx.strokeStyle = master ? "#b45309" : green ? "#365314" : "#a06a35";
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(9, -10.5);
    ctx.lineTo(-7.5, -8.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(9, 10.5);
    ctx.lineTo(-7.5, 8.5);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(3.5, -12.5);
    ctx.lineTo(3.5, 12.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-6, -12.5);
    ctx.lineTo(-6, 12.5);
    ctx.stroke();
    ctx.strokeStyle = master
      ? "rgba(255,243,176,.6)"
      : green
        ? "rgba(190,242,100,.45)"
        : "rgba(255,224,178,.3)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(9, -11.6);
    ctx.lineTo(-7.5, -9.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(9, 9.4);
    ctx.lineTo(-7.5, 7.4);
    ctx.stroke();
    // fivelas do suspensório (dourado escuro no Mestre)
    ctx.fillStyle = master ? "#78350f" : green ? "#052e16" : "#141519";
    this.roundRect(1.2, -2.6, 4.6, 5.2, 1.2);
    ctx.fill();
    this.roundRect(-8.2, -2.4, 4.4, 4.8, 1.2);
    ctx.fill();
    if (master) {
      // gema vermelha no peito da armadura, pulsando com glow
      const gemPulse = 0.5 + 0.5 * Math.sin(this.time * 4.5 + p.slot * 2);
      ctx.save();
      ctx.shadowColor = "#ef4444";
      ctx.shadowBlur = 9 + gemPulse * 7;
      ctx.fillStyle = "#dc2626";
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(3.5, -4.6);
      ctx.lineTo(7.6, 0);
      ctx.lineTo(3.5, 4.6);
      ctx.lineTo(-0.6, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = "rgba(255,255,255,.9)";
      ctx.beginPath();
      ctx.arc(2.2, -1.6, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    // ombros: manga curta preta; no Mestre, ombreira dourada
    // em camadas com ponta, igual à prévia da skin
    for (const side of [-1, 1]) {
      if (master) {
        const pauldron = ctx.createLinearGradient(-4, side * 9, 10, side * 22);
        pauldron.addColorStop(0, "#fff8d6");
        pauldron.addColorStop(0.45, "#facc15");
        pauldron.addColorStop(1, "#b45309");
        ctx.fillStyle = pauldron;
        ctx.beginPath();
        ctx.arc(3, side * 15.5, 8.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#78350f";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(3, side * 15.5, 5.6, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(120,53,15,.85)";
        ctx.lineWidth = 1.7;
        ctx.stroke();
        // ponta da ombreira pra fora
        ctx.fillStyle = "#d97706";
        ctx.beginPath();
        ctx.moveTo(0, side * 21);
        ctx.lineTo(4.5, side * 27);
        ctx.lineTo(8, side * 20.5);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#451a03";
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,.75)";
        ctx.beginPath();
        ctx.arc(0, side * 15.5 - 2.6, 2.2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.fillStyle = green ? "#14532d" : "#17181d";
      ctx.beginPath();
      ctx.arc(3, side * 15.5, 6.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = green ? "#052e16" : "#050607";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = green ? "rgba(163,230,53,.35)" : "rgba(255,255,255,.16)";
      ctx.beginPath();
      ctx.arc(1, side * 15.5 - 2, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    // braços: pele com manga curta (sombra embaixo, pele por cima);
    // no Mestre os braços também são de ouro brilhante
    ctx.strokeStyle = master ? "#d97706" : "#b97f52";
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(4, -12.6);
    ctx.quadraticCurveTo(14, -11.6, 24 - recoil, -2.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, 15.2);
    ctx.quadraticCurveTo(10, 13.2, 13 - recoil, 5.2);
    ctx.stroke();
    ctx.strokeStyle = master ? "#facc15" : "#e3ac7e";
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(4, -14);
    ctx.quadraticCurveTo(14 - step * 0.55, -13, 24 - recoil, -3.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, 14);
    ctx.quadraticCurveTo(10 + step * 0.55, 12, 13 - recoil, 4);
    ctx.stroke();
    ctx.strokeStyle = master ? "#f59e0b" : green ? "#166534" : "#17181d";
    ctx.lineWidth = 8.6;
    ctx.beginPath();
    ctx.moveTo(3.5, -14.5);
    ctx.lineTo(9, -13.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(3.5, 14.5);
    ctx.lineTo(8, 12.9);
    ctx.stroke();
    ctx.strokeStyle = master
      ? "rgba(146,64,14,.85)"
      : green
        ? "#365314"
        : "#5b4632";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(12.6, -12.6);
    ctx.lineTo(15.8, -8.4);
    ctx.stroke();
    this.drawWeapon(p, master, diamond, rewardColor, recoil, true);
    // luvas pretas segurando a arma (verdes no Soldado
    // Verde, douradas no Mestre)
    ctx.fillStyle = master ? "#eab308" : green ? "#14532d" : "#141519";
    ctx.beginPath();
    ctx.arc(24 - recoil, -3.5, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(13 - recoil, 4, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = master ? "#92400e" : green ? "#052e16" : "#000000";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(24 - recoil, -3.5, 3.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(13 - recoil, 4, 3.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.22)";
    ctx.lineWidth = 1;
    for (const [gx2, gy2] of [
      [24 - recoil, -3.5],
      [13 - recoil, 4],
    ] as [number, number][]) {
      ctx.beginPath();
      ctx.moveTo(gx2 - 2.6, gy2 - 1.8);
      ctx.lineTo(gx2 + 2.4, gy2 - 2.4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(gx2 - 2.8, gy2 + 0.6);
      ctx.lineTo(gx2 + 2.8, gy2 + 0.2);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(255,255,255,.28)";
    ctx.beginPath();
    ctx.arc(22.8 - recoil, -4.8, 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(11.8 - recoil, 2.7, 1.2, 0, Math.PI * 2);
    ctx.fill();
    // cabeça: capacete militar camuflado (casco cobrindo a
    // parte de trás da cabeça, aba e jugular), olhos e
    // máscara na frente. No Mestre fica o dourado com a
    // coroa do prêmio por cima, sem capacete
    ctx.save();
    ctx.beginPath();
    ctx.arc(3.5, 0, 10, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = master ? "#facc15" : "#e8b48c";
    ctx.fillRect(-7, -11, 21, 22);
    if (master) {
      ctx.fillStyle = "#b45309";
      ctx.fillRect(-7, -11, 10.5, 22);
      ctx.fillStyle = "rgba(120,53,15,.45)";
      for (const [hx, hy] of [
        [-4, -5],
        [-1.5, 3.5],
        [-5.5, 5],
        [0.5, -6.5],
        [-3, 0],
      ] as [number, number][]) {
        ctx.beginPath();
        ctx.arc(hx, hy, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // casco do capacete visto de cima
      ctx.fillStyle = helmet;
      ctx.beginPath();
      ctx.ellipse(-4, 0, 10.5, 12.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // manchas camufladas no casco
      for (const [hx, hy, hrx, hry, hrot, light] of [
        [-3, -6, 3.4, 2.2, 0.5, 0],
        [-5.5, 3.2, 3, 2, -0.4, 1],
        [0.2, 6.6, 2.6, 1.8, 0.3, 0],
        [-1.2, -0.8, 2.8, 1.9, -0.2, 1],
        [1.6, -6.4, 2.2, 1.6, 0.6, 1],
        [-6.2, -3.4, 2.2, 1.6, 0.2, 0],
      ] as [number, number, number, number, number, number][]) {
        ctx.fillStyle = light ? helmetLight : helmetBlotch;
        ctx.beginPath();
        ctx.ellipse(hx, hy, hrx, hry, hrot, 0, Math.PI * 2);
        ctx.fill();
      }
      // costura do meio do casco + brilho
      ctx.strokeStyle = helmetDark;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-6.6, 0);
      ctx.lineTo(5, 0);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "rgba(255,255,255,.38)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(-4.5, -1.5, 8, 10, 0, Math.PI * 0.78, Math.PI * 1.22);
      ctx.stroke();
      // borda da frente do casco, atravessando a testa
      ctx.strokeStyle = helmetDark;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.ellipse(-4, 0, 10.5, 12.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // máscara preta cobrindo a frente do rosto, com dobras
    // e alça (verde no Soldado Verde)
    ctx.fillStyle = master ? "#f59e0b" : green ? "#14532d" : "#101114";
    ctx.fillRect(8.2, -11, 6, 22);
    ctx.fillStyle = master
      ? "rgba(255,255,255,.45)"
      : green
        ? "rgba(163,230,53,.35)"
        : "rgba(255,255,255,.18)";
    ctx.fillRect(8.2, -11, 1.4, 22);
    ctx.strokeStyle = master
      ? "rgba(255,255,255,.35)"
      : green
        ? "rgba(163,230,53,.30)"
        : "rgba(255,255,255,.14)";
    ctx.lineWidth = 1.1;
    for (const my of [-6.5, -2.5, 2.5, 6.5]) {
      ctx.beginPath();
      ctx.moveTo(9.8, my);
      ctx.lineTo(13.6, my + (my < 0 ? 1.2 : -1.2));
      ctx.stroke();
    }
    ctx.strokeStyle = master
      ? "rgba(120,53,15,.9)"
      : green
        ? "rgba(5,46,22,.9)"
        : "rgba(16,17,20,.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(8.4, -9.8);
    ctx.quadraticCurveTo(2, -11.5, -3, -9);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(8.4, 9.8);
    ctx.quadraticCurveTo(2, 11.5, -3, 9);
    ctx.stroke();
    // olhos na faixa de pele entre o cabelo e a máscara
    ctx.fillStyle = master ? "#451a03" : "#1c1410";
    ctx.beginPath();
    ctx.arc(6.6, -3.4, 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(6.6, 3.4, 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = master ? "#92400e" : "rgba(0,0,0,.55)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(3.5, 0, 10, 0, Math.PI * 2);
    ctx.stroke();
    if (!master) {
      // aba do capacete em volta da parte de trás e das
      // laterais da cabeça, com a jugular descendo dos
      // lados até a máscara
      ctx.strokeStyle = helmetDark;
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.arc(3.5, 0, 11.2, 1.95, Math.PI * 2 - 1.95);
      ctx.stroke();
      ctx.strokeStyle = helmetLight;
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(3.5, 0, 12.7, 2.15, Math.PI * 2 - 2.15);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = helmetDark;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(0, -10.4);
      ctx.lineTo(9.6, -6.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 10.4);
      ctx.lineTo(9.6, 6.6);
      ctx.stroke();
    }
    if (master) {
      // coroa dourada do Mestre: aro na cabeça com pontas e gemas,
      // brilhando — é o prêmio que todo mundo vê na partida
      ctx.save();
      ctx.shadowColor = "#facc15";
      ctx.shadowBlur = 24 + Math.sin(this.time * 6) * 7;
      ctx.fillStyle = "#facc15";
      ctx.strokeStyle = "#92400e";
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.45;
        const bx = 3.5 + Math.cos(a) * 8.6;
        const by = Math.sin(a) * 8.6;
        const tx = 3.5 + Math.cos(a) * 15.5;
        const ty = Math.sin(a) * 15.5;
        const px = Math.cos(a + Math.PI / 2) * 3.4;
        const py = Math.sin(a + Math.PI / 2) * 3.4;
        ctx.beginPath();
        ctx.moveTo(bx + px, by + py);
        ctx.lineTo(tx, ty);
        ctx.lineTo(bx - px, by - py);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(tx, ty, 2.3, 0, Math.PI * 2);
        ctx.fillStyle = "#fff3b0";
        ctx.fill();
        ctx.fillStyle = "#facc15";
      }
      ctx.beginPath();
      ctx.arc(3.5, 0, 9.6, 0, Math.PI * 2);
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 3.6;
      ctx.stroke();
      ctx.strokeStyle = "#92400e";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(3.5, 0, 11.2, 0, Math.PI * 2);
      ctx.stroke();
      // gemas no aro da coroa
      const gemColors = ["#38bdf8", "#f472b6", "#a78bfa", "#34d399"];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.8;
        ctx.fillStyle = gemColors[i] ?? "#38bdf8";
        ctx.beginPath();
        ctx.arc(3.5 + Math.cos(a) * 9.6, Math.sin(a) * 9.6, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    if (master) {
      // brilho dourado varrendo o corpo todo em ciclo + faíscas
      // piscando no ouro, pra ele reluzir andando e parado
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(2, 0, 26, 24, 0, 0, Math.PI * 2);
      ctx.clip();
      const sweep = ((this.time * 0.55 + p.slot * 0.37) % 1) * 76 - 38;
      ctx.save();
      ctx.translate(sweep, 0);
      ctx.rotate(0.5);
      const sheen = ctx.createLinearGradient(-11, 0, 11, 0);
      sheen.addColorStop(0, "rgba(255,247,214,0)");
      sheen.addColorStop(0.5, "rgba(255,247,214,.5)");
      sheen.addColorStop(1, "rgba(255,247,214,0)");
      ctx.fillStyle = sheen;
      ctx.fillRect(-11, -34, 22, 68);
      ctx.restore();
      ctx.restore();
      ctx.save();
      ctx.shadowColor = "#facc15";
      ctx.shadowBlur = 10;
      for (const [gx3, gy3, ph] of [
        [-12, -13, 0],
        [9, 13, 1.6],
        [-17, 8, 3.1],
        [14, -10, 4.4],
        [-4, 16, 5.5],
      ] as [number, number, number][]) {
        const tw = 0.5 + 0.5 * Math.sin(this.time * 7 + ph + p.slot * 2);
        const r3 = 1.4 + tw * 2.1;
        ctx.globalAlpha = 0.35 + tw * 0.65;
        ctx.fillStyle = "#fff7d6";
        ctx.beginPath();
        ctx.moveTo(gx3, gy3 - r3 * 1.9);
        ctx.lineTo(gx3 + r3, gy3);
        ctx.lineTo(gx3, gy3 + r3 * 1.9);
        ctx.lineTo(gx3 - r3, gy3);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    if (p.flash > 0) {
      // piscada vermelha no corpo todo + núcleo branco no impacto
      ctx.globalAlpha = Math.min(0.62, p.flash * 3);
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.ellipse(2, 0, 21, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = Math.min(0.55, p.flash * 2.6);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(2, 0, 12, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      // arco vermelho no lado de onde veio o tiro
      const rel = p.hitAngle - p.aim;
      ctx.globalAlpha = Math.min(0.9, p.flash * 4.2);
      ctx.strokeStyle = "#f87171";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.ellipse(2, 0, 24, 23, 0, rel - 0.75, rel + 0.75);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    this.drawHealthBar(p);
  }

  // Ninja Yoru, a skin de quem chega no Diamante
  // (2.900+), desenhado de cima no mesmo eixo do soldado
  // (+x é pra frente, pra onde mira): roupa preta com
  // faixas enroladas nas pernas, katana atravessada nas
  // costas, faixa azul na cintura, capuz cobrindo a cabeça
  // toda com só a faixa dos olhos aparecendo, faixa azul na
  // testa com plaquinha e gema e as pontas voando atrás.
  // Mesma vida, arma e escudo de todo mundo — no Diamante a
  // arma é a azul brilhante do prêmio; se o Mestre equipar
  // o Ninja, o halo/capa dourados do prêmio continuam e os
  // detalhes azuis viram dourados.
  private drawNinja(
    p: Player,
    step: number,
    recoil: number,
    master: boolean,
    diamond: boolean,
    rewardColor: string,
  ) {
    const ctx = this.ctx;
    const accent = master ? "#facc15" : "#38bdf8";
    const accentDark = master ? "#b45309" : "#0369a1";
    const accentDeep = master ? "#78350f" : "#082f49";
    const cloth = "#151b2e";
    const clothDark = "#070b16";
    const wrap = "#334155";
    const wave = Math.sin(this.time * 7 + p.slot * 2.2) * 2.6;
    // pontas da faixa da testa voando atrás da cabeça
    for (const side of [-1, 1]) {
      ctx.strokeStyle = accentDeep;
      ctx.lineWidth = 6.4;
      ctx.beginPath();
      ctx.moveTo(-3, side * 7);
      ctx.quadraticCurveTo(-16, side * 12 + wave, -27, side * 10 - wave);
      ctx.stroke();
      ctx.strokeStyle = accentDark;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(-3, side * 7);
      ctx.quadraticCurveTo(-16, side * 12 + wave, -27, side * 10 - wave);
      ctx.stroke();
    }
    // pernas pretas com faixas enroladas
    for (const side of [-1, 1]) {
      const footX = -15 + (side < 0 ? step : -step);
      ctx.strokeStyle = side < 0 ? "#101728" : cloth;
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(-6, side * 8);
      ctx.lineTo(footX, side * 10);
      ctx.stroke();
      ctx.strokeStyle = wrap;
      ctx.lineWidth = 2.2;
      for (const t of [0.3, 0.55, 0.8]) {
        const wx = -6 + (footX + 6) * t;
        const wy = side * (8 + 2 * t);
        ctx.beginPath();
        ctx.moveTo(wx - 1.6, wy - 3.4);
        ctx.lineTo(wx + 1.6, wy + 3.4);
        ctx.stroke();
      }
    }
    // botas tabi pretas, com a divisão do dedão
    ctx.fillStyle = "#0b0f1a";
    this.roundRect(-22 + step, -14.5, 14, 8.5, 3.5);
    ctx.fill();
    this.roundRect(-22 - step, 6, 14, 8.5, 3.5);
    ctx.fill();
    ctx.strokeStyle = wrap;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-22 + step, -10.2);
    ctx.lineTo(-9 + step, -10.2);
    ctx.moveTo(-22 - step, 10.2);
    ctx.lineTo(-9 - step, 10.2);
    ctx.stroke();
    // katana atravessada nas costas: lâmina prateada saindo
    // de um lado, cabo enrolado do outro
    ctx.save();
    ctx.translate(-9, 0);
    ctx.rotate(0.72);
    ctx.strokeStyle = "#0b0f1a";
    ctx.lineWidth = 5.6;
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.lineTo(14, 0);
    ctx.stroke();
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.lineTo(14, 0);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.85)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-23, -0.9);
    ctx.lineTo(12, -0.9);
    ctx.stroke();
    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.moveTo(-24, -2.2);
    ctx.lineTo(-29.5, 0);
    ctx.lineTo(-24, 2.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = accentDark;
    ctx.beginPath();
    ctx.arc(15.5, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = accentDeep;
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.moveTo(17, 0);
    ctx.lineTo(27, 0);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.6;
    for (const hx of [19.5, 22.5, 25.5]) {
      ctx.beginPath();
      ctx.moveTo(hx, -2.4);
      ctx.lineTo(hx + 1.6, 2.4);
      ctx.stroke();
    }
    ctx.restore();
    // tronco: quimono preto cruzado com borda na cor do prêmio
    const grad = ctx.createLinearGradient(-14, -16, 14, 16);
    grad.addColorStop(0, "#2b3550");
    grad.addColorStop(0.55, cloth);
    grad.addColorStop(1, clothDark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14.5, 16.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#02040a";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(10, -11);
    ctx.lineTo(-6, 11);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(10, 11);
    ctx.lineTo(-6, -11);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(10, -11);
    ctx.lineTo(-6, 11);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(10, 11);
    ctx.lineTo(-6, -11);
    ctx.stroke();
    ctx.globalAlpha = 1;
    // faixa na cintura com nó atrás
    ctx.strokeStyle = accentDark;
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(-8, -12);
    ctx.lineTo(-8, 12);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-9.6, -12);
    ctx.lineTo(-9.6, 12);
    ctx.stroke();
    ctx.fillStyle = accentDeep;
    ctx.beginPath();
    ctx.arc(-10.5, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
    // shuriken prateada no peito
    ctx.save();
    ctx.translate(4.5, -7.5);
    ctx.rotate(this.time * 1.6 + p.slot);
    ctx.fillStyle = "#e2e8f0";
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      ctx.moveTo(Math.cos(a) * 4.6, Math.sin(a) * 4.6);
      ctx.lineTo(Math.cos(a + Math.PI / 4) * 1.7, Math.sin(a + Math.PI / 4) * 1.7);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, 0, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // ombros de manga preta com borda na cor do prêmio
    for (const side of [-1, 1]) {
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.arc(3, side * 15.5, 6.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#02040a";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(3, side * 15.5, 4.6, side > 0 ? 0.3 : Math.PI - 1.5, side > 0 ? 1.8 : Math.PI + 0.3);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // braços de manga preta com faixa no antebraço
    ctx.strokeStyle = "#0d1322";
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(4, -12.6);
    ctx.quadraticCurveTo(14, -11.6, 24 - recoil, -2.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, 15.2);
    ctx.quadraticCurveTo(10, 13.2, 13 - recoil, 5.2);
    ctx.stroke();
    ctx.strokeStyle = cloth;
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(4, -14);
    ctx.quadraticCurveTo(14 - step * 0.55, -13, 24 - recoil, -3.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, 14);
    ctx.quadraticCurveTo(10 + step * 0.55, 12, 13 - recoil, 4);
    ctx.stroke();
    ctx.strokeStyle = wrap;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(16.5 - recoil * 0.6, -9.4);
    ctx.lineTo(19 - recoil * 0.7, -5.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(9.5 - recoil * 0.5, 10.6);
    ctx.lineTo(12 - recoil * 0.6, 7);
    ctx.stroke();
    this.drawWeapon(p, master, diamond, rewardColor, recoil, true);
    // luvas pretas segurando a arma
    ctx.fillStyle = "#0b0f1a";
    ctx.beginPath();
    ctx.arc(24 - recoil, -3.5, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(13 - recoil, 4, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(24 - recoil, -3.5, 3.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(13 - recoil, 4, 3.8, 0, Math.PI * 2);
    ctx.stroke();
    // cabeça: capuz preto cobrindo tudo, só a faixa dos
    // olhos aparecendo na frente
    ctx.save();
    ctx.beginPath();
    ctx.arc(3.5, 0, 10, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = cloth;
    ctx.fillRect(-7, -11, 21, 22);
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.ellipse(-3, 0, 8, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.16)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-4, -1, 6.4, 9, 0, Math.PI * 0.8, Math.PI * 1.25);
    ctx.stroke();
    // faixa de pele dos olhos + máscara na frente
    ctx.fillStyle = "#e8b48c";
    ctx.fillRect(5.4, -11, 3.6, 22);
    ctx.fillStyle = "#0d1322";
    ctx.fillRect(9, -11, 5, 22);
    ctx.strokeStyle = "rgba(125,211,252,.35)";
    ctx.lineWidth = 1;
    for (const my of [-6, -2, 2, 6]) {
      ctx.beginPath();
      ctx.moveTo(9.8, my);
      ctx.lineTo(13.4, my + (my < 0 ? 1 : -1));
      ctx.stroke();
    }
    // olhos bem bravos na faixa de pele
    ctx.fillStyle = "#1c1410";
    ctx.beginPath();
    ctx.arc(7.2, -3.4, 1.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(7.2, 3.4, 1.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#1c1410";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(5.8, -5.6);
    ctx.lineTo(8.6, -4.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(5.8, 5.6);
    ctx.lineTo(8.6, 4.4);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = "rgba(0,0,0,.6)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(3.5, 0, 10, 0, Math.PI * 2);
    ctx.stroke();
    // faixa na testa: aro na cor do prêmio em volta do
    // capuz, plaquinha prateada e gema na frente
    ctx.strokeStyle = accentDark;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.arc(3.5, 0, 10.6, 0.85, Math.PI * 2 - 0.85);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(3.5, 0, 12, 1, Math.PI * 2 - 1);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.shadowColor = accent;
    ctx.shadowBlur = 10 + Math.sin(this.time * 5 + p.slot) * 4;
    ctx.fillStyle = "#cbd5e1";
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1.2;
    this.roundRect(10.6, -4.6, 4.6, 9.2, 1.8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(12.9, -2.8);
    ctx.lineTo(14.7, 0);
    ctx.lineTo(12.9, 2.8);
    ctx.lineTo(11.1, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    if (p.flash > 0) {
      // piscada vermelha no corpo todo + núcleo branco
      ctx.globalAlpha = Math.min(0.62, p.flash * 3);
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.ellipse(2, 0, 21, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = Math.min(0.55, p.flash * 2.6);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(2, 0, 12, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      const rel = p.hitAngle - p.aim;
      ctx.globalAlpha = Math.min(0.9, p.flash * 4.2);
      ctx.strokeStyle = "#f87171";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.ellipse(2, 0, 24, 23, 0, rel - 0.75, rel + 0.75);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // Gatinho Preto (o que o dono mandou: pretinho, olhos amarelos
  // bem bravos, orelha e nariz rosas), Gatinha Branca (olhos
  // azuis e lacinho rosa), Panda, Raposa Brava
  // (laranjinha de focinho branco e rabo peludo de ponta
  // branca) e Robô Neon (metal com visor e luzes ciano),
  // desenhados de cima no
  // mesmo eixo do soldado (+x é pra frente, pra onde mira):
  // rabinho balançando atrás, patinhas andando, corpo redondinho,
  // cabecinha com orelhas e olhos na frente e as patinhas da
  // frente segurando a mesma arma do soldado. No Mestre o
  // bichinho também fica dourado com coroa (prêmio continua
  // valendo com qualquer personagem); no Diamante a arma é azul.
  private drawAnimal(
    p: Player,
    step: number,
    recoil: number,
    master: boolean,
    diamond: boolean,
    rewardColor: string,
  ) {
    const ctx = this.ctx;
    // bichinho um pouquinho maior que o soldado no desenho, pra
    // orelha/olho aparecer bem no celular (a área de acerto é a
    // mesma de sempre)
    ctx.scale(1.14, 1.14);
    const panda = p.character === "panda";
    const white = p.character === "gata-branca";
    const fox = p.character === "raposa";
    const robot = p.character === "robo";
    // paleta do bichinho (dourada no Mestre, igual ao soldado)
    const fur = master
      ? "#f5c518"
      : robot
        ? "#94a3b8"
        : fox
          ? "#f97316"
          : panda || white
            ? "#f8fafc"
            : "#17181d";
    const furDark = master
      ? "#d97706"
      : robot
        ? "#1e293b"
        : fox
          ? "#7c2d12"
          : panda
            ? "#17181d"
            : white
              ? "#cbd5e1"
              : "#050607";
    const furLight = master
      ? "#fde68a"
      : robot
        ? "#e2e8f0"
        : fox
          ? "#fff7ed"
          : panda || white
            ? "#ffffff"
            : "#33363f";
    const belly = master
      ? "rgba(255,243,176,.85)"
      : robot
        ? "#64748b"
        : fox
          ? "#fff7ed"
          : panda
            ? "#ffffff"
            : white
              ? "#fff1f2"
              : "#26282f";
    const earIn = master ? "#f59e0b" : fox ? "#ffedd5" : "#f9a8c9";
    const eye = master
      ? "#451a03"
      : robot
        ? "#22d3ee"
        : fox
          ? "#f59e0b"
          : panda
            ? "#17181d"
            : white
              ? "#38bdf8"
              : "#facc15";
    const nose = master ? "#b45309" : fox ? "#17181d" : "#f472b6";
    const tailSway = Math.sin(this.time * 6 + p.slot * 2.2) * 5;

    // rabinho atrás, balançando (panda tem rabinho curtinho, a
    // raposa tem rabão peludo de ponta branca e o robô não tem
    // rabo — atrás dele vai só o brilho neon do corpo)
    if (!robot) {
      ctx.strokeStyle = furDark;
      ctx.lineWidth = panda ? 7 : fox ? 13 : 8.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-13, 0);
      if (panda) {
        ctx.lineTo(-20, tailSway * 0.4);
      } else {
        ctx.quadraticCurveTo(-24, tailSway, -30, tailSway * 1.7 - 2);
      }
      ctx.stroke();
      ctx.strokeStyle = fur;
      ctx.lineWidth = panda ? 4.6 : fox ? 9.5 : 5.6;
      ctx.beginPath();
      ctx.moveTo(-13, 0);
      if (panda) {
        ctx.lineTo(-20, tailSway * 0.4);
      } else {
        ctx.quadraticCurveTo(-24, tailSway, -30, tailSway * 1.7 - 2);
      }
      ctx.stroke();
      if (!panda) {
        // pontinha do rabo (branca e grandona na raposa)
        ctx.fillStyle = furLight;
        ctx.beginPath();
        ctx.arc(-30, tailSway * 1.7 - 2, fox ? 5.2 : 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // patinhas de trás andando (pretas no panda)
    for (const side of [-1, 1]) {
      const footX = -16 + (side < 0 ? step : -step);
      ctx.fillStyle =
        !master && panda
          ? "#17181d"
          : !master && fox
            ? "#292524"
            : !master && robot
              ? "#1e293b"
              : fur;
      ctx.strokeStyle = furDark;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(footX, side * 11.5, 7, 4.6, side * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // dedinhos da patinha
      ctx.strokeStyle = panda || white ? "rgba(15,23,42,.35)" : "rgba(255,255,255,.28)";
      ctx.lineWidth = 1.1;
      for (const toe of [-2.4, 0.4]) {
        ctx.beginPath();
        ctx.moveTo(footX - 5.6, side * 11.5 + toe);
        ctx.lineTo(footX - 2.6, side * 11.5 + toe * 1.15);
        ctx.stroke();
      }
    }

    // corpo redondinho
    ctx.fillStyle = fur;
    ctx.strokeStyle = furDark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-2, 0, 16.5, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // barriguinha mais clara
    ctx.fillStyle = belly;
    ctx.beginPath();
    ctx.ellipse(1.5, 0, 10.5, 8.6, 0, 0, Math.PI * 2);
    ctx.fill();
    if (white && !master) {
      // manchinha cinza nas costas da gatinha
      ctx.fillStyle = "#e2e8f0";
      ctx.beginPath();
      ctx.ellipse(-9, -6, 5.4, 3.8, 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!panda && !white && !master) {
      // brilho no pelo/metal, pra não sumir no escuro da arena
      ctx.fillStyle = robot ? "rgba(255,255,255,.4)" : "rgba(255,255,255,.13)";
      ctx.beginPath();
      ctx.ellipse(-4, -6.5, 8.5, 4.4, 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    if (robot && !master) {
      // núcleo neon aceso no peito do robô, pulsando
      const corePulse = 0.5 + 0.5 * Math.sin(this.time * 5 + p.slot * 2);
      ctx.save();
      ctx.shadowColor = "#22d3ee";
      ctx.shadowBlur = 8 + corePulse * 7;
      ctx.fillStyle = "#22d3ee";
      ctx.beginPath();
      ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = "#ecfeff";
      ctx.beginPath();
      ctx.arc(-1.2, -1.2, 1.5, 0, Math.PI * 2);
      ctx.fill();
      // faixinhas neon nas costas de metal
      ctx.strokeStyle = "rgba(34,211,238,.85)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-13, -7);
      ctx.lineTo(-7, -7);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-13, 7);
      ctx.lineTo(-7, 7);
      ctx.stroke();
    }
    // coleirinha com sininho (rosa na gatinha, vermelha no
    // gatinho, azul no panda, verde-azulada na raposa e anel
    // neon ciano no robô) — detalhe de personagem de jogo
    ctx.strokeStyle = master
      ? "#92400e"
      : robot
        ? "#22d3ee"
        : fox
          ? "#0f766e"
          : white
            ? "#ec4899"
            : panda
              ? "#0284c7"
              : "#dc2626";
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.arc(6.5, 0, 10.6, -1.25, 1.25);
    ctx.stroke();
    ctx.fillStyle = master ? "#fff3b0" : robot ? "#22d3ee" : "#facc15";
    ctx.strokeStyle = robot && !master ? "#0369a1" : "#92400e";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(16.8, 0, 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // bracinhos/patinhas da frente indo pra arma (pretos no panda)
    const arm = panda && !master ? "#17181d" : fur;
    ctx.strokeStyle = furDark;
    ctx.lineWidth = 8.6;
    ctx.beginPath();
    ctx.moveTo(4, -11.5);
    ctx.quadraticCurveTo(14, -11, 24 - recoil, -3.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, 11.5);
    ctx.quadraticCurveTo(10, 11, 13 - recoil, 4);
    ctx.stroke();
    ctx.strokeStyle = arm;
    ctx.lineWidth = 6.4;
    ctx.beginPath();
    ctx.moveTo(4, -11.5);
    ctx.quadraticCurveTo(14, -11, 24 - recoil, -3.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, 11.5);
    ctx.quadraticCurveTo(10, 11, 13 - recoil, 4);
    ctx.stroke();

    // a mesma arma do soldado (azul no Diamante, dourada no Mestre)
    this.drawWeapon(p, master, diamond, rewardColor, recoil, false);

    // patinhas segurando a arma, com dedinhos (escuras na
    // raposa e de metal escuro no robô)
    for (const [gx, gy] of [
      [24 - recoil, -3.5],
      [13 - recoil, 4],
    ] as [number, number][]) {
      ctx.fillStyle =
        !master && fox ? "#292524" : !master && robot ? "#334155" : arm;
      ctx.strokeStyle = furDark;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(gx, gy, 4.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = panda || white ? "rgba(15,23,42,.4)" : "rgba(255,255,255,.3)";
      ctx.lineWidth = 1;
      for (const toe of [-1.8, 0.6]) {
        ctx.beginPath();
        ctx.moveTo(gx + 1.2, gy + toe);
        ctx.lineTo(gx + 3.6, gy + toe * 1.2);
        ctx.stroke();
      }
    }

    // orelhas: gatinho/raposa pontudinha (igual à foto; a da
    // raposa com a ponta escura), panda redondinha preta e o
    // robô com tampinha de ouvido de metal e luz ciano
    for (const side of [-1, 1]) {
      if (robot) {
        ctx.fillStyle = fur;
        ctx.strokeStyle = furDark;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(4, side * 12.5, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = master ? "#fff3b0" : "#22d3ee";
        ctx.beginPath();
        ctx.arc(4, side * 12.5, 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (panda) {
        ctx.fillStyle = master ? "#d97706" : "#17181d";
        ctx.strokeStyle = furDark;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0.5, side * 10.5, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = master ? "#fde68a" : "#33363f";
        ctx.beginPath();
        ctx.arc(0.5, side * 10.5, 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = fur;
        ctx.strokeStyle = furDark;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(3.5, side * 7.5);
        ctx.lineTo(-3.5, side * 16.5);
        ctx.lineTo(9.5, side * 12.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = earIn;
        ctx.beginPath();
        ctx.moveTo(3.8, side * 9.6);
        ctx.lineTo(-0.6, side * 14.6);
        ctx.lineTo(7.6, side * 12.2);
        ctx.closePath();
        ctx.fill();
        if (fox && !master) {
          // ponta escura da orelha da raposa
          ctx.fillStyle = "#292524";
          ctx.beginPath();
          ctx.moveTo(-3.5, side * 16.5);
          ctx.lineTo(0.5, side * 13.2);
          ctx.lineTo(3.2, side * 15.4);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    if (robot) {
      // anteninha do robô com bolinha de luz piscando
      const antPulse = 0.5 + 0.5 * Math.sin(this.time * 6 + p.slot * 2);
      ctx.strokeStyle = furDark;
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.quadraticCurveTo(-3, -3, -7, -6.5);
      ctx.stroke();
      ctx.save();
      ctx.shadowColor = master ? "#facc15" : "#22d3ee";
      ctx.shadowBlur = 6 + antPulse * 8;
      ctx.fillStyle = master ? "#fde68a" : "#22d3ee";
      ctx.beginPath();
      ctx.arc(-7.5, -7, 3 + antPulse * 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // cabecinha redonda (quadradinha de metal no robô)
    ctx.fillStyle = fur;
    ctx.strokeStyle = furDark;
    ctx.lineWidth = 2;
    if (robot) {
      this.roundRect(-3.5, -11.5, 23, 23, 7);
      ctx.fill();
      ctx.stroke();
      // brilho do metal na parte de trás da cabeça
      ctx.fillStyle = "rgba(255,255,255,.45)";
      this.roundRect(-3.5, -11.5, 8, 23, 7);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(8, 0, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (fox && !master) {
      // focinho e bochecha brancos da raposa, na frente da cabeça
      ctx.fillStyle = "#fff7ed";
      ctx.beginPath();
      ctx.ellipse(14.5, 0, 6.4, 8.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!panda && !white && !master) {
      ctx.fillStyle = "rgba(255,255,255,.14)";
      ctx.beginPath();
      ctx.ellipse(4.5, -5.5, 5.6, 3.2, 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (white && !master) {
      // manchinha cinza na cabecinha da gatinha
      ctx.fillStyle = "#e2e8f0";
      ctx.beginPath();
      ctx.ellipse(2.5, 6.5, 4.6, 3.4, -0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    if (panda) {
      // manchas pretas dos olhos do panda
      for (const side of [-1, 1]) {
        ctx.fillStyle = master ? "#92400e" : "#17181d";
        ctx.beginPath();
        ctx.ellipse(13.5, side * 5, 4.6, 3.1, side * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(14.6, side * 4.6, 1.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = eye;
        ctx.beginPath();
        ctx.arc(15.1, side * 4.6, 1, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (robot) {
      // visor escuro do robô com os dois olhos ciano brilhando
      ctx.fillStyle = "#0b1220";
      ctx.strokeStyle = master ? "#92400e" : "#22d3ee";
      ctx.lineWidth = 1.6;
      this.roundRect(9.5, -9.5, 10.5, 19, 5);
      ctx.fill();
      ctx.stroke();
      ctx.save();
      ctx.shadowColor = master ? "#facc15" : "#22d3ee";
      ctx.shadowBlur = 7;
      ctx.fillStyle = master ? "#fde68a" : "#22d3ee";
      for (const side of [-1, 1]) {
        this.roundRect(13.5, side * 5 - 2.1, 4.6, 4.2, 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = "rgba(255,255,255,.9)";
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(14.6, side * 5 - 0.8, 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // olhos grandes do gatinho/raposa (amarelos no preto,
      // iguais aos da foto; azuis na branca; âmbar na raposa),
      // pupila fininha e sobrancelha de bravo
      for (const side of [-1, 1]) {
        ctx.fillStyle = eye;
        ctx.strokeStyle = furDark;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(14.8, side * 4.8, 3.1, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#0b0b0d";
        ctx.beginPath();
        ctx.ellipse(15.6, side * 4.8, 0.85, 1.9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,.9)";
        ctx.beginPath();
        ctx.arc(14.2, side * 4.8 - 1, 0.8, 0, Math.PI * 2);
        ctx.fill();
        // sobrancelha inclinada de bravo
        ctx.strokeStyle = white && !master ? "#94a3b8" : furDark;
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(11.8, side * 8.6);
        ctx.lineTo(17.4, side * 6.4);
        ctx.stroke();
      }
      // bigodinhos (só dos gatinhos; a raposa não tem)
      if (!fox) {
        ctx.strokeStyle = white && !master ? "rgba(100,116,139,.75)" : "rgba(255,255,255,.55)";
        ctx.lineWidth = 0.9;
        for (const side of [-1, 1]) {
          for (const off of [-1.6, 0.6]) {
            ctx.beginPath();
            ctx.moveTo(16.5, side * 2.6 + off * 0.4);
            ctx.lineTo(22.5, side * (5.6 + off));
            ctx.stroke();
          }
        }
      }
    }

    // narizinho (rosa nos gatinhos/panda, preto e maior na
    // raposa) + boquinha; no robô é a gradezinha da boca
    if (robot) {
      // boquinha de luz neon na frente do visor
      ctx.save();
      ctx.shadowColor = master ? "#facc15" : "#22d3ee";
      ctx.shadowBlur = 6;
      ctx.strokeStyle = master ? "#fde68a" : "#22d3ee";
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(19.2, -2.6);
      ctx.lineTo(19.2, 2.6);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = nose;
      ctx.beginPath();
      ctx.moveTo(19.6, fox ? -2.4 : -1.7);
      ctx.lineTo(19.6, fox ? 2.4 : 1.7);
      ctx.lineTo(fox ? 16.8 : 17.4, 0);
      ctx.closePath();
      ctx.fill();
    }
    if (!robot) {
      ctx.strokeStyle =
        panda || white || fox ? "rgba(15,23,42,.55)" : "rgba(255,255,255,.4)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(17.4, 0);
      ctx.quadraticCurveTo(15.8, -1.6, 14.6, -0.8);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(17.4, 0);
      ctx.quadraticCurveTo(15.8, 1.6, 14.6, 0.8);
      ctx.stroke();
    }

    if (white) {
      // lacinho rosa na orelha da gatinha
      ctx.fillStyle = master ? "#f59e0b" : "#ec4899";
      ctx.strokeStyle = master ? "#92400e" : "#be185d";
      ctx.lineWidth = 1.1;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(1.5, -13.5);
        ctx.lineTo(1.5 + dir * 5.4, -16.6);
        ctx.lineTo(1.5 + dir * 5.4, -10.6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(1.5, -13.5, 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (master) {
      // coroa dourada do Mestre também no bichinho
      ctx.save();
      ctx.shadowColor = "#facc15";
      ctx.shadowBlur = 24 + Math.sin(this.time * 6) * 7;
      ctx.fillStyle = "#facc15";
      ctx.strokeStyle = "#92400e";
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.45;
        const bx = 8 + Math.cos(a) * 10;
        const by = Math.sin(a) * 10;
        const tx = 8 + Math.cos(a) * 17;
        const ty = Math.sin(a) * 17;
        const px = Math.cos(a + Math.PI / 2) * 3.6;
        const py = Math.sin(a + Math.PI / 2) * 3.6;
        ctx.beginPath();
        ctx.moveTo(bx + px, by + py);
        ctx.lineTo(tx, ty);
        ctx.lineTo(bx - px, by - py);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(tx, ty, 2.3, 0, Math.PI * 2);
        ctx.fillStyle = "#fff3b0";
        ctx.fill();
        ctx.fillStyle = "#facc15";
      }
      ctx.beginPath();
      ctx.arc(8, 0, 11, 0, Math.PI * 2);
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 3.6;
      ctx.stroke();
      ctx.restore();
    }

    if (p.flash > 0) {
      // piscada vermelha ao tomar tiro, igual ao soldado
      ctx.globalAlpha = Math.min(0.62, p.flash * 3);
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.ellipse(2, 0, 21, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = Math.min(0.55, p.flash * 2.6);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(2, 0, 12, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      const rel = p.hitAngle - p.aim;
      ctx.globalAlpha = Math.min(0.9, p.flash * 4.2);
      ctx.strokeStyle = "#f87171";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(2, 0, 24, 23, 0, rel - 0.75, rel + 0.75);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // bolhinha de emoji em cima do personagem (comunicação no
  // online), com animação estilo Clash Royale: nasce grande com
  // pulinho elástico (passa do tamanho e volta), cada emoji se
  // mexe do seu jeito — 😡 treme de bravo, 😎 balança de boa,
  // 😭 chora com lágrimas caindo, 🤣 se sacode de rir — e no
  // fim encolhe e some
  private drawEmojiBubble(p: Player) {
    if (!p.emoji || p.emojiT <= 0) return;
    const ctx = this.ctx;
    const age = 2.4 - p.emojiT;
    // pulinho elástico de entrada (overshoot) + encolhida de saída
    let pop: number;
    if (age < 0.16) pop = 0.3 + (age / 0.16) * 1.05;
    else if (age < 0.3) pop = 1.35 - ((age - 0.16) / 0.14) * 0.42;
    else if (age < 0.42) pop = 0.93 + ((age - 0.3) / 0.12) * 0.1;
    else pop = 1.03;
    if (p.emojiT < 0.3) pop *= Math.max(0.2, p.emojiT / 0.3);
    const alpha = p.emojiT < 0.35 ? Math.max(0, p.emojiT / 0.35) : 1;
    // movimento de cada emoji
    let wiggleX = 0;
    let wiggleY = 0;
    let tilt = 0;
    let squashX = 1;
    let squashY = 1;
    const t = age * 10;
    if (p.emoji === "😡") {
      wiggleX = Math.sin(t * 3.1) * 2.6;
      tilt = Math.sin(t * 2.6) * 0.09;
      const pulse = 1 + Math.sin(t * 2.2) * 0.05;
      squashX = pulse;
      squashY = pulse;
    } else if (p.emoji === "😎") {
      wiggleY = Math.abs(Math.sin(age * 5.2)) * -5;
      tilt = Math.sin(age * 5.2) * 0.13;
    } else if (p.emoji === "😭") {
      wiggleY = Math.sin(age * 6.5) * 2.6;
      tilt = Math.sin(age * 3.4) * 0.06;
      squashY = 1 + Math.sin(age * 6.5) * 0.04;
    } else {
      // 🤣 se sacode de rir
      wiggleY = Math.abs(Math.sin(age * 11)) * -4.5;
      tilt = Math.sin(age * 11) * 0.2;
      squashX = 1 + Math.sin(age * 11) * 0.05;
      squashY = 1 - Math.sin(age * 11) * 0.05;
    }
    const float = Math.min(8, age * 7);
    const bx = p.x + wiggleX;
    const by = p.y + this.up() * (p.r + 52 + float) + wiggleY * -this.up();
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(bx, by);
    ctx.scale(pop * squashX, pop * squashY);
    // bolha branca com rabinho apontando pro personagem
    // (vermelhinha quando é o emoji bravo)
    ctx.fillStyle = p.emoji === "😡" ? "rgba(255,237,237,.97)" : "rgba(255,255,255,.96)";
    ctx.strokeStyle = p.emoji === "😡" ? "rgba(220,38,38,.55)" : "rgba(15,23,42,.35)";
    ctx.lineWidth = 2.2;
    ctx.shadowColor = "rgba(0,0,0,.45)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 29, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.beginPath();
    const tailDir = -this.up();
    ctx.moveTo(-9, tailDir * 23);
    ctx.lineTo(0, tailDir * 39);
    ctx.lineTo(10, tailDir * 23);
    ctx.closePath();
    ctx.fill();
    // emoji girando/balançando dentro da bolha
    ctx.save();
    ctx.rotate(this.mirrored ? -tilt : tilt);
    ctx.font = "40px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    this.worldText(p.emoji, 0, 3);
    ctx.restore();
    if (p.emoji === "😭") {
      // lágrimas caindo dos lados da bolha
      ctx.fillStyle = "rgba(56,189,248,.9)";
      for (const side of [-1, 1]) {
        const drop = (age * 46 + (side < 0 ? 0 : 14)) % 30;
        const dx = side * 21;
        const dy = tailDir * (6 + drop);
        ctx.globalAlpha = alpha * Math.max(0, 1 - drop / 30);
        ctx.beginPath();
        ctx.moveTo(dx, dy - tailDir * 6);
        ctx.quadraticCurveTo(dx + 4.4, dy + tailDir * 2, dx, dy + tailDir * 5.4);
        ctx.quadraticCurveTo(dx - 4.4, dy + tailDir * 2, dx, dy - tailDir * 6);
        ctx.fill();
      }
      ctx.globalAlpha = alpha;
    }
    if (p.emoji === "😡") {
      // veinha de raiva pulsando no canto da bolha
      const veinPulse = 0.75 + Math.sin(t * 2.4) * 0.3;
      ctx.strokeStyle = `rgba(220,38,38,${0.85 * veinPulse})`;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      const vx = 21;
      const vy = -tailDir * 21;
      for (const a of [0.4, 1.25, 2.1, 2.95]) {
        ctx.beginPath();
        ctx.moveTo(vx, vy);
        ctx.lineTo(vx + Math.cos(a) * 8 * veinPulse, vy + Math.sin(a) * 8 * veinPulse);
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.textBaseline = "alphabetic";
  }

  // barra de vida (sempre acima do personagem na tela de quem vê)
  private drawHealthBar(p: Player) {
    const ctx = this.ctx;
    const master = p.reward === 2;
    const bw = this.opts.mode === "local" ? 56 : 46;
    const bx = p.x - bw / 2;
    const by = p.y + this.up() * (p.r + 16) - (this.mirrored ? 0 : 8);
    ctx.fillStyle = "rgba(2,6,23,.78)";
    this.roundRect(bx - 1.5, by - 1.5, bw + 3, 11, 4);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.55)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = p.hp > 35 ? "#4ade80" : "#f87171";
    if (p.hp > 0) {
      this.roundRect(bx, by, (bw * Math.max(0, p.hp)) / 100, 8, 3);
      ctx.fill();
    }
    if (p.reward > 0) {
      // selinho do prêmio junto da vida: coroa do Mestre, gema do Diamante
      ctx.font = "15px system-ui";
      ctx.textAlign = "center";
      ctx.fillText(master ? "👑" : "💎", bx + bw + 13, by + 8);
    }
  }

  // escala da arena deixando a faixa do topo (HUD_SPACE) livre pra
  // barrinha de nomes/placar: em celular alto a arena já cabia com
  // sobra e nada muda; em tela baixa ela encolhe um pouco em vez de
  // ficar atrás dos nomes
  private arenaScale() {
    return Math.min(this.W / AW, Math.max(200, this.H - HUD_SPACE * 2) / AH);
  }

  // onde e em que tamanho a arena é desenhada. Robô/online: escala
  // única, arena inteira cabendo na tela (como sempre). Mesmo
  // celular: a arena estica até encostar nas bordas — largura toda
  // e altura toda abaixo da barrinha do placar, sem sobra embaixo —
  // porque com a escala única ela ficava pequena demais pros dois.
  // O esticamento tem teto (30%): em tela muito alta ou deitada ela
  // para de deformar e só centraliza o que sobrar.
  private arenaView() {
    if (this.expanded) {
      // expandido: arena encostando nas bordas (largura e altura
      // toda, barrinha do placar por cima), mesmo teto de
      // esticamento do mesmo celular pra não deformar demais
      const base = Math.min(this.W / AW, this.H / AH);
      const cap = base * 1.3;
      return {
        sx: Math.min(this.W / AW, cap),
        sy: Math.min(this.H / AH, cap),
        cx: this.W / 2,
        cy: this.H / 2,
      };
    }
    if (this.opts.mode !== "local") {
      const s = this.arenaScale();
      return { sx: s, sy: s, cx: this.W / 2, cy: this.H / 2 };
    }
    const availH = Math.max(200, this.H - HUD_SPACE);
    const base = Math.min(this.W / AW, availH / AH);
    const cap = base * 1.3;
    return {
      sx: Math.min(this.W / AW, cap),
      sy: Math.min(availH / AH, cap),
      cx: this.W / 2,
      cy: HUD_SPACE + availH / 2,
    };
  }

  // Selo de verificado de influenciador, desenho próprio do Rush
  // Strike: só o hexágono vinho de borda dourada com o V dourado,
  // brilho varrendo o hexágono e glow pulsante — sem asa (pedido
  // do dono, 2026-12-27: "Tira a asa e deixa só o verificado e
  // depois o nome", valendo pra barrinha do topo, anúncio da
  // rodada e pílula do placar). (cx, cy) é o centro, `size` a
  // altura do selinho, nas coordenadas da tela do HUD. O desenho
  // abaixo usa as coordenadas antigas do hexágono (centro em
  // 21.5, 7.5; 11.4 × 13.4), recentrado e escalado pra `size`.
  private drawVerifiedBadge(cx: number, cy: number, size: number) {
    const ctx = this.ctx;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const now = performance.now();
    const pulse = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(now / 380);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(size / 14.6, size / 14.6);
    ctx.translate(-21.5, -7.5);
    ctx.shadowColor = `rgba(250,204,21,${0.45 + pulse * 0.4})`;
    ctx.shadowBlur = (2 + pulse * 3) * (14.6 / size);
    // hexágono vinho com borda dourada
    const gold = ctx.createLinearGradient(15, 0, 28, 15);
    gold.addColorStop(0, "#fef08a");
    gold.addColorStop(0.45, "#f59e0b");
    gold.addColorStop(1, "#b45309");
    const hex = (pts: [number, number][]) => {
      const path = new Path2D();
      pts.forEach(([x, y], i) =>
        i === 0 ? path.moveTo(x, y) : path.lineTo(x, y),
      );
      path.closePath();
      return path;
    };
    ctx.fillStyle = gold;
    ctx.fill(
      hex([
        [21.5, 0.8],
        [27.2, 4.1],
        [27.2, 10.9],
        [21.5, 14.2],
        [15.8, 10.9],
        [15.8, 4.1],
      ]),
    );
    const inner = hex([
      [21.5, 2.6],
      [25.7, 5],
      [25.7, 10],
      [21.5, 12.4],
      [17.3, 10],
      [17.3, 5],
    ]);
    const wine = ctx.createLinearGradient(17, 2, 25, 13);
    wine.addColorStop(0, "#7f1d1d");
    wine.addColorStop(1, "#2a0505");
    ctx.fillStyle = wine;
    ctx.fill(inner);
    // brilho varrendo o hexágono de tempos em tempos
    if (!reduced) {
      const phase = (now % 2400) / 2400;
      if (phase > 0.52 && phase < 0.9) {
        const t = (phase - 0.52) / 0.38;
        ctx.save();
        ctx.clip(inner);
        ctx.translate(10 + t * 24, 7.5);
        ctx.rotate(0.32);
        ctx.fillStyle = `rgba(255,255,255,${0.55 * Math.sin(t * Math.PI)})`;
        ctx.fillRect(-2.5, -12, 5, 24);
        ctx.restore();
      }
    }
    // V dourado
    ctx.strokeStyle = gold;
    ctx.lineWidth = 2.3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = "rgba(0,0,0,0.7)";
    ctx.shadowBlur = 0.8;
    ctx.shadowOffsetY = 0.5;
    ctx.beginPath();
    ctx.moveTo(18.7, 4.9);
    ctx.lineTo(21.5, 10.4);
    ctx.lineTo(24.3, 4.9);
    ctx.stroke();
    ctx.restore();
  }

  // Barrinha própria no topo, fora da arena: nomes, vida, placar e
  // bolinhas dos rounds. Ela fica entre os botões da tela (pausa e
  // tela cheia pequenininhos à esquerda; código da sala à direita
  // no online), sem ficar atrás deles. O FPS mora pequenininho no
  // canto inferior esquerdo dela, abaixo do nome/vida do jogador
  // local, fora da arena em todos os modos (pedido do dono).
  private drawHUD() {
    const ctx = this.ctx;
    const leftReserve = this.opts.mode === "local" ? 8 : 104;
    const rightReserve = this.opts.mode === "online" ? 92 : 8;
    const barW = Math.min(this.W - leftReserve - rightReserve, 560);
    const barX = Math.max(leftReserve, (this.W - barW) / 2);
    // no expandido a arena passa atrás da barrinha: mais transparente
    // pra não esconder o soldado que nasce lá em cima
    ctx.fillStyle = this.expanded ? "rgba(6,9,20,.55)" : "rgba(6,9,20,.82)";
    this.roundRect(barX, 4, barW, 54, 15);
    ctx.fill();
    ctx.strokeStyle = "rgba(165,180,252,.4)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    if (this.opts.showFps !== false) {
      // FPS pequenininho e discreto no canto inferior esquerdo do
      // placar, abaixo do nome/vida do jogador local: sem pílula,
      // sem cobrir nome, vida, bolinhas nem os números do placar.
      // Verde liso, amarelo ok, vermelho travando. Desligado nas
      // Configurações, nem desenha.
      const fpsNow = Math.round(Math.min(240, this.fpsShown));
      ctx.textAlign = "left";
      ctx.font = "800 8px system-ui";
      ctx.fillStyle = fpsNow >= 85 ? "#4ade80" : fpsNow >= 50 ? "#fde047" : "#f87171";
      ctx.fillText(`${fpsNow} FPS`, barX + 7, 54);
    }
    // respiro de verdade entre o bloco do nome e o número grande
    // do placar: nome mais pra fora, número mais junto do ×
    const nameOff = Math.min(112, barW * 0.34);
    const scoreOff = Math.min(29, barW * 0.105);
    const cx = barX + barW / 2;
    ctx.textAlign = "center";
    const duo = this.opts.mode === "duo";
    const teamHp = (team: 0 | 1) =>
      this.players
        .filter((q) => q.team === team)
        .reduce((sum, q) => sum + Math.max(0, q.hp), 0) / 2;
    const sides = [
      {
        p: this.me,
        hp: duo ? teamHp(0) : this.me.hp,
        label: duo ? "TEU DUO" : this.myDisplayName(),
        dir: -1,
        // bot/mesmo celular: selo só do dono do perfil; o vermelho
        // do mesmo celular não é perfil nenhuma, sem selo
        verified: !!this.opts.myVerified,
      },
      {
        p: this.opp,
        hp: duo ? teamHp(1) : this.opp.hp,
        label: duo ? "DUO RIVAL" : this.oppDisplayName(),
        dir: 1,
        verified: this.opts.mode === "online" && !!this.opts.oppVerified,
      },
    ];
    // nome comprido (ex.: o do perfil) encolhe um pouco a fonte e,
    // se ainda não couber no seu lado sem invadir o placar do
    // meio nem sair da barrinha, corta com reticências; quem tem
    // selo reserva o espacinho dele antes do nome
    const maxNameW = Math.max(
      46,
      Math.min((nameOff - scoreOff) * 2 - 40, barW - nameOff * 2 - 12),
    );
    for (const side of sides) {
      const nx = cx + side.dir * nameOff;
      const badgeW = side.verified ? 17 : 0;
      let nameSize = barW < 200 ? 12 : 13;
      ctx.font = `900 ${nameSize}px system-ui`;
      const labelW = ctx.measureText(side.label).width;
      if (labelW + badgeW > maxNameW) {
        nameSize = Math.max(
          11,
          (nameSize * Math.max(36, maxNameW - badgeW)) / labelW,
        );
        ctx.font = `900 ${nameSize}px system-ui`;
      }
      let shownLabel = side.label;
      if (ctx.measureText(shownLabel).width + badgeW > maxNameW) {
        while (
          shownLabel.length > 3 &&
          ctx.measureText(`${shownLabel}…`).width + badgeW > maxNameW
        ) {
          shownLabel = shownLabel.slice(0, -1);
        }
        shownLabel = `${shownLabel}…`;
      }
      const shownW = ctx.measureText(shownLabel).width;
      ctx.fillStyle = side.p.color;
      // verificado primeiro, depois o nome, centralizados juntos
      // no lado dele
      if (side.verified) {
        this.drawVerifiedBadge(nx - shownW / 2 - badgeW / 2 + 7.5, 15.5, 15);
      }
      ctx.fillText(shownLabel, nx + badgeW / 2, 20);
      // barrinha de vida embaixo do nome
      const hpW = Math.min(64, barW * 0.24);
      ctx.fillStyle = "rgba(2,6,23,.85)";
      this.roundRect(nx - hpW / 2 - 1, 24, hpW + 2, 8, 4);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.4)";
      ctx.lineWidth = 1;
      ctx.stroke();
      if (side.hp > 0) {
        ctx.fillStyle = side.hp > 35 ? "#4ade80" : "#f87171";
        this.roundRect(nx - hpW / 2, 25, (hpW * Math.max(0, side.hp)) / 100, 6, 3);
        ctx.fill();
      }
      // bolinhas dos rounds vencidos
      const pipGap = Math.min(12, barW * 0.045);
      for (let s2 = 0; s2 < WIN_SCORE; s2++) {
        const px2 = nx + (s2 - (WIN_SCORE - 1) / 2) * pipGap;
        ctx.beginPath();
        ctx.arc(px2, 43, Math.min(4.2, pipGap * 0.38), 0, Math.PI * 2);
        if (s2 < side.p.score) {
          ctx.fillStyle = side.p.color;
          ctx.fill();
        } else {
          ctx.strokeStyle = "rgba(255,255,255,.35)";
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }
      ctx.font = "900 26px system-ui";
      ctx.fillStyle = side.p.color;
      ctx.fillText(String(side.p.score), cx + side.dir * scoreOff, 34);
    }
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "900 16px system-ui";
    ctx.fillText("×", cx, 32);
    // contador de rodadas embaixo do placar (primeiro a 4 =
    // melhor de 7): online o número vem do servidor; local/bot
    // é o placar somado + 1, menos no anúncio de fim de rodada/
    // partida, em que o ponto já entrou e vale a rodada que
    // acabou de terminar
    const maxRounds = WIN_SCORE * 2 - 1;
    const roundNow =
      this.opts.mode === "online"
        ? Math.max(1, this.round)
        : this.phase === "roundEnd" || this.phase === "matchEnd"
          ? Math.max(1, this.me.score + this.opp.score)
          : this.me.score + this.opp.score + 1;
    ctx.font = "900 10px system-ui";
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(`RODADA ${Math.min(roundNow, maxRounds)}/${maxRounds}`, cx, 46);
    ctx.font = "700 7.5px system-ui";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText(`PRIMEIRO A ${WIN_SCORE}`, cx, 55);
  }

  // texto do botão virado pra quem joga da ponta de cima ler certo
  private controlText(text: string, x: number, y: number, flip: boolean) {
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.85)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    if (!flip) {
      ctx.fillText(text, x, y);
    } else {
      ctx.translate(x, y);
      ctx.rotate(Math.PI);
      ctx.fillText(text, 0, 0);
    }
    ctx.restore();
  }

  private drawControls(p: Player) {
    const ctx = this.ctx;
    // raios dos botões (maiores no mesmo celular, ver controlSizes);
    // k acompanha os ícones e rótulos dentro deles
    const sz = this.controlSizes();
    // k muda por botão: acompanha o tamanho escolhido no editor
    let k = sz.kJoy;
    const FIRE_R = sz.fire;
    const JOY_R = sz.joy;
    const SHIELD_BTN_R = sz.shield;
    const KIT_R = sz.kit;
    const flip = this.opts.mode === "local" && p === this.opp;
    const b = this.buttonsFor(p);
    // transparência dos botões (padrão 70%, escolhida no editor):
    // multiplica a força de tudo que é botão (fundo, borda, ícone
    // e rótulo); menor = mais transparente.
    // Durante o anúncio da rodada e a contagem 3, 2, 1 os
    // botões esmaecem pra 0.4 e o centro da tela manda.
    const bannerDim =
      this.phase === "countdown" || this.phase === "roundEnd" ? 0.4 : 1;
    const controlsOpacity =
      clamp(this.opts.controlsOpacity ?? 0.7, 0.25, 1) * bannerDim;
    const setAlpha = (v: number) => {
      ctx.globalAlpha = clamp(v * controlsOpacity, 0, 1);
    };
    const jx = p.joy.active ? p.joy.ox : b.jx;
    const jy = p.joy.active ? p.joy.oy : b.jy;
    // Analógico, botão de atirar e escudo bem transparentes: dá pra ver a
    // arena e o soldado atrás deles, sem perder onde cada botão fica.
    setAlpha(1);
    ctx.fillStyle = "rgba(15,23,42,.20)";
    ctx.beginPath();
    ctx.arc(jx, jy, JOY_R, 0, Math.PI * 2);
    ctx.fill();
    setAlpha(0.45);
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    const kx = jx + (p.joy.active ? p.joy.dx * JOY_R * 0.55 : 0);
    const ky = jy + (p.joy.active ? p.joy.dy * JOY_R * 0.55 : 0);
    setAlpha(0.42);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(kx, ky, 24 * k, 0, Math.PI * 2);
    ctx.fill();
    setAlpha(1);
    ctx.fillStyle = "rgba(255,255,255,.35)";
    ctx.beginPath();
    ctx.arc(kx - 6 * k, ky - 7 * k, 7 * k, 0, Math.PI * 2);
    ctx.fill();
    k = sz.kFire;
    // botão de atirar: redondo grande, fundo translúcido, anel
    // grosso na cor do jogador e anel branco fino por dentro —
    // sem nada no meio (o dono mandou tirar a mira do centro)
    if (p.firing || p.keyFire) {
      setAlpha(0.5);
      ctx.fillStyle = p.color;
    } else {
      setAlpha(1);
      ctx.fillStyle = "rgba(15,23,42,.30)";
    }
    ctx.beginPath();
    ctx.arc(b.fx, b.fy, FIRE_R, 0, Math.PI * 2);
    ctx.fill();
    setAlpha(0.85);
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 4;
    ctx.stroke();
    setAlpha(0.4);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(b.fx, b.fy, FIRE_R - 5.5, 0, Math.PI * 2);
    ctx.stroke();
    if (p.locked) {
      setAlpha(0.7);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(b.fx, b.fy, FIRE_R + 5 + Math.sin(this.time * 10) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }
    setAlpha(0.95);
    ctx.font = `900 ${Math.round(11 * k)}px system-ui`;
    ctx.fillStyle = p.color;
    // vermelho: o rótulo vai pra baixo do botão (pro centro da tela),
    // porque pra cima ele caía em cima da barrinha do placar
    this.controlText(
      "ATIRAR",
      b.fx,
      flip ? b.fy + FIRE_R + 15 : b.fy + FIRE_R + 17,
      flip,
    );
    // botão do escudo: anel de recarga ao redor do botão mostra
    // a vida dele (cheio = inteiro, esvazia conforme apanha e
    // enche enquanto recarrega desligado) e brilha quando tá
    // pronto pra usar — sem selo de ✓ nem número por cima.
    k = sz.kShield;
    const shieldFrac = clamp(p.shieldHp / SHIELD_MAX_HP, 0, 1);
    const shieldOn = p.shieldOn;
    const shieldCharging = !shieldOn && p.shieldHp < SHIELD_MIN_HP;
    const shieldReady = !shieldOn && !shieldCharging;
    setAlpha(1);
    ctx.fillStyle =
      p.shieldFlash > 0 || shieldOn
        ? "rgba(56,189,248,.42)"
        : shieldCharging
          ? "rgba(69,26,3,.4)"
          : "rgba(8,47,73,.26)";
    ctx.beginPath();
    ctx.arc(b.gx, b.gy, SHIELD_BTN_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = shieldCharging ? "rgba(251,191,36,.55)" : "rgba(125,211,252,.65)";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // anel de recarga ao redor: trilho apagado + arco enchendo;
    // pronto (ou ligado) ganha brilho sutil pulsante
    {
      const ringR = SHIELD_BTN_R + 3.5;
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      const pulse = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(this.time * 5);
      setAlpha(0.35);
      ctx.strokeStyle = "rgba(125,211,252,.5)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(b.gx, b.gy, ringR, 0, Math.PI * 2);
      ctx.stroke();
      if (shieldFrac > 0) {
        setAlpha(shieldCharging ? 0.75 : 0.95);
        ctx.strokeStyle = shieldCharging
          ? "#fbbf24"
          : shieldFrac > 0.5
            ? "#7dd3fc"
            : shieldFrac > 0.25
              ? "#fbbf24"
              : "#f87171";
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        if (shieldReady || shieldOn) {
          ctx.shadowColor = "rgba(56,189,248,.9)";
          ctx.shadowBlur = 7 + pulse * 7;
        }
        ctx.beginPath();
        ctx.arc(
          b.gx,
          b.gy,
          ringR,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * shieldFrac,
        );
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      if (shieldReady) {
        setAlpha(0.16 + pulse * 0.14);
        ctx.strokeStyle = "#bae6fd";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(b.gx, b.gy, ringR + 4.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // ícone de escudo desenhado (sem emoji, igual nos dois celulares)
    ctx.save();
    ctx.translate(b.gx, b.gy);
    if (flip) ctx.rotate(Math.PI);
    setAlpha(shieldCharging ? 0.35 : 0.85);
    const shieldPath = (w: number, h: number) => {
      ctx.beginPath();
      ctx.moveTo(0, -h / 2);
      ctx.quadraticCurveTo(w / 2, -h / 2 + 3, w / 2, -h * 0.12);
      ctx.quadraticCurveTo(w / 2, h * 0.28, 0, h / 2);
      ctx.quadraticCurveTo(-w / 2, h * 0.28, -w / 2, -h * 0.12);
      ctx.quadraticCurveTo(-w / 2, -h / 2 + 3, 0, -h / 2);
      ctx.closePath();
    };
    shieldPath(34 * k, 40 * k);
    ctx.fillStyle = "#0284c7";
    ctx.fill();
    ctx.strokeStyle = "#e0f2fe";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    shieldPath(24 * k, 30 * k);
    ctx.fillStyle = "rgba(125,211,252,.75)";
    ctx.fill();
    ctx.strokeStyle = "rgba(240,249,255,.8)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // raio no meio do escudo
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(3.5 * k, -10 * k);
    ctx.lineTo(-4.5 * k, 2 * k);
    ctx.lineTo(-0.5 * k, 2 * k);
    ctx.lineTo(-3.5 * k, 10.5 * k);
    ctx.lineTo(4.5 * k, -2 * k);
    ctx.lineTo(0.5 * k, -2 * k);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    setAlpha(shieldCharging ? 0.55 : 0.85);
    ctx.font = `900 ${Math.round(11 * k)}px system-ui`;
    ctx.fillStyle = "#7dd3fc";
    this.controlText(
      "ESCUDO",
      b.gx,
      b.gy + SHIELD_BTN_R + 15,
      flip,
    );
    k = sz.kKit;
    const hasKit = p.kits > 0;
    const kitReady = hasKit && p.hp < 100;
    if (kitReady && p.hp < 45) {
      // vida baixa: anel pulsando pra lembrar do kit
      ctx.strokeStyle = "rgba(74,222,128,.85)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(b.kx, b.ky, KIT_R + 4 + Math.sin(this.time * 8) * 2.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = p.kitFlash > 0 ? "rgba(74,222,128,.9)" : "rgba(5,46,22,.55)";
    ctx.beginPath();
    ctx.arc(b.kx, b.ky, KIT_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hasKit ? "#4ade80" : "rgba(148,163,184,.6)";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.save();
    ctx.translate(b.kx, flip ? b.ky - 1 : b.ky + 1);
    if (flip) ctx.rotate(Math.PI);
    ctx.scale(0.75 * k, 0.75 * k);
    setAlpha(kitReady ? 0.95 : 0.45);
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 3.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, -11, 7, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = "#e8eef6";
    this.roundRect(-17, -11, 34, 24, 6);
    ctx.fill();
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(-3, -6, 6, 15);
    ctx.fillRect(-7.5, -1.5, 15, 6);
    ctx.restore();
    setAlpha(0.95);
    ctx.fillStyle = hasKit ? "#15803d" : "#475569";
    const kitBadgeX = flip ? b.kx - KIT_R + 4 : b.kx + KIT_R - 4;
    const kitBadgeY = flip ? b.ky + KIT_R - 4 : b.ky - KIT_R + 4;
    ctx.beginPath();
    ctx.arc(kitBadgeX, kitBadgeY, 9.5 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#bbf7d0";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${Math.round(12 * k)}px system-ui`;
    this.controlText(String(p.kits), kitBadgeX, flip ? kitBadgeY - 4.5 * k : kitBadgeY + 4.5 * k, flip);
    // rótulo CURA abaixo, no mesmo estilo dos outros botões
    // (preso na borda de baixo pra nunca sair da tela)
    setAlpha(hasKit ? 0.92 : 0.55);
    ctx.font = `900 ${Math.round(11 * k)}px system-ui`;
    ctx.fillStyle = "#86efac";
    this.controlText(
      "CURA",
      b.kx,
      flip ? b.ky + KIT_R + 15 : Math.min(this.H - 3, b.ky + KIT_R + 14),
      flip,
    );
    // botão da granada: laranja, com a contagem do round no
    // selo; apagado quando acabam as 3
    k = sz.kGrenade;
    const GRENADE_R = sz.grenade;
    const hasGrenade = p.grenades > 0;
    setAlpha(1);
    ctx.fillStyle =
      p.grenadeFlash > 0
        ? "rgba(251,146,60,.55)"
        : hasGrenade
          ? "rgba(67,20,7,.4)"
          : "rgba(30,27,24,.4)";
    ctx.beginPath();
    ctx.arc(b.nx, b.ny, GRENADE_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hasGrenade ? "#fb923c" : "rgba(148,163,184,.6)";
    ctx.lineWidth = 2.4;
    ctx.stroke();
    if (p.grenadeCool > 0 && hasGrenade) {
      // recarga do arremesso enchendo no anel
      ctx.strokeStyle = "rgba(253,230,138,.95)";
      ctx.lineWidth = 3.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(
        b.nx, b.ny, GRENADE_R - 3.5, -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * (1 - clamp(p.grenadeCool / GRENADE_COOL, 0, 1)),
      );
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(b.nx, b.ny);
    if (flip) ctx.rotate(Math.PI);
    setAlpha(hasGrenade ? 0.95 : 0.4);
    ctx.scale(k, k);
    ctx.fillStyle = "#4d7c0f";
    ctx.strokeStyle = "#1a2e05";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 3, 10, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "rgba(26,46,5,.85)";
    ctx.lineWidth = 1.8;
    for (const yy of [-2, 3, 8]) {
      ctx.beginPath();
      ctx.moveTo(-9.4, yy);
      ctx.lineTo(9.4, yy);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(0, 14);
    ctx.stroke();
    ctx.fillStyle = "#365314";
    this.roundRect(-4, -13, 8, 6, 1.8);
    ctx.fill();
    // alavanca do pino sem o anel branco: ele sobrava como uma
    // bolinha perto do número de granadas e poluía o botão
    ctx.strokeStyle = "#d6d3d1";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(3, -12);
    ctx.lineTo(8.5, -14.5);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,.4)";
    ctx.beginPath();
    ctx.ellipse(-3.6, -1, 2.6, 4.6, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    setAlpha(0.95);
    ctx.fillStyle = hasGrenade ? "#c2410c" : "#475569";
    const grenadeBadgeX = flip ? b.nx - GRENADE_R + 4 : b.nx + GRENADE_R - 4;
    const grenadeBadgeY = flip ? b.ny + GRENADE_R - 4 : b.ny - GRENADE_R + 4;
    ctx.beginPath();
    ctx.arc(grenadeBadgeX, grenadeBadgeY, 9.5 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffedd5";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${Math.round(12 * k)}px system-ui`;
    this.controlText(String(p.grenades), grenadeBadgeX, flip ? grenadeBadgeY - 4.5 * k : grenadeBadgeY + 4.5 * k, flip);
    setAlpha(0.9);
    ctx.font = `900 ${Math.round(11 * k)}px system-ui`;
    ctx.fillStyle = "#fdba74";
    this.controlText("GRANADA", b.nx, b.ny + GRENADE_R + 15, flip);
    ctx.globalAlpha = 1;
  }

  // Camada estática: fundo, arena e coberturas. Vai pro cache fora da
  // tela e só é redesenhada quando uma parede quebra ou a tela muda —
  // é a parte mais pesada do desenho (gradientes, grade, ~56 coberturas).
  private drawStaticLayer() {
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    const apoc = this.arena === "pos-apocalipse";
    const port = this.arena === "porto-pirata";
    const g = ctx.createLinearGradient(0, 0, 0, H);
    if (apoc) {
      // céu alaranjado de fim do mundo: laranja queimado em cima,
      // escurecendo pra fumaça embaixo
      g.addColorStop(0, "#7c2d12");
      g.addColorStop(0.32, "#431407");
      g.addColorStop(0.62, "#1c100a");
      g.addColorStop(1, "#120b08");
    } else if (port) {
      // noite no porto: azul profundo em cima, teal no
      // horizonte e reflexo dourado embaixo
      g.addColorStop(0, "#06182e");
      g.addColorStop(0.34, "#0b2c4c");
      g.addColorStop(0.62, "#11456e");
      g.addColorStop(1, "#071c30");
    } else {
      g.addColorStop(0, "#141b36");
      g.addColorStop(0.5, "#0b1020");
      g.addColorStop(1, "#101a30");
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    if (apoc) {
      // sol baixo e esfumaçado + silhueta de prédios destruídos no
      // horizonte (atrás da arena, aparece nas margens da tela)
      const sun = ctx.createRadialGradient(W / 2, H * 0.1, 4, W / 2, H * 0.1, Math.max(W, H) * 0.55);
      sun.addColorStop(0, "rgba(255,176,84,.55)");
      sun.addColorStop(0.35, "rgba(249,115,22,.28)");
      sun.addColorStop(1, "rgba(249,115,22,0)");
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, W, H);
      const rndSky = seededRand(31337);
      ctx.fillStyle = "rgba(16,9,6,.92)";
      let sx = -10;
      while (sx < W + 10) {
        const bw2 = 26 + rndSky() * 54;
        const bh2 = H * (0.05 + rndSky() * 0.13);
        // topo quebrado: dois degraus em vez de telhado reto
        ctx.beginPath();
        ctx.moveTo(sx, H * 0.24);
        ctx.lineTo(sx, H * 0.24 - bh2);
        ctx.lineTo(sx + bw2 * (0.35 + rndSky() * 0.3), H * 0.24 - bh2 - rndSky() * 14);
        ctx.lineTo(sx + bw2, H * 0.24 - bh2 * (0.45 + rndSky() * 0.4));
        ctx.lineTo(sx + bw2, H * 0.24);
        ctx.closePath();
        ctx.fill();
        // janelinhas: umas apagadas, uma ou outra ainda pegando fogo
        for (let i = 0; i < 7; i++) {
          const wx = sx + 4 + rndSky() * (bw2 - 9);
          const wy = H * 0.24 - bh2 + 6 + rndSky() * Math.max(8, bh2 - 14);
          ctx.fillStyle = rndSky() < 0.16 ? "rgba(255,150,50,.9)" : "rgba(255,214,170,.14)";
          ctx.fillRect(wx, wy, 3.5, 5);
        }
        ctx.fillStyle = "rgba(16,9,6,.92)";
        sx += bw2 + 3 + rndSky() * 16;
      }
    }
    if (port) {
      // lua dourada + silhueta de navios ancorados e farol no
      // horizonte, atrás da arena, aparecendo nas margens
      const moon = ctx.createRadialGradient(W / 2, H * 0.13, 4, W / 2, H * 0.13, Math.max(W, H) * 0.5);
      moon.addColorStop(0, "rgba(255,224,150,.75)");
      moon.addColorStop(0.3, "rgba(245,192,78,.28)");
      moon.addColorStop(1, "rgba(245,192,78,0)");
      ctx.fillStyle = moon;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "rgba(255,238,196,.96)";
      ctx.beginPath();
      ctx.arc(W / 2, H * 0.13, Math.min(W, H) * 0.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(230,205,150,.55)";
      ctx.beginPath();
      ctx.arc(W / 2 - Math.min(W, H) * 0.016, H * 0.13 - 6, Math.min(W, H) * 0.012, 0, Math.PI * 2);
      ctx.arc(W / 2 + Math.min(W, H) * 0.02, H * 0.13 + 8, Math.min(W, H) * 0.009, 0, Math.PI * 2);
      ctx.fill();
      // navios ancorados ao fundo: casco, mastros e velas
      const rndShip = seededRand(424);
      ctx.fillStyle = "rgba(6,18,34,.92)";
      let mx = -30;
      while (mx < W + 30) {
        const sw = 90 + rndShip() * 110;
        const baseY = H * 0.26;
        const mastH = H * (0.09 + rndShip() * 0.07);
        ctx.beginPath();
        ctx.moveTo(mx, baseY);
        ctx.lineTo(mx + sw * 0.14, baseY - 16);
        ctx.lineTo(mx + sw * 0.86, baseY - 16);
        ctx.lineTo(mx + sw, baseY);
        ctx.closePath();
        ctx.fill();
        for (const fx of [0.36, 0.62]) {
          const mastX = mx + sw * fx;
          ctx.fillRect(mastX - 2, baseY - 16 - mastH, 4, mastH);
          ctx.beginPath();
          ctx.moveTo(mastX, baseY - 16 - mastH);
          ctx.lineTo(mastX + sw * 0.16, baseY - 22);
          ctx.lineTo(mastX, baseY - 22);
          ctx.closePath();
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(mastX, baseY - 16 - mastH * 0.92);
          ctx.lineTo(mastX - sw * 0.13, baseY - 24);
          ctx.lineTo(mastX, baseY - 24);
          ctx.closePath();
          ctx.fill();
        }
        // lanterninhas dos navios ao fundo
        ctx.fillStyle = "rgba(255,205,110,.9)";
        ctx.beginPath();
        ctx.arc(mx + sw * 0.2, baseY - 10, 2.4, 0, Math.PI * 2);
        ctx.arc(mx + sw * 0.8, baseY - 10, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(6,18,34,.92)";
        mx += sw + 26 + rndShip() * 60;
      }
    }
    ctx.save();
    const v = this.arenaView();
    ctx.translate(v.cx, v.cy);
    ctx.scale(v.sx, v.sy);
    if (this.mirrored) ctx.rotate(Math.PI);
    ctx.translate(-AW / 2, -AH / 2);

    const junk = this.arena === "ferro-velho";
    this.roundRect(0, 0, AW, AH, 14);
    ctx.fillStyle = apoc ? "#33291f" : port ? "#0a2c48" : junk ? "#2b2721" : "#182242";
    ctx.fill();
    ctx.save();
    ctx.clip();
    if (apoc) {
      // chão da cidade destruída: asfalto rachado e empoeirado,
      // marcas de queimado, faixas de pedestre apagadas, calçadas
      // quebradas nas bordas e cinza espalhada (tudo com semente)
      const rnd = seededRand(6666);
      for (let i = 0; i < 30; i++) {
        const px = rnd() * AW;
        const py = rnd() * AH;
        const pr = 55 + rnd() * 160;
        ctx.fillStyle =
          i % 3 === 0 ? "rgba(120,96,70,.18)" : i % 3 === 1 ? "rgba(24,19,15,.26)" : "rgba(150,124,96,.13)";
        ctx.beginPath();
        ctx.ellipse(px, py, pr, pr * (0.4 + rnd() * 0.4), rnd() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // calçadas quebradas nas bordas (lajes desalinhadas)
      ctx.fillStyle = "rgba(168,150,128,.20)";
      ctx.fillRect(0, 0, 30, AH);
      ctx.fillRect(AW - 30, 0, 30, AH);
      ctx.fillRect(0, 0, AW, 30);
      ctx.fillRect(0, AH - 30, AW, 30);
      ctx.strokeStyle = "rgba(20,15,10,.5)";
      ctx.lineWidth = 2;
      for (let y = 64; y < AH; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y + (rnd() - 0.5) * 8);
        ctx.lineTo(30, y + (rnd() - 0.5) * 8);
        ctx.moveTo(AW - 30, y + (rnd() - 0.5) * 8);
        ctx.lineTo(AW, y + (rnd() - 0.5) * 8);
        ctx.stroke();
      }
      for (let x = 64; x < AW; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x + (rnd() - 0.5) * 8, 0);
        ctx.lineTo(x + (rnd() - 0.5) * 8, 30);
        ctx.moveTo(x + (rnd() - 0.5) * 8, AH - 30);
        ctx.lineTo(x + (rnd() - 0.5) * 8, AH);
        ctx.stroke();
      }
      // faixas de pedestre apagadas atravessando a avenida central
      ctx.fillStyle = "rgba(238,232,220,.16)";
      for (const fy of [AH / 2 - 96, AH / 2 + 74]) {
        for (let fx = AW / 2 - 58; fx < AW / 2 + 50; fx += 24) {
          if (rnd() < 0.22) continue; // faixa comida pelo tempo
          ctx.fillRect(fx, fy, 14, 22);
        }
      }
      // marcas de queimado (explosões antigas) com borda chamuscada
      for (let i = 0; i < 12; i++) {
        const px = 50 + rnd() * (AW - 100);
        const py = 50 + rnd() * (AH - 100);
        const pr = 22 + rnd() * 52;
        const sg = ctx.createRadialGradient(px, py, 2, px, py, pr);
        sg.addColorStop(0, "rgba(8,6,5,.55)");
        sg.addColorStop(0.7, "rgba(20,13,8,.32)");
        sg.addColorStop(1, "rgba(20,13,8,0)");
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
      // rachaduras no asfalto
      ctx.strokeStyle = "rgba(12,9,7,.55)";
      ctx.lineWidth = 1.8;
      for (let i = 0; i < 14; i++) {
        let cxp = rnd() * AW;
        let cyp = rnd() * AH;
        ctx.beginPath();
        ctx.moveTo(cxp, cyp);
        for (let k = 0; k < 5; k++) {
          cxp += (rnd() - 0.5) * 110;
          cyp += (rnd() - 0.5) * 110;
          ctx.lineTo(cxp, cyp);
        }
        ctx.stroke();
      }
      // entulho miúdo e cinza espalhados
      for (let i = 0; i < 170; i++) {
        ctx.fillStyle =
          i % 5 === 0 ? "rgba(190,170,145,.5)" : i % 5 === 1 ? "rgba(90,72,54,.55)" : "rgba(210,204,196,.30)";
        ctx.fillRect(rnd() * AW, rnd() * AH, 1.5 + rnd() * 4, 1.5 + rnd() * 3);
      }
      // brilho laranja do céu refletido no chão, mais forte no meio
      const glow = ctx.createRadialGradient(AW / 2, AH / 2, 40, AW / 2, AH / 2, AH * 0.62);
      glow.addColorStop(0, "rgba(249,115,22,.10)");
      glow.addColorStop(1, "rgba(249,115,22,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, AW, AH);
    } else if (port) {
      // chão do porto pirata: cais de tábuas sobre a água azul,
      // canais de água nas laterais com espuma, bacia do navio
      // no centro, filetes dourados, cordas e rosa dos ventos
      // pintada no cais (tudo com semente)
      const rnd = seededRand(1717);
      // água em volta de tudo
      const water = ctx.createLinearGradient(0, 0, AW, AH);
      water.addColorStop(0, "#0d3a5c");
      water.addColorStop(0.5, "#0a2c48");
      water.addColorStop(1, "#082238");
      ctx.fillStyle = water;
      ctx.fillRect(0, 0, AW, AH);
      // ondinhas e espuma na água
      for (let i = 0; i < 150; i++) {
        const px = rnd() * AW;
        const py = rnd() * AH;
        ctx.strokeStyle = i % 4 === 0 ? "rgba(186,230,253,.34)" : "rgba(125,211,252,.18)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 6 + rnd() * 13, Math.PI * 1.08, Math.PI * 1.72);
        ctx.stroke();
      }
      // cais principal de tábuas (o chão da luta)
      const dockX = 54;
      const dockW = AW - dockX * 2;
      const dockG = ctx.createLinearGradient(dockX, 0, AW - dockX, 0);
      dockG.addColorStop(0, "#5d4326");
      dockG.addColorStop(0.5, "#71522e");
      dockG.addColorStop(1, "#523a20");
      ctx.fillStyle = dockG;
      ctx.fillRect(dockX, 0, dockW, AH);
      ctx.save();
      ctx.beginPath();
      ctx.rect(dockX, 0, dockW, AH);
      ctx.clip();
      // tábuas atravessadas com juntas desencontradas
      ctx.strokeStyle = "rgba(38,24,12,.55)";
      ctx.lineWidth = 2;
      for (let py = 0; py <= AH; py += 30) {
        ctx.beginPath();
        ctx.moveTo(dockX, py);
        ctx.lineTo(AW - dockX, py);
        ctx.stroke();
        const joint = dockX + ((py * 37) % Math.max(60, dockW - 80)) + 30;
        ctx.beginPath();
        ctx.moveTo(joint, py);
        ctx.lineTo(joint, py + 30);
        ctx.stroke();
      }
      // manchas de madeira molhada e brilho azulado
      for (let i = 0; i < 34; i++) {
        const px = dockX + rnd() * dockW;
        const py = rnd() * AH;
        const pr = 42 + rnd() * 120;
        ctx.fillStyle =
          i % 3 === 0 ? "rgba(30,64,96,.20)" : i % 3 === 1 ? "rgba(24,16,9,.20)" : "rgba(190,150,96,.12)";
        ctx.beginPath();
        ctx.ellipse(px, py, pr, pr * (0.35 + rnd() * 0.35), rnd() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // passarela central mais clara, da base de um ao outro
      ctx.fillStyle = "rgba(214,172,112,.16)";
      ctx.fillRect(AW / 2 - 74, 0, 148, AH);
      ctx.strokeStyle = "rgba(245,192,78,.4)";
      ctx.lineWidth = 3;
      ctx.setLineDash([30, 24]);
      ctx.beginPath();
      ctx.moveTo(AW / 2 - 74, 0);
      ctx.lineTo(AW / 2 - 74, AH);
      ctx.moveTo(AW / 2 + 74, 0);
      ctx.lineTo(AW / 2 + 74, AH);
      ctx.stroke();
      ctx.setLineDash([]);
      // rosa dos ventos pintada no cais, acima e abaixo do navio
      for (const cyRose of [AH * 0.31, AH * 0.69]) {
        ctx.save();
        ctx.translate(AW / 2, cyRose);
        ctx.strokeStyle = "rgba(245,192,78,.42)";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 44, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const len = i % 2 === 0 ? 44 : 27;
          ctx.fillStyle = i % 2 === 0 ? "rgba(245,192,78,.5)" : "rgba(186,230,253,.4)";
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * len, Math.sin(a) * len);
          ctx.lineTo(Math.cos(a + 0.16) * 10, Math.sin(a + 0.16) * 10);
          ctx.lineTo(Math.cos(a - 0.16) * 10, Math.sin(a - 0.16) * 10);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
      // bacia do navio no centro: água escura com moldura do
      // cais e espuma encostando no casco
      ctx.fillStyle = "#07273f";
      this.roundRect(188, AH / 2 - 84, AW - 376, 168, 18);
      ctx.fill();
      ctx.strokeStyle = "rgba(186,230,253,.5)";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = "#c9973f";
      ctx.lineWidth = 4;
      this.roundRect(180, AH / 2 - 92, AW - 360, 184, 20);
      ctx.stroke();
      for (let i = 0; i < 26; i++) {
        const px = 196 + rnd() * (AW - 392);
        const py = AH / 2 - 76 + rnd() * 152;
        ctx.strokeStyle = "rgba(186,230,253,.4)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 5 + rnd() * 10, Math.PI * 1.05, Math.PI * 1.7);
        ctx.stroke();
      }
      // borda do cais: vigas, filete dourado e postes com corda
      for (const edgeX of [dockX, AW - dockX]) {
        ctx.fillStyle = "#3d2812";
        ctx.fillRect(edgeX - 7, 0, 14, AH);
        ctx.fillStyle = "rgba(245,192,78,.75)";
        ctx.fillRect(edgeX - 1.5, 0, 3, AH);
        for (let py = 46; py < AH; py += 118) {
          ctx.fillStyle = "#2c1c0e";
          ctx.beginPath();
          ctx.arc(edgeX, py, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#c9973f";
          ctx.lineWidth = 2.4;
          ctx.stroke();
          ctx.fillStyle = "#f5c04e";
          ctx.beginPath();
          ctx.arc(edgeX, py, 3, 0, Math.PI * 2);
          ctx.fill();
          if (py + 118 < AH) {
            ctx.strokeStyle = "rgba(232,220,192,.55)";
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.moveTo(edgeX, py + 6);
            ctx.quadraticCurveTo(edgeX + (edgeX < AW / 2 ? -7 : 7), py + 59, edgeX, py + 112);
            ctx.stroke();
          }
        }
      }
      // reflexo dourado da lua na água das laterais
      const shine = ctx.createLinearGradient(0, 0, 0, AH);
      shine.addColorStop(0, "rgba(245,192,78,.16)");
      shine.addColorStop(0.5, "rgba(245,192,78,.03)");
      shine.addColorStop(1, "rgba(245,192,78,.12)");
      ctx.fillStyle = shine;
      ctx.fillRect(0, 0, dockX - 8, AH);
      ctx.fillRect(AW - dockX + 8, 0, dockX - 8, AH);
    } else if (junk) {
      // chão de ferro-velho: terra batida, manchas de óleo, vagas
      // apagadas nas bordas e entulho espalhado (tudo com semente)
      const rnd = seededRand(4242);
      for (let i = 0; i < 26; i++) {
        const px = rnd() * AW;
        const py = rnd() * AH;
        const pr = 60 + rnd() * 150;
        ctx.fillStyle = i % 3 === 0 ? "rgba(84,66,44,.20)" : i % 3 === 1 ? "rgba(52,54,60,.22)" : "rgba(66,52,36,.18)";
        ctx.beginPath();
        ctx.ellipse(px, py, pr, pr * (0.4 + rnd() * 0.4), rnd() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 16; i++) {
        const px = rnd() * AW;
        const py = rnd() * AH;
        const pr = 14 + rnd() * 34;
        ctx.fillStyle = "rgba(8,8,10,.34)";
        ctx.beginPath();
        ctx.ellipse(px, py, pr, pr * 0.55, rnd() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(120,90,160,.10)";
        ctx.beginPath();
        ctx.ellipse(px - pr * 0.2, py - pr * 0.15, pr * 0.55, pr * 0.3, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = "rgba(240,238,230,.15)";
      ctx.lineWidth = 4;
      for (const vx of [64, AW - 64]) {
        ctx.beginPath();
        ctx.moveTo(vx, 30);
        ctx.lineTo(vx, AH - 30);
        ctx.stroke();
        for (let vy = 90; vy < AH - 40; vy += 118) {
          ctx.beginPath();
          ctx.moveTo(vx === 64 ? 8 : AW - 64, vy);
          ctx.lineTo(vx === 64 ? 64 : AW - 8, vy);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = "rgba(0,0,0,.35)";
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 9; i++) {
        let cxp = rnd() * AW;
        let cyp = rnd() * AH;
        ctx.beginPath();
        ctx.moveTo(cxp, cyp);
        for (let k = 0; k < 4; k++) {
          cxp += (rnd() - 0.5) * 90;
          cyp += (rnd() - 0.5) * 90;
          ctx.lineTo(cxp, cyp);
        }
        ctx.stroke();
      }
      for (let i = 0; i < 110; i++) {
        ctx.fillStyle = i % 4 === 0 ? "rgba(178,102,52,.5)" : "rgba(160,158,150,.4)";
        ctx.fillRect(rnd() * AW, rnd() * AH, 2 + rnd() * 4, 2 + rnd() * 3);
      }
    } else {
      ctx.strokeStyle = "rgba(148,163,255,.10)";
      ctx.lineWidth = 1;
      const step = 44;
      for (let x = 0; x <= AW; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, AH);
        ctx.stroke();
      }
      for (let y = 0; y <= AH; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(AW, y);
        ctx.stroke();
      }
    }
    // metade do rival vermelha, a minha azul (na minha tela)
    const oppHalfY = this.mirrored ? AH / 2 : 0;
    const myHalfY = this.mirrored ? 0 : AH / 2;
    ctx.fillStyle = "rgba(251,77,109,.07)";
    ctx.fillRect(0, oppHalfY, AW, AH / 2);
    ctx.fillStyle = "rgba(56,189,248,.07)";
    ctx.fillRect(0, myHalfY, AW, AH / 2);
    const patches: [number, number, number, number, string][] = junk || apoc || port ? [] : [
      [-0.34, -0.3, 0.16, 0.3, "rgba(74,222,128,.07)"], [0.34, 0.3, 0.16, 0.3, "rgba(74,222,128,.07)"],
      [-0.34, 0.3, 0.16, 0.3, "rgba(217,164,65,.07)"], [0.34, -0.3, 0.16, 0.3, "rgba(217,164,65,.07)"],
      [-0.1, -0.32, 0.13, 0.26, "rgba(217,164,65,.06)"], [0.1, 0.32, 0.13, 0.26, "rgba(217,164,65,.06)"],
      [-0.1, 0.32, 0.13, 0.26, "rgba(74,222,128,.06)"], [0.1, -0.32, 0.13, 0.26, "rgba(74,222,128,.06)"],
    ];
    for (const pt of patches) {
      ctx.fillStyle = pt[4];
      ctx.beginPath();
      ctx.ellipse(AW * (0.5 + pt[0]), AH * (0.5 + pt[1]), (AW * pt[2]) / 2, (AH * pt[3]) / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!port) {
      const roadW = Math.min(AW, AH) * 0.17;
      ctx.fillStyle = apoc
        ? "rgba(20,16,13,.34)"
        : junk ? "rgba(146,110,70,.13)" : "rgba(255,255,255,.055)";
      ctx.fillRect(AW / 2 - roadW / 2, 0, roadW, AH);
      ctx.fillRect(0, AH / 2 - roadW / 2, AW, roadW);
      ctx.strokeStyle = apoc
        ? "rgba(253,224,71,.30)"
        : junk ? "rgba(253,224,71,.22)" : "rgba(253,224,71,.35)";
      ctx.lineWidth = 3;
      ctx.setLineDash([26, 22]);
      ctx.beginPath();
      ctx.moveTo(AW / 2, 0);
      ctx.lineTo(AW / 2, AH);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, AH / 2);
      ctx.lineTo(AW, AH / 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // só a marcação colorida das bases, sem texto dentro da arena
    const bases: { p: Player; y: number }[] = [
      { p: this.opp, y: this.mirrored ? AH * 0.9 : AH * 0.1 },
      { p: this.me, y: this.mirrored ? AH * 0.1 : AH * 0.9 },
    ];
    for (const bs of bases) {
      ctx.fillStyle = bs.p.color;
      ctx.globalAlpha = 0.13;
      ctx.beginPath();
      ctx.ellipse(AW / 2, bs.y, AW * 0.3, AH * 0.055, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = bs.p.color;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = "rgba(255,255,255,.22)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(AW / 2, AH / 2, Math.min(AW, AH) * 0.16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, AH / 2);
    ctx.lineTo(AW, AH / 2);
    ctx.stroke();
    ctx.restore();
    this.roundRect(0, 0, AW, AH, 14);
    ctx.strokeStyle = apoc ? "rgba(251,146,60,.55)" : port ? "rgba(245,192,78,.75)" : "rgba(165,180,252,.55)";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // sombras projetadas dos covers (v188, só no Alto): cada
    // obstáculo joga sombra no chão na direção contrária à
    // luz da arena, mais comprida quanto mais alto ele é
    // (navio e ruína compridas, saco de areia curtinha).
    // Fica na camada estática: custo zero por frame. No
    // Baixo os covers ficam sem sombra projetada, como antes.
    if (this.fxHigh()) {
      const L = this.arenaLight();
      const heights: Record<string, number> = {
        ship: 52, ruin: 42, car: 34, platform: 30, brick: 28,
        concrete: 26, cannon: 26, crate: 24, barrel: 20,
        tires: 16, sand: 13, rubble: 12,
      };
      ctx.save();
      this.roundRect(0, 0, AW, AH, 14);
      ctx.clip();
      const layers: [number, number][] = [
        [1.3, 0.1], [1, 0.15], [0.68, 0.16],
      ];
      for (const o of this.obstacles) {
        if (o.dead) continue;
        const hgt = (heights[o.type ?? ""] ?? 22) * L.len;
        for (const [k, alpha] of layers) {
          const ox = L.dx * hgt * k;
          const oy = L.dy * hgt * k;
          ctx.fillStyle = `rgba(0,0,0,${alpha})`;
          ctx.beginPath();
          ctx.moveTo(o.x, o.y);
          ctx.lineTo(o.x + o.w, o.y);
          ctx.lineTo(o.x + o.w + ox, o.y + oy);
          ctx.lineTo(o.x + o.w + ox, o.y + o.h + oy);
          ctx.lineTo(o.x + ox, o.y + o.h + oy);
          ctx.lineTo(o.x, o.y + o.h);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    }

    for (const o of this.obstacles) {
      if (o.dead) continue;
      if (o.type === "brick") {
        this.drawBrick(o);
        continue;
      }
      if (o.type === "sand") {
        this.drawSand(o);
        continue;
      }
      if (o.type === "concrete") {
        this.drawConcrete(o);
        continue;
      }
      if (o.type === "car") {
        this.drawCar(o);
        continue;
      }
      if (o.type === "tires") {
        this.drawTires(o);
        continue;
      }
      if (o.type === "ruin") {
        this.drawRuin(o);
        continue;
      }
      if (o.type === "rubble") {
        this.drawRubble(o);
        continue;
      }
      if (o.type === "ship") {
        this.drawShip(o);
        continue;
      }
      if (o.type === "platform") {
        this.drawPlatform(o);
        continue;
      }
      if (o.type === "crate") {
        this.drawCrate(o);
        continue;
      }
      if (o.type === "barrel") {
        this.drawBarrel(o);
        continue;
      }
      if (o.type === "cannon") {
        this.drawCannon(o);
        continue;
      }
      ctx.fillStyle = "rgba(0,0,0,.35)";
      this.roundRect(o.x + 3, o.y + 5, o.w, o.h, 7);
      ctx.fill();
      const og = ctx.createLinearGradient(o.x, o.y, o.x, o.y + o.h);
      og.addColorStop(0, "#475569");
      og.addColorStop(1, "#2b3752");
      ctx.fillStyle = og;
      this.roundRect(o.x, o.y, o.w, o.h, 7);
      ctx.fill();
      ctx.strokeStyle = "#7c8db5";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = "rgba(203,213,225,.35)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(o.x + 5, o.y + 5);
      ctx.lineTo(o.x + o.w - 5, o.y + o.h - 5);
      ctx.moveTo(o.x + o.w - 5, o.y + 5);
      ctx.lineTo(o.x + 5, o.y + o.h - 5);
      ctx.stroke();
    }

    // vinheta + luz ambiente (v188, só no Alto): a arena se
    // destaca do fundo sem escurecer o centro onde a luta
    // rola. No Baixo o chão fica chapado, como no antigo —
    // só a borda da arena continua.
    if (this.fxHigh()) {
    ctx.save();
    this.roundRect(0, 0, AW, AH, 14);
    ctx.clip();
    const vignette = ctx.createRadialGradient(
      AW / 2,
      AH / 2,
      Math.min(AW, AH) * 0.34,
      AW / 2,
      AH / 2,
      Math.max(AW, AH) * 0.74,
    );
    vignette.addColorStop(0, "rgba(2,6,16,0)");
    vignette.addColorStop(0.62, "rgba(2,6,16,0)");
    vignette.addColorStop(0.86, "rgba(2,6,16,.18)");
    vignette.addColorStop(1, "rgba(2,6,16,.42)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, AW, AH);
    // luz ambiente direcional (v188): o lado da luz ganha um
    // banho da cor da arena e o lado oposto escurece — é o
    // que amarra chão, covers e sombras na mesma iluminação.
    // Também na camada estática (custo zero por frame).
    {
      const L = this.arenaLight();
      const span = Math.max(AW, AH) * 0.72;
      const wash = ctx.createLinearGradient(
        AW / 2 - L.dx * span, AH / 2 - L.dy * span,
        AW / 2 + L.dx * span, AH / 2 + L.dy * span,
      );
      wash.addColorStop(0, `rgba(${L.tint},.15)`);
      wash.addColorStop(0.42, `rgba(${L.tint},.04)`);
      wash.addColorStop(0.62, "rgba(0,0,0,0)");
      wash.addColorStop(1, "rgba(0,0,0,.22)");
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, AW, AH);
      // clarão suave no canto da luz (sol/refletor fora da arena)
      const pool = ctx.createRadialGradient(
        AW * (0.5 - L.dx * 0.42), AH * (0.5 - L.dy * 0.42), 20,
        AW * (0.5 - L.dx * 0.42), AH * (0.5 - L.dy * 0.42), AH * 0.55,
      );
      pool.addColorStop(0, `rgba(${L.tint},.12)`);
      pool.addColorStop(1, `rgba(${L.tint},0)`);
      ctx.fillStyle = pool;
      ctx.fillRect(0, 0, AW, AH);
    }
    ctx.strokeStyle = "rgba(0,0,0,.34)";
    ctx.lineWidth = 9;
    this.roundRect(4, 4, AW - 8, AH - 8, 12);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.10)";
    ctx.lineWidth = 2;
    this.roundRect(1.5, 1.5, AW - 3, AH - 3, 13);
    ctx.stroke();
    ctx.restore();
    }

    ctx.restore();
  }

  private renderStaticLayer() {
    if (!this.bgCanvas) this.bgCanvas = document.createElement("canvas");
    const bg = this.bgCanvas;
    bg.width = Math.round(this.W * this.dpr);
    bg.height = Math.round(this.H * this.dpr);
    const bgCtx = bg.getContext("2d");
    if (!bgCtx) {
      this.bgDirty = false;
      this.bgSoftDirtyAt = 0;
      return;
    }
    bgCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const main = this.ctx;
    this.ctx = bgCtx;
    this.drawStaticLayer();
    this.ctx = main;
    this.bgDirty = false;
    this.bgSoftDirtyAt = 0;
  }

  // Focos de fogo do pós-apocalipse por cima da camada estática:
  // brilho laranja tremulando + fumaça subindo (pro lado de cima da
  // tela de quem tá jogando, mesmo no mundo girado do convidado).
  // Tudo calculado do relógio do jogo, sem estado — custo mínimo.
  private drawApocFire() {
    const ctx = this.ctx;
    const up = this.up();
    APOC_FIRES.forEach(([fx, fy], i) => {
      const flicker = 0.82 + 0.18 * Math.sin(this.time * 9 + i * 2.4) * Math.sin(this.time * 5.3 + i);
      const r = 78 * flicker;
      const g = ctx.createRadialGradient(fx, fy, 2, fx, fy, r);
      g.addColorStop(0, "rgba(255,190,80,.34)");
      g.addColorStop(0.45, "rgba(249,115,22,.18)");
      g.addColorStop(1, "rgba(249,115,22,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(fx, fy, r, 0, Math.PI * 2);
      ctx.fill();
      // chaminha no centro do foco
      const fh = 16 + 7 * Math.sin(this.time * 11 + i * 3.1);
      ctx.fillStyle = "rgba(255,170,60,.75)";
      ctx.beginPath();
      ctx.ellipse(fx, fy + up * fh * 0.32, 7, fh * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,230,160,.85)";
      ctx.beginPath();
      ctx.ellipse(fx, fy + up * fh * 0.18, 3.6, fh * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      // fumaça: 3 baforadas subindo e desmanchando em ciclo
      for (let k = 0; k < 3; k++) {
        const t = (this.time * 0.16 + i * 0.37 + k / 3) % 1;
        const px = fx + Math.sin((t * 5 + i) * 1.7) * 10 * t;
        const py = fy + up * (14 + t * 96);
        const pr = 13 + t * 30;
        ctx.fillStyle = `rgba(38,32,28,${0.20 * (1 - t)})`;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  private draw() {
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    if (
      this.bgDirty ||
      !this.bgCanvas ||
      (this.bgSoftDirtyAt > 0 && performance.now() - this.bgSoftDirtyAt > 150)
    ) {
      this.renderStaticLayer();
    }
    ctx.fillStyle = "#0b1020";
    ctx.fillRect(0, 0, W, H);
    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    if (this.bgCanvas) ctx.drawImage(this.bgCanvas, shakeX, shakeY, W, H);
    ctx.save();
    if (this.shake > 0) ctx.translate(shakeX, shakeY);
    const v = this.arenaView();
    ctx.translate(v.cx, v.cy);
    ctx.scale(v.sx, v.sy);
    if (this.mirrored) ctx.rotate(Math.PI);
    ctx.translate(-AW / 2, -AH / 2);

    if (this.arena === "pos-apocalipse") this.drawApocFire();

    // poeira ambiente flutuando na luz da arena (v188):
    // pontinhos derivando devagar, calculados do relógio —
    // sem estado e sem custo no Leve
    if (this.fxHigh() && this.particleScale > 0.45) {
      const L = this.arenaLight();
      ctx.fillStyle = `rgba(${L.tint},.16)`;
      for (let i = 0; i < 26; i++) {
        const seed = i * 137.5;
        const mx = (seed * 7.3 + this.time * (9 + (i % 5) * 3)) % AW;
        const my = (seed * 11.7 + Math.sin(this.time * 0.4 + i * 1.7) * 26 + AH) % AH;
        ctx.beginPath();
        ctx.arc(mx, my, 1.3 + (i % 3) * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // luz do disparo (v188, só no Alto): quem atira ilumina o
    // chão e os covers em volta por um instante, na cor do clarão
    if (this.fxHigh()) {
      for (const p of this.players) {
        if (p.dead || p.muzzle <= 0.03) continue;
        if (p === this.opp && !this.oppSeenOrBot()) continue;
        const gx = p.x + Math.cos(p.aim) * 52;
        const gy = p.y + Math.sin(p.aim) * 52;
        const strength = Math.min(1, p.muzzle / 0.09);
        const r = (p.weapon === "escopeta" ? 150 : 105) * (0.7 + strength * 0.3);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const glow = ctx.createRadialGradient(gx, gy, 4, gx, gy, r);
        const rgb = p.reward === 2 ? "250,204,21" : p.reward === 1 ? "56,189,248" : "251,191,36";
        glow.addColorStop(0, `rgba(${rgb},${0.34 * strength})`);
        glow.addColorStop(0.5, `rgba(${rgb},${0.14 * strength})`);
        glow.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(gx, gy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    if (this.phase === "play" || this.phase === "countdown") {
      for (const p of this.players) {
        if (p.dead) continue;
        if (p === this.opp && !this.oppSeenOrBot()) continue;
        this.drawLaser(p);
      }
    }

    for (const bl of this.bullets) {
      const owner = this.players[bl.owner] ?? this.me;
      // sombrinha da bala no chão (só no Alto), deslocada na
      // direção da sombra da arena: dá altura ao traçante
      if (this.fxHigh()) {
        const L = this.arenaLight();
        ctx.strokeStyle = "rgba(0,0,0,.32)";
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(bl.x - bl.vx * 0.02 + L.dx * 13, bl.y - bl.vy * 0.02 + L.dy * 13);
        ctx.lineTo(bl.x + L.dx * 13, bl.y + L.dy * 13);
        ctx.stroke();
      }
      // traçante do prêmio: tiro azul brilhante (Diamante) ou
      // dourado (Mestre), com brilho em volta pra todo mundo ver
      if (owner.reward > 0) {
        ctx.strokeStyle = owner.reward === 2 ? "rgba(250,204,21,.6)" : "rgba(56,189,248,.45)";
        ctx.lineWidth = owner.reward === 2 ? 13 : 9;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(bl.x - bl.vx * 0.03, bl.y - bl.vy * 0.03);
        ctx.lineTo(bl.x, bl.y);
        ctx.stroke();
      }
      ctx.strokeStyle = owner.reward === 2 ? "#facc15" : owner.reward === 1 ? "#38bdf8" : owner.color;
      ctx.lineWidth = owner.reward === 2 ? 6 : owner.reward > 0 ? 5 : 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(bl.x - bl.vx * 0.022, bl.y - bl.vy * 0.022);
      ctx.lineTo(bl.x, bl.y);
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(bl.x, bl.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const p of this.players) {
      if (p.dead) continue;
      if (p === this.opp && !this.oppSeenOrBot()) continue;
      if (p !== this.me) this.drawPlayer(p);
    }
    if (!this.me.dead) this.drawPlayer(this.me);
    // luz no personagem (v188, só no Alto): clarão macio do
    // lado da luz da arena por cima do corpo — volume sem
    // redesenhar cada personagem.
    if (this.fxHigh() && this.particleScale > 0.45) {
      const L = this.arenaLight();
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const p of this.players) {
        if (p.dead) continue;
        if (p === this.opp && !this.oppSeenOrBot()) continue;
        const lx = p.x - L.dx * 13;
        const ly = p.y - L.dy * 13;
        const grad = ctx.createRadialGradient(lx, ly, 2, lx, ly, 34);
        grad.addColorStop(0, `rgba(${L.tint},.20)`);
        grad.addColorStop(1, `rgba(${L.tint},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(lx, ly, 34, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      // lado oposto à luz escurece um tiquinho (sombreamento)
      ctx.save();
      ctx.globalCompositeOperation = "multiply";
      for (const p of this.players) {
        if (p.dead) continue;
        if (p === this.opp && !this.oppSeenOrBot()) continue;
        const sx2 = p.x + L.dx * 15;
        const sy2 = p.y + L.dy * 15;
        const grad = ctx.createRadialGradient(sx2, sy2, 2, sx2, sy2, 32);
        grad.addColorStop(0, "rgba(120,120,140,.55)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sx2, sy2, 32, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    for (const p of this.players) {
      if (p === this.opp && !this.oppSeenOrBot()) continue;
      this.drawShield(p);
    }
    // granadas voando: marcador preciso de onde vai cair
    // (anel + mira pulsando, encolhendo conforme ela desce),
    // sombra no chão e a granada girando no arco
    for (const g of this.grenades) {
      const f = clamp(g.t / g.dur, 0, 1);
      const owner = this.players[g.owner] ?? this.me;
      const ringR = GRENADE_BLAST_R * (0.35 + 0.65 * f);
      ctx.strokeStyle = "rgba(251,146,60,.85)";
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(g.tx, g.ty, ringR, this.time * 3, this.time * 3 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(253,230,138,.9)";
      ctx.lineWidth = 2.4;
      const pulse = 13 + Math.sin(this.time * 14) * 2.5;
      ctx.beginPath();
      ctx.arc(g.tx, g.ty, pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(g.tx - pulse - 7, g.ty);
      ctx.lineTo(g.tx - 5, g.ty);
      ctx.moveTo(g.tx + 5, g.ty);
      ctx.lineTo(g.tx + pulse + 7, g.ty);
      ctx.moveTo(g.tx, g.ty - pulse - 7);
      ctx.lineTo(g.tx, g.ty - 5);
      ctx.moveTo(g.tx, g.ty + 5);
      ctx.lineTo(g.tx, g.ty + pulse + 7);
      ctx.stroke();
      // sombra acompanhando no chão
      ctx.fillStyle = "rgba(0,0,0,.4)";
      ctx.beginPath();
      ctx.ellipse(g.x, g.y + 8, 11, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // corpo da granada subindo e descendo no arco
      const lift = Math.sin(f * Math.PI);
      const gy2 = g.y - lift * 46;
      const gs = 1 + lift * 0.55;
      ctx.save();
      ctx.translate(g.x, gy2);
      ctx.rotate(this.time * 9 + g.owner * 2);
      ctx.scale(gs, gs);
      ctx.fillStyle = "#3f6212";
      ctx.strokeStyle = "#1a2e05";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 1, 8.5, 10.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "rgba(26,46,5,.8)";
      ctx.lineWidth = 1.6;
      for (const yy of [-4, 0.5, 5]) {
        ctx.beginPath();
        ctx.moveTo(-8, yy);
        ctx.lineTo(8, yy);
        ctx.stroke();
      }
      ctx.fillStyle = "#365314";
      this.roundRect(-3.4, -14, 6.8, 5.5, 1.6);
      ctx.fill();
      ctx.strokeStyle = "#d6d3d1";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(5.5, -13, 3.6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = owner.color;
      ctx.beginPath();
      ctx.arc(0, 1, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (this.opts.mode === "duo") {
      // nome de cada bot do Duo em cima da cabeça: parceiro azul
      // contigo, rivais vermelhos — pra saber quem é quem
      ctx.textAlign = "center";
      ctx.font = "900 17px system-ui";
      for (const p of this.players) {
        if (p === this.me || p.dead || !p.name) continue;
        ctx.fillStyle = p.color;
        this.worldText(p.name, p.x, p.y - 46, "rgba(2,6,23,.85)");
      }
    }
    // bolhinhas de emoji por cima de tudo (partida online:
    // jogador real ou Bot da busca ranqueada)
    if (this.opts.mode === "online" || this.opts.rankedBot) {
      if (this.oppSeenOrBot()) this.drawEmojiBubble(this.opp);
      this.drawEmojiBubble(this.me);
    }
    // partículas por tipo (v188): faísca em risquinho na
    // direção do voo, poeira/fumaça em bolha macia que
    // cresce e desmancha, pedacinho sólido como antes
    ctx.lineCap = "round";
    for (const pt of this.particles) {
      const f = pt.t / pt.life;
      if (pt.kind === "spark") {
        ctx.globalAlpha = Math.max(0, 1 - f);
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(1, pt.r * 0.75);
        ctx.beginPath();
        ctx.moveTo(pt.x - pt.vx * 0.028, pt.y - pt.vy * 0.028);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
      } else if (pt.kind === "dust" || pt.kind === "smoke") {
        ctx.globalAlpha = Math.max(0, (1 - f) * (pt.kind === "smoke" ? 0.2 : 0.26));
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r * (1 + f * 1.9), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.globalAlpha = Math.max(0, 1 - f);
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x - pt.r, pt.y - pt.r, pt.r * 2, pt.r * 2);
      }
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "center";
    for (const f of this.floaters) {
      ctx.globalAlpha = Math.max(0, 1 - f.t / (f.dur ?? 0.8));
      ctx.fillStyle = f.color;
      if (f.big) {
        // número de dano: nasce grande e assenta, com contorno escuro
        const pop = 1 + 0.55 * Math.max(0, 1 - f.t / 0.16);
        ctx.font = `900 ${Math.round(27 * pop)}px system-ui`;
        this.worldText(f.text, f.x, f.y, "rgba(69,10,10,.85)");
      } else {
        ctx.font = "900 24px system-ui";
        this.worldText(f.text, f.x, f.y);
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // com a tela final em HTML aberta, nada de barrinha: atrás
    // dela fica só a arena da última rodada
    if (this.phase !== "menu" && !this.endOverlayShown) this.drawHUD();
    if (this.phase === "play" || this.phase === "countdown" || this.phase === "roundEnd") {
      this.drawControls(this.me);
      if (this.opts.mode === "local") this.drawControls(this.opp);
      // o FPS não mora mais na arena (nem na lateral do mesmo
      // celular): ele fica pequenininho no canto do placar
      // superior, desenhado no drawHUD em todos os modos
    }

    if (this.phase === "countdown") {
      const c = Math.ceil(this.countT - 0.2);
      ctx.fillStyle = "rgba(4,6,16,.32)";
      ctx.fillRect(0, 0, W, H);
      // faixa horizontal escura com degradê nas pontas atrás da
      // contagem: leitura total sobre carros e escombros
      const bandTop = H / 2 - 92;
      const bandBottom = H / 2 + 134;
      const band = ctx.createLinearGradient(0, 0, W, 0);
      band.addColorStop(0, "rgba(4,8,20,0)");
      band.addColorStop(0.16, "rgba(4,8,20,.66)");
      band.addColorStop(0.5, "rgba(4,8,20,.78)");
      band.addColorStop(0.84, "rgba(4,8,20,.66)");
      band.addColorStop(1, "rgba(4,8,20,0)");
      ctx.fillStyle = band;
      ctx.fillRect(0, bandTop, W, bandBottom - bandTop);
      const hair = ctx.createLinearGradient(0, 0, W, 0);
      hair.addColorStop(0, "rgba(0,0,0,0)");
      hair.addColorStop(0.5, c > 0 ? "rgba(56,189,248,.9)" : "rgba(250,204,21,.95)");
      hair.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = hair;
      ctx.fillRect(0, bandTop, W, 2);
      ctx.fillRect(0, bandBottom - 2, W, 2);
      // pop rápido de escala a cada número (e no VAI!): nasce
      // maior e assenta em ~0,25s; sem movimento se o aparelho
      // pede redução de animação
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      const progress =
        c > 0
          ? clamp(c + 0.2 - this.countT, 0, 1)
          : clamp((0.2 - this.countT) / 0.2, 0, 1);
      const pop = reduced ? 1 : 1 + 0.3 * Math.exp(-progress * 7);
      const countSize = Math.min(104, W * 0.27);
      ctx.save();
      ctx.translate(W / 2, H / 2 + 6);
      ctx.scale(pop, pop);
      ctx.transform(1, 0, -0.045, 1, 0, 0);
      ctx.textAlign = "center";
      ctx.lineJoin = "round";
      ctx.font = `${countSize}px "Black Ops One", system-ui, sans-serif`;
      const countGrad = ctx.createLinearGradient(0, -countSize, 0, countSize * 0.35);
      if (c > 0) {
        countGrad.addColorStop(0, "#ffffff");
        countGrad.addColorStop(0.55, "#bae6fd");
        countGrad.addColorStop(1, "#0284c7");
      } else {
        countGrad.addColorStop(0, "#ffffff");
        countGrad.addColorStop(0.5, "#fde68a");
        countGrad.addColorStop(1, "#d97706");
      }
      ctx.shadowColor = c > 0 ? "rgba(56,189,248,.75)" : "rgba(250,204,21,.85)";
      ctx.shadowBlur = 22;
      ctx.strokeStyle = "rgba(2,6,16,.95)";
      ctx.lineWidth = Math.max(6, countSize * 0.09);
      const countText = c > 0 ? String(c) : "VAI!";
      ctx.strokeText(countText, 0, countSize * 0.36);
      ctx.fillStyle = countGrad;
      ctx.fillText(countText, 0, countSize * 0.36);
      ctx.restore();
      ctx.shadowBlur = 0;
      ctx.textAlign = "center";
      ctx.font = "700 17px \"Chakra Petch\", system-ui, sans-serif";
      ctx.fillStyle = "#e0e7ff";
      ctx.shadowColor = "rgba(0,0,0,.8)";
      ctx.shadowBlur = 6;
      ctx.fillText(
        `RODADA ${this.me.score + this.opp.score + 1} — PREPARE-SE!`,
        W / 2,
        H / 2 + 82,
      );
      // nome da arena da rodada: muda a cada rodada, rodando pelas 4
      ctx.font = "700 21px \"Chakra Petch\", system-ui, sans-serif";
      ctx.fillStyle = "#fde047";
      ctx.fillText(ARENA_NAME[this.arena].toUpperCase(), W / 2, H / 2 + 114);
      ctx.shadowBlur = 0;
    }
    // anúncio da rodada/partida no canvas: some quando a tela
    // final em HTML entra, pra arena aparecer limpa atrás dela
    // (o VITÓRIA!/DERROTA! e o placar ficam só na faixa dela)
    if (
      (this.phase === "roundEnd" || this.phase === "matchEnd") &&
      !this.endOverlayShown
    ) {
      const duoMode = this.opts.mode === "duo";
      // partida decidida (alguém chegou a 4 ou o servidor já
      // fechou): VITÓRIA!/DERROTA! sai do PLACAR (e do
      // vencedor do servidor no online), nunca das marcas de
      // morto — snapshot atrasado, morte dupla ou parceiro
      // caído não podem esconder nem inverter o título final
      const matchDecided =
        this.phase === "matchEnd" ||
        this.me.score >= WIN_SCORE ||
        this.opp.score >= WIN_SCORE;
      const iWonMatch =
        this.serverWinner !== null
          ? this.serverWinner === this.me.slot
          : this.me.score > this.opp.score;
      const iWonRound = matchDecided
        ? iWonMatch
        : duoMode
          ? !this.teamAlive(1)
          : this.opp.dead && !this.me.dead;
      const oppWonRound = matchDecided
        ? !iWonMatch
        : duoMode
          ? !this.teamAlive(0)
          : this.me.dead && !this.opp.dead;
      if (iWonRound || oppWonRound) {
        const winner = iWonRound ? this.me : this.opp;
        const myName = duoMode ? "TEU DUO" : this.myDisplayName();
        const oppName = duoMode ? "DUO RIVAL" : this.oppDisplayName();
        const winnerName = iWonRound ? myName : oppName;
        const matchWon = matchDecided;
        const titleY = H / 2 - 16;
        let titleSize = Math.min(40, W * 0.1);
        // onde a pílula do placar começa no anúncio de rodada
        // (abaixo do "VENCEU A RODADA!"); no fim da partida ela
        // segue o perfil de sempre, a partir do VITÓRIA!/DERROTA!
        let roundPillY = 0;
        if (matchWon) {
          // fim da partida (pedido do dono, 2026-12-27): o
          // anúncio já é "VITÓRIA!"/"DERROTA!" grandão, do
          // ponto de vista do jogador local (no X1 Local, o
          // azul de baixo; no Duo, o duo dele) — igual à faixa
          // da tela final que entra logo depois, sem
          // "<nome> VENCEU A PARTIDA!"
          titleSize = Math.min(58, W * 0.15);
          // faixa escura com degradê nas pontas atrás do título
          // e da pílula do placar, igual ao banner de rodada
          const bandTop = titleY - titleSize - 18;
          const bandBottom = titleY + titleSize + 66;
          const band = ctx.createLinearGradient(0, 0, W, 0);
          band.addColorStop(0, "rgba(4,8,20,0)");
          band.addColorStop(0.16, "rgba(4,8,20,.68)");
          band.addColorStop(0.5, "rgba(4,8,20,.8)");
          band.addColorStop(0.84, "rgba(4,8,20,.68)");
          band.addColorStop(1, "rgba(4,8,20,0)");
          ctx.fillStyle = band;
          ctx.fillRect(0, bandTop, W, bandBottom - bandTop);
          const hair = ctx.createLinearGradient(0, 0, W, 0);
          hair.addColorStop(0, "rgba(0,0,0,0)");
          hair.addColorStop(
            0.5,
            iWonRound ? "rgba(250,204,21,.9)" : "rgba(244,63,94,.9)",
          );
          hair.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = hair;
          ctx.fillRect(0, bandTop, W, 2);
          ctx.fillRect(0, bandBottom - 2, W, 2);
          ctx.font = `${titleSize}px "Black Ops One", system-ui, sans-serif`;
          const titleGrad = ctx.createLinearGradient(
            0,
            titleY - titleSize,
            0,
            titleY + titleSize * 0.2,
          );
          if (iWonRound) {
            titleGrad.addColorStop(0, "#ffffff");
            titleGrad.addColorStop(0.45, "#fde68a");
            titleGrad.addColorStop(0.78, "#f59e0b");
            titleGrad.addColorStop(1, "#38bdf8");
          } else {
            titleGrad.addColorStop(0, "#ffffff");
            titleGrad.addColorStop(0.45, "#fecdd3");
            titleGrad.addColorStop(1, "#be123c");
          }
          ctx.shadowColor = iWonRound
            ? "rgba(250,204,21,.65)"
            : "rgba(244,63,94,.6)";
          ctx.shadowBlur = 18;
          ctx.textAlign = "center";
          ctx.lineJoin = "round";
          ctx.strokeStyle = "rgba(2,6,16,.95)";
          ctx.lineWidth = Math.max(5, titleSize * 0.11);
          const endTitle = iWonRound ? "VITÓRIA!" : "DERROTA!";
          ctx.strokeText(endTitle, W / 2, titleY);
          ctx.fillStyle = titleGrad;
          ctx.fillText(endTitle, W / 2, titleY);
          ctx.shadowBlur = 0;
        } else {
          // anúncio da rodada refeito (pedidos do dono,
          // 2026-12-27: tirar o verificado daqui e deixar o
          // nome mais bonito): nome grandão na Black Ops One
          // do jogo, com gradiente metálico na cor de quem
          // venceu, contorno escuro grosso e brilho; embaixo,
          // "VENCEU A RODADA!" menor em Chakra Petch espaçado,
          // entre dois filetes com losango. Sem selo de
          // verificado neste anúncio — ele fica só na barra do
          // topo e no placar final. Faixa escura com degradê nas
          // pontas atrás de tudo (nome, subtítulo e destaque de
          // ponto) pra ler sobre carros e escombros, e nome
          // comprido encolhe pra caber na tela.
          const palette = iWonRound
            ? { light: "#bae6fd", mid: winner.color, deep: "#0369a1" }
            : { light: "#fecdd3", mid: winner.color, deep: "#9f1239" };
          let nameSize = Math.min(48, W * 0.125);
          const nameFont = () =>
            `${nameSize}px "Black Ops One", system-ui, sans-serif`;
          ctx.font = nameFont();
          const rawNameW = ctx.measureText(winnerName).width;
          if (rawNameW > W - 36) {
            nameSize = Math.max(20, (nameSize * (W - 36)) / rawNameW);
          }
          const nameY = H / 2 - 20;
          // subtítulo espaçado, medido letra a letra
          const sub = "VENCEU A RODADA!";
          let subSize = Math.max(15, Math.min(21, nameSize * 0.44));
          const measureSub = () => {
            ctx.font = `700 ${subSize}px "Chakra Petch", system-ui, sans-serif`;
            const tracking = subSize * 0.22;
            const widths = [...sub].map((ch) => ctx.measureText(ch).width);
            const total =
              widths.reduce((a, b) => a + b, 0) + tracking * (sub.length - 1);
            return { widths, tracking, total };
          };
          let subM = measureSub();
          if (subM.total > W - 48) {
            subSize = Math.max(12, (subSize * (W - 48)) / subM.total);
            subM = measureSub();
          }
          const subY = nameY + nameSize * 0.58 + subSize;
          roundPillY = subY + 18;
          // faixa escura com degradê nas pontas + filetes na cor
          // do vencedor, cobrindo também o destaque de ponto
          const bandTop = nameY - nameSize - 16;
          const bandBottom = roundPillY + 48;
          const band = ctx.createLinearGradient(0, 0, W, 0);
          band.addColorStop(0, "rgba(4,8,20,0)");
          band.addColorStop(0.16, "rgba(4,8,20,.68)");
          band.addColorStop(0.5, "rgba(4,8,20,.8)");
          band.addColorStop(0.84, "rgba(4,8,20,.68)");
          band.addColorStop(1, "rgba(4,8,20,0)");
          ctx.fillStyle = band;
          ctx.fillRect(0, bandTop, W, bandBottom - bandTop);
          const hair = ctx.createLinearGradient(0, 0, W, 0);
          hair.addColorStop(0, "rgba(0,0,0,0)");
          hair.addColorStop(0.5, palette.mid);
          hair.addColorStop(1, "rgba(0,0,0,0)");
          ctx.globalAlpha = 0.75;
          ctx.fillStyle = hair;
          ctx.fillRect(0, bandTop, W, 2);
          ctx.fillRect(0, bandBottom - 2, W, 2);
          ctx.globalAlpha = 1;
          // filetes laterais do subtítulo, com losango na ponta
          const lineY = subY - subSize * 0.36;
          const lineLen = Math.min(54, (W - subM.total) / 2 - 32);
          if (lineLen > 16) {
            for (const dir of [-1, 1]) {
              const innerX = W / 2 + dir * (subM.total / 2 + 16);
              const outerX = innerX + dir * lineLen;
              const lg = ctx.createLinearGradient(innerX, 0, outerX, 0);
              lg.addColorStop(0, palette.mid);
              lg.addColorStop(1, "rgba(0,0,0,0)");
              ctx.fillStyle = lg;
              ctx.fillRect(
                Math.min(innerX, outerX),
                lineY - 1,
                lineLen,
                2,
              );
              ctx.save();
              ctx.translate(innerX - dir * 7, lineY);
              ctx.rotate(Math.PI / 4);
              ctx.fillStyle = palette.mid;
              const d = 4.5;
              ctx.fillRect(-d / 2, -d / 2, d, d);
              ctx.restore();
            }
          }
          // nome + subtítulo com leve inclinação, cara de jogo
          ctx.save();
          ctx.translate(W / 2, nameY);
          ctx.transform(1, 0, -0.045, 1, 0, 0);
          ctx.translate(-W / 2, -nameY);
          ctx.textAlign = "center";
          ctx.lineJoin = "round";
          ctx.miterLimit = 2;
          ctx.font = nameFont();
          const nameGrad = ctx.createLinearGradient(
            0,
            nameY - nameSize,
            0,
            nameY + nameSize * 0.18,
          );
          nameGrad.addColorStop(0, "#ffffff");
          nameGrad.addColorStop(0.35, palette.light);
          nameGrad.addColorStop(0.65, palette.mid);
          nameGrad.addColorStop(1, palette.deep);
          ctx.shadowColor = "rgba(0,0,0,.75)";
          ctx.shadowBlur = 16;
          ctx.shadowOffsetY = 4;
          ctx.strokeStyle = "rgba(2,6,16,.95)";
          ctx.lineWidth = Math.max(5, nameSize * 0.17);
          ctx.strokeText(winnerName, W / 2, nameY);
          ctx.shadowColor = palette.mid;
          ctx.shadowBlur = 18;
          ctx.shadowOffsetY = 0;
          ctx.fillStyle = nameGrad;
          ctx.fillText(winnerName, W / 2, nameY);
          ctx.shadowBlur = 0;
          ctx.strokeStyle = "rgba(255,255,255,.28)";
          ctx.lineWidth = 1.2;
          ctx.strokeText(winnerName, W / 2, nameY);
          // subtítulo: branco com contorno, letra a letra
          ctx.font = `700 ${subSize}px "Chakra Petch", system-ui, sans-serif`;
          ctx.textAlign = "left";
          ctx.shadowColor = "rgba(0,0,0,.8)";
          ctx.shadowBlur = 8;
          ctx.shadowOffsetY = 2;
          ctx.strokeStyle = "rgba(2,6,16,.9)";
          ctx.lineWidth = Math.max(3, subSize * 0.22);
          ctx.fillStyle = "#f8fafc";
          let cx = W / 2 - subM.total / 2;
          [...sub].forEach((ch, i) => {
            ctx.strokeText(ch, cx, subY);
            ctx.fillText(ch, cx, subY);
            cx += (subM.widths[i] ?? 0) + subM.tracking;
          });
          ctx.restore();
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
          ctx.textAlign = "center";
        }
        if (!matchWon) {
          // destaque rápido da rodada no lugar de repetir o
          // placar (ele já tá na barra do topo): quem pontuou e
          // que a próxima rodada já vem
          const highlight = duoMode
            ? iWonRound
              ? "+1 PONTO PRO TEU DUO • Próxima rodada em instantes"
              : "+1 PONTO DO DUO RIVAL • Próxima rodada em instantes"
            : iWonRound
              ? "+1 PONTO • Próxima rodada em instantes"
              : "+1 PONTO DO RIVAL • Próxima rodada em instantes";
          let hlSize = 15;
          ctx.font = `700 ${hlSize}px "Chakra Petch", system-ui, sans-serif`;
          const hlW = ctx.measureText(highlight).width;
          if (hlW > W - 72) {
            hlSize = Math.max(11, (hlSize * (W - 72)) / hlW);
            ctx.font = `700 ${hlSize}px "Chakra Petch", system-ui, sans-serif`;
          }
          const pillW = Math.min(W - 32, ctx.measureText(highlight).width + 36);
          ctx.fillStyle = "rgba(6,9,20,.85)";
          this.roundRect(W / 2 - pillW / 2, roundPillY, pillW, 34, 17);
          ctx.fill();
          ctx.strokeStyle = winner.color;
          ctx.globalAlpha = 0.75;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.fillStyle = "#f8fafc";
          ctx.textAlign = "center";
          ctx.shadowColor = "rgba(0,0,0,.8)";
          ctx.shadowBlur = 5;
          ctx.fillText(highlight, W / 2, roundPillY + 22);
          ctx.shadowBlur = 0;
        } else {
          // fim da partida: placar embaixo numa pílula escura,
          // nomes em maiúsculas e sem selo neste anúncio (o selo
          // fica na barra do topo e no placar final em HTML)
          const scoreMid = `  ${this.me.score} × ${this.opp.score}  `;
          let scoreSize = 19;
          const measureScore = () => {
            ctx.font = `900 ${scoreSize}px system-ui`;
            const parts = {
              myW: ctx.measureText(myName).width,
              midW: ctx.measureText(scoreMid).width,
              oppW: ctx.measureText(oppName).width,
            };
            return { ...parts, total: parts.myW + parts.midW + parts.oppW };
          };
          let score = measureScore();
          if (score.total > W - 52) {
            scoreSize = Math.max(11, (scoreSize * (W - 52)) / score.total);
            score = measureScore();
          }
          const pillW = score.total + 36;
          const pillY = H / 2 + titleSize + 14;
          ctx.fillStyle = "rgba(6,9,20,.85)";
          this.roundRect(W / 2 - pillW / 2, pillY, pillW, 34, 17);
          ctx.fill();
          ctx.strokeStyle = "rgba(165,180,252,.45)";
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = "#ffffff";
          ctx.font = `900 ${scoreSize}px system-ui`;
          ctx.textAlign = "left";
          let sx = W / 2 - score.total / 2;
          const scoreY = pillY + 23;
          ctx.fillText(myName, sx, scoreY);
          sx += score.myW;
          ctx.fillText(scoreMid, sx, scoreY);
          sx += score.midW;
          ctx.fillText(oppName, sx, scoreY);
          ctx.textAlign = "center";
        }
      }
    }
  }
}
