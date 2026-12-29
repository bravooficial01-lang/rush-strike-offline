// Bravo Arena Online — salas x1 sincronizadas pelo servidor.
//
// rooms: uma linha por sala (código de 4 letras), com a fase da partida
// (waiting/countdown/play/roundEnd/matchEnd) e placar.
// room_players: um jogador por slot (0 = quem criou, 1 = quem entrou),
// com o token dele e o último snapshot (posição, mira, vida...) que o
// celular dele mandou. room_events: fila de eventos da partida (tiros,
// escudo, morte...) que um celular manda e o outro recebe no
// próximo sync; `seq` é a ordem global dentro da sala.

import { integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const rooms = sqliteTable("rooms", {
  code: text("code").primaryKey(),
  phase: text("phase", {
    enum: ["waiting", "countdown", "play", "roundEnd", "matchEnd"],
  })
    .notNull()
    .default("waiting"),
  round: integer("round").notNull().default(1),
  score0: integer("score0").notNull().default(0),
  score1: integer("score1").notNull().default(0),
  // epoch ms: quando a contagem termina (countdown) ou quando a fase começou
  phaseAt: integer("phase_at").notNull().default(0),
  winner: integer("winner"),
  // arena da 1ª rodada, escolhida por quem criou a sala (ou por
  // quem esperava na busca): a cada rodada a arena muda, rodando
  // pelas 4 a partir dela — o sync manda a arena da rodada atual
  // (arenaForRound em actions.ts), os dois jogam sempre na mesma
  arena: text("arena", { enum: ["classica", "ferro-velho", "pos-apocalipse", "porto-pirata"] })
    .notNull()
    .default("classica"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const roomPlayers = sqliteTable(
  "room_players",
  {
    code: text("code").notNull(),
    slot: integer("slot").notNull(),
    token: text("token").notNull(),
    // nome do jogador pra mostrar pro adversário na partida
    name: text("name"),
    // selo de verificado de influenciador: 1 só quando o jogador
    // provou, com o perfil aberto (chave do perfil), que é o dono do perfil
    // verificada ao entrar na sala (nome digitado não prova nada)
    verified: integer("verified").notNull().default(0),
    // foto de perfil pública do jogador (chave do blob no perfil),
    // provada pela chave do perfil ao entrar na sala igual ao selo; sem
    // foto, o rival vê só o nome/personagem como antes
    avatarBlobKey: text("avatar_blob_key"),
    weapon: text("weapon", { enum: ["fuzil", "escopeta", "p40", "mp5", "p90", "thompson"] })
      .notNull()
      .default("fuzil"),
    // último estado do jogador na partida, em colunas próprias
    // (posição, velocidade, mira, vida, escudo, kits, granadas,
    // prêmio e desenho equipado), atualizado a cada sync;
    // snap_x vazio = ainda não mandou estado nesta sala
    snapX: real("snap_x"),
    snapY: real("snap_y"),
    snapVx: real("snap_vx"),
    snapVy: real("snap_vy"),
    snapAngle: real("snap_angle"),
    snapAim: real("snap_aim"),
    snapHp: real("snap_hp"),
    snapDead: integer("snap_dead"),
    snapFiring: integer("snap_firing"),
    snapLocked: integer("snap_locked"),
    snapShield: integer("snap_shield"),
    snapGelo: integer("snap_gelo"),
    snapGrenades: integer("snap_grenades"),
    snapKits: integer("snap_kits"),
    snapWeapon: text("snap_weapon", {
      enum: ["fuzil", "escopeta", "p40", "mp5", "p90", "thompson"],
    }),
    snapReward: integer("snap_reward"),
    snapCharacter: text("snap_character", {
      enum: [
        "soldado",
        "soldado-verde",
        "gato-preto",
        "gata-branca",
        "panda",
        "raposa",
        "robo",
        "ninja",
        "dourado",
      ],
    }),
    snapSkin: text("snap_skin", {
      enum: ["padrao", "neon", "fogo", "gelo", "sombria", "dourada"],
    }),
    rematch: integer("rematch").notNull().default(0),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.code, t.slot] })],
);

// Ranking global: um jogador por nome (maiúscula/minúscula não cria
// jogador novo, e nome cortado do nome completo também não), com o
// total de pontos dele (estilo Free Fire: começa com 1.000). O token é o do aparelho (o mesmo das
// salas); se o mesmo jogador abrir em outro aparelho, o syncProfile
// funde os registros repetidos/cortados num só, mantendo a maior
// patente/pontos, e sync sem o perfil aberto não cria registro
// com nome de perfil nem com nome cortado. O rank (Bronze/Prata/Ouro/
// Platina/Diamante/Mestre) sai dos pontos, não fica guardado. updatedAt
// serve de "visto por último" pro contar quem tá online agora.
export const players = sqliteTable("players", {
  token: text("token").primaryKey(),
  name: text("name").notNull(),
  points: integer("points").notNull().default(1000),
  // XP do nível do perfil: só sobe (vitória ranqueada +60,
  // derrota +25; abandono não ganha), nunca cai com os pontos
  xp: integer("xp").notNull().default(0),
  // histórico do online (Ranqueada BR): vitórias e derrotas
  // salvas no servidor pro perfil; abandono conta como derrota,
  // rival que saiu primeiro não conta pra quem ficou. Partidas
  // jogadas = wins + losses. Treino, X1 Local e sala por
  // código são amistosos e não entram aqui.
  wins: integer("wins").notNull().default(0),
  losses: integer("losses").notNull().default(0),
  // país do perfil (código de 2 letras, ex.: BR), escolhido
  // pelo jogador na tela do perfil
  country: text("country").notNull().default("BR"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

// Fila de matchmaking: quem apertou "Jogar online" e tá procurando
// adversário agora (status searching, heartbeat em updatedAt). Quando
// dois se encontram, o servidor cria a sala, marca os dois como
// matched com código e vaga, e cada celular entra sozinho nela.
export const matchQueue = sqliteTable("match_queue", {
  token: text("token").primaryKey(),
  name: text("name"),
  weapon: text("weapon", { enum: ["fuzil", "escopeta", "p40", "mp5", "p90", "thompson"] })
    .notNull()
    .default("fuzil"),
  arena: text("arena", { enum: ["classica", "ferro-velho", "pos-apocalipse", "porto-pirata"] })
    .notNull()
    .default("classica"),
  points: integer("points").notNull().default(1000),
  // selo de verificado provado pelo perfil aberto na busca
  verified: integer("verified").notNull().default(0),
  // foto de perfil pública provada pelo perfil aberto na busca
  // (chave do blob no perfil), pra sala pareada já nascer com ela
  avatarBlobKey: text("avatar_blob_key"),
  status: text("status", { enum: ["searching", "matched"] })
    .notNull()
    .default("searching"),
  roomCode: text("room_code"),
  slot: integer("slot"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

// Perfil do jogador com nome de usuário e senha (sem
// e-mail), como na v177: Entrar/Criar Conta antes do menu.
// Depois de entrar, a chave do perfil fica salva neste
// aparelho e reabrir o jogo volta direto pra ele; trocar de
// conta pede nome e senha de novo. Perfil antigo ainda sem
// senha define a senha em Criar Conta com o mesmo nome, só
// a partir da sessão salva neste aparelho — só digitar o
// nome de outro celular não abre o perfil de ninguém.
// `profileId` é a chave interna do
// perfil, nunca mostrada. O rank sai dos pontos, igual ao
// ranking global. `verified` é o selo de verificado de
// influenciador: só a conta exata do dono (danielserra) tem.
// Neste jogo offline ela já nasce/recupera verificada, Ouro
// IV 2.135 pontos, Nv. 8 e ID 10000001 ao criar/recuperar com
// a senha dele (piso único, ver OFFLINE_OWNER_MARK em
// actions.ts); nome parecido nunca ganha selo e qualquer
// outra conta nasce Bronze I, sem selo.
export const profiles = sqliteTable("profiles", {
  profileId: text("profile_id").primaryKey(),
  name: text("name").notNull(),
  // senha do jogador guardada só como hash com sal
  // (PBKDF2-SHA256, formato em actions.ts); null = perfil
  // antigo que ainda não definiu senha — ele define em
  // Criar Conta com o mesmo nome, provando a posse pela
  // sessão salva no aparelho dele
  passwordHash: text("password_hash"),
  points: integer("points").notNull().default(1000),
  // XP do nível do perfil (mesma regra do ranking): só sobe
  // jogando ranqueada, o nível sai dele no cliente
  xp: integer("xp").notNull().default(0),
  // histórico do online (Ranqueada BR) e país do perfil: igual
  // ao ranking, guardado no perfil pra valer em outro celular
  wins: integer("wins").notNull().default(0),
  losses: integer("losses").notNull().default(0),
  country: text("country").notNull().default("BR"),
  verified: integer("verified").notNull().default(0),
  // ID numérico público do jogador (a partir de 10000001):
  // único por conta, permanente, é ele que o amigo digita pra
  // adicionar. Null só até a primeira ação durável depois do
  // deploy atribuir (ensurePlayerIds em actions.ts, depois da
  // baixa do Neon); perfis repetidos do mesmo nome compartilham
  // o mesmo ID (são a mesma conta) e ele nunca muda depois —
  // nem na fusão do Neon. Não é senha nem chave: pode mostrar.
  playerId: integer("player_id"),
  // foto de perfil pública escolhida pelo jogador (JPEG
  // quadrado comprimido no aparelho, guardado em ctx.blobs;
  // aqui fica só a chave). Aparece pra todo mundo: banner do
  // menu, perfil, Top Regional e partida online. Null = sem
  // foto, vale o visual equipado como antes. Só troca/remove
  // quem prova o perfil com a chave do perfil dela.
  avatarBlobKey: text("avatar_blob_key"),
  // ajustes do jogador, em colunas próprias do perfil (null =
  // nunca mexeu, vale o padrão do jogo): arma dele e do
  // vermelho do X1 Local, FPS, gráficos (Baixo/Alto), contador de FPS,
  // música, arena da 1ª rodada, personagem dele e do
  // vermelho, skin do Mestre, layout e transparência dos
  // botões. Lidos e gravados só com a chave do perfil
  // (getProfileSettings/saveProfileSettings).
  setWeapon: text("set_weapon", {
    enum: ["fuzil", "escopeta", "p40", "mp5", "p90", "thompson"],
  }),
  setRedWeapon: text("set_red_weapon", {
    enum: ["fuzil", "escopeta", "p40", "mp5", "p90", "thompson"],
  }),
  setFps: integer("set_fps"),
  // gráficos salvos na conta: "baixo" (visual antigo, leve) ou
  // "alto" (luz, sombra e efeitos de tiro). Os valores antigos
  // da qualidade ("leve"/"720p"/"1080p") continuam no tipo pra
  // leitura mapear quem já tinha ajuste salvo: leve -> baixo,
  // HD/Full HD -> alto (ver profileSettingsOf em actions.ts)
  setQuality: text("set_quality", {
    enum: ["baixo", "alto", "leve", "720p", "1080p"],
  }),
  setShowFps: integer("set_show_fps"),
  setMusicOn: integer("set_music_on"),
  setArena: text("set_arena", {
    enum: ["classica", "ferro-velho", "pos-apocalipse", "porto-pirata"],
  }),
  setCharacter: text("set_character", {
    enum: [
      "soldado",
      "soldado-verde",
      "gato-preto",
      "gata-branca",
      "panda",
      "raposa",
      "robo",
      "ninja",
      "dourado",
    ],
  }),
  setRedCharacter: text("set_red_character", {
    enum: [
      "soldado",
      "soldado-verde",
      "gato-preto",
      "gata-branca",
      "panda",
      "raposa",
      "robo",
      "ninja",
      "dourado",
    ],
  }),
  setSkin: text("set_skin", {
    enum: ["padrao", "neon", "fogo", "gelo", "sombria", "dourada"],
  }),
  // nível do Bot do treino/Duo escolhido no menu (a
  // Ranqueada continua automática pela patente)
  setDifficulty: text("set_difficulty", {
    enum: ["facil", "normal", "dificil"],
  }),
  // o layout dos botões (posição/tamanho de cada um) mora na
  // tabela profile_control_spots, uma linha por botão
  setControlsOpacity: real("set_controls_opacity"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

// Chave do perfil do perfil aberto neste aparelho: depois de entrar
// com o nome de jogador, o servidor entrega um token opaco
// que fica na abertura atual do jogo e prova o perfil nas
// partidas/ranking. No servidor fica só o hash do token;
// sair do perfil apaga a chave do perfil.
export const savedProfileKeys = sqliteTable("profile_saves", {
  keyHash: text("key_hash").primaryKey(),
  profileId: text("profile_id").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

// Proteção anti-hacker: contadores de tentativas no servidor,
// um por ação limitada e por quem tá tentando (criação de
// perfil/sala, busca de partida, ganho de pontos). `purpose`
// é a ação limitada, `subject` é quem tá sendo limitado (token
// do aparelho ou perfil, conforme a ação) e `count` é quantas
// vezes aconteceu dentro da janela
// que começou em `windowStart`. Janela vencida zera o contador
// na próxima vez.
export const actionAttempts = sqliteTable(
  "action_attempts",
  {
    purpose: text("purpose", {
      enum: [
        "create_room",
        "join_room",
        "find_match",
        "ranked_win",
        "sync_profile",
        "create_profile_key",
        "open_profile",
        "save_profile",
        "set_country",
        "points_up_profile",
        "points_up_profile_total",
        "profile_settings",
        "avatar_photo",
        "friend_search",
        "friend_request",
        "music_seed",
      ],
    }).notNull(),
    subject: text("subject").notNull(),
    count: integer("count").notNull().default(0),
    windowStart: integer("window_start").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.purpose, t.subject] })],
);

export type AttemptPurpose = typeof actionAttempts.$inferSelect.purpose;

// Partida ranqueada registrada no servidor na hora em que ela
// começa (busca online: contra jogador real ou contra o Bot que
// caiu da busca). É ela que garante o abandono: fechar o jogo de
// qualquer jeito no meio (X do app, voltar, recarregar, fechar a
// aba) manda o abandono pro servidor na hora do fechamento, e o
// servidor desconta a derrota da patente uma vez só (status sai
// de active pra forfeited) no perfil e no ranking — mesmo que o
// jogador nunca volte pro menu nem reabra o jogo. Terminar a
// partida (won/lost) ou o rival sair primeiro (cancelled) fecha
// a partida sem desconto de abandono. `hiddenAt` marca quando o
// jogo foi pra segundo plano: voltar rápido limpa a marca, ficar
// fora passa a valer abandono na varredura do servidor.
export const rankedMatches = sqliteTable("ranked_matches", {
  id: text("id").primaryKey(),
  token: text("token").notNull(),
  profileId: text("profile_id"),
  name: text("name"),
  kind: text("kind", { enum: ["online", "bot"] }).notNull().default("bot"),
  roomCode: text("room_code"),
  slot: integer("slot"),
  status: text("status", {
    enum: ["active", "won", "lost", "forfeited", "cancelled"],
  })
    .notNull()
    .default("active"),
  pointsBefore: integer("points_before").notNull().default(1000),
  delta: integer("delta").notNull().default(0),
  pointsAfter: integer("points_after"),
  hiddenAt: integer("hidden_at"),
  // quantos sinais de vida o jogo mandou durante a partida
  // online (contra o Bot não há sinal: é 100% local, sem rede;
  // a vitória lá vale pela duração da partida registrada)
  heartbeatCount: integer("heartbeat_count").notNull().default(0),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  resolvedAt: integer("resolved_at"),
});

// Fila de eventos da partida, um por linha e cada valor em
// coluna própria: granada (x/y de onde saiu, tx/ty onde cai,
// dur do voo), parede atingida (wall_id, dmg, x, y), escudo
// (shield_hp), emoji escolhido; tiro guarda as balas na tabela
// room_event_bullets. `id` é a ordem global dentro da sala.
export const roomEvents = sqliteTable("room_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull(),
  slot: integer("slot").notNull(),
  type: text("type", {
    enum: [
      "shot",
      "grenade",
      "wallHit",
      "shield",
      "emoji",
      "shieldOff",
      "shieldBreak",
      "nextRound",
      "rematch",
      "death",
      "leave",
    ],
  }).notNull(),
  x: real("x"),
  y: real("y"),
  tx: real("tx"),
  ty: real("ty"),
  dur: real("dur"),
  wallId: integer("wall_id"),
  dmg: real("dmg"),
  shieldHp: real("shield_hp"),
  emoji: text("emoji", { enum: ["😡", "😎", "😭", "🤣"] }),
  createdAt: integer("created_at").notNull(),
});

// Balas de um evento de tiro (escopeta manda várias de uma
// vez): posição, velocidade, vida, mira grudenta e dano, já
// forçados pros valores da arma de verdade no servidor.
export const roomEventBullets = sqliteTable(
  "room_event_bullets",
  {
    eventId: integer("event_id").notNull(),
    idx: integer("idx").notNull(),
    x: real("x").notNull(),
    y: real("y").notNull(),
    vx: real("vx").notNull(),
    vy: real("vy").notNull(),
    life: real("life").notNull(),
    homing: integer("homing").notNull().default(0),
    home: real("home").notNull().default(0),
    speed: real("speed").notNull(),
    dmg: integer("dmg").notNull(),
    wdmg: integer("wdmg").notNull(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.idx] })],
);

// Marca de reparo único da conta do dono (v216): uma linha
// por registro já reparado ("profile:<id>" ou
// "player:<token>") da conta exata danielserra, pra
// restauração do Ouro IV que a cópia velha do espelho Neon
// derrubou aplicar UMA vez só — depois da marca, derrota de
// verdade derruba os pontos normalmente, sem o piso ficar
// levantando a patente de volta. A marca espelha no Neon
// junto com as contas (server/src/neon.ts), então redeploy/
// servidor novo não reaplica o reparo nem desfaz derrota
// jogada depois dele. Nenhuma outra conta tem marca nem
// ganha nada com esta tabela.
export const ownerRepairs = sqliteTable("owner_repairs", {
  subject: text("subject").primaryKey(),
  repairedAt: integer("repaired_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

// Layout dos botões do perfil: uma linha por botão (joystick,
// atirar, escudo, kit, granada) com o centro dele em fração da
// tela e o multiplicador do tamanho. Sem linha = botão no
// lugar padrão do jogo.
export const profileControlSpots = sqliteTable(
  "profile_control_spots",
  {
    profileId: text("profile_id").notNull(),
    control: text("control", {
      enum: ["joy", "fire", "shield", "kit", "grenade"],
    }).notNull(),
    x: real("x").notNull(),
    y: real("y").notNull(),
    scale: real("scale").notNull(),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.control] })],
);

// Amigos: um pedido/amizade por par de IDs de jogador
// (requester pediu, addressee recebeu). status pending =
// pedido esperando resposta; accepted = amigos. Recusar ou
// remover apaga a linha (e a exclusão espelha no Neon igual
// às contas). Chave pelo ID numérico público, não pelo
// profile_id interno: perfil repetido do mesmo nome tem o
// mesmo ID, então a amizade vale pra conta, não pra uma
// linha só. Nunca guarda senha nem chave de perfil.
export const profileFriends = sqliteTable(
  "profile_friends",
  {
    requesterPlayerId: integer("requester_player_id").notNull(),
    addresseePlayerId: integer("addressee_player_id").notNull(),
    status: text("status", { enum: ["pending", "accepted"] })
      .notNull()
      .default("pending"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.requesterPlayerId, t.addresseePlayerId] })],
);
