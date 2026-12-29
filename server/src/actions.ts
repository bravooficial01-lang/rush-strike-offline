// Rush Strike Offline — servidor do jogo offline separado.
//
// Clone do Rush Strike principal (online) como jogo próprio:
// conta nome+senha, pontos, patente, XP e Top Regional são
// SÓ deste jogo. Não há busca de jogador real nem Sala X1
// online: a RANQUEADA é sempre contra a IA no aparelho, e o
// resultado sincroniza pra cá quando tiver internet (Top
// Regional de contas reais disputando pontos contra a IA).
// BOT e X1 LOCAL rodam no aparelho. No pacote standalone
// (Render/GitHub), server/src/index.ts guarda tudo no SQLite
// local e, se NEON_DATABASE_URL existir, espelha conta/Top
// Regional num Neon próprio deste jogo (tabelas offline_*,
// nunca as tabelas do jogo principal). O texto histórico
// abaixo é do código clonado.
//
// O jogo roda nos dois celulares; o servidor guarda a sala (código de 4
// letras), o placar/fase da partida, o último snapshot de cada jogador
// e uma fila de eventos (tiros, escudo, morte...). Cada
// celular chama `sync` umas 10x por segundo: manda o snapshot dele +
// eventos novos e recebe o snapshot do rival + os eventos que faltam.
// Dano é autoritativo de quem apanha (o celular dele decide se o tiro
// pegou), então o servidor só arbitra placar, fase e revanche.
//
// Proteção anti-hacker: o servidor não confia em nada que o celular
// manda. Pontos só sobem/desce no valor de UMA partida da patente
// atual (salto impossível é cortado) e ganho novo só é aceito depois
// de um intervalo mínimo; snapshot é validado (dentro da arena,
// velocidade/teleporte possíveis, vida só sobe usando kit, kits/
// kits/escudo não passam do que o jogo permite, prêmio de
// patente só com os pontos que o servidor conhece); eventos passam
// por lista permitida com dano/velocidade da arma de verdade; nome
// de perfil (ou parecido/cortado) sem o perfil aberto não entra nem
// ganha selo, e a conta verificada do dono (danielserra) só abre
// com a senha certa dela ou a chave salva no aparelho dele, dentro
// ou fora do app; neste jogo offline, a conta exata dele já
// nasce/recupera verificada, Ouro IV 2.135 pontos, Nv. 8 e ID
// 10000001 quando ele cria/recupera com a senha dele (ver
// OFFLINE_OWNER_MARK) — qualquer outro nome nasce Bronze I, sem
// selo; e as ações têm rate limit (criar perfil/sala, busca, sync)
// contra spam. O perfil entra com nome de usuário e senha
// (sem e-mail), como na v177.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, eq, gt, inArray, lt, ne, sql } from "drizzle-orm";
import * as schema from "./schema";

// Ação durável: mexe em conta, pontos, rank, XP, perfil, HUD
// ou histórico. Ações duráveis rodam em FILA, uma de cada vez
// neste processo: no servidor standalone, server/src/index.ts
// também serializa as ações duráveis pra baixar/espelhar o
// Neon opcional (tabelas offline_*) sem duas escritas se
// cruzarem. Sync da partida e ping NÃO passam por aqui:
// partida continua sem espera.
let durableQueue: Promise<unknown> = Promise.resolve();

// v224 (print do Render às 22:03, depois do deploy da v223:
// ENTRAR danielserra, senha oculta, duas tentativas e o erro
// genérico "O servidor do jogo deu erro agora e não consegui
// terminar" — ou seja, a ação estourou exceção e virou 500,
// em vez de entrar ou de pedir pra esperar). Causas que
// estouravam sem rede de proteção no caminho standalone:
// tabela/coluna nova (owner_repairs, profile_friends,
// profiles.player_id) ausente no banco LOCAL do servidor
// externo (migração que não chegou/aplicou lá) fazia o
// select das marcas e o select de perfis lançarem "no such
// table/column" direto no Entrar; e Neon lento/acordando
// segurava a fila das ações duráveis até a chamada estourar
// o tempo e virar o mesmo erro genérico. Correções:
// (1) autocura do schema local abaixo, antes da baixa;
// (2) marcas de reparo fail-soft (ownerRepairMarks/
// markOwnerRepaired nunca lançam); (3) orçamento de tempo
// pra baixa/subida do Neon nas ações de entrada — estourou
// o orçamento, o dono na janela de hoje restaura no local e
// espelha depois, e os outros recebem server_loading
// recuperável (a tela tenta de novo sozinha em segundos),
// nunca exceção genérica; (4) fallback server_loading se o
// handler da entrada lançar qualquer coisa inesperada.
let localSchemaReady = false;
let localSchemaRetryAt = 0;
async function ensureLocalDurableSchema(ctx: Ctx): Promise<void> {
  if (localSchemaReady || Date.now() < localSchemaRetryAt) return;
  const db = ctx.db<typeof schema>();
  const runRaw = (db as { run?: unknown }).run;
  if (typeof runRaw !== "function") {
    // servidor sem db.run: segue sem autocura (as marcas
    // fail-soft e o fallback seguram a entrada mesmo assim)
    localSchemaRetryAt = Date.now() + 60_000;
    return;
  }
  const statements = [
    "CREATE TABLE IF NOT EXISTS owner_repairs (subject TEXT PRIMARY KEY, repaired_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
    "CREATE TABLE IF NOT EXISTS profile_friends (requester_player_id INTEGER NOT NULL, addressee_player_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (requester_player_id, addressee_player_id))",
    "CREATE TABLE IF NOT EXISTS action_attempts (purpose TEXT NOT NULL, subject TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, window_start INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (purpose, subject))",
    // coluna que já existe lança "duplicate column": é o
    // estado normal, ignorado no catch de cada comando
    "ALTER TABLE profiles ADD COLUMN player_id INTEGER",
    "CREATE INDEX IF NOT EXISTS profiles_player_id_idx ON profiles (player_id)",
  ];
  let allOk = true;
  let alterFailed = false;
  for (const statement of statements) {
    try {
      await (runRaw as (q: unknown) => Promise<unknown>).call(
        db,
        sql.raw(statement),
      );
      // índice criado = coluna existe: o ALTER que falhou
      // era só "coluna já existe" com mensagem embrulhada
      // pelo driver, estado normal e não falha de verdade
      if (statement.startsWith("CREATE INDEX")) alterFailed = false;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      if (statement.startsWith("ALTER TABLE")) {
        alterFailed = true;
      } else if (!/duplicate column|already exists/i.test(message)) {
        allOk = false;
        console.warn(
          "Schema local: não consegui preparar tabela/coluna nova agora, seguindo mesmo assim.",
          message,
        );
      }
    }
  }
  if (alterFailed) allOk = false;
  if (allOk) localSchemaReady = true;
  else localSchemaRetryAt = Date.now() + 30_000;
}

function defineDurableAction<Req extends z.ZodType, Res extends z.ZodType>(spec: {
  request: Req;
  response: Res;
  description?: string;
  handler: (ctx: Ctx, args: z.infer<Req>) => Promise<z.infer<Res>>;
  // ações de entrada (Entrar/perfil salvo): resposta
  // recuperável quando algo inesperado lança — server_loading,
  // a tela tenta de novo sozinha em segundos, nunca erro
  // genérico
  fallback?: (args: z.infer<Req>) => z.infer<Res>;
  // mantido só pra compatibilidade com as chamadas clonadas;
  // sem banco externo neste jogo, não há baixa lenta
  onSlowPull?: (args: z.infer<Req>) => "proceed" | "fallback";
}) {
  return defineAction({
    request: spec.request,
    response: spec.response,
    description: spec.description,
    handler(ctx, args) {
      const run = async (): Promise<z.infer<Res>> => {
        // tabela/coluna nova ausente no local não pode
        // derrubar a entrada
        await ensureLocalDurableSchema(ctx).catch(() => undefined);
        // ID do jogador: conta sem ID ganha o ID numérico
        // permanente aqui, antes da ação responder. Quem já
        // tem ID não muda nunca.
        await ensurePlayerIds(ctx).catch(() => undefined);
        try {
          return await spec.handler(ctx, args);
        } catch (error) {
          // entrada nunca estoura exceção genérica: qualquer
          // falha inesperada no handler vira server_loading
          // recuperável e a tela tenta de novo sozinha
          if (!spec.fallback) throw error;
          console.warn(
            "Entrada falhou de um jeito inesperado, respondendo server_loading pra tela tentar de novo.",
            error instanceof Error ? error.message : error,
          );
          return spec.fallback(args);
        }
      };
      const result = durableQueue.then(run, run);
      durableQueue = result.then(
        () => undefined,
        () => undefined,
      );
      return result;
    },
  });
}

const WIN_SCORE = 4; // partida é primeiro a 4 rodadas
const COUNTDOWN_MS = 3400;
const ROUND_END_MS = 1900;
// jogador sem sync há mais que isso é considerado fora da sala
const STALE_MS = 20_000;
const ROOM_TTL_MS = 2 * 60 * 60 * 1000;

// Pontos de rank estilo Free Fire (mesmos limites no cliente, que
// mostra a patente no menu mesmo sem internet): jogador começa
// com 1.000 pontos. Bronze I–III 1.000–1.399 (III a partir de
// 1.300) · Prata I–III 1.400–1.724 · Ouro I–IV 1.725–2.224 ·
// Platina I–V 2.225–2.899 · Diamante I–V 2.900–3.499 ·
// Mestre 3.500+.
export const START_POINTS = 1000;
const RANK_DIVISIONS: [number, string][] = [
  [3500, "Mestre"],
  [3380, "Diamante V"], [3260, "Diamante IV"], [3140, "Diamante III"],
  [3020, "Diamante II"], [2900, "Diamante I"],
  [2765, "Platina V"], [2630, "Platina IV"], [2495, "Platina III"],
  [2360, "Platina II"], [2225, "Platina I"],
  [2100, "Ouro IV"], [1975, "Ouro III"], [1850, "Ouro II"], [1725, "Ouro I"],
  [1616, "Prata III"], [1508, "Prata II"], [1400, "Prata I"],
  [1300, "Bronze III"], [1150, "Bronze II"], [1000, "Bronze I"],
];

// conversão dos troféus antigos pra pontos, sem rebaixar ninguém:
// cada limite antigo de patente vira o começo da mesma patente
// nova (0→1.000, 2→1.400, 5→1.725, 10→2.225, 20→2.900,
// 35→3.500) e o meio do caminho interpola dentro da faixa. A
// migração converte as linhas guardadas; esta função cobre
// qualquer total antigo que ainda chegue (celular desatualizado,
// linha não convertida): abaixo de 1.000 só pode ser troféu
// antigo, porque pontos de verdade nunca ficam abaixo de 1.000.
const OLD_TROPHY_LIMITS: [number, number][] = [
  [0, 1000], [2, 1400], [5, 1725], [10, 2225], [20, 2900], [35, 3500],
];
export function normalizePoints(value: number): number {
  if (!Number.isFinite(value)) return START_POINTS;
  const v = Math.floor(value);
  if (v >= START_POINTS) return v;
  const t = Math.max(0, v);
  for (let i = 0; i < OLD_TROPHY_LIMITS.length - 1; i++) {
    const [t0, p0] = OLD_TROPHY_LIMITS[i] ?? [0, START_POINTS];
    const [t1, p1] = OLD_TROPHY_LIMITS[i + 1] ?? [t0, p0];
    if (t < t1) return Math.floor(p0 + ((t - t0) / (t1 - t0)) * (p1 - p0));
  }
  return 3500 + (t - 35) * 20;
}

export function rankName(rawPoints: number): string {
  const points = normalizePoints(rawPoints);
  for (const [min, label] of RANK_DIVISIONS) {
    if (points >= min) return label;
  }
  return "Bronze I";
}

// Ganho/perda de UMA partida conforme a patente (mesmos valores do
// cliente): Bronze +100/−10, Prata +85/−15, Ouro +70/−20,
// Platina +45/−25, Diamante +30/−25, Mestre +20/−25.
const RANK_STEPS: [number, number, number][] = [
  [3500, 20, 25],
  [2900, 30, 25],
  [2225, 45, 25],
  [1725, 70, 20],
  [1400, 85, 15],
  [1000, 100, 10],
];
function rankStep(rawPoints: number): { win: number; loss: number } {
  const points = normalizePoints(rawPoints);
  for (const [min, win, loss] of RANK_STEPS) {
    if (points >= min) return { win, loss };
  }
  return { win: 100, loss: 10 };
}

// Anti-hacker de pontos: o total que o celular manda nunca é aceito
// direto. Comparado com o total que o servidor já conhece (`prev`),
// ele só pode subir o ganho de uma partida da patente atual — ou
// até `trustedCeiling`, um total que o próprio servidor já provou
// (ex.: os pontos do perfil aberto) — e só pode descer a perda de
// uma partida. Salto maior que isso é impossível numa partida só:
// subida exagerada é cortada no teto, e queda exagerada (aparelho
// desatualizado sincronizando total velho, ou tentativa de zerar
// alguém) é ignorada e vale o total do servidor. Quem jogou
// legítimo com o total local maior (ex.: ganhou partidas antes de
// criar o perfil) não perde nada: o servidor vai aceitando um ganho
// por vez nos próximos syncs até alcançar o total dele.
function clampPointsDelta(
  prev: number,
  submitted: number,
  trustedCeiling = prev,
): number {
  const base = normalizePoints(prev);
  const total = normalizePoints(submitted);
  const { win, loss } = rankStep(base);
  const ceiling = Math.max(base + win, normalizePoints(trustedCeiling));
  if (total > ceiling) return ceiling;
  if (total < base - loss) return base;
  return Math.max(START_POINTS, total);
}

// prêmio de patente que o servidor reconhece pros pontos dele:
// Diamante (2.900+) arma azul, Mestre (3.500+) dourado com coroa
function rewardTierForPoints(rawPoints: number): number {
  const points = normalizePoints(rawPoints);
  return points >= 3500 ? 2 : points >= 2900 ? 1 : 0;
}

// ---------- limite de tentativas (anti força bruta / spam) ----------
// Perfildor por ação e por quem tenta, guardado no servidor na
// tabela tipada action_attempts: dentro da janela, no máximo
// `limit` vezes. Janela vencida zera. Corrida entre duas
// chamadas ao mesmo tempo pode deixar passar uma a mais — o
// objetivo é barrar abuso em massa, não contar exato.
type AttemptPurpose = schema.AttemptPurpose;

function attemptWhere(purpose: AttemptPurpose, subject: string) {
  return and(
    eq(schema.actionAttempts.purpose, purpose),
    eq(schema.actionAttempts.subject, subject),
  );
}

async function hitRateLimit(
  ctx: Ctx,
  purpose: AttemptPurpose,
  subject: string,
  limit: number,
  windowMs: number,
  now: number,
): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.actionAttempts)
    .where(attemptWhere(purpose, subject))
    .limit(1);
  const row = rows[0] ?? null;
  if (!row) {
    await db
      .insert(schema.actionAttempts)
      .values({ purpose, subject, count: 1, windowStart: now, updatedAt: now })
      .onConflictDoNothing();
    return true;
  }
  if (now - row.windowStart >= windowMs) {
    await db
      .update(schema.actionAttempts)
      .set({ count: 1, windowStart: now, updatedAt: now })
      .where(attemptWhere(purpose, subject));
    return true;
  }
  if (row.count >= limit) return false;
  await db
    .update(schema.actionAttempts)
    .set({ count: row.count + 1, updatedAt: now })
    .where(attemptWhere(purpose, subject));
  return true;
}

// Só confere se o limite já estourou, sem contar a tentativa:
// criar perfil que falha na validação (nome parecido com o de
// outro jogador) não pode travar o jogador por 1 hora — ele
// corrige o campo e tenta de novo na hora. Quem perfil é só o
// perfil criado de verdade (hitRateLimit na hora de gravar),
// que é o abuso que o limite barra: criar perfil atrás de perfil.
async function peekRateLimit(
  ctx: Ctx,
  purpose: AttemptPurpose,
  subject: string,
  limit: number,
  windowMs: number,
  now: number,
): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.actionAttempts)
    .where(attemptWhere(purpose, subject))
    .limit(1);
  const row = rows[0] ?? null;
  if (!row) return true;
  if (now - row.windowStart >= windowMs) return true;
  return row.count < limit;
}

// Ganho de pontos aceito no máximo uma vez a cada intervalo: uma
// partida ranqueada de verdade (primeiro a 4 rodadas, com contagem)
// demora bem mais que isso, então ganho atrás de ganho em segundos
// é chamada repetida tentando subir na mão. O sync legítimo que
// chegar cedo demais só não sobe ainda — o próximo (menu sincroniza
// sozinho) aceita, sem o jogador perder o ganho.
const POINTS_GAIN_INTERVAL_MS = 20_000;
async function pointsGainAllowed(
  ctx: Ctx,
  purpose: "points_up_profile" | "points_up_profile_total",
  subject: string,
  now: number,
): Promise<boolean> {
  return hitRateLimit(ctx, purpose, subject, 1, POINTS_GAIN_INTERVAL_MS, now);
}

// jogador visto nos últimos 3 minutos conta como online agora
const ONLINE_WINDOW_MS = 3 * 60 * 1000;
const LEADERBOARD_SIZE = 50;
// top global na ordem dos melhores ranks, igual temporada de jogo
// ranqueado: todo jogador de verdade aparece (sem exigir Diamante),
// patente maior e mais pontos na frente. Robô rival nunca entra.

// países do perfil (código de 2 letras): o jogador escolhe na
// tela do perfil, padrão Brasil (Ranqueada BR); a lista é a
// mesma do cliente (COUNTRIES em client/src/App.tsx)
const COUNTRY_CODES = new Set([
  "BR", "PT", "AO", "MZ", "CV", "GW", "ST", "TL",
  "AR", "BO", "CL", "CO", "CR", "CU", "DO", "EC", "SV", "GT",
  "HN", "MX", "NI", "PA", "PY", "PE", "PR", "UY", "VE",
  "ES", "US", "CA", "FR", "DE", "IT", "GB", "IE", "NL", "BE",
  "CH", "AT", "SE", "NO", "DK", "FI", "PL", "RU", "UA", "TR",
  "JP", "KR", "CN", "IN", "AU", "NZ", "ZA", "NG", "EG", "MA",
  "DZ", "TN", "IL", "AE", "SA", "QA", "KW",
]);
const countrySchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((c) => COUNTRY_CODES.has(c), "País não reconhecido.");

// Nível público a partir do XP (mesma curva do cliente,
// profileLevel em App.tsx): do 1 pro 2 são 100 de XP, depois
// +20 por nível. Só o nível sai pra outro jogador; o XP em
// si fica no servidor e só o dono da conta vê o dele.
function levelOfXp(rawXp: number): number {
  const xp = Math.max(0, Math.floor(rawXp) || 0);
  let level = 1;
  let floor = 0;
  let need = 100;
  while (xp >= floor + need) {
    floor += need;
    level += 1;
    need = 100 + (level - 1) * 20;
  }
  return level;
}

const leaderboardSchema = z.object({
  players: z.array(
    z.object({
      name: z.string(),
      points: z.number(),
      rank: z.string(),
      me: z.boolean(),
      // selo de verificado de influenciador: só o perfil do dono
      // do jogo (o nick do dono) tem; nome parecido nunca tem
      verified: z.boolean(),
      // histórico do online + país + nível: tocar no jogador
      // no Top Regional abre o perfil dele (adversário vê
      // partidas jogadas, vitórias e derrotas). XP de outro
      // jogador não sai do servidor (v221, pedido do dono):
      // só o Nv. público, o XP é só do dono da conta
      wins: z.number(),
      losses: z.number(),
      country: z.string(),
      level: z.number(),
      // ID numérico público do jogador (v220): tocar nele no
      // Top Regional abre o perfil com o ID dele e copiar.
      // Null só pra registro antigo do ranking ainda sem
      // conta/perfil (ID é da conta, ensurePlayerIds atribui).
      playerId: z.number().nullable(),
      // foto de perfil pública do jogador (null = sem foto,
      // vale o emblema/visual como antes)
      avatarUrl: z.string().nullable(),
    }),
  ),
  // posição de quem pediu no top global (null só se ele ainda não
  // entrou no ranking com um nome)
  myPosition: z.number().nullable(),
  totalPlayers: z.number(),
  onlineNow: z.number(),
  // true quando o sync foi recusado porque o nome mandado é o nome
  // de umo perfil (ou o nome dela cortado) e veio sem o perfil
  // aberta provando: nenhum jogador novo foi criado com esse nome
  nameReserved: z.boolean(),
  // XP do nível do perfil de quem pediu (null se ele ainda não
  // tem registro/perfil no servidor): o nível sai dele no menu
  myXp: z.number().nullable(),
  // histórico do online de quem pediu, pro perfil: vitórias,
  // derrotas (abandono perfil) e país; null sem registro/perfil.
  // Partidas jogadas no online = myWins + myLosses.
  myWins: z.number().nullable(),
  myLosses: z.number().nullable(),
  myCountry: z.string().nullable(),
  // foto de perfil pública de quem pediu (null = sem foto)
  myAvatarUrl: z.string().nullable(),
});
type Leaderboard = z.infer<typeof leaderboardSchema>;

// Foto de perfil pública: o JPEG quadrado mora em ctx.blobs e
// o perfil guarda só a chave (avatar_blob_key). A URL que o
// celular mostra sai daqui; chave vazia ou blob sumido = sem
// foto (null) e o jogo volta pro visual equipado/emblema.
// URL da foto guardada por 60s: o sync da partida pede a foto
// dos dois a cada resposta (20x/s) e gerar URL nova toda vez era
// trabalho repetido somando no ping. Trocar de foto gera chave
// nova, então o cache nunca mostra foto velha.
const avatarUrlCache = new Map<string, { url: string | null; at: number }>();
async function avatarUrlOf(
  ctx: Ctx,
  blobKey: string | null | undefined,
): Promise<string | null> {
  if (!blobKey) return null;
  const cached = avatarUrlCache.get(blobKey);
  if (cached && Date.now() - cached.at < 60_000) return cached.url;
  try {
    const url = await ctx.blobs.getUrl(blobKey);
    if (avatarUrlCache.size > 2000) avatarUrlCache.clear();
    avatarUrlCache.set(blobKey, { url, at: Date.now() });
    return url;
  } catch {
    return null;
  }
}

// Foto de perfil que o celular manda: JPEG quadrado já
// comprimido no aparelho (256×256). O servidor confere o
// formato de verdade (assinatura JPEG + dimensões no cabeçalho)
// e o tamanho antes de guardar — nada de arquivo disfarçado
// nem foto gigante pesando no ranking/partida de todo mundo.
const AVATAR_MAX_BYTES = 150_000;
function decodeAvatarJpeg(base64: string): Uint8Array | null {
  let binary: string;
  try {
    binary = atob(base64);
  } catch {
    return null;
  }
  if (binary.length < 1024 || binary.length > AVATAR_MAX_BYTES) return null;
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  // assinatura JPEG: FF D8 FF ... FF D9
  if (
    bytes[0] !== 0xff ||
    bytes[1] !== 0xd8 ||
    bytes[2] !== 0xff ||
    bytes[bytes.length - 2] !== 0xff ||
    bytes[bytes.length - 1] !== 0xd9
  ) {
    return null;
  }
  // dimensões no marcador SOF0/SOF2: quadrada, até 512×512
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1] ?? 0;
    if (marker === 0xc0 || marker === 0xc2) {
      const height = ((bytes[i + 5] ?? 0) << 8) | (bytes[i + 6] ?? 0);
      const width = ((bytes[i + 7] ?? 0) << 8) | (bytes[i + 8] ?? 0);
      if (width < 64 || width > 512 || width !== height) return null;
      return bytes;
    }
    const len = ((bytes[i + 2] ?? 0) << 8) | (bytes[i + 3] ?? 0);
    if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}

async function buildLeaderboard(
  ctx: Ctx,
  token: string,
  now: number,
  nameReserved = false,
  expectedName?: string,
): Promise<Leaderboard> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.players);
  const profileRows = await db.select().from(schema.profiles);
  // Nome oficial de um registro: se ele ficou com um nome cortado
  // (faltando as últimas letras do nome completo, ex.: "danielser"
  // em vez de "jogadorx"), ele é o mesmo jogador do nome
  // completo e entra no grupo dele — nunca como um segundo jogador
  // no ranking, pra nenhum usuário. Vale pro nome completo de uma
  // perfil e pro de um registro mais longo já no ranking; o nome de
  // perfil é oficial e para a subida (não funde num nome maior).
  const candidateNames = [
    ...profileRows.map((a) => a.name),
    ...rows.map((r) => r.name),
  ];
  function canonicalName(rowName: string): { name: string; exact: boolean } {
    let current = rowName;
    for (let step = 0; step < 8; step++) {
      if (profileRows.some((a) => nameKey(a.name) === nameKey(current))) break;
      const next = candidateNames
        .filter((c) => isTruncatedVariant(current, c))
        .sort(
          (a, b) =>
            a.length - b.length || nameKey(a).localeCompare(nameKey(b)),
        )[0];
      if (!next) break;
      current = next;
    }
    return { name: current, exact: nameKey(current) === nameKey(rowName) };
  }
  // Um jogador = um nome: maiúscula/minúscula não cria jogador novo.
  // O mesmo jogador em outro aparelho (ou outro navegador) tem outro
  // token e pode ter deixado registro repetido; aqui os registros do
  // mesmo nome viram um só, com a maior patente/pontos dele — mas só
  // entre registros do nome completo. Registro com o nome cortado é
  // resto antigo: se já existe o registro do nome completo, o
  // cortado não manda nos pontos (senão o total velho dele
  // mascarava derrota/abandono: o jogador perdia ponto no registro
  // certo e o ranking continuava mostrando o total de antes).
  // Cortado só perfil enquanto não há nenhum registro completo.
  type Entry = {
    name: string;
    // o nome mostrado veio de um registro com o nome completo (não
    // do registro cortado): o completo sempre ganha a exibição
    exactName: boolean;
    points: number;
    // maior total entre os registros do nome completo (null = só
    // tem registro cortado por enquanto)
    exactPoints: number | null;
    // quando ele chegou no total atual (desempate: quem chegou antes)
    reachedAt: number;
    lastSeen: number;
    me: boolean;
    wins: number;
    losses: number;
    xp: number;
    country: string;
  };
  const byName = new Map<string, Entry>();
  for (const p of rows) {
    const canonical = canonicalName(p.name);
    const key = nameKey(canonical.name);
    const rowPoints = normalizePoints(p.points);
    const cur = byName.get(key);
    if (!cur) {
      byName.set(key, {
        name: canonical.name,
        exactName: canonical.exact,
        points: rowPoints,
        exactPoints: canonical.exact ? rowPoints : null,
        reachedAt: p.updatedAt,
        lastSeen: p.updatedAt,
        me: p.token === token,
        wins: p.wins,
        losses: p.losses,
        xp: p.xp,
        country: p.country,
      });
      continue;
    }
    cur.me = cur.me || p.token === token;
    cur.lastSeen = Math.max(cur.lastSeen, p.updatedAt);
    cur.wins = Math.max(cur.wins, p.wins);
    cur.losses = Math.max(cur.losses, p.losses);
    cur.xp = Math.max(cur.xp, p.xp);
    if (canonical.exact) cur.country = p.country;
    if (canonical.exact) {
      if (!cur.exactName) {
        cur.name = canonical.name;
        cur.exactName = true;
      }
      if (cur.exactPoints === null || rowPoints > cur.exactPoints) {
        cur.exactPoints = rowPoints;
        cur.points = rowPoints;
        cur.reachedAt = p.updatedAt;
      } else if (rowPoints === cur.exactPoints) {
        cur.reachedAt = Math.min(cur.reachedAt, p.updatedAt);
      }
    } else if (cur.exactPoints === null) {
      // só registro cortado até agora: vale o maior deles
      if (rowPoints > cur.points) {
        cur.points = rowPoints;
        cur.reachedAt = p.updatedAt;
      } else if (rowPoints === cur.points) {
        cur.reachedAt = Math.min(cur.reachedAt, p.updatedAt);
      }
    }
  }
  // ordem de melhores ranks: mais pontos (patente maior) na frente;
  // empatou, quem chegou naquele total primeiro fica na frente
  const entries = [...byName.values()].sort(
    (a, b) => b.points - a.points || a.reachedAt - b.reachedAt,
  );
  // quem pediu é a conta aberta (expectedName): o registro do
  // aparelho com nome de OUTRA conta (troca de conta no mesmo
  // celular) não é "eu" e o XP/histórico dele não vaza pra cá
  if (expectedName) {
    for (const e of entries) {
      e.me = nameKey(e.name) === nameKey(expectedName);
    }
  }
  const myIndex = entries.findIndex((e) => e.me);
  // selo de verificado sai do perfil marcada no servidor, nunca do
  // nome digitado: só o nome exato do perfil verificado ganha selo
  const verifiedNames = new Set(
    profileRows.filter((a) => a.verified === 1).map((a) => nameKey(a.name)),
  );
  // XP de quem pediu: o maior entre os registros DO NOME dele
  // e o perfil dele (jogou em outro celular, o XP do perfil
  // manda). Registro deste aparelho com nome de outra conta
  // nunca entra: trocar de conta não herda nível de ninguém.
  const myEntry = myIndex >= 0 ? entries[myIndex] : undefined;
  const myXp = myEntry
    ? Math.max(
        0,
        ...rows
          .filter(
            (r) =>
              nameKey(canonicalName(r.name).name) === nameKey(myEntry.name),
          )
          .map((r) => r.xp),
        ...profileRows
          .filter((a) => nameKey(a.name) === nameKey(myEntry.name))
          .map((a) => a.xp),
      )
    : null;
  // vitórias/derrotas/país de quem pediu: vale o maior histórico
  // conhecido entre os registros dele e o perfil dele (o perfil
  // manda quando existe, igual ao XP); país sai do perfil, senão
  // do registro deste aparelho
  const myRows = myEntry
    ? rows.filter(
        (r) =>
          nameKey(canonicalName(r.name).name) === nameKey(myEntry.name),
      )
    : [];
  const myProfiles = myEntry
    ? profileRows.filter((a) => nameKey(a.name) === nameKey(myEntry.name))
    : [];
  const myWins = myEntry
    ? Math.max(0, ...myRows.map((r) => r.wins), ...myProfiles.map((a) => a.wins))
    : null;
  const myLosses = myEntry
    ? Math.max(
        0,
        ...myRows.map((r) => r.losses),
        ...myProfiles.map((a) => a.losses),
      )
    : null;
  const myCountry = myEntry
    ? (myProfiles[0]?.country ??
      myRows.find((r) => r.token === token)?.country ??
      myRows[0]?.country ??
      "BR")
    : null;
  // perfil do jogador manda no histórico/país do perfil dele
  for (const e of entries) {
    const mine = profileRows.filter(
      (a) => nameKey(a.name) === nameKey(e.name),
    );
    if (mine.length > 0) {
      e.wins = Math.max(e.wins, ...mine.map((a) => a.wins));
      e.losses = Math.max(e.losses, ...mine.map((a) => a.losses));
      e.xp = Math.max(e.xp, ...mine.map((a) => a.xp));
      e.country = mine[0]?.country ?? e.country;
    }
  }
  // ID público sai do perfil do nome (perfil repetido do
  // mesmo nome compartilha o mesmo ID; vale o menor válido)
  const playerIdByName = new Map<string, number>();
  for (const a of profileRows) {
    if (a.playerId !== null && a.playerId > 0) {
      const key = nameKey(a.name);
      const cur = playerIdByName.get(key);
      if (cur === undefined || a.playerId < cur) {
        playerIdByName.set(key, a.playerId);
      }
    }
  }
  // foto de perfil pública sai do perfil do nome (perfil repetida
  // do mesmo nome: vale a primeira com foto)
  const avatarKeyByName = new Map<string, string>();
  for (const a of profileRows) {
    if (a.avatarBlobKey && !avatarKeyByName.has(nameKey(a.name))) {
      avatarKeyByName.set(nameKey(a.name), a.avatarBlobKey);
    }
  }
  return {
    players: await Promise.all(
      entries.slice(0, LEADERBOARD_SIZE).map(async (e) => ({
        name: e.name,
        points: e.points,
        rank: rankName(e.points),
        me: e.me,
        verified: verifiedNames.has(nameKey(e.name)),
        wins: e.wins,
        losses: e.losses,
        country: e.country,
        level: levelOfXp(e.xp),
        playerId: playerIdByName.get(nameKey(e.name)) ?? null,
        avatarUrl: await avatarUrlOf(
          ctx,
          avatarKeyByName.get(nameKey(e.name)),
        ),
      })),
    ),
    myPosition: myIndex >= 0 ? myIndex + 1 : null,
    totalPlayers: entries.length,
    onlineNow: entries.filter((e) => now - e.lastSeen < ONLINE_WINDOW_MS).length,
    nameReserved,
    myXp,
    myWins,
    myLosses,
    myCountry,
    myAvatarUrl: myEntry
      ? await avatarUrlOf(ctx, avatarKeyByName.get(nameKey(myEntry.name)))
      : null,
  };
}

const weaponSchema = z.enum(["fuzil", "escopeta", "p40", "mp5", "p90", "thompson"]);
type WeaponId = z.infer<typeof weaponSchema>;
// id antigo "faroeste" (arena que saiu na v208) ainda é
// aceito na entrada e vira "porto-pirata", que ocupou o
// lugar dela: celular com versão antiga, sala salva ou
// ajuste salvo no perfil não quebra nem perde a escolha
const arenaSchema = z
  .enum(["classica", "ferro-velho", "pos-apocalipse", "porto-pirata", "faroeste"])
  .transform((v) => (v === "faroeste" ? ("porto-pirata" as const) : v));
type ArenaId = z.infer<typeof arenaSchema>;
function normalizeArenaId(value: string): ArenaId {
  return value === "faroeste" || value === "porto-pirata"
    ? "porto-pirata"
    : value === "ferro-velho" || value === "pos-apocalipse"
      ? value
      : "classica";
}
// A arena MUDA A CADA RODADA, rodando pelas 4: a arena guardada na
// sala (a escolhida por quem criou / por quem esperava na busca) é a
// da rodada 1; a rodada 2 é a próxima da lista, a 3 a seguinte, a 4
// a última — nas 4 primeiras rodadas, uma arena diferente em cada.
// Passou da 4ª, a roda continua do começo sem repetir a anterior.
// O sync manda a arena da rodada atual calculada aqui, então os dois
// celulares caem sempre na mesma arena (mesmo um com versão antiga,
// que só obedece o setArena do sync). Mesma roda do cliente
// (ARENA_ROTATION em client/src/game.ts).
const ARENA_ROTATION: ArenaId[] = [
  "classica",
  "ferro-velho",
  "pos-apocalipse",
  "porto-pirata",
];
function arenaForRound(start: ArenaId, round: number): ArenaId {
  const i = ARENA_ROTATION.indexOf(normalizeArenaId(start));
  const at = (i < 0 ? 0 : i) + Math.max(1, Math.floor(round) || 1) - 1;
  return ARENA_ROTATION[at % ARENA_ROTATION.length] ?? "classica";
}
const codeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{4}$/, "Código de 4 letras/números");
const tokenSchema = z.string().min(8).max(64);
// nome do jogador pra mostrar pro adversário (vazio = ainda não escolheu)
const playerNameSchema = z.string().trim().max(16).default("");
function cleanName(raw: string): string {
  // sem caracteres de controle, sem caracteres invisíveis (largura
  // zero, direção de texto — truque pra fingir nome igual ao de
  // outro jogador) e sem sinal de "verificado" digitado no nome
  // (✓ ✔ ☑ ✅): selo de verdade só vem do perfil verificado
  return raw
    .replace(
      /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060\ufeff\u2713\u2714\u2611\u2705\ufe0f]/g,
      "",
    )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 16);
}

// Identidade do jogador no ranking/perfil é o nome sem diferenciar
// maiúscula de minúscula nem acento: "Jogadorx", "jogadorx"
// e "dánielserra" são o mesmo jogador, nunca dois registros —
// acento não serve pra se passar pelo dono do perfil.
function nameKey(name: string): string {
  return cleanName(name)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

// Nome cortado do nome oficial do perfil: é o começo dele, faltando
// de 1 a 3 letras no fim (ex.: "jogador" de "jogadorx", que um
// aparelho antigo guardou cortado). É o mesmo jogador, nunca um
// jogador novo: o registro cortado funde no nome completo, e sync
// sem o perfil aberto não cria registro com nome cortado. Nome
// curto demais não perfil (prefixo genérico não reserva nada).
function isTruncatedVariant(name: string, officialName: string): boolean {
  const a = nameKey(name);
  const b = nameKey(officialName);
  return a.length >= 6 && b.length - a.length >= 1 && b.length - a.length <= 3 && b.startsWith(a);
}

// O registro do ranking deste aparelho (players.token) só é do
// jogador se o nome dele bate com o nome da conta aberta (exato
// ou cortado, que é o mesmo jogador). Trocar de conta no mesmo
// celular NÃO herda nada da conta anterior: pontos, XP/nível,
// vitórias e derrotas são de cada conta. Foi esse vazamento que
// fez outra conta aparecer Nv. 7 com os 900 XP restaurados só
// na conta do dono (danielserra).
function isSamePlayerName(a: string, b: string): boolean {
  return (
    nameKey(a) === nameKey(b) ||
    isTruncatedVariant(a, b) ||
    isTruncatedVariant(b, a)
  );
}

// Nome livre parecido com o tentado (nome + número), pra quem
// esbarrou num nome já usado não ficar chutando nome atrás de
// nome: a tela já preenche a sugestão e ele só confirma. Livre =
// nenhumo perfil/jogador com esse nome nem nome cortado dele (as
// mesmas regras que recusam a criação).
function suggestFreeName(
  name: string,
  takenNames: string[],
): string | null {
  const isFree = (candidate: string) =>
    takenNames.every(
      (taken) =>
        nameKey(taken) !== nameKey(candidate) &&
        !isTruncatedVariant(candidate, taken) &&
        !isTruncatedVariant(taken, candidate),
    );
  // sufixo de 4 números: nome + 1 a 3 letras/números seria
  // recusado como "nome estendido" do dono (isTruncatedVariant),
  // então a sugestão precisa diferir por 4+ pra passar de verdade
  for (let n = 1234; n <= 9999; n++) {
    const suffix = String(n);
    const candidate = `${name.slice(0, 16 - suffix.length)}${suffix}`;
    if (candidate.length >= 2 && isFree(candidate)) return candidate;
  }
  return null;
}

const snapshotSchema = z.object({
  // limites largos só pra recusar absurdo; o valor que vale é o
  // validado em sanitizeSnapshot (dentro da arena, velocidade do jogo)
  x: z.number().min(-200).max(920),
  y: z.number().min(-200).max(1480),
  vx: z.number().min(-2000).max(2000),
  vy: z.number().min(-2000).max(2000),
  angle: z.number().min(-100).max(100),
  aim: z.number().min(-100).max(100),
  hp: z.number().min(0).max(100),
  dead: z.boolean(),
  firing: z.boolean(),
  locked: z.boolean(),
  // escudo: vida dele em 0..40 (40 = cheio, 0 = desligado/quebrado);
  // gelo é da versão antiga do jogo, aceito e repassado zerado pra
  // celular desatualizado não quebrar
  shield: z.number().int().min(0).max(99).default(0),
  gelo: z.number().int().min(0).max(9).default(0),
  // granadas restantes no round (3 por round, botão próprio
  // com arremesso preciso); celular antigo não manda e entra
  // o padrão
  grenades: z.number().int().min(0).max(9).default(3),
  // default: celular com versão antiga do jogo ainda sincroniza
  kits: z.number().int().min(0).max(9).default(5),
  weapon: weaponSchema,
  // prêmio de patente (0 nenhum, 1 Diamante arma azul, 2 Mestre
  // dourado com coroa): vai no snapshot pro adversário ver na partida
  reward: z.number().int().min(0).max(2).default(0),
  // desenho equipado: o Soldado Bravo, o Soldado Verde de
  // roupa verde (skin Padrão), a skin
  // de animal (gatinho preto, gatinha branca, panda, raposa
  // ou robô) ou o Ninja Yoru (prêmio do Diamante): vai
  // no snapshot pro adversário ver; celular antigo não
  // manda e entra o Soldado Bravo. "dourado" fica no enum
  // só pra celular antigo não quebrar — o sanitize
  // normaliza.
  character: z
    .enum([
      "soldado",
      "soldado-verde",
      "gato-preto",
      "gata-branca",
      "panda",
      "raposa",
      "robo",
      "ninja",
      "dourado",
    ])
    .default("soldado"),
  // skin equipada (a Dourada do Mestre; aura de celular
  // antigo ainda passa, é só visual): vai no snapshot pro
  // adversário ver; celular antigo não manda e entra Padrão.
  skin: z
    .enum(["padrao", "neon", "fogo", "gelo", "sombria", "dourada"])
    .default("padrao"),
});
type Snapshot = z.infer<typeof snapshotSchema>;

// Eventos da partida, cada um com os campos próprios dele e
// nada além disso: o celular manda só estes formatos, o
// servidor limpa os valores (sanitizeEvents), grava em
// colunas próprias e devolve pro rival no mesmo formato.
// Não existe evento de texto livre nem dado genérico.
const bulletSchema = z.object({
  x: z.number().min(-200).max(920),
  y: z.number().min(-200).max(1480),
  vx: z.number().min(-3000).max(3000),
  vy: z.number().min(-3000).max(3000),
  life: z.number().min(0).max(5),
  homing: z.boolean(),
  home: z.number().min(0).max(20),
  speed: z.number().min(0).max(3000),
  dmg: z.number().min(0).max(100),
  wdmg: z.number().min(0).max(100),
});
const emptyEventData = z.object({});
const eventInSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("shot"),
    data: z.object({ bullets: z.array(bulletSchema).max(12) }),
  }),
  z.object({
    type: z.literal("grenade"),
    data: z.object({
      x: z.number().min(-200).max(920),
      y: z.number().min(-200).max(1480),
      tx: z.number().min(-200).max(920),
      ty: z.number().min(-200).max(1480),
      dur: z.number().min(0).max(5),
    }),
  }),
  z.object({
    type: z.literal("wallHit"),
    data: z.object({
      kind: z.literal("brick"),
      id: z.number().int().min(0).max(500),
      dmg: z.number().min(0).max(100),
      x: z.number().min(-200).max(920),
      y: z.number().min(-200).max(1480),
    }),
  }),
  z.object({
    type: z.literal("shield"),
    data: z.object({ hp: z.number().min(0).max(2) }),
  }),
  z.object({
    type: z.literal("emoji"),
    data: z.object({ emoji: z.enum(["😡", "😎", "😭", "🤣"]) }),
  }),
  z.object({ type: z.literal("shieldOff"), data: emptyEventData }),
  z.object({ type: z.literal("shieldBreak"), data: emptyEventData }),
  z.object({ type: z.literal("nextRound"), data: emptyEventData }),
  z.object({ type: z.literal("rematch"), data: emptyEventData }),
  z.object({ type: z.literal("death"), data: emptyEventData }),
]);
type RoomEventIn = z.infer<typeof eventInSchema>;
// o que volta pro rival: o mesmo evento, com a ordem (seq) e
// a vaga de quem mandou; "leave" só o servidor gera
const eventOutSchema = z.discriminatedUnion("type", [
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("shot"),
    data: z.object({ bullets: z.array(bulletSchema) }),
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("grenade"),
    data: z.object({
      x: z.number(),
      y: z.number(),
      tx: z.number(),
      ty: z.number(),
      dur: z.number(),
    }),
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("wallHit"),
    data: z.object({
      kind: z.literal("brick"),
      id: z.number(),
      dmg: z.number(),
      x: z.number(),
      y: z.number(),
    }),
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("shield"),
    data: z.object({ hp: z.number() }),
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("emoji"),
    data: z.object({ emoji: z.enum(["😡", "😎", "😭", "🤣"]) }),
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("shieldOff"),
    data: emptyEventData,
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("shieldBreak"),
    data: emptyEventData,
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("nextRound"),
    data: emptyEventData,
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("rematch"),
    data: emptyEventData,
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("death"),
    data: emptyEventData,
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("leave"),
    data: z.null(),
  }),
]);
type RoomEventOut = z.infer<typeof eventOutSchema>;
// evento já limpo pelo servidor (ou o "leave" que ele gera),
// pronto pra gravar nas colunas da sala
type CleanRoomEvent = RoomEventIn | { type: "leave"; data: null };

// O estado do jogador na sala mora em colunas próprias da linha
// dele (snap_* em room_players): gravar é espalhar estas colunas
// no update/insert, ler é montar o objeto de volta e validar.
type RoomPlayerRow = typeof schema.roomPlayers.$inferSelect;

const NO_SNAPSHOT = {
  snapX: null,
  snapY: null,
  snapVx: null,
  snapVy: null,
  snapAngle: null,
  snapAim: null,
  snapHp: null,
  snapDead: null,
  snapFiring: null,
  snapLocked: null,
  snapShield: null,
  snapGelo: null,
  snapGrenades: null,
  snapKits: null,
  snapWeapon: null,
  snapReward: null,
  snapCharacter: null,
  snapSkin: null,
};

function snapshotColumns(snap: Snapshot) {
  return {
    snapX: snap.x,
    snapY: snap.y,
    snapVx: snap.vx,
    snapVy: snap.vy,
    snapAngle: snap.angle,
    snapAim: snap.aim,
    snapHp: snap.hp,
    snapDead: snap.dead ? 1 : 0,
    snapFiring: snap.firing ? 1 : 0,
    snapLocked: snap.locked ? 1 : 0,
    snapShield: snap.shield,
    snapGelo: snap.gelo,
    snapGrenades: snap.grenades,
    snapKits: snap.kits,
    snapWeapon: snap.weapon,
    snapReward: snap.reward,
    snapCharacter: snap.character,
    snapSkin: snap.skin,
  };
}

function snapshotOf(row: RoomPlayerRow): Snapshot | null {
  if (row.snapX === null || row.snapY === null) return null;
  const parsed = snapshotSchema.safeParse({
    x: row.snapX,
    y: row.snapY,
    vx: row.snapVx ?? 0,
    vy: row.snapVy ?? 0,
    angle: row.snapAngle ?? 0,
    aim: row.snapAim ?? 0,
    hp: row.snapHp ?? 100,
    dead: row.snapDead === 1,
    firing: row.snapFiring === 1,
    locked: row.snapLocked === 1,
    shield: row.snapShield ?? 0,
    gelo: row.snapGelo ?? 0,
    grenades: row.snapGrenades ?? 3,
    kits: row.snapKits ?? 5,
    weapon: row.snapWeapon ?? row.weapon,
    reward: row.snapReward ?? 0,
    character: row.snapCharacter ?? "soldado",
    skin: row.snapSkin ?? "padrao",
  });
  return parsed.success ? parsed.data : null;
}

// snapshot igual ao que já tá guardado (jogador parado, tela de
// espera/fim): gravar de novo a cada sync era escrita à toa
// somando no ping; o sync pula a escrita e só renova a presença
// de vez em quando
function sameSnapshot(a: Snapshot, b: Snapshot): boolean {
  return (
    a.x === b.x && a.y === b.y && a.vx === b.vx && a.vy === b.vy &&
    a.angle === b.angle && a.aim === b.aim && a.hp === b.hp &&
    a.dead === b.dead && a.firing === b.firing && a.locked === b.locked &&
    a.shield === b.shield && a.kits === b.kits &&
    a.grenades === b.grenades && a.weapon === b.weapon &&
    a.reward === b.reward && a.character === b.character && a.skin === b.skin
  );
}

// ---------- validação da partida (anti-hacker no snapshot/eventos) ----------
// Números do jogo (mesmos do cliente): arena 720×1280, soldado com
// raio 18 andando a no máximo 575/s, vida 100, kit cura 40 (5 por
// round), escudo com vida 0..40 no snapshot.
const ARENA_W = 720;
const ARENA_H = 1280;
const PLAYER_R = 18;
const MAX_SPEED = 575;
const KIT_HEAL = 40;
const MAX_KITS = 5;
const MAX_SHIELD = 40;

const WEAPON_STATS: Record<
  WeaponId,
  { dmg: number; wdmg: number; speed: number; pellets: number; life: number; shotsPerSec: number; shotBurst: number }
> = {
  fuzil: { dmg: 7, wdmg: 12, speed: 1200, pellets: 1, life: 1.8, shotsPerSec: 10, shotBurst: 20 },
  escopeta: { dmg: 8, wdmg: 7, speed: 1000, pellets: 7, life: 0.58, shotsPerSec: 1.5, shotBurst: 4 },
  // submetralhadoras novas, mesmos números do cliente (WEAPONS)
  p40: { dmg: 5, wdmg: 9, speed: 1150, pellets: 1, life: 1.5, shotsPerSec: 11, shotBurst: 24 },
  mp5: { dmg: 5, wdmg: 10, speed: 1250, pellets: 1, life: 1.6, shotsPerSec: 13, shotBurst: 28 },
  p90: { dmg: 4, wdmg: 8, speed: 1200, pellets: 1, life: 1.35, shotsPerSec: 17, shotBurst: 36 },
  thompson: { dmg: 7, wdmg: 11, speed: 1100, pellets: 1, life: 1.45, shotsPerSec: 10, shotBurst: 22 },
};

function clampNum(v: number, min: number, max: number): number {
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;
}

// Orçamento de movimento por jogador (em memória): acumula
// velocidade máxima × tempo, com teto pequeno pra absorver a
// tremida da rede. Andar/teleportar mais que o orçamento é cortado
// na posição possível — speed hack e teleporte não sustentam,
// porque o orçamento só recarrega na velocidade do jogo.
type MoveTrack = { x: number; y: number; at: number; budget: number };
const moveTracks = new Map<string, MoveTrack>();
// balde de eventos por jogador (tiros/parede): taxa sustentada do
// jogo com rajada inicial pra evento atrasado na rede não se perder
type EventBucket = { tokens: number; at: number };
const eventBuckets = new Map<string, EventBucket>();
// syncs por jogador na última janela (o jogo manda ~20/s)
const syncWindows = new Map<string, { count: number; windowStart: number }>();
// último número de sync aplicado por jogador: o jogo manda até 2
// pedidos em voo pra partida não travar em rede lenta, e um
// snapshot velho que chega depois do novo é ignorado (senão o
// rival andava pra trás na tela do outro)
const lastSyncSeq = new Map<string, { seq: number; at: number }>();
// pontos conhecidos por aparelho, guardados por 15s: os
// pontos do jogador não mudam no meio da partida, e consultar o
// ranking em todo sync (20x/s) de quem usa prêmio/skin de
// patente era uma ida ao banco a mais somando no lag
const knownPointsCache = new Map<
  string,
  { points: number; wins: number; at: number }
>();

// cadeado dos visuais por patente (mesmos limites do cliente):
// gatinhos liberados desde o começo, Panda no Prata (1.400),
// Raposa no Ouro (1.725), Robô Neon na Platina (2.225),
// Ninja Yoru no Diamante (2.900) e Rei Dourado no Mestre
// (3.500, pela skin dourada)
const SKIN_UNLOCK_POINTS: Record<string, number> = {
  panda: 1400,
  raposa: 1725,
  robo: 2225,
  ninja: 2900,
};
// alternativa por vitórias no online: Panda com 3 vitórias,
// Raposa Brava com 10 — libera antes da patente e não
// tranca de novo caindo de patente
const SKIN_UNLOCK_WINS: Record<string, number> = {
  panda: 3,
  raposa: 10,
};

function pruneMemoryMaps(now: number) {
  if (moveTracks.size > 4000) {
    for (const [k, v] of moveTracks) if (now - v.at > 60_000) moveTracks.delete(k);
  }
  if (eventBuckets.size > 4000) {
    for (const [k, v] of eventBuckets) if (now - v.at > 60_000) eventBuckets.delete(k);
  }
  if (syncWindows.size > 4000) {
    for (const [k, v] of syncWindows) if (now - v.windowStart > 60_000) syncWindows.delete(k);
  }
  if (lastSyncSeq.size > 4000) {
    for (const [k, v] of lastSyncSeq) if (now - v.at > 60_000) lastSyncSeq.delete(k);
  }
  if (knownPointsCache.size > 4000) {
    for (const [k, v] of knownPointsCache) if (now - v.at > 60_000) knownPointsCache.delete(k);
  }
}

function takeEventToken(
  key: string,
  perSec: number,
  burst: number,
  now: number,
): boolean {
  const bucket = eventBuckets.get(key) ?? { tokens: burst, at: now };
  bucket.tokens = Math.min(
    burst,
    bucket.tokens + ((now - bucket.at) / 1000) * perSec,
  );
  bucket.at = now;
  if (bucket.tokens < 1) {
    eventBuckets.set(key, bucket);
    return false;
  }
  bucket.tokens -= 1;
  eventBuckets.set(key, bucket);
  return true;
}

// Snapshot que o servidor aceita e repassa pro rival: tudo dentro
// do que o jogo permite. Valor impossível é cortado pro possível
// (não derruba a partida de quem tá jogando legítimo com rede ruim).
function sanitizeSnapshot(
  prev: Snapshot | null,
  next: Snapshot,
  opts: {
    phase: string;
    moveKey: string;
    weapon: WeaponId;
    rewardCap: number;
    knownPoints: number;
    knownWins: number;
    prevAt: number;
    now: number;
  },
): Snapshot {
  const s: Snapshot = { ...next };
  s.x = clampNum(s.x, PLAYER_R, ARENA_W - PLAYER_R);
  s.y = clampNum(s.y, PLAYER_R, ARENA_H - PLAYER_R);
  // velocidade relatada não passa da do jogo (o rival usa pra prever)
  const speed = Math.hypot(s.vx, s.vy);
  if (speed > MAX_SPEED + 25) {
    s.vx = (s.vx / speed) * (MAX_SPEED + 25);
    s.vy = (s.vy / speed) * (MAX_SPEED + 25);
  }
  s.angle = Math.atan2(Math.sin(s.angle), Math.cos(s.angle));
  s.aim = Math.atan2(Math.sin(s.aim), Math.cos(s.aim));
  s.hp = clampNum(Math.round(s.hp), 0, 100);
  s.shield = clampNum(Math.round(s.shield), 0, MAX_SHIELD);
  s.gelo = 0;
  s.grenades = clampNum(Math.round(s.grenades), 0, 3);
  s.kits = clampNum(Math.round(s.kits), 0, MAX_KITS);
  // arma é a escolhida ao entrar na sala: trocar no meio da partida
  // pelo snapshot não vale
  s.weapon = opts.weapon;
  // prêmio de patente só até onde os pontos conhecidos do servidor
  // alcançam: ninguém aparece dourado de Mestre sem ter os pontos
  s.reward = clampNum(Math.round(s.reward), 0, opts.rewardCap);
  // skin de aura (neon, fogo, gelo, sombria) é só visual e
  // passa; a Dourada do Mestre só com os pontos de Mestre
  // conhecidos do servidor — sem eles, entra sem aura
  if (s.skin === "dourada" && opts.rewardCap < 2) {
    s.skin = "padrao";
  }
  // os personagens são o Soldado Bravo e o Soldado Verde e
  // visuais da tela Personagens: soldados e gatinhos passam do
  // jeito que vieram; "dourado"
  // como desenho (celular antigo) só vale com a Dourada do
  // Mestre equipada, senão entra o Soldado Bravo. Skin de
  // patente (Panda/Raposa/Robô/Ninja) só passa com os
  // pontos da patente conhecidos do servidor — sem eles,
  // entra o Soldado Bravo
  if (s.skin === "dourada") {
    s.character = "soldado";
  } else if (s.character === "dourado") {
    s.character = "soldado";
  } else if (
    opts.knownPoints < (SKIN_UNLOCK_POINTS[s.character] ?? 0) &&
    opts.knownWins < (SKIN_UNLOCK_WINS[s.character] ?? Infinity)
  ) {
    s.character = "soldado";
  }
  if (s.hp <= 0) {
    s.hp = 0;
    s.dead = true;
  }
  if (s.dead) {
    s.hp = 0;
    s.firing = false;
    s.shield = 0;
    s.vx = 0;
    s.vy = 0;
  }

  const continuity =
    opts.phase === "play" &&
    prev !== null &&
    !prev.dead &&
    !s.dead &&
    opts.now - opts.prevAt <= 3000;
  if (continuity && prev) {
    // kits e granadas não recarregam no meio do round
    s.kits = Math.min(s.kits, prev.kits);
    s.grenades = Math.min(s.grenades, prev.grenades);
    // vida só sobe curando: no máximo 40 por kit consumido desde o
    // snapshot anterior (+1 de arredondamento)
    const kitsUsed = Math.max(0, prev.kits - s.kits);
    const maxHp = prev.hp + kitsUsed * KIT_HEAL + 1;
    if (s.hp > maxHp) s.hp = Math.max(0, Math.round(maxHp));
    // escudo ligado só perde vida (recarrega desligado): ligado nos
    // dois snapshots, não sobe além de uma folguinha de rede
    if (prev.shield > 0 && s.shield > prev.shield + 2) {
      s.shield = prev.shield + 2;
    }
  }

  // movimento: durante o round, posição anda no máximo na
  // velocidade do jogo (orçamento acima). Fora do round (contagem,
  // fim de round, morte) o soldado volta pro spawn: reposiciona o
  // rastreio sem punir o teleporte legítimo do round novo.
  if (opts.phase === "play" && !s.dead) {
    const track = moveTracks.get(opts.moveKey);
    if (!track || opts.now - track.at > 3000) {
      moveTracks.set(opts.moveKey, { x: s.x, y: s.y, at: opts.now, budget: 60 });
    } else {
      const dt = Math.max(0, (opts.now - track.at) / 1000);
      track.budget = Math.min(180, track.budget + MAX_SPEED * dt);
      const dx = s.x - track.x;
      const dy = s.y - track.y;
      const dist = Math.hypot(dx, dy);
      if (dist > track.budget && dist > 0) {
        s.x = track.x + (dx / dist) * track.budget;
        s.y = track.y + (dy / dist) * track.budget;
        track.budget = 0;
      } else {
        track.budget -= dist;
      }
      track.x = s.x;
      track.y = s.y;
      track.at = opts.now;
      moveTracks.set(opts.moveKey, track);
    }
  } else {
    moveTracks.set(opts.moveKey, { x: s.x, y: s.y, at: opts.now, budget: 60 });
  }
  return s;
}

// Eventos que o servidor aceita repassar pro rival, já limpos:
// cada tipo tem os campos próprios dele (eventInSchema) e
// tiro/parede/granada têm dano, velocidade, alcance e
// quantidade forçados pros valores da arma de verdade — tiro
// com dano 9999 ou 50 balas vira tiro normal.
function sanitizeEvents(
  events: RoomEventIn[],
  opts: {
    phase: string;
    round: number;
    eventKey: string;
    weapon: WeaponId;
    snapshot: Snapshot | null;
    prevSnapshot: Snapshot | null;
    now: number;
  },
): CleanRoomEvent[] {
  const stats = WEAPON_STATS[opts.weapon];
  const pos = opts.snapshot ?? opts.prevSnapshot;
  const alive = pos !== null && !pos.dead;
  const out: CleanRoomEvent[] = [];
  for (const ev of events) {
    switch (ev.type) {
      case "shot": {
        if (opts.phase !== "play" || !alive) break;
        if (
          !takeEventToken(
            `${opts.eventKey}:shot`,
            stats.shotsPerSec,
            stats.shotBurst,
            opts.now,
          )
        ) {
          break;
        }
        const bullets: z.infer<typeof bulletSchema>[] = [];
        for (const b of ev.data.bullets.slice(0, stats.pellets)) {
          const bx = clampNum(b.x, -20, ARENA_W + 20);
          const by = clampNum(b.y, -20, ARENA_H + 20);
          // bala nasce na boca da arma, perto do soldado: tiro
          // nascendo do outro lado do mapa é descartado
          if (pos && Math.hypot(bx - pos.x, by - pos.y) > 240) continue;
          const mag = Math.hypot(b.vx, b.vy);
          if (mag <= 0) continue;
          bullets.push({
            x: bx,
            y: by,
            vx: Math.round((b.vx / mag) * stats.speed),
            vy: Math.round((b.vy / mag) * stats.speed),
            life: clampNum(b.life, 0.05, stats.life),
            homing: b.homing,
            home: clampNum(b.home, 0, 8.5),
            speed: stats.speed,
            dmg: stats.dmg,
            wdmg: stats.wdmg,
          });
        }
        if (bullets.length > 0) out.push({ type: "shot", data: { bullets } });
        break;
      }
      case "grenade": {
        // granada precisa: sai de perto do soldado, cai dentro
        // da arena e no alcance máximo do arremesso, com ritmo
        // limitado (3 por round, recarga de 0,9s no cliente)
        if (opts.phase !== "play" || !alive) break;
        if (!takeEventToken(`${opts.eventKey}:grenade`, 1.2, 2, opts.now)) break;
        const gx = clampNum(ev.data.x, 0, ARENA_W);
        const gy = clampNum(ev.data.y, 0, ARENA_H);
        const tx = clampNum(ev.data.tx, 0, ARENA_W);
        const ty = clampNum(ev.data.ty, 0, ARENA_H);
        if (pos && Math.hypot(gx - pos.x, gy - pos.y) > 240) break;
        if (Math.hypot(tx - gx, ty - gy) > 640) break;
        out.push({
          type: "grenade",
          data: {
            x: Math.round(gx),
            y: Math.round(gy),
            tx: Math.round(tx),
            ty: Math.round(ty),
            dur: clampNum(ev.data.dur || 0.7, 0.3, 1.1),
          },
        });
        break;
      }
      case "wallHit": {
        if (opts.phase !== "play") break;
        if (!takeEventToken(`${opts.eventKey}:wall`, 16, 32, opts.now)) break;
        if (ev.data.id > 200) break;
        out.push({
          type: "wallHit",
          data: {
            kind: "brick",
            id: ev.data.id,
            dmg: clampNum(ev.data.dmg, 0, 12),
            x: clampNum(ev.data.x, 0, ARENA_W),
            y: clampNum(ev.data.y, 0, ARENA_H),
          },
        });
        break;
      }
      case "shield": {
        // escudo só religa com pelo menos 15/60 de vida
        out.push({
          type: "shield",
          data: { hp: clampNum(ev.data.hp, 0.2, 1) },
        });
        break;
      }
      case "emoji": {
        // emoji pra se comunicar com o adversário (só no online):
        // só os 4 do jogo (o esquema já recusa outro), com
        // limite pra não virar spam
        if (!takeEventToken(`${opts.eventKey}:emoji`, 1.2, 3, opts.now)) break;
        out.push({ type: "emoji", data: { emoji: ev.data.emoji } });
        break;
      }
      case "shieldOff":
      case "shieldBreak":
      case "nextRound":
      case "rematch": {
        out.push({ type: ev.type, data: {} });
        break;
      }
      case "death": {
        // morte só vale no round jogando e com a vida de verdade no
        // fim: snapshot morto ou quase zerado confirma
        const hp = opts.snapshot?.hp ?? opts.prevSnapshot?.hp ?? 100;
        const dead = opts.snapshot?.dead ?? opts.prevSnapshot?.dead ?? false;
        if (opts.phase === "play" && (dead || hp <= 20)) {
          out.push({ type: "death", data: {} });
        }
        break;
      }
    }
  }
  return out.slice(0, 40);
}

// Evento limpo gravado em colunas próprias (room_events, e as
// balas em room_event_bullets) e montado de volta pro rival no
// mesmo formato que o celular dele espera.
type RoomEventRow = typeof schema.roomEvents.$inferSelect;
type RoomEventBulletRow = typeof schema.roomEventBullets.$inferSelect;

async function insertRoomEvent(
  ctx: Ctx,
  code: string,
  slot: number,
  ev: CleanRoomEvent,
  now: number,
): Promise<void> {
  const db = ctx.db<typeof schema>();
  const base = { code, slot, createdAt: now };
  switch (ev.type) {
    case "shot": {
      const inserted = await db
        .insert(schema.roomEvents)
        .values({ ...base, type: "shot" })
        .returning({ id: schema.roomEvents.id });
      const eventId = inserted[0]?.id;
      if (eventId !== undefined && ev.data.bullets.length > 0) {
        await db.insert(schema.roomEventBullets).values(
          ev.data.bullets.map((b, idx) => ({
            eventId,
            idx,
            x: b.x,
            y: b.y,
            vx: b.vx,
            vy: b.vy,
            life: b.life,
            homing: b.homing ? 1 : 0,
            home: b.home,
            speed: b.speed,
            dmg: Math.round(b.dmg),
            wdmg: Math.round(b.wdmg),
          })),
        );
      }
      return;
    }
    case "grenade":
      await db.insert(schema.roomEvents).values({
        ...base,
        type: "grenade",
        x: ev.data.x,
        y: ev.data.y,
        tx: ev.data.tx,
        ty: ev.data.ty,
        dur: ev.data.dur,
      });
      return;
    case "wallHit":
      await db.insert(schema.roomEvents).values({
        ...base,
        type: "wallHit",
        x: ev.data.x,
        y: ev.data.y,
        wallId: ev.data.id,
        dmg: ev.data.dmg,
      });
      return;
    case "shield":
      await db.insert(schema.roomEvents).values({
        ...base,
        type: "shield",
        shieldHp: ev.data.hp,
      });
      return;
    case "emoji":
      await db
        .insert(schema.roomEvents)
        .values({ ...base, type: "emoji", emoji: ev.data.emoji });
      return;
    case "shieldOff":
    case "shieldBreak":
    case "nextRound":
    case "rematch":
    case "death":
    case "leave":
      await db
        .insert(schema.roomEvents)
        .values({ ...base, type: ev.type });
      return;
  }
}

// monta o evento guardado nas colunas de volta pro rival, no
// formato tipado que o celular dele espera
function roomEventOut(
  row: RoomEventRow,
  bullets: RoomEventBulletRow[],
): RoomEventOut {
  const base = { seq: row.id, slot: row.slot, at: row.createdAt };
  switch (row.type) {
    case "shot":
      return {
        ...base,
        type: "shot",
        data: {
          bullets: bullets.map((b) => ({
            x: b.x,
            y: b.y,
            vx: b.vx,
            vy: b.vy,
            life: b.life,
            homing: b.homing === 1,
            home: b.home,
            speed: b.speed,
            dmg: b.dmg,
            wdmg: b.wdmg,
          })),
        },
      };
    case "grenade":
      return {
        ...base,
        type: "grenade",
        data: {
          x: row.x ?? 0,
          y: row.y ?? 0,
          tx: row.tx ?? 0,
          ty: row.ty ?? 0,
          dur: row.dur ?? 0.7,
        },
      };
    case "wallHit":
      return {
        ...base,
        type: "wallHit",
        data: {
          kind: "brick",
          id: row.wallId ?? 0,
          dmg: row.dmg ?? 0,
          x: row.x ?? 0,
          y: row.y ?? 0,
        },
      };
    case "shield":
      return { ...base, type: "shield", data: { hp: row.shieldHp ?? 1 } };
    case "emoji":
      return {
        ...base,
        type: "emoji",
        data: { emoji: row.emoji ?? "😎" },
      };
    case "leave":
      return { ...base, type: "leave", data: null };
    case "shieldOff":
    case "shieldBreak":
    case "nextRound":
    case "rematch":
    case "death":
      return { ...base, type: row.type, data: {} };
  }
}

// Apaga eventos da sala (e as balas deles): todos, ao começar
// partida nova na sala, ou só os velhos da poda da fila.
async function deleteRoomEvents(
  ctx: Ctx,
  code: string,
  beforeId?: number,
): Promise<void> {
  const db = ctx.db<typeof schema>();
  const where =
    beforeId === undefined
      ? eq(schema.roomEvents.code, code)
      : and(
          eq(schema.roomEvents.code, code),
          lt(schema.roomEvents.id, beforeId),
        );
  const rows = await db
    .select({ id: schema.roomEvents.id })
    .from(schema.roomEvents)
    .where(where);
  const ids = rows.map((r) => r.id);
  if (ids.length === 0) return;
  await db
    .delete(schema.roomEventBullets)
    .where(inArray(schema.roomEventBullets.eventId, ids));
  await db.delete(schema.roomEvents).where(where);
}

const roomStateSchema = z.object({
  ok: z.boolean(),
  error: z.string().nullable(),
  serverNow: z.number(),
  phase: z.enum(["waiting", "countdown", "play", "roundEnd", "matchEnd"]),
  round: z.number(),
  score0: z.number(),
  score1: z.number(),
  phaseAt: z.number(),
  winner: z.number().nullable(),
  arena: arenaSchema,
  opponent: snapshotSchema.nullable(),
  // quando o servidor recebeu esse snapshot do rival: com a
  // velocidade dele, o celular projeta o rival até o agora em
  // vez de desenhar ele centenas de ms atrás do real
  opponentAt: z.number(),
  opponentName: z.string().nullable(),
  // selo de verificado de cada lado, provado pelo perfil aberto
  // ao entrar na sala (nome parecido não ganha selo)
  opponentVerified: z.boolean(),
  myVerified: z.boolean(),
  // foto de perfil pública de cada lado (null = sem foto),
  // provada pelo perfil aberto ao entrar na sala igual ao selo
  opponentAvatarUrl: z.string().nullable(),
  myAvatarUrl: z.string().nullable(),
  opponentOnline: z.boolean(),
  opponentRematch: z.boolean(),
  myRematch: z.boolean(),
  events: z.array(eventOutSchema),
  lastSeq: z.number(),
});
type RoomState = z.infer<typeof roomStateSchema>;

function emptyState(error: string): RoomState {
  return {
    ok: false,
    error,
    serverNow: Date.now(),
    phase: "waiting",
    round: 1,
    score0: 0,
    score1: 0,
    phaseAt: 0,
    winner: null,
    arena: "classica",
    opponent: null,
    opponentAt: 0,
    opponentName: null,
    opponentVerified: false,
    myVerified: false,
    opponentAvatarUrl: null,
    myAvatarUrl: null,
    opponentOnline: false,
    opponentRematch: false,
    myRematch: false,
    events: [],
    lastSeq: 0,
  };
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sem I, L, O, 0, 1
function randomCode(): string {
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

// Perfil do jogador com nome de usuário e senha (sem
// e-mail), de volta como na v177: Entrar/Criar Conta antes
// do menu, sobre o esquema atual de perfis (nada de tabela
// antiga). Nome novo em Criar Conta cria o perfil já com
// senha; nome que já tem senha entra em Entrar com a senha
// certa, em qualquer celular. Perfil antigo ainda sem
// senha define a senha em Criar Conta com o mesmo nome, SÓ
// a partir da sessão salva no aparelho dele (a chave do
// perfil salva prova a posse) — só digitar o nome de outro
// celular NÃO abre nem toma o perfil de ninguém, porque o
// nome aparece no ranking e qualquer um pegaria
// patente/pontos de outro jogador. Depois de entrar, a
// chave do perfil fica salva neste aparelho e reabrir volta
// direto pro menu; vários perfis podem morar no mesmo
// celular, cada um com sua chave salva, seus
// pontos/patente/XP/histórico, visual equipado e HUD
// próprios: trocar de conta pede a senha e não apaga nada.
// A conta verificada do dono (danielserra) entra dentro ou
// fora do app dele, mas só com prova de posse: senha certa no
// Entrar ou chave salva no aparelho dele. Nome parecido não
// ganha selo e só digitar o nome não abre nada.
const profileSchema = z.object({
  ok: z.boolean(),
  error: z.string().nullable(),
  // token de chave do perfil desta abertura do jogo
  profileKey: z.string().nullable(),
  name: z.string(),
  points: z.number(),
  rank: z.string(),
  // selo de verificado de influenciador do perfil (só o do dono)
  verified: z.boolean(),
  // ID numérico público do jogador (permanente, pra amigo
  // adicionar): null só se a atribuição falhar nesta chamada
  playerId: z.number().nullable().optional(),
  // XP/nível, histórico e país DESTA conta: o menu já abre com
  // os números dela, nunca com os da conta anterior neste
  // celular (trocar de conta não herda nível de ninguém)
  xp: z.number().optional(),
  wins: z.number().optional(),
  losses: z.number().optional(),
  country: z.string().optional(),
  // foto de perfil pública do perfil (null = sem foto, vale o
  // visual equipado no avatar)
  avatarUrl: z.string().nullable().optional(),
  // true quando o nome era novo e o perfil acabou de ser criado
  created: z.boolean(),
  // true quando um perfil que já existia reabriu neste aparelho
  // provando a posse (chave do perfil salva dele aqui, ou o dono no app
  // dele pro nome verificado) e continuou de onde estava
  claimed: z.boolean().optional(),
  // o perfil já tem senha definida? (perfil antigo sem senha
  // vai pra Criar Conta definir a dele com o mesmo nome)
  hasPassword: z.boolean().optional(),
  // true quando esta chamada definiu/trocou a senha de um
  // perfil que já existia (provando a posse pela sessão
  // salva neste aparelho)
  passwordDefined: z.boolean().optional(),
  // código do erro pra tela se ajeitar sozinha sem o jogador
  // ficar preso: usuário que não existe, senha errada,
  // perfil ainda sem senha, nome que já tem conta, nome
  // parecido com o de outro jogador ou nome reservado do dono
  errorCode: z
    .enum([
      "name_taken",
      "name_reserved",
      "rate_limited",
      "user_not_found",
      "wrong_password",
      "password_not_set",
      "password_exists",
      // banco durável (Neon) ainda não baixou neste servidor:
      // conta ausente no local não quer dizer conta
      // inexistente — a tela mantém nome/senha e pede pra
      // tentar de novo em alguns segundos (v222)
      "server_loading",
    ])
    .nullable()
    .optional(),
  // nome livre parecido com o que ele tentou, quando o dele já
  // tá usado: a tela já preenche o campo com ele
  suggestedName: z.string().nullable().optional(),
});
type Profile = z.infer<typeof profileSchema>;

// resposta recuperável da entrada (v224): baixa do Neon lenta
// demais ou falha inesperada no handler viram server_loading
// — a tela mantém nome/senha e tenta de novo sozinha em
// segundos, em vez do erro genérico de servidor do print das
// 22:03. Conta nenhuma é apagada nem criada por isto.
function serverLoadingProfile(name: string, points: number): Profile {
  const total = normalizePoints(points);
  return {
    ok: false,
    error:
      "O servidor ainda tá carregando as contas guardadas. Espera alguns segundos — tento de novo sozinho, e tua conta não foi apagada.",
    errorCode: "server_loading",
    profileKey: null,
    name,
    points: total,
    rank: rankName(total),
    verified: false,
    created: false,
  };
}

function randomProfileCode(): string {
  return `${randomCode()}-${randomCode()}`;
}

function normalizeProfileCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fromHex(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || /[^0-9a-f]/i.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

// Senha do jogador: guardada só como hash PBKDF2-SHA256 com
// sal aleatório por perfil, no formato
// "pbkdf2-sha256$<voltas>$<sal em hex>$<hash em hex>" na
// coluna password_hash. A senha em si nunca fica salva em
// lugar nenhum — nem no servidor, nem no celular.
// Voltas: o servidor do link recusa PBKDF2 acima de 100.000
// voltas (deriveBits lança erro e a entrada virava "o
// servidor deu erro" na v182, que usava 120.000). 100.000 é
// o teto aceito; se mesmo assim o servidor recusar, o hash
// cai pra menos voltas sozinho em vez de derrubar a entrada.
const PASSWORD_ITERATIONS = 100_000;
// PBKDF2-HMAC-SHA256 na mão (um bloco de 32 bytes basta):
// só entra quando o deriveBits do servidor recusa as voltas
// gravadas no hash (ex.: 120.000 da v182, acima do teto de
// 100.000 deste servidor). Sem isto, hash antigo nunca
// conferia aqui e o Entrar com a senha certa não entrava —
// o jogador tinha que redefinir a senha em Criar Conta toda
// vez. Com o cálculo manual a senha certa confere no Entrar
// direto, e o login regrava o hash nas voltas atuais.
async function derivePasswordHashManual(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const first = new Uint8Array(salt.length + 4);
  first.set(salt);
  first[salt.length + 3] = 1; // INT32BE(1): primeiro (e único) bloco
  let u = new Uint8Array(await crypto.subtle.sign("HMAC", key, first));
  const out = new Uint8Array(u);
  for (let i = 1; i < iterations; i++) {
    u = new Uint8Array(await crypto.subtle.sign("HMAC", key, u));
    for (let j = 0; j < out.length; j++) out[j] = (out[j] ?? 0) ^ (u[j] ?? 0);
  }
  return out;
}
async function derivePasswordHash(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(password),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations },
      key,
      256,
    );
    return new Uint8Array(bits);
  } catch {
    return derivePasswordHashManual(password, salt, iterations);
  }
}
async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  // teto do servidor do link primeiro; se ele recusar as
  // voltas, desce a escada até aceitar — definir a senha
  // nunca pode virar erro de servidor pro jogador. As voltas
  // que valeram ficam gravadas no próprio hash.
  let lastError: unknown = null;
  for (const iterations of [PASSWORD_ITERATIONS, 50_000, 25_000, 10_000]) {
    try {
      const hash = await derivePasswordHash(password, salt, iterations);
      return `pbkdf2-sha256$${iterations}$${toHex(salt)}$${toHex(hash)}`;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("hash da senha recusado pelo servidor");
}
// "unsupported" = hash que não dá pra conferir aqui (voltas
// absurdas gravadas, ou o cálculo falhou): não é senha
// errada nem erro de servidor — quem prova a posse pela
// sessão salva define a senha de novo e entra direto, sem
// passar por Criar Conta. Hash antigo de 120.000 voltas
// (v182) NÃO cai mais aqui: derivePasswordHash confere ele
// no cálculo manual quando o deriveBits recusa.
async function verifyPassword(
  password: string,
  stored: string | null,
): Promise<"ok" | "wrong" | "unsupported"> {
  if (!stored) return "wrong";
  const [scheme, iterationsRaw, saltHex, hashHex] = stored.split("$");
  if (scheme !== "pbkdf2-sha256" || !saltHex || !hashHex) return "wrong";
  const iterations = Number(iterationsRaw);
  const salt = fromHex(saltHex);
  const expected = fromHex(hashHex);
  if (!salt || !expected || !Number.isInteger(iterations) || iterations < 1) {
    return "wrong";
  }
  if (iterations > 1_000_000) return "unsupported";
  let actual: Uint8Array;
  try {
    actual = await derivePasswordHash(password, salt, iterations);
  } catch {
    return "unsupported";
  }
  if (actual.length !== expected.length) return "wrong";
  // comparação em tempo constante: não vaza quantos bytes
  // bateram pelo tempo da resposta
  let diff = 0;
  for (let i = 0; i < actual.length; i++) {
    diff |= (actual[i] ?? 0) ^ (expected[i] ?? 0);
  }
  return diff === 0 ? "ok" : "wrong";
}

// Perfis antigas do mesmo jogador: mesmo nome sem diferenciar
// maiúscula de minúscula (criadas antes de o nome ser único).
// Só quem entra no perfil (chave do perfil desta abertura) funde os
// pontos delas.
async function sameNameProfiles(ctx: Ctx, name: string) {
  const db = ctx.db<typeof schema>();
  const key = nameKey(name);
  const rows = await db.select().from(schema.profiles);
  return rows.filter((a) => nameKey(a.name) === key);
}

// Perfis repetidas do mesmo nome: vale a maior patente/pontos
// dele, e as atrasadas são igualadas pra não voltar atrás.
async function mergedProfilePoints(
  ctx: Ctx,
  profile: { name: string; points: number },
): Promise<number> {
  const db = ctx.db<typeof schema>();
  const sameName = await sameNameProfiles(ctx, profile.name);
  const points = Math.max(
    normalizePoints(profile.points),
    ...sameName.map((a) => normalizePoints(a.points)),
  );
  const now = Date.now();
  for (const other of sameName) {
    if (other.points !== points) {
      await db
        .update(schema.profiles)
        .set({ points, updatedAt: now })
        .where(eq(schema.profiles.profileId, other.profileId));
    }
  }
  return points;
}

// Gera o ID interno de um perfil NOVO a partir de códigos
// aleatórios recém-sorteados. Este é o único uso: a entrada
// bruta não é salva nem mostrada, e nenhum caminho recalcula
// este hash pra procurar/comparar um perfil existente — depois
// da criação, todo acesso usa o profile_id já gravado (vindo
// da chave do perfil salva, da partida ranqueada ou dos
// ajustes). Por isso trocar o prefixo aqui não quebra perfil
// nenhum: ele só separa o domínio dos IDs novos, e os IDs
// antigos continuam valendo exatamente como estão no banco,
// com pontos, patente e HUD intactos. Não há leitura legada
// pra fazer porque não existe hash antigo comparável.
async function newProfileId(raw: string): Promise<string> {
  const bytes = new TextEncoder().encode(`rush-strike-profile:${normalizeProfileCode(raw)}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

type ProfileRow = typeof schema.profiles.$inferSelect;

// Perfil provado pelo token de chave do perfil salvo neste aparelho.
// Chave do perfil velha demais expira; o perfil continua guardado no
// servidor, mas sem a chave do perfil salva aqui ele não reabre só pelo
// nick (é o preço do perfil preso ao celular).
const PROFILE_KEY_TTL_MS = 365 * 24 * 60 * 60 * 1000;
async function hashProfileKey(raw: string): Promise<string> {
  const bytes = new TextEncoder().encode(`rush-strike-profile-key:${raw}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return toHex(new Uint8Array(digest));
}

// prefixo antigo do hash da chave do perfil (do sistema de
// entrada anterior): só serve pra reconhecer, uma única vez,
// a chave que já estava salva no celular do jogador e
// regravar a linha dela com o prefixo novo (profileByKeyRaw).
// Chave nova já nasce com o prefixo novo em issueSave.
async function hashProfileKeyLegacy(raw: string): Promise<string> {
  const bytes = new TextEncoder().encode(`bravo-session:${raw}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return toHex(new Uint8Array(digest));
}

// Conta do dono do jogo (Bravo/Daniel Serra): nome exato
// "danielserra" (maiúscula/acento não mudam a identidade, igual
// ao resto do jogo; nome parecido — danielserra1, danielserr —
// NÃO é a conta dele e nunca ganha selo). Quando o jogo foi
// publicado fora (Render, com o banco externo Neon ligado), a
// conta dele nasceu de novo lá sem o selo, sem o nível e sem a
// patente que ele já tinha — apareceu Bronze I, Nv. 1, 1.000
// pontos, sem verificado. Depois ele jogou e subiu até Ouro
// IV, saiu e ao entrar de novo voltou pra Ouro I: cópia velha
// do espelho Neon sobrescrevendo o progresso novo (a causa
// raiz tá corrigida na fusão de server/src/neon.ts, v215).
// A restauração só acontece com prova de posse da conta:
// senha certa no Entrar, chave do perfil salva no aparelho
// dele, ou ele abrindo como dono dentro do app. Só digitar o
// nome não restaura nada pra ninguém, e amigo com nome
// parecido não ganha selo nem ponto. Depois de restaurar, a
// conta sobe pro Neon na mesma ação durável (neonPush), e a
// fusão nova não deixa cópia velha rebaixar ela de novo.
// v216 (ele fez o deploy e continuou Bronze I, Nv. 1, 1.000
// pontos, sem verificado): duas travas impediam a v215 de
// pegar na conta pública — (1) a migração 0039 roda no banco
// local ANTES da baixa do Neon, então no Render ela pegou
// zero linhas e a baixa trouxe a cópia resetada; (2) a conta
// resetada nasceu depois do corte de data e sem selo, e a
// guarda de restoreOwnerProfile bloqueava justamente ela,
// mesmo com a senha certa no Entrar ou a chave salva no
// aparelho dele (prova de posse de verdade não forçava a
// restauração). Correção: reparo único pós-pull
// (repairOwnerMirrorRows, entre neonPull e neonPush de toda
// ação durável, só pra linha exata dele que já existia antes
// desta correção e só dentro da janela), marca de reparo
// espelhada no Neon (owner_repairs) pra piso de pontos
// aplicar uma vez só — derrota de verdade depois do reparo
// derruba normalmente — e prova de posse (senha certa, chave
// salva validada, dono no app) restaurando sem a trava de
// data. Senha guardada nunca é apagada nem trocada pelo
// reparo, derrotas nunca são apagadas, e nenhuma outra
// conta ganha selo, ponto ou nível com isso.
// v218 (print real do Render às 20:11, depois do deploy do
// commit 6c9f430 já Live): aba ENTRAR, perfil salvo
// danielserra, nome e senha preenchidos, e mesmo assim
// "Usuário não encontrado" — a linha da conta E o registro
// da chave salva sumiram do Render/Neon, então a prova da
// v217 não tinha onde conferir. A pedido explícito e
// urgente do próprio dono, que está presente pedindo pra
// recuperar só a conta dele, abre uma janela curta de
// reivindicação SÓ pro nome exato danielserra e SÓ enquanto
// não houver senha definida pra ele: a primeira ação durável
// depois do deploy recria/restaura a linha dele (ou o
// Entrar, se ela ainda não tiver sido recriada), o Entrar
// define a senha digitada uma vez e cai no lobby, e a
// janela fecha na hora em que a senha é definida — ou no
// prazo abaixo, o que vier primeiro. Ele entra
// imediatamente depois do deploy e não compartilha o link
// antes disso. Nome parecido não entra nesta janela, conta
// com senha definida nunca é redefinida por ela, e vencida
// a janela vale só a exigência normal (senha certa/chave
// válida). Mínimo coerente corrigido por ele: estava Ouro
// I com 1.785 pontos e 2 vitórias/0 derrotas e subiu
// jogando até Ouro IV; vitória no Ouro vale +70, então são
// pelo menos mais 5 vitórias — 1.785 + 5×70 = 2.135 pontos,
// 7 vitórias, 0 derrotas inventadas e XP 900 + 5×60 =
// 1.200. Valor maior comprovado no histórico guardado
// continua valendo; derrota conhecida nunca é apagada.
const OWNER_PROFILE_NAME_KEY = "danielserra";
// mínimo coerente do Ouro IV dele (ver v218 acima): se o
// histórico de partidas guardado provar valor maior que
// esse, vale o maior provado — nunca inventa além disso
const OWNER_RESTORE_POINTS = 2135; // Ouro IV (1.785 + 5 vitórias × 70)
// piso antigo (Ouro I, 1.785), que volta a valer depois da
// janela abaixo: passado o prazo da correção, derrota de
// verdade pode derrubar ele do Ouro IV normalmente, sem a
// restauração ficar segurando a patente pra sempre
const OWNER_RESTORE_XP = 1200; // 900 + 5 vitórias × 60 de XP = Nv. 8 na curva do jogo
const OWNER_RESTORE_WINS = 7; // 2 que ele já tinha + 5 da subida
// janela curta de reivindicação da conta apagada (v218):
// só até o fim do dia do pedido (2026-12-28 23:59:59 -03)
// e fecha antes disso assim que a senha dele for definida
// no Entrar; depois, só senha certa/chave válida, como
// qualquer conta
// JANELA REABERTA SÓ HOJE (v222, print do Render às 21:22
// de 2026-12-28): ele entrou certo às 20:48 com a senha
// definida, vieram os deploys de ID/amigos e o Entrar
// voltou a dizer "usuário não encontrado" pra danielserra.
// A causa raiz da persistência tá corrigida no espelho
// (neon.ts v222: conta append-only, baixa que falhou não
// vira "não existe", ações duráveis em fila).
// v223 (print do Render às 21:49 do mesmo dia): aba nova,
// SEM perfil salvo nesta aba e SEM token batendo, ENTRAR
// com danielserra continuou "usuário não encontrado" — a
// prova de aparelho da v222 (perfil salvo + token) era
// justamente o que ele não tinha naquela aba. A pedido
// explícito e urgente do próprio dono, a recuperação foi
// SIMPLIFICADA só pra hoje: até 2026-12-28 23:59:59 -03,
// ENTRAR (mode=login) com o nome EXATO danielserra
// recria/restaura só a conta dele (Ouro IV, 2.135 pontos,
// verificado, 1.200 XP = Nv. 7, 7 vitórias/0 derrotas, ID
// 10000001), define a senha digitada UMA vez, espelha pro
// Neon na mesma ação durável e cai no lobby — mesmo sem
// perfil salvo e sem token do aparelho. A marca
// OWNER_SIMPLE_CLAIM_MARK (owner_repairs, espelhada no
// Neon) é gravada nesse Entrar e FECHA a janela na hora:
// depois dela, e depois do prazo, só a senha certa abre a
// conta, como qualquer outra. Ele entra imediatamente
// depois do deploy e não compartilha o link antes disso.
// Nome parecido (danielserra1, danielserr...) não entra
// nesta janela, nenhuma outra conta ganha selo/ponto/ID
// com ela, e Criar Conta não reivindica nada.
// Janela vencida em 2026-12-28 23:59:59 -03 e FECHADA de vez
// (0 = nunca abre): só a senha certa ou a chave salva abre a
// conta do dono, como qualquer outra. Nome exato sozinho não
// define senha nem restaura nada.
const OWNER_CLAIM_UNTIL_MS = 0;
// marca de uso único da recuperação simplificada da v223:
// gravada no Entrar que define a senha (ou que entra com a
// senha já certa) e espelhada no Neon junto com a conta,
// pra redeploy/servidor novo não reabrir a janela
const OWNER_SIMPLE_CLAIM_MARK = "claim:danielserra:2026-12-28-entrar";
// ID numérico do dono: a conta dele é a primeira do jogo
// (o amigo dele já aparece com 10000002), então restauração
// da linha dele volta com 10000001 se ninguém mais tiver
// esse ID — amigo que já adicionou pelo ID continua achando
const OWNER_PLAYER_ID = 10_000_001;
// Rush Strike Offline (pedido do dono, 2026-12-29, com print
// dele: Ouro IV, 2.135 pontos, Nv. 8, verificado): só a conta
// exata danielserra já nasce/recupera NESTE jogo com o estado
// dele — verificado, Ouro IV 2.135 pontos, 1.200 XP (Nv. 8),
// 7 vitórias/0 derrotas, ID 10000001. Ele cria em Criar Conta
// ou recupera no Entrar com a senha dele (conta ainda sem
// senha definida neste banco: a senha digitada vira a senha
// da conta); se a conta já existir aqui sem isso, o piso
// aplica no primeiro Entrar com a senha certa ou na abertura
// pela chave salva. Depois de definida a senha, só ela abre
// a conta, como qualquer outra. O piso aplica UMA vez (marca
// abaixo, espelhada no Neon do offline junto com as contas):
// derrota de verdade depois derruba os pontos normalmente,
// sem a patente ficar segurada pra sempre. Qualquer outro
// nome nasce Bronze I, 1.000 pontos, Nv. 1, sem selo, e
// nunca recebe o ID 10000001 (reservado pra ele).
const OFFLINE_OWNER_MARK = "claim:danielserra:offline-ouro-iv";
let offlineOwnerFloorApplied = false;
// janela da restauração pro Ouro IV: 7 dias a partir do
// relato (2026-12-28 19:16 -03), tempo de publicar no
// Render/Fly e ele entrar de novo; vencida, o piso volta pro
// Ouro I de antes
const OWNER_OURO_IV_UNTIL_MS = 0; // Rush Strike Offline: janela de restauração do online NÃO vale aqui (conta e pontos próprios, do zero)
// só a conta dele que JÁ existia antes desta correção restaura
// (a que ele usa no link público, criada antes do reset no
// Render/Neon); conta nova com esse nome criada depois não
// ganha selo nenhum
// janela curta da recuperação pelo perfil salvo no aparelho
// (enterProfile): só pro dono recuperar a conta dele no
// Render/Neon, agora até o fim da janela do Ouro IV acima
// (2027-01-04 19:16 -03); vencida a janela, a porta fecha
// sozinha pra sempre e vale só senha/chave válida
const OWNER_RECOVERY_UNTIL_MS = OWNER_OURO_IV_UNTIL_MS;
// reparo pós-pull (v216): só linha exata dele que JÁ existia
// quando o print do reset chegou (2026-12-28 19:35 -03,
// Bronze I/1.000 no Render) — conta com esse nome criada
// depois desta correção não é reparada pelo espelho, só
// entra/restaura com prova de posse dentro da janela, igual
// a qualquer conta. O reparo aplica no deploy: na primeira
// ação durável depois de publicar (ele abrindo o jogo já
// basta), a linha que baixou do Neon volta pro mínimo
// coerente do Ouro IV/verificado e sobe reparada pro Neon
// na mesma ação.
function isOwnerProfileName(name: string): boolean {
  return nameKey(name) === OWNER_PROFILE_NAME_KEY;
}

// marcas de reparo único já aplicadas (owner_repairs,
// espelhada no Neon): piso de pontos da restauração só
// levanta registro sem marca; com marca, derrota de verdade
// vale e ninguém fica segurando a patente dele pra sempre
async function ownerRepairMarks(ctx: Ctx): Promise<Set<string>> {
  // fail-soft (v224): tabela de marcas ausente/ilegível no
  // banco local standalone não pode estourar o Entrar com
  // erro genérico — sem marca legível, a janela de hoje do
  // dono continua valendo até o prazo e a autocura do schema
  // (ensureLocalDurableSchema) recria a tabela pra próxima
  try {
    const db = ctx.db<typeof schema>();
    const rows = await db.select().from(schema.ownerRepairs);
    return new Set(rows.map((r) => r.subject));
  } catch (error) {
    console.warn(
      "Marcas de reparo ilegíveis agora, seguindo sem elas nesta ação.",
      error instanceof Error ? error.message : error,
    );
    return new Set();
  }
}
async function markOwnerRepaired(
  ctx: Ctx,
  subjects: string[],
  now: number,
): Promise<void> {
  if (subjects.length === 0) return;
  // fail-soft igual à leitura (v224): gravar a marca falhar
  // não derruba quem acabou de entrar/restaurar; a próxima
  // ação durável tenta gravar de novo e o prazo da janela
  // fecha a recuperação de qualquer jeito
  try {
    const db = ctx.db<typeof schema>();
    for (const subject of subjects) {
      await db
        .insert(schema.ownerRepairs)
        .values({ subject, repairedAt: now, updatedAt: now })
        .onConflictDoNothing();
    }
  } catch (error) {
    console.warn(
      "Marca de reparo não gravou agora, tento de novo na próxima ação.",
      error instanceof Error ? error.message : error,
    );
  }
}
// ID 10000001 é só do danielserra neste jogo: se outra conta
// pegou ele antes (criada antes da dele neste banco), ela
// ganha o próximo ID livre — as amizades dela acompanham o
// ID novo — e o 10000001 volta pra conta do dono.
async function claimOwnerPlayerId(ctx: Ctx, now: number): Promise<void> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.profiles);
  const holders = rows.filter(
    (a) => a.playerId === OWNER_PLAYER_ID && !isOwnerProfileName(a.name),
  );
  if (holders.length === 0) return;
  let next = Math.max(
    OWNER_PLAYER_ID + 1,
    ...rows.map((a) => (a.playerId ?? 0) + 1),
  );
  const groups = new Map<string, ProfileRow[]>();
  for (const holder of holders) {
    const group = groups.get(nameKey(holder.name)) ?? [];
    group.push(holder);
    groups.set(nameKey(holder.name), group);
  }
  let friendsMoved = false;
  for (const group of groups.values()) {
    const newId = next;
    next += 1;
    for (const holder of group) {
      await db
        .update(schema.profiles)
        .set({ playerId: newId, updatedAt: now })
        .where(eq(schema.profiles.profileId, holder.profileId));
    }
    if (!friendsMoved) {
      friendsMoved = true;
      await db
        .update(schema.profileFriends)
        .set({ requesterPlayerId: newId, updatedAt: now })
        .where(eq(schema.profileFriends.requesterPlayerId, OWNER_PLAYER_ID));
      await db
        .update(schema.profileFriends)
        .set({ addresseePlayerId: newId, updatedAt: now })
        .where(eq(schema.profileFriends.addresseePlayerId, OWNER_PLAYER_ID));
    }
  }
}

// Conta exata do dono neste jogo (ver OFFLINE_OWNER_MARK):
// selo de verificado e ID 10000001 sempre dele; piso de
// Ouro IV 2.135 pontos / 1.200 XP (Nv. 8) / 7 vitórias uma
// vez só, sem rebaixar valor maior já jogado aqui e sem
// apagar derrota já jogada. Só chega aqui com prova de
// posse (senha certa no Entrar ou chave salva validada) ou
// na criação/recuperação com a senha dele — nome parecido
// nunca entra. Outra conta não ganha nada com isto.
async function applyOfflineOwnerAccount(
  ctx: Ctx,
  profile: ProfileRow,
  now: number,
): Promise<ProfileRow> {
  if (!isOwnerProfileName(profile.name)) return profile;
  const db = ctx.db<typeof schema>();
  await claimOwnerPlayerId(ctx, now);
  const sameName = await sameNameProfiles(ctx, profile.name);
  const rows = sameName.length > 0 ? sameName : [profile];
  const floorPending =
    !offlineOwnerFloorApplied &&
    !(await ownerRepairMarks(ctx)).has(OFFLINE_OWNER_MARK);
  const points = Math.max(
    OWNER_RESTORE_POINTS,
    ...rows.map((a) => normalizePoints(a.points)),
  );
  const xp = Math.max(OWNER_RESTORE_XP, ...rows.map((a) => a.xp));
  const wins = Math.max(OWNER_RESTORE_WINS, ...rows.map((a) => a.wins));
  for (const row of rows) {
    const patch: {
      verified?: number;
      playerId?: number;
      points?: number;
      xp?: number;
      wins?: number;
      updatedAt: number;
    } = { updatedAt: now };
    if (row.verified !== 1) patch.verified = 1;
    if (row.playerId !== OWNER_PLAYER_ID) patch.playerId = OWNER_PLAYER_ID;
    if (floorPending) {
      patch.points = points;
      patch.xp = xp;
      patch.wins = wins;
    }
    if (Object.keys(patch).length > 1) {
      await db
        .update(schema.profiles)
        .set(patch)
        .where(eq(schema.profiles.profileId, row.profileId));
    }
  }
  if (floorPending) {
    // registro dele no Top Regional acompanha o piso na
    // mesma ação, sem rebaixar total maior já sincronizado
    const playerRows = await db.select().from(schema.players);
    for (const player of playerRows) {
      if (!isOwnerProfileName(player.name)) continue;
      await db
        .update(schema.players)
        .set({
          points: Math.max(points, normalizePoints(player.points)),
          xp: Math.max(xp, player.xp),
          wins: Math.max(wins, player.wins),
          updatedAt: now,
        })
        .where(eq(schema.players.token, player.token));
    }
    await markOwnerRepaired(ctx, [OFFLINE_OWNER_MARK], now);
  }
  offlineOwnerFloorApplied = true;
  return {
    ...profile,
    verified: 1,
    playerId: OWNER_PLAYER_ID,
    ...(floorPending ? { points, xp, wins } : {}),
  };
}

async function restoreOwnerProfile(
  ctx: Ctx,
  profile: ProfileRow,
  now: number,
  _force = false,
  _claimFloor = false,
): Promise<ProfileRow> {
  // Rush Strike Offline: só a conta exata do dono
  // (danielserra) recebe selo/ID e o piso único de Ouro IV
  // neste jogo, com prova de posse (ver OFFLINE_OWNER_MARK).
  // Qualquer outra conta volta como está.
  return applyOfflineOwnerAccount(ctx, profile, now);
}

async function profileByKeyRaw(
  ctx: Ctx,
  profileKey: string | undefined,
): Promise<ProfileRow | null> {
  if (!profileKey) return null;
  const db = ctx.db<typeof schema>();
  const keyHash = await hashProfileKey(profileKey);
  let savedKeys = await db
    .select()
    .from(schema.savedProfileKeys)
    .where(eq(schema.savedProfileKeys.keyHash, keyHash))
    .limit(1);
  if (!savedKeys[0]) {
    // chave salva antes da troca do prefixo do hash: confere
    // pelo prefixo antigo uma vez e regrava a linha com o
    // novo, pra o perfil continuar abrindo neste celular sem
    // perder pontos, patente nem HUD
    const legacyHash = await hashProfileKeyLegacy(profileKey);
    savedKeys = await db
      .select()
      .from(schema.savedProfileKeys)
      .where(eq(schema.savedProfileKeys.keyHash, legacyHash))
      .limit(1);
    if (savedKeys[0]) {
      try {
        await db
          .update(schema.savedProfileKeys)
          .set({ keyHash, updatedAt: Date.now() })
          .where(eq(schema.savedProfileKeys.keyHash, legacyHash));
        savedKeys = [{ ...savedKeys[0], keyHash }];
      } catch {
        // linha com o hash novo já existe: vale a que achou,
        // sem derrubar a entrada do perfil por causa da troca
      }
    }
  }
  const savedKey = savedKeys[0] ?? null;
  if (!savedKey) return null;
  if (Date.now() - savedKey.createdAt > PROFILE_KEY_TTL_MS) {
    await db
      .delete(schema.savedProfileKeys)
      .where(eq(schema.savedProfileKeys.keyHash, savedKey.keyHash));
    return null;
  }
  const rows = await db
    .select()
    .from(schema.profiles)
    .where(eq(schema.profiles.profileId, savedKey.profileId))
    .limit(1);
  const profile = rows[0] ?? null;
  if (!profile) return null;
  // chave do perfil salva neste aparelho, validada no
  // servidor como sendo desta conta, é prova de posse de
  // verdade (v216): a conta do dono restaura selo/nível/
  // patente aqui também, sem a trava de data que bloqueava a
  // conta resetada no Render (vale fora da Muse, no link
  // público, no aparelho dele; marca de reparo impede o piso
  // de desfazer derrota jogada depois)
  return restoreOwnerProfile(ctx, profile, Date.now(), true);
}

// Linha da chave salva no servidor (profile_saves), se a chave
// apresentada foi emitida por este servidor e ainda não expirou
// — confere o hash novo e o antigo, igual ao profileByKeyRaw,
// sem abrir perfil nenhum. Serve pra recuperação do dono
// (v217): a chave salva no aparelho dele continua registrada
// no servidor/Neon mesmo quando a linha da conta sumiu na
// cópia velha; chave inventada não tem linha e não prova nada.
async function savedKeyRowFor(
  ctx: Ctx,
  profileKey: string | undefined,
): Promise<{ profileId: string } | null> {
  if (!profileKey) return null;
  const db = ctx.db<typeof schema>();
  for (const keyHash of [
    await hashProfileKey(profileKey),
    await hashProfileKeyLegacy(profileKey),
  ]) {
    const rows = await db
      .select()
      .from(schema.savedProfileKeys)
      .where(eq(schema.savedProfileKeys.keyHash, keyHash))
      .limit(1);
    const row = rows[0];
    if (row) {
      if (Date.now() - row.createdAt > PROFILE_KEY_TTL_MS) return null;
      return { profileId: row.profileId };
    }
  }
  return null;
}

// A chave do perfil salva neste aparelho é a prova de posse do
// perfil — inclusive o verificado do dono, dentro ou fora do
// app dele. Sem a chave (ou sem a senha certa no Entrar), nome
// nenhum abre perfil de ninguém.
async function profileByKey(
  ctx: Ctx,
  profileKey: string | undefined,
): Promise<ProfileRow | null> {
  return profileByKeyRaw(ctx, profileKey);
}

// ---------- ID do jogador + amigos ----------
// Cada conta tem um ID numérico público, único e permanente
// (a partir de 10000001, na ordem em que as contas foram
// criadas): é ele que aparece no Meu Perfil e na tela Amigos,
// e é ele que o amigo digita pra buscar e adicionar. Conta
// que já existia ganha o ID na primeira ação durável depois
// do deploy (ensurePlayerIds, entre a baixa do Neon e a
// ação, igual ao reparo do dono) sem mudar pontos, patente,
// XP, senha nem selo. Perfis repetidos do mesmo nome são a
// mesma conta e compartilham o mesmo ID. O ID espelha no
// Neon junto com o perfil e a fusão nunca apaga nem troca um
// ID já atribuído (server/src/neon.ts). ID não é senha nem
// chave de perfil: mostrar/buscar por ele não abre conta de
// ninguém — toda ação de amigo exige a chave do perfil de
// quem pede, e a resposta só leva nome, patente, nível (sem XP),
// selo e foto pública.
const PLAYER_ID_START = 10_000_001;

async function ensurePlayerIds(ctx: Ctx): Promise<void> {
  try {
    const db = ctx.db<typeof schema>();
    const rows = await db.select().from(schema.profiles);
    if (rows.length === 0) return;
    // uma conta = um nome (maiúscula/minúscula não separa)
    const groups = new Map<string, ProfileRow[]>();
    for (const row of rows) {
      const key = nameKey(row.name);
      const group = groups.get(key) ?? [];
      group.push(row);
      groups.set(key, group);
    }
    const ordered = [...groups.values()].sort(
      (a, b) =>
        Math.min(...a.map((r) => r.createdAt)) -
        Math.min(...b.map((r) => r.createdAt)),
    );
    // ID que cada conta já tem (o menor, se linhas repetidas
    // divergirem) e quem é dono de cada ID: se dois servidores
    // atribuíram o mesmo ID pra contas diferentes antes de
    // sincronizar, a conta mais antiga fica com ele e a outra
    // ganha um novo — unicidade vale mais que o número que
    // ela mostrou por instantes sem sincronizar
    const claimed = new Map<number, ProfileRow[]>();
    for (const group of ordered) {
      const ids = group
        .map((r) => r.playerId)
        .filter((v): v is number => v !== null && v >= PLAYER_ID_START);
      if (ids.length > 0 && !claimed.has(Math.min(...ids))) {
        claimed.set(Math.min(...ids), group);
      }
    }
    // conta do dono sem ID (linha restaurada/recriada) tem o
    // primeiro ID reservado se ele estiver livre: ela é a
    // primeira conta do jogo, mesmo que a linha restaurada
    // tenha data de criação nova e outra conta sem ID seja
    // processada antes dela
    const ownerGroup = ordered.find((group) =>
      group.some((r) => isOwnerProfileName(r.name)),
    );
    if (
      ownerGroup &&
      !ownerGroup.some(
        (r) => r.playerId !== null && r.playerId >= PLAYER_ID_START,
      ) &&
      !claimed.has(PLAYER_ID_START)
    ) {
      claimed.set(PLAYER_ID_START, ownerGroup);
    } else if (!ownerGroup && !claimed.has(PLAYER_ID_START)) {
      // ID 10000001 reservado pra conta do dono (danielserra)
      // neste jogo, mesmo antes de ela existir aqui: outra
      // conta nunca recebe ele
      claimed.set(PLAYER_ID_START, []);
    }
    let next =
      Math.max(
        PLAYER_ID_START - 1,
        ...rows.map((r) => r.playerId ?? 0),
      ) + 1;
    const now = Date.now();
    for (const group of ordered) {
      const ids = group
        .map((r) => r.playerId)
        .filter((v): v is number => v !== null && v >= PLAYER_ID_START);
      let playerId = ids.length > 0 ? Math.min(...ids) : null;
      if (
        playerId === null &&
        claimed.get(PLAYER_ID_START) === group &&
        group.some((r) => isOwnerProfileName(r.name))
      ) {
        playerId = PLAYER_ID_START;
      } else if (playerId === null || claimed.get(playerId) !== group) {
        // não entrega o ID reservado do dono pra outra conta
        if (next === PLAYER_ID_START && claimed.has(PLAYER_ID_START)) {
          next += 1;
        }
        playerId = next;
        next += 1;
        claimed.set(playerId, group);
      }
      for (const row of group) {
        if (row.playerId !== playerId) {
          await db
            .update(schema.profiles)
            .set({ playerId, updatedAt: now })
            .where(eq(schema.profiles.profileId, row.profileId));
          row.playerId = playerId;
        }
      }
    }
  } catch (error) {
    // ID não pode derrubar entrar/jogar: tenta de novo na
    // próxima ação durável
    console.warn(
      "ID do jogador: não consegui atribuir agora, tento de novo na próxima ação.",
      error instanceof Error ? error.message : error,
    );
  }
}

// cartão público de um jogador pelo ID: só o que qualquer um
// já vê no Top Regional (nome, patente, pontos, nível — sem
// XP, que é só do dono da conta, v221 — selo, foto pública,
// vitórias/derrotas e país pro perfil aberto tocando nele em
// Amigos/busca, v220) — nunca senha, chave ou profile_id
const friendCardSchema = z.object({
  playerId: z.number(),
  name: z.string(),
  points: z.number(),
  rank: z.string(),
  level: z.number(),
  verified: z.boolean(),
  avatarUrl: z.string().nullable(),
  wins: z.number(),
  losses: z.number(),
  country: z.string(),
});
type FriendCard = z.infer<typeof friendCardSchema>;

const friendRelationSchema = z.enum([
  "none",
  "self",
  "friend",
  "pending_out",
  "pending_in",
]);
type FriendRelation = z.infer<typeof friendRelationSchema>;

const friendsSchema = z.object({
  ok: z.boolean(),
  error: z.string().nullable(),
  myPlayerId: z.number().nullable(),
  friends: z.array(friendCardSchema),
  incoming: z.array(friendCardSchema),
  outgoing: z.array(friendCardSchema),
});
type Friends = z.infer<typeof friendsSchema>;

const friendActionSchema = z.object({
  ok: z.boolean(),
  error: z.string().nullable(),
  relation: friendRelationSchema,
  player: friendCardSchema.nullable(),
});
type FriendAction = z.infer<typeof friendActionSchema>;

async function friendCardOf(
  ctx: Ctx,
  playerId: number,
  allProfiles: ProfileRow[],
): Promise<FriendCard | null> {
  const rows = allProfiles.filter((a) => a.playerId === playerId);
  const first = rows[0];
  if (!first) return null;
  const points = Math.max(...rows.map((a) => normalizePoints(a.points)));
  return {
    playerId,
    name: first.name,
    points,
    rank: rankName(points),
    level: levelOfXp(Math.max(0, ...rows.map((a) => a.xp))),
    verified: rows.some((a) => a.verified === 1),
    avatarUrl: await avatarUrlOf(
      ctx,
      rows.find((a) => a.avatarBlobKey)?.avatarBlobKey,
    ),
    wins: Math.max(0, ...rows.map((a) => a.wins)),
    losses: Math.max(0, ...rows.map((a) => a.losses)),
    country: first.country,
  };
}

function friendRelationOf(
  rows: (typeof schema.profileFriends.$inferSelect)[],
  myPlayerId: number,
  otherPlayerId: number,
): FriendRelation {
  if (myPlayerId === otherPlayerId) return "self";
  const row = rows.find(
    (r) =>
      (r.requesterPlayerId === myPlayerId &&
        r.addresseePlayerId === otherPlayerId) ||
      (r.requesterPlayerId === otherPlayerId &&
        r.addresseePlayerId === myPlayerId),
  );
  if (!row) return "none";
  if (row.status === "accepted") return "friend";
  return row.requesterPlayerId === myPlayerId
    ? "pending_out"
    : "pending_in";
}

// quem tá pedindo, provado pela chave do perfil, com o ID dele
async function friendActor(
  ctx: Ctx,
  profileKey: string | undefined,
): Promise<{ profile: ProfileRow; myPlayerId: number } | null> {
  const profile = await profileByKey(ctx, profileKey);
  if (!profile) return null;
  await ensurePlayerIds(ctx);
  const sameName = await sameNameProfiles(ctx, profile.name);
  const myPlayerId =
    profile.playerId ??
    sameName.find((a) => a.playerId !== null)?.playerId ??
    null;
  if (myPlayerId === null) return null;
  return { profile, myPlayerId };
}

async function buildFriends(
  ctx: Ctx,
  myPlayerId: number,
): Promise<Friends> {
  const db = ctx.db<typeof schema>();
  const allProfiles = await db.select().from(schema.profiles);
  const rows = await db.select().from(schema.profileFriends);
  const mine = rows.filter(
    (r) =>
      r.requesterPlayerId === myPlayerId ||
      r.addresseePlayerId === myPlayerId,
  );
  const cards = async (ids: number[]): Promise<FriendCard[]> => {
    const out: FriendCard[] = [];
    for (const id of [...new Set(ids)]) {
      const card = await friendCardOf(ctx, id, allProfiles);
      if (card) out.push(card);
    }
    return out.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  };
  return {
    ok: true,
    error: null,
    myPlayerId,
    friends: await cards(
      mine
        .filter((r) => r.status === "accepted")
        .map((r) =>
          r.requesterPlayerId === myPlayerId
            ? r.addresseePlayerId
            : r.requesterPlayerId,
        ),
    ),
    incoming: await cards(
      mine
        .filter(
          (r) =>
            r.status === "pending" && r.addresseePlayerId === myPlayerId,
        )
        .map((r) => r.requesterPlayerId),
    ),
    outgoing: await cards(
      mine
        .filter(
          (r) =>
            r.status === "pending" && r.requesterPlayerId === myPlayerId,
        )
        .map((r) => r.addresseePlayerId),
    ),
  };
}

// Ajustes do jogador em colunas próprias do perfil (set_*):
// arma, arena, FPS, gráficos (Baixo/Alto), música, personagem, skin,
// layout e transparência dos botões. Lidos e gravados só
// com a chave do perfil, nas ações
// getProfileSettings/saveProfileSettings no fim do arquivo.
const weaponSettingSchema = z.enum([
  "fuzil",
  "escopeta",
  "p40",
  "mp5",
  "p90",
  "thompson",
]);
const characterSettingSchema = z.enum([
  "soldado",
  "soldado-verde",
  "gato-preto",
  "gata-branca",
  "panda",
  "raposa",
  "robo",
  "ninja",
  "dourado",
]);
const controlSpotSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  scale: z.number().min(0.6).max(1.8),
});
const controlsLayoutSchema = z.object({
  joy: controlSpotSchema,
  fire: controlSpotSchema,
  shield: controlSpotSchema,
  kit: controlSpotSchema,
  grenade: controlSpotSchema,
});
const profileSettingsSchema = z.object({
  weapon: weaponSettingSchema,
  redWeapon: weaponSettingSchema,
  fps: z.union([z.literal(60), z.literal(90), z.literal(120)]),
  graphics: z.enum(["baixo", "alto"]),
  showFps: z.boolean(),
  musicOn: z.boolean(),
  arena: arenaSchema,
  character: characterSettingSchema,
  redCharacter: characterSettingSchema,
  skin: z.enum(["padrao", "neon", "fogo", "gelo", "sombria", "dourada"]),
  difficulty: z.enum(["facil", "normal", "dificil"]),
  controlsLayout: controlsLayoutSchema.nullable(),
  controlsOpacity: z.number().min(0.25).max(1),
});
type ProfileSettings = z.infer<typeof profileSettingsSchema>;

// ajustes salvos no perfil; null = perfil nunca salvou ajuste
// (vale o padrão do jogo). Coluna vazia cai no padrão. O layout
// dos botões vem das linhas de profile_control_spots (uma por
// botão); botão faltando/fora do limite é completado com o
// padrão dele, sem descartar o resto do layout.
async function profileSettingsOf(
  ctx: Ctx,
  profile: ProfileRow,
): Promise<ProfileSettings | null> {
  const db = ctx.db<typeof schema>();
  const spots = await db
    .select()
    .from(schema.profileControlSpots)
    .where(
      eq(schema.profileControlSpots.profileId, profile.profileId),
    );
  const saved =
    profile.setWeapon !== null ||
    profile.setRedWeapon !== null ||
    profile.setFps !== null ||
    profile.setQuality !== null ||
    profile.setShowFps !== null ||
    profile.setMusicOn !== null ||
    profile.setArena !== null ||
    profile.setCharacter !== null ||
    profile.setRedCharacter !== null ||
    profile.setSkin !== null ||
    profile.setDifficulty !== null ||
    spots.length > 0 ||
    profile.setControlsOpacity !== null;
  if (!saved) return null;
  // layout salvo antigo pode não ter algum botão (botão novo
  // no jogo) ou ter valor fora do limite: completa só esse
  // botão com a posição padrão e prende os valores nos
  // limites, em vez de descartar o HUD inteiro e voltar pro
  // padrão. Sem nenhuma linha, aí sim é "nunca editou" (null).
  const DEFAULT_SPOTS: Record<string, { x: number; y: number; scale: number }> =
    {
      joy: { x: 0.2, y: 0.89, scale: 1 },
      fire: { x: 0.8, y: 0.89, scale: 1 },
      shield: { x: 0.8, y: 0.79, scale: 1 },
      kit: { x: 0.5, y: 0.96, scale: 1 },
      grenade: { x: 0.57, y: 0.83, scale: 1 },
    };
  const clampNum = (v: number, lo: number, hi: number, fallback: number) =>
    Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
  const spotOf = (control: string) => {
    const fallback = DEFAULT_SPOTS[control] ?? { x: 0.5, y: 0.5, scale: 1 };
    const row = spots.find((sp) => sp.control === control);
    if (!row) return fallback;
    return {
      x: clampNum(row.x, 0, 1, fallback.x),
      y: clampNum(row.y, 0, 1, fallback.y),
      scale: clampNum(row.scale, 0.6, 1.8, 1),
    };
  };
  const controlsLayout: ProfileSettings["controlsLayout"] =
    spots.length === 0
      ? null
      : {
          joy: spotOf("joy"),
          fire: spotOf("fire"),
          shield: spotOf("shield"),
          kit: spotOf("kit"),
          grenade: spotOf("grenade"),
        };
  return {
    weapon: profile.setWeapon ?? "fuzil",
    redWeapon: profile.setRedWeapon ?? "fuzil",
    fps:
      profile.setFps === 60 || profile.setFps === 90 ? profile.setFps : 120,
    // gráficos: valor novo (baixo/alto) vale como tá; valor
    // antigo da qualidade mapeia — "leve" vira Baixo, HD/Full
    // HD e coluna vazia viram Alto (padrão)
    graphics:
      profile.setQuality === "baixo" || profile.setQuality === "leve"
        ? "baixo"
        : "alto",
    showFps: profile.setShowFps !== 0,
    musicOn: profile.setMusicOn !== 0,
    arena: profile.setArena ?? "classica",
    character: profile.setCharacter ?? "soldado",
    redCharacter: profile.setRedCharacter ?? "soldado",
    skin: profile.setSkin ?? "padrao",
    difficulty: profile.setDifficulty ?? "normal",
    controlsLayout,
    // coluna vazia = nunca escolheu opacidade: vale o padrão
    // um pouco transparente (70%); valor salvo volta como tá
    controlsOpacity:
      profile.setControlsOpacity !== null &&
      Number.isFinite(profile.setControlsOpacity)
        ? Math.min(1, Math.max(0.25, profile.setControlsOpacity))
        : 0.7,
  };
}

// prova do perfil vinda do aparelho: a chave do perfil desta abertura
async function profileByProof(
  ctx: Ctx,
  proof: { profileKey?: string },
): Promise<ProfileRow | null> {
  return profileByKey(ctx, proof.profileKey);
}

// entrou no perfil com o nome de jogador: entrega o token de
// chave do perfil deste aparelho
async function issueSave(
  ctx: Ctx,
  profile: ProfileRow,
): Promise<string> {
  const db = ctx.db<typeof schema>();
  const now = Date.now();
  const profileKey = toHex(crypto.getRandomValues(new Uint8Array(32)));
  await db.insert(schema.savedProfileKeys).values({
    keyHash: await hashProfileKey(profileKey),
    profileId: profile.profileId,
    createdAt: now,
    updatedAt: now,
  });
  return profileKey;
}

// Identidade provada pra sala/busca online: com o perfil
// aberto (chave do perfil desta abertura), o nome oficial é o do perfil
// e o selo de verificado é o dele (só o perfil do dono tem
// selo). Sem prova
// — ou com prova que não confere — vale o nome digitado e
// NENHUM selo, mesmo se o nome for igual ou parecido com o do
// dono: ninguém falsifica o verificador só escolhendo o nome.
async function provenIdentity(
  ctx: Ctx,
  submittedName: string,
  proof: { profileKey?: string },
): Promise<{
  name: string | null;
  verified: boolean;
  proven: boolean;
  avatarBlobKey: string | null;
}> {
  const profile = await profileByProof(ctx, proof);
  if (profile) {
    return {
      name: profile.name,
      verified: profile.verified === 1,
      proven: true,
      avatarBlobKey: profile.avatarBlobKey,
    };
  }
  const name = cleanName(submittedName);
  if (name) {
    // Sem o perfil aberto, nome que já é de umo perfil — exato,
    // cortado ou estendido por 1-3 letras — não entra na partida:
    // ninguém se passa pelo dono (nem por outro jogador registrado)
    // só digitando o nome dele. Quem é dono do nome entra no
    // perfil dele e aparece com o nome (e o selo, se tiver).
    const db = ctx.db<typeof schema>();
    const profileRows = await db.select().from(schema.profiles);
    const reserved = profileRows.some(
      (a) =>
        nameKey(a.name) === nameKey(name) ||
        isTruncatedVariant(name, a.name) ||
        isTruncatedVariant(a.name, name),
    );
    if (reserved)
      return { name: null, verified: false, proven: false, avatarBlobKey: null };
  }
  return {
    name: name || null,
    verified: false,
    proven: false,
    avatarBlobKey: null,
  };
}

// token de chave do perfil aberto neste aparelho (opcional:
// sem perfil, joga só com o nome digitado e sem selo)
const profileKeySchema = z.string().trim().max(128).optional();

async function getRoom(ctx: Ctx, code: string) {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.rooms).where(eq(schema.rooms.code, code)).limit(1);
  return rows[0] ?? null;
}

async function getPlayer(ctx: Ctx, code: string, slot: number) {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.roomPlayers)
    .where(and(eq(schema.roomPlayers.code, code), eq(schema.roomPlayers.slot, slot)))
    .limit(1);
  return rows[0] ?? null;
}

// ---------- partida ranqueada registrada no servidor ----------
// A ranqueada (busca online, contra jogador real ou contra o Bot
// que caiu da busca) é registrada no servidor quando começa.
// Fechar o jogo de qualquer jeito no meio — X do app, voltar,
// recarregar, fechar a aba — manda o abandono pro servidor na
// hora do fechamento (pagehide), e o servidor desconta a derrota
// da patente uma vez só, no perfil e no ranking, mesmo que o
// jogador nunca volte pro menu nem reabra o jogo. Se o fechamento
// não deixar o aviso sair (app morto pelo sistema), a marca de
// segundo plano + a varredura abaixo descontam do mesmo jeito, e
// reabrir o jogo com a partida pendente também. Terminar a
// partida ou o rival sair primeiro fecha o registro sem desconto
// de abandono. O primeiro desfecho que chega ganha: aviso
// repetido nunca desconta duas vezes.
// segundo plano por poucos segundos (notificação, foto da tela,
// responder mensagem e voltar) NÃO é abandono: só vira derrota
// quem fica fora de verdade, sem voltar pra partida
const RANKED_HIDDEN_GRACE_MS = 60_000;
// sem sinal de vida há mais que isso no meio da ranqueada =
// abandonou (o jogo manda sinal a cada 10s enquanto joga)
const RANKED_STALE_MS = 90_000;
const rankedMatchIdSchema = z.string().trim().min(8).max(64);
const rankedStatusSchema = z.enum([
  "active",
  "won",
  "lost",
  "forfeited",
  "cancelled",
]);
const rankedResultSchema = z.object({
  ok: z.boolean(),
  status: rankedStatusSchema,
  // quanto essa partida mudou nos pontos (negativo = perdeu)
  delta: z.number(),
  // total de pontos do jogador depois do desfecho
  points: z.number(),
  // a partida já tinha desfecho: nada foi descontado de novo
  alreadyResolved: z.boolean(),
  // XP do nível do perfil depois do desfecho e quanto essa
  // partida rendeu (vitória +60, derrota +25, abandono 0)
  xp: z.number().optional(),
  xpGain: z.number().optional(),
  // histórico do online depois do desfecho (pro perfil):
  // vitórias e derrotas totais; partidas = wins + losses
  wins: z.number().optional(),
  losses: z.number().optional(),
});
type RankedResult = z.infer<typeof rankedResultSchema>;
type RankedMatchRow = typeof schema.rankedMatches.$inferSelect;

async function getRankedMatch(
  ctx: Ctx,
  id: string,
): Promise<RankedMatchRow | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.rankedMatches)
    .where(eq(schema.rankedMatches.id, id))
    .limit(1);
  return rows[0] ?? null;
}

// total que o servidor já conhece deste jogador: perfil provada
// manda (maior total entre os perfis do mesmo nome), senão o
// registro do ranking deste aparelho
async function serverKnownPoints(
  ctx: Ctx,
  token: string,
  profile: ProfileRow | null,
): Promise<number> {
  if (profile) {
    const sameName = await sameNameProfiles(ctx, profile.name);
    return Math.max(
      normalizePoints(profile.points),
      ...sameName.map((a) => normalizePoints(a.points)),
    );
  }
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.players)
    .where(eq(schema.players.token, token))
    .limit(1);
  return normalizePoints(rows[0]?.points ?? START_POINTS);
}

// grava o total novo em todo lugar que o servidor guarda os
// pontos do jogador: perfis do mesmo nome e registros do
// ranking dele (este aparelho e os do mesmo nome). Total
// absoluto, não decremento: gravar de novo o mesmo desfecho
// nunca desconta duas vezes.
// XP que o servidor já conhece deste jogador (perfil provada
// manda, senão o registro do ranking deste aparelho): o nível
// do perfil só sobe, então vale sempre o maior total conhecido
async function serverKnownXp(
  ctx: Ctx,
  token: string,
  profile: ProfileRow | null,
): Promise<number> {
  const db = ctx.db<typeof schema>();
  const playerRows = await db.select().from(schema.players);
  const mine = playerRows.filter(
    (p) =>
      (p.token === token &&
        (profile === null || isSamePlayerName(p.name, profile.name))) ||
      (profile !== null && nameKey(p.name) === nameKey(profile.name)),
  );
  const profileXp = profile
    ? Math.max(
        profile.xp,
        ...(await sameNameProfiles(ctx, profile.name)).map((a) => a.xp),
      )
    : 0;
  return Math.max(0, profileXp, ...mine.map((p) => p.xp));
}

// histórico do online que o servidor já conhece (perfil provada
// e registros do nome dela / deste aparelho): vitórias e
// derrotas só sobem, então vale o maior total conhecido de cada
async function serverKnownRecord(
  ctx: Ctx,
  token: string,
  profile: ProfileRow | null,
): Promise<{ wins: number; losses: number }> {
  const db = ctx.db<typeof schema>();
  const playerRows = await db.select().from(schema.players);
  const mine = playerRows.filter(
    (p) =>
      (p.token === token &&
        (profile === null || isSamePlayerName(p.name, profile.name))) ||
      (profile !== null && nameKey(p.name) === nameKey(profile.name)),
  );
  const sameName = profile ? await sameNameProfiles(ctx, profile.name) : [];
  return {
    wins: Math.max(
      0,
      ...mine.map((p) => p.wins),
      ...sameName.map((a) => a.wins),
    ),
    losses: Math.max(
      0,
      ...mine.map((p) => p.losses),
      ...sameName.map((a) => a.losses),
    ),
  };
}

async function writeServerPoints(
  ctx: Ctx,
  who: { token: string; profile: ProfileRow | null; name: string | null },
  total: number,
  now: number,
  xpTotal?: number,
  record?: { wins: number; losses: number },
): Promise<void> {
  const db = ctx.db<typeof schema>();
  if (who.profile) {
    const sameName = await sameNameProfiles(ctx, who.profile.name);
    const targets = sameName.length > 0 ? sameName : [who.profile];
    for (const other of targets) {
      await db
        .update(schema.profiles)
        .set({
          points: total,
          ...(xpTotal !== undefined ? { xp: Math.max(other.xp, xpTotal) } : {}),
          ...(record
            ? {
                wins: Math.max(other.wins, record.wins),
                losses: Math.max(other.losses, record.losses),
              }
            : {}),
          updatedAt: now,
        })
        .where(eq(schema.profiles.profileId, other.profileId));
    }
  }
  const name = who.profile?.name ?? who.name;
  const playerRows = await db.select().from(schema.players);
  // só mexe no registro deste aparelho — e, com o perfil provada,
  // nos registros do nome dela (são do mesmo jogador). Nome
  // digitado sem prova nunca altera o registro de outro jogador:
  // ninguém desconta ponto de vítima usando o nome dela.
  const mine = playerRows.filter(
    (p) =>
      (p.token === who.token &&
        isSamePlayerName(p.name, who.profile?.name ?? who.name ?? p.name)) ||
      (who.profile !== null && nameKey(p.name) === nameKey(who.profile.name)),
  );
  for (const p of mine) {
    await db
      .update(schema.players)
      .set({
        points: total,
        ...(xpTotal !== undefined ? { xp: Math.max(p.xp, xpTotal) } : {}),
        ...(record
          ? {
              wins: Math.max(p.wins, record.wins),
              losses: Math.max(p.losses, record.losses),
            }
          : {}),
        updatedAt: now,
      })
      .where(eq(schema.players.token, p.token));
  }
  if (mine.length === 0 && name && name.length >= 2) {
    await db
      .insert(schema.players)
      .values({
        token: who.token,
        name,
        points: total,
        xp: xpTotal ?? 0,
        wins: record?.wins ?? 0,
        losses: record?.losses ?? 0,
        country: who.profile?.country ?? "BR",
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();
  }
}

// perfil dona de um registro de partida (pelo hash guardado no
// registro, sem precisar da chave do perfil de novo: o id da partida +
// token do aparelho já provam que é o jogador dela)
async function profileOfRankedMatch(
  ctx: Ctx,
  row: RankedMatchRow,
): Promise<ProfileRow | null> {
  if (!row.profileId) return null;
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.profiles)
    .where(eq(schema.profiles.profileId, row.profileId))
    .limit(1);
  return rows[0] ?? null;
}

// fecha um registro ativo com um desfecho e aplica o ganho/perda
// no servidor: vitória soma o ganho da patente, derrota e
// abandono tiram a perda da patente (piso de 1.000), cancelada
// (rival saiu primeiro) não mexe. Reivindica o desfecho primeiro
// (só quem sai de active aplica), então aviso repetido ou
// corrida entre fechar e terminar nunco perfil duas vezes.
async function settleRankedMatch(
  ctx: Ctx,
  row: RankedMatchRow,
  outcome: "won" | "lost" | "forfeited" | "cancelled",
  now: number,
): Promise<RankedResult> {
  const db = ctx.db<typeof schema>();
  const claimed = await db
    .update(schema.rankedMatches)
    .set({ status: outcome, hiddenAt: null, resolvedAt: now, updatedAt: now })
    .where(
      and(
        eq(schema.rankedMatches.id, row.id),
        eq(schema.rankedMatches.status, "active"),
      ),
    )
    .returning({ id: schema.rankedMatches.id });
  if (claimed.length === 0) {
    const current = await getRankedMatch(ctx, row.id);
    return {
      ok: true,
      status: current?.status ?? outcome,
      delta: current?.delta ?? 0,
      points: normalizePoints(current?.pointsAfter ?? row.pointsBefore),
      alreadyResolved: true,
    };
  }
  const profile = await profileOfRankedMatch(ctx, row);
  const prev = await serverKnownPoints(ctx, row.token, profile);
  const step = rankStep(prev);
  const delta =
    outcome === "won"
      ? step.win
      : outcome === "cancelled"
        ? 0
        : Math.max(START_POINTS, prev - step.loss) - prev;
  const total = Math.max(START_POINTS, prev + delta);
  // nível do perfil: vitória rende 60 de XP, derrota jogada até
  // o fim rende 25; abandonar ou o rival sair não rende nada.
  // XP só sobe — perder ponto nunca derruba o nível.
  const xpGain = outcome === "won" ? 60 : outcome === "lost" ? 25 : 0;
  const xpTotal = (await serverKnownXp(ctx, row.token, profile)) + xpGain;
  // histórico do online pro perfil: vitória soma 1 vitória;
  // derrota e abandono somam 1 derrota; rival que saiu primeiro
  // (cancelled) não conta pra quem ficou. Só quem reivindicou o
  // desfecho (saiu de active) chega aqui, então aviso repetido
  // nunco perfil a mesma partida duas vezes.
  const knownRecord = await serverKnownRecord(ctx, row.token, profile);
  const record = {
    wins: knownRecord.wins + (outcome === "won" ? 1 : 0),
    losses:
      knownRecord.losses +
      (outcome === "lost" || outcome === "forfeited" ? 1 : 0),
  };
  if (delta !== 0 || xpGain > 0 || outcome !== "cancelled") {
    await writeServerPoints(
      ctx,
      { token: row.token, profile, name: row.name },
      total,
      now,
      xpTotal,
      record,
    );
  }
  await db
    .update(schema.rankedMatches)
    .set({ delta, pointsAfter: total, updatedAt: now })
    .where(eq(schema.rankedMatches.id, row.id));
  // abandonou partida online: avisa o rival e libera a vaga,
  // igual a sair pelo botão Sair
  if (outcome === "forfeited" && row.kind === "online" && row.roomCode && row.slot !== null) {
    const me = await getPlayer(ctx, row.roomCode, row.slot);
    if (me && me.token === row.token) {
      await insertRoomEvent(
        ctx,
        row.roomCode,
        row.slot,
        { type: "leave", data: null },
        now,
      );
      await db
        .update(schema.roomPlayers)
        .set({
          token: `left-${now}`,
          name: null,
          verified: 0,
          ...NO_SNAPSHOT,
          rematch: 0,
          updatedAt: now - STALE_MS - 1000,
        })
        .where(
          and(
            eq(schema.roomPlayers.code, row.roomCode),
            eq(schema.roomPlayers.slot, row.slot),
          ),
        );
      if (row.slot === 0) {
        await db
          .update(schema.rooms)
          .set({ phase: "waiting", phaseAt: now, updatedAt: now })
          .where(eq(schema.rooms.code, row.roomCode));
      }
    }
  }
  ctx.invalidateQueries();
  return {
    ok: true,
    status: outcome,
    delta,
    points: total,
    alreadyResolved: false,
    xp: xpTotal,
    xpGain,
    wins: record.wins,
    losses: record.losses,
  };
}

// Resultado de verdade de uma ranqueada online, lido da sala:
// partida só conta vitória/derrota quando ela TERMINOU (placar
// chegou no alvo / fase de fim com vencedor). Busca, entrada,
// contagem, reconexão e fechamento fora de partida não contam
// nada. "undecided" = ainda jogando; "gone" = a partida nem
// começou de verdade ou o rival saiu primeiro (cancelar, sem
// derrota pra quem ficou).
type RankedRoomVerdict = "won" | "lost" | "undecided" | "gone";
async function rankedRoomVerdict(
  ctx: Ctx,
  row: RankedMatchRow,
  now: number,
): Promise<RankedRoomVerdict> {
  if (row.kind !== "online" || !row.roomCode || row.slot === null) {
    return "undecided";
  }
  const room = await getRoom(ctx, row.roomCode);
  if (!room) return "gone";
  const myScore = row.slot === 0 ? room.score0 : room.score1;
  const oppScore = row.slot === 0 ? room.score1 : room.score0;
  if (myScore >= WIN_SCORE || oppScore >= WIN_SCORE) {
    return myScore >= WIN_SCORE ? "won" : "lost";
  }
  if (room.phase === "matchEnd" && room.winner !== null) {
    return room.winner === row.slot ? "won" : "lost";
  }
  // sala voltou a esperar com vencedor gravado: alguém saiu
  // depois do fim — vale o vencedor que ficou gravado
  if (room.phase === "waiting" && room.winner !== null) {
    return room.winner === row.slot ? "won" : "lost";
  }
  if (room.phase === "waiting" || room.phase === "countdown") {
    // ainda não começou a jogar de verdade: fechar/sair aqui é
    // entrada/busca, não abandono de partida
    return "gone";
  }
  const opp = await getPlayer(ctx, row.roomCode, 1 - row.slot);
  const oppPresent =
    opp !== null &&
    !opp.token.startsWith("left-") &&
    now - opp.updatedAt < STALE_MS;
  if (!oppPresent) return "gone";
  return "undecided";
}

// fecha uma ranqueada ativa pelo veredito da sala quando ele já
// existe; devolve true se fechou (vitória/derrota de verdade ou
// cancelada sem contar), false se a partida segue valendo
async function settleByRoomVerdict(
  ctx: Ctx,
  row: RankedMatchRow,
  now: number,
): Promise<boolean> {
  const verdict = await rankedRoomVerdict(ctx, row, now);
  if (verdict === "undecided") return false;
  await settleRankedMatch(
    ctx,
    row,
    verdict === "gone" ? "cancelled" : verdict,
    now,
  );
  return true;
}

// varredura de abandono: partida ranqueada ativa de quem sumiu —
// foi pra segundo plano e não voltou na tolerância, ou parou de
// mandar sinal de vida — é abandono e perde a derrota, mesmo que
// o jogador nunca reabra o jogo. Roda nas ações que o menu e a
// busca já chamam, então o desconto aparece pra todo mundo.
// Contra o Bot NÃO varre: a partida roda 100% no aparelho, sem
// sinal de vida nem rede durante o jogo (ping 0ms) — silêncio
// ali é o normal, não abandono. Fechar o jogo no meio continua
// descontando pelo aviso de fechamento, pela pendência ao
// reabrir e ao começar outra ranqueada com ela aberta.
async function sweepStaleRankedMatches(ctx: Ctx, now: number): Promise<void> {
  const db = ctx.db<typeof schema>();
  const active = await db
    .select()
    .from(schema.rankedMatches)
    .where(eq(schema.rankedMatches.status, "active"));
  for (const row of active) {
    if (row.kind === "bot") continue;
    const hiddenTooLong =
      row.hiddenAt !== null && now - row.hiddenAt >= RANKED_HIDDEN_GRACE_MS;
    const silentTooLong = now - row.updatedAt >= RANKED_STALE_MS;
    if (!hiddenTooLong && !silentTooLong) continue;
    // partida já terminada na sala conta o resultado de verdade,
    // nunca abandono; partida que nem começou ou rival que saiu
    // primeiro cancela sem derrota pra quem ficou
    if (await settleByRoomVerdict(ctx, row, now)) continue;
    // ainda sincronizando na sala = ainda jogando (o sinal de
    // vida pode ter falhado com a rede lenta, mas a posição dele
    // continua chegando): não é abandono, limpa a marca
    if (row.roomCode && row.slot !== null) {
      const me = await getPlayer(ctx, row.roomCode, row.slot);
      if (
        me &&
        me.token === row.token &&
        now - me.updatedAt < STALE_MS
      ) {
        await db
          .update(schema.rankedMatches)
          .set({ hiddenAt: null, updatedAt: now })
          .where(eq(schema.rankedMatches.id, row.id));
        continue;
      }
    }
    await settleRankedMatch(ctx, row, "forfeited", now);
  }
  // registro antigo já resolvido não precisa ficar pra sempre
  await db
    .delete(schema.rankedMatches)
    .where(
      and(
        ne(schema.rankedMatches.status, "active"),
        lt(schema.rankedMatches.resolvedAt, now - 30 * 24 * 60 * 60 * 1000),
      ),
    );
}

// Varredura na entrada do perfil: ela só adianta o desconto
// de abandono pra pontuação já vir certa — se ela falhar, a
// entrada continua (a próxima ação do menu varre de novo),
// nunca vira "o servidor deu erro" na tela de Entrar.
async function sweepBeforeProfileEntry(ctx: Ctx, now: number): Promise<void> {
  try {
    await sweepStaleRankedMatches(ctx, now);
  } catch {
    // segue pra entrada; o desconto vale na próxima varredura
  }
}

interface RankedMatchArgs {
  matchId: string;
  token: string;
  name: string;
  kind: "online" | "bot";
  code?: string;
  slot?: number;
  profileKey?: string;
  profileCode?: string;
}

// acha o registro da partida ou cria ele na hora: o aviso de
// abandono ao fechar o jogo pode chegar antes do registro de
// começo (rede fora de ordem), e mesmo assim o desconto tem que
// valer. Nome de perfil sem o perfil aberto não entra no registro
// (impostor não desconta ponto de ninguém).
async function ensureRankedMatch(
  ctx: Ctx,
  args: RankedMatchArgs,
  now: number,
): Promise<RankedMatchRow | null> {
  const existing = await getRankedMatch(ctx, args.matchId);
  if (existing) return existing.token === args.token ? existing : null;
  const profile = await profileByProof(ctx, {
    profileKey: args.profileKey,
  });
  const identity = await provenIdentity(ctx, args.name, {
    profileKey: args.profileKey,
  });
  const db = ctx.db<typeof schema>();
  // sem perfil provada, nome que já é de outro jogador no ranking
  // não entra no registro: a partida vale só pro token deste
  // aparelho, sem tocar nos pontos de quem tem esse nome
  let matchName = identity.name;
  if (!profile && matchName) {
    const nameToCheck = matchName;
    const playerRows = await db.select().from(schema.players);
    const takenByOther = playerRows.some(
      (p) => p.token !== args.token && nameKey(p.name) === nameKey(nameToCheck),
    );
    if (takenByOther) matchName = null;
  }
  await db
    .insert(schema.rankedMatches)
    .values({
      id: args.matchId,
      token: args.token,
      profileId: profile?.profileId ?? null,
      name: matchName,
      kind: args.kind,
      roomCode: args.code ?? null,
      slot: args.slot ?? null,
      status: "active",
      pointsBefore: await serverKnownPoints(ctx, args.token, profile),
      delta: 0,
      pointsAfter: null,
      hiddenAt: null,
      createdAt: now,
      updatedAt: now,
      resolvedAt: null,
    })
    .onConflictDoNothing();
  const row = await getRankedMatch(ctx, args.matchId);
  return row && row.token === args.token ? row : null;
}

// total antigo de um aparelho que ainda não viu o desconto do
// abandono não pode ressuscitar os pontos: logo depois de um
// abandono, sync/save só sobe de novo se uma partida ranqueada
// terminou de verdade depois dele (vitória/derrota registrada)
async function recentForfeitBlocksRaise(
  ctx: Ctx,
  token: string,
  profile: ProfileRow | null,
  now: number,
): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.rankedMatches);
  const mine = rows.filter((r) =>
    profile !== null
      ? r.profileId === profile.profileId
      : r.token === token,
  );
  const lastForfeitAt = Math.max(
    0,
    ...mine
      .filter((r) => r.status === "forfeited")
      .map((r) => r.resolvedAt ?? 0),
  );
  if (lastForfeitAt === 0 || now - lastForfeitAt > 30 * 60 * 1000) return false;
  return !mine.some(
    (r) =>
      (r.status === "won" || r.status === "lost") &&
      (r.resolvedAt ?? 0) > lastForfeitAt,
  );
}

const rankedMatchRequest = {
  matchId: rankedMatchIdSchema,
  token: tokenSchema,
  name: playerNameSchema,
  kind: z.enum(["online", "bot"]).default("bot"),
  code: codeSchema.optional(),
  slot: z.number().int().min(0).max(1).optional(),
  profileKey: profileKeySchema,
};

// Avança fases que dependem só do relógio (contagem -> jogando).
// Round novo e revanche dependem de pedido dos jogadores (eventos).
async function tickRoom(ctx: Ctx, code: string, now: number) {
  const db = ctx.db<typeof schema>();
  const room = await getRoom(ctx, code);
  if (!room) return null;
  const patch: Partial<typeof schema.rooms.$inferInsert> = {};
  if (room.phase === "countdown" && now >= room.phaseAt) {
    patch.phase = "play";
    patch.phaseAt = now;
  }
  if (Object.keys(patch).length > 0) {
    patch.updatedAt = now;
    await db.update(schema.rooms).set(patch).where(eq(schema.rooms.code, code));
    return { ...room, ...patch };
  }
  return room;
}

type RoomRow = typeof schema.rooms.$inferSelect;

async function buildState(
  ctx: Ctx,
  code: string,
  slot: number,
  lastSeq: number,
  now: number,
  // o sync já leu a sala e o próprio jogador pra validar o
  // pedido: reler os dois aqui eram 2 consultas a mais em todo
  // sync (20x/s por jogador) somando no ping da partida
  known?: { room?: RoomRow | null; me?: RoomPlayerRow | null },
): Promise<RoomState> {
  const db = ctx.db<typeof schema>();
  const [room, me, opp, rows] = await Promise.all([
    known?.room !== undefined ? Promise.resolve(known.room) : tickRoom(ctx, code, now),
    known?.me !== undefined ? Promise.resolve(known.me) : getPlayer(ctx, code, slot),
    getPlayer(ctx, code, 1 - slot),
    db
      .select()
      .from(schema.roomEvents)
      .where(and(eq(schema.roomEvents.code, code), gt(schema.roomEvents.id, lastSeq)))
      .orderBy(asc(schema.roomEvents.id))
      .limit(200),
  ]);
  if (!room) return emptyState("Sala não encontrada. Confere o código!");
  const shotIds = rows.filter((r) => r.type === "shot").map((r) => r.id);
  const bulletRows =
    shotIds.length > 0
      ? await db
          .select()
          .from(schema.roomEventBullets)
          .where(inArray(schema.roomEventBullets.eventId, shotIds))
          .orderBy(
            asc(schema.roomEventBullets.eventId),
            asc(schema.roomEventBullets.idx),
          )
      : [];
  const events = rows.map((r) =>
    roomEventOut(
      r,
      bulletRows.filter((b) => b.eventId === r.id),
    ),
  );
  const [opponentAvatarUrl, myAvatarUrl] = await Promise.all([
    avatarUrlOf(ctx, opp?.avatarBlobKey),
    avatarUrlOf(ctx, me?.avatarBlobKey),
  ]);
  return {
    ok: true,
    error: null,
    // hora de agora, no fim do sync: o celular usa pra estimar
    // a idade do snapshot/eventos do rival e projetar até o presente
    serverNow: Date.now(),
    phase: room.phase,
    round: room.round,
    score0: room.score0,
    score1: room.score1,
    phaseAt: room.phaseAt,
    winner: room.winner,
    // arena da rodada atual: room.arena é a da rodada 1 e a roda
    // gira a cada rodada (ver arenaForRound)
    arena: arenaForRound(room.arena, room.round),
    opponent: opp ? snapshotOf(opp) : null,
    opponentAt: opp?.updatedAt ?? 0,
    opponentName: opp?.name ? opp.name : null,
    opponentVerified: opp?.verified === 1,
    myVerified: me?.verified === 1,
    opponentAvatarUrl,
    myAvatarUrl,
    // 8s de silêncio pra contar como desconectado: com ping
    // alto o sync do rival atrasa em rajada e 4s piscava o
    // aviso "Rival desconectou" no meio da luta
    opponentOnline: opp !== null && now - opp.updatedAt < 8000,
    opponentRematch: opp !== null && opp.rematch === 1,
    myRematch: me !== null && me.rematch === 1,
    events,
    lastSeq: events.length > 0 ? (events[events.length - 1]?.seq ?? lastSeq) : lastSeq,
  };
}

// Processa os eventos que mudam a partida (os outros só são repassados
// pro rival pela fila). Roda dentro do sync de quem mandou.
async function processEvents(
  ctx: Ctx,
  code: string,
  slot: number,
  events: { type: string }[],
  now: number,
): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  // true = algum evento mexeu na sala (morte/rodada/revanche):
  // quem chama relê a sala; senão reaproveita a que já leu
  let roomChanged = false;
  for (const ev of events) {
    // tiro/escudo/emoji/granada só são repassados: reler a sala
    // pra cada um deles era consulta à toa no meio do sync
    if (ev.type !== "death" && ev.type !== "nextRound" && ev.type !== "rematch") continue;
    const room = await getRoom(ctx, code);
    if (!room) return roomChanged;
    roomChanged = true;
    if (ev.type === "death" && room.phase === "play") {
      // quem morreu avisa; ponto pro rival
      const score0 = room.score0 + (slot === 1 ? 1 : 0);
      const score1 = room.score1 + (slot === 0 ? 1 : 0);
      const winner = score0 >= WIN_SCORE ? 0 : score1 >= WIN_SCORE ? 1 : null;
      await db
        .update(schema.rooms)
        .set({
          score0,
          score1,
          winner,
          phase: winner !== null ? "matchEnd" : "roundEnd",
          phaseAt: now,
          updatedAt: now,
        })
        .where(eq(schema.rooms.code, code));
    } else if (ev.type === "nextRound" && room.phase === "roundEnd" && now - room.phaseAt >= ROUND_END_MS - 400) {
      await db
        .update(schema.rooms)
        .set({
          phase: "countdown",
          round: room.round + 1,
          phaseAt: now + COUNTDOWN_MS,
          updatedAt: now,
        })
        .where(eq(schema.rooms.code, code));
    } else if (ev.type === "rematch" && room.phase === "matchEnd") {
      await db
        .update(schema.roomPlayers)
        .set({ rematch: 1, updatedAt: now })
        .where(and(eq(schema.roomPlayers.code, code), eq(schema.roomPlayers.slot, slot)));
      const opp = await getPlayer(ctx, code, 1 - slot);
      if (opp && opp.rematch === 1) {
        // os dois toparam: zera o placar e começa de novo
        await db
          .update(schema.roomPlayers)
          .set({ rematch: 0 })
          .where(eq(schema.roomPlayers.code, code));
        await db
          .update(schema.rooms)
          .set({
            phase: "countdown",
            round: 1,
            score0: 0,
            score1: 0,
            winner: null,
            phaseAt: now + COUNTDOWN_MS,
            updatedAt: now,
          })
          .where(eq(schema.rooms.code, code));
      }
    }
  }
  return roomChanged;
}

// Músicas do dono fora do pacote de publicação (ver
// getMusicUrls/saveMusicTrack/seedMusicTracks): chave no
// ctx.blobs, tamanho e SHA-256 exatos dos arquivos que ele
// mandou (embutidos como texto em
// server/src/assets/menu-music-data.ts e match-music-data.ts;
// o servidor standalone semeia os blobs na abertura).
const MUSIC_TRACKS = {
  menu: {
    key: "music/menu-music.mp3",
    size: 3_700_609,
    sha256:
      "f2d1486d5022c99cfe663df3a9989d013479513a1c0863a0bd711d674f459bcc",
  },
  match: {
    key: "music/match-music.mp3",
    size: 1_648_475,
    sha256:
      "8cfeb85d31f5b9b09c5224eb58c7b71767df2119b5730d9393f8a68d85248145",
  },
} as const;
type MusicTrackName = keyof typeof MUSIC_TRACKS;

async function musicUrlOf(
  ctx: Ctx,
  track: MusicTrackName,
): Promise<string | null> {
  const spec = MUSIC_TRACKS[track];
  try {
    const head = await ctx.blobs.head(spec.key);
    if (!head || head.size !== spec.size) return null;
    return await ctx.blobs.getUrl(spec.key, { public: true });
  } catch {
    return null;
  }
}

function decodeBase64Bytes(base64: string): Uint8Array | null {
  let binary: string;
  try {
    binary = atob(base64);
  } catch {
    return null;
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export const Actions = {
  // ping leve: não toca no banco, só devolve a hora do servidor;
  // o jogo mede a ida e volta e mostra na tela na busca e na
  // partida online. Contra o Bot não mede: é 100% local, 0ms.
  ping: defineAction({
    description:
      "Responde na hora, sem tocar no banco, pra o jogo medir e mostrar o ping até o servidor.",
    request: z.object({}),
    response: z.object({ serverNow: z.number() }),
    async handler() {
      return { serverNow: Date.now() };
    },
  }),
  createRoom: defineDurableAction({
    description: "(Herdada do online, sem tela neste jogo offline.) Cria uma sala x1 online começando na arena escolhida (depois a arena muda a cada rodada, rodando pelas 4) e devolve o código de 4 letras pra mandar pro amigo.",
    request: z.object({
      token: tokenSchema,
      weapon: weaponSchema,
      name: playerNameSchema,
      // perfil aberto neste aparelho (opcional): prova o selo
      // de verificado
      profileKey: profileKeySchema,
      // default: celular com versão antiga do jogo ainda cria sala
      arena: arenaSchema.default("classica"),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      code: z.string().nullable(),
      slot: z.number(),
      arena: arenaSchema,
      serverNow: z.number(),
      verified: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      // anti-spam: criar sala atrás de sala é bloqueado por um tempo
      if (!(await hitRateLimit(ctx, "create_room", args.token, 20, 60_000, now))) {
        return { ok: false, error: "Muitas salas criadas seguidas. Espera um pouquinho e tenta de novo!", code: null, slot: 0, arena: args.arena, serverNow: now, verified: false };
      }
      const identity = await provenIdentity(ctx, args.name, {
        profileKey: args.profileKey,
      });
      // limpa salas velhas de vez em quando
      await db.delete(schema.rooms).where(lt(schema.rooms.updatedAt, now - ROOM_TTL_MS));
      for (let attempt = 0; attempt < 12; attempt++) {
        const code = randomCode();
        const existing = await getRoom(ctx, code);
        if (existing) continue;
        await db.insert(schema.rooms).values({
          code,
          phase: "waiting",
          round: 1,
          score0: 0,
          score1: 0,
          phaseAt: now,
          winner: null,
          arena: args.arena,
          createdAt: now,
          updatedAt: now,
        });
        await db.insert(schema.roomPlayers).values({
          code,
          slot: 0,
          token: args.token,
          name: identity.name,
          verified: identity.verified ? 1 : 0,
          avatarBlobKey: identity.avatarBlobKey,
          weapon: args.weapon,
          ...NO_SNAPSHOT,
          rematch: 0,
          updatedAt: now,
        });
        ctx.invalidateQueries();
        return { ok: true, error: null, code, slot: 0, arena: args.arena, serverNow: now, verified: identity.verified };
      }
      return { ok: false, error: "Não consegui criar a sala agora. Tenta de novo!", code: null, slot: 0, arena: args.arena, serverNow: now, verified: identity.verified };
    },
  }),

  joinRoom: defineDurableAction({
    description: "(Herdada do online, sem tela neste jogo offline.) Entra numa sala x1 pelo código de 4 letras (ou reconecta na sua vaga) e devolve a arena da 1ª rodada da sala (depois muda a cada rodada, rodando pelas 4).",
    request: z.object({
      code: codeSchema,
      token: tokenSchema,
      weapon: weaponSchema,
      name: playerNameSchema,
      // perfil aberto neste aparelho (opcional): prova o selo
      // de verificado
      profileKey: profileKeySchema,
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      code: z.string().nullable(),
      slot: z.number(),
      arena: arenaSchema,
      serverNow: z.number(),
      verified: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      // anti força bruta: adivinhar código de sala tentando sem
      // parar é bloqueado por um tempo (entrar/reconectar normal
      // usa pouquíssimas tentativas)
      if (!(await hitRateLimit(ctx, "join_room", args.token, 30, 60_000, now))) {
        return { ok: false, error: "Muitas tentativas seguidas. Espera um pouquinho e tenta de novo!", code: null, slot: 1, arena: "classica" as const, serverNow: now, verified: false };
      }
      const identity = await provenIdentity(ctx, args.name, {
        profileKey: args.profileKey,
      });
      const room = await getRoom(ctx, args.code);
      if (!room) {
        // o caso mais comum: um criou a sala dentro do app e o
        // outro tentou entrar pelo link público (ou o contrário) —
        // são cópias separadas do jogo, com dados separados, e a
        // sala de uma não existe na outra. Os dois precisam abrir
        // o mesmo link, com quem criou esperando na tela da sala.
        return { ok: false, error: "Sala não encontrada. Confere o código e abre o mesmo link que teu amigo abriu pra criar a sala — um no link e outro dentro do app não se encontram. Se ele fechou a sala, pede pra criar outra e ficar esperando nela!", code: null, slot: 1, arena: "classica" as const, serverNow: now, verified: identity.verified };
      }
      // reconexão: mesmo token volta pra mesma vaga. Com o perfil
      // provada de novo, nome e selo atualizam; sem prova, mantém
      // o nome/selo que já estavam guardados na vaga
      for (const slot of [0, 1]) {
        const p = await getPlayer(ctx, args.code, slot);
        if (p && p.token === args.token) {
          const verified = identity.proven ? identity.verified : p.verified === 1;
          await db
            .update(schema.roomPlayers)
            .set({
              weapon: args.weapon,
              name: identity.proven
                ? identity.name
                : p.verified === 1
                  ? p.name
                  : cleanName(args.name) || p.name,
              verified: verified ? 1 : 0,
              // foto acompanha a prova: com o perfil provada vale
              // a foto atual dela; sem prova, mantém a da vaga
              avatarBlobKey: identity.proven
                ? identity.avatarBlobKey
                : p.avatarBlobKey,
              updatedAt: now,
            })
            .where(and(eq(schema.roomPlayers.code, args.code), eq(schema.roomPlayers.slot, slot)));
          return { ok: true, error: null, code: args.code, slot, arena: room.arena, serverNow: now, verified };
        }
      }
      const guest = await getPlayer(ctx, args.code, 1);
      const guestGone = guest !== null && now - guest.updatedAt > STALE_MS;
      if (guest && !guestGone) {
        return { ok: false, error: "Essa sala já tem 2 jogadores!", code: null, slot: 1, arena: room.arena, serverNow: now, verified: identity.verified };
      }
      if (guest) {
        await db
          .update(schema.roomPlayers)
          .set({
            token: args.token,
            name: identity.name,
            verified: identity.verified ? 1 : 0,
            avatarBlobKey: identity.avatarBlobKey,
            weapon: args.weapon,
            ...NO_SNAPSHOT,
            rematch: 0,
            updatedAt: now,
          })
          .where(and(eq(schema.roomPlayers.code, args.code), eq(schema.roomPlayers.slot, 1)));
      } else {
        await db.insert(schema.roomPlayers).values({
          code: args.code,
          slot: 1,
          token: args.token,
          name: identity.name,
          verified: identity.verified ? 1 : 0,
          avatarBlobKey: identity.avatarBlobKey,
          weapon: args.weapon,
          ...NO_SNAPSHOT,
          rematch: 0,
          updatedAt: now,
        });
      }
      // segundo jogador entrou: começa a contagem do round 1
      await db
        .update(schema.rooms)
        .set({
          phase: "countdown",
          round: 1,
          score0: 0,
          score1: 0,
          winner: null,
          phaseAt: now + COUNTDOWN_MS + 600,
          updatedAt: now,
        })
        .where(eq(schema.rooms.code, args.code));
      await deleteRoomEvents(ctx, args.code);
      ctx.invalidateQueries();
      return { ok: true, error: null, code: args.code, slot: 1, arena: room.arena, serverNow: now, verified: identity.verified };
    },
  }),

  sync: defineAction({
    description:
      "Sincroniza a partida: manda snapshot e eventos do jogador e recebe o estado da sala, o rival e os eventos dele.",
    request: z.object({
      code: codeSchema,
      slot: z.number().int().min(0).max(1),
      token: tokenSchema,
      snapshot: snapshotSchema.nullable(),
      name: playerNameSchema,
      events: z.array(eventInSchema).max(40),
      lastSeq: z.number().int().min(0),
      // número deste sync (cresce a cada pedido do mesmo celular):
      // com pedidos em voo, snapshot velho não sobrescreve o novo
      seq: z.number().int().min(0).optional(),
    }),
    response: roomStateSchema,
    async handler(ctx, args): Promise<RoomState> {
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      // jogador e sala ao mesmo tempo (consultas em série somavam
      // no tempo de resposta de cada sync = lag na partida)
      const [me, room] = await Promise.all([
        getPlayer(ctx, args.code, args.slot),
        tickRoom(ctx, args.code, now),
      ]);
      if (!me || me.token !== args.token) {
        return emptyState("Você saiu da sala ou a sala acabou.");
      }
      // anti-flood: posição vai no máximo 20x/s e evento urgente
      // (tiro/escudo/granada) sai na hora sem posição junto, então
      // em troca de tiros pesada o total passa de 20 pedidos/s;
      // muito além do ritmo do jogo, o sync é ignorado (devolve
      // o estado atual, sem aplicar nada)
      pruneMemoryMaps(now);
      const syncKey = `${args.code}:${args.slot}`;
      const window = syncWindows.get(syncKey) ?? { count: 0, windowStart: now };
      if (now - window.windowStart >= 1000) {
        window.count = 0;
        window.windowStart = now;
      }
      window.count += 1;
      syncWindows.set(syncKey, window);
      if (window.count > 55) {
        return buildState(ctx, args.code, args.slot, args.lastSeq, now, { room, me });
      }
      // a fase já avançou pelo relógio no tickRoom acima, antes de
      // processar eventos (morte no sync que cruza o fim da
      // contagem não é descartada)
      const phase = room?.phase ?? "waiting";
      // snapshot velho (pedido em voo que chegou depois do novo):
      // não aplica a posição antiga; os eventos dele ainda valem.
      // Salto gigante no número = partida/chave do perfil nova, recomeça.
      let staleSnapshot = false;
      if (args.seq !== undefined) {
        const prevSeq = lastSyncSeq.get(syncKey);
        if (prevSeq && args.seq <= prevSeq.seq && prevSeq.seq - args.seq < 10_000_000) {
          staleSnapshot = true;
        } else {
          lastSyncSeq.set(syncKey, { seq: args.seq, at: now });
        }
      }
      // nome no sync: quem tem selo fica com o nome do perfil
      // provada, e ninguém troca o nome no meio da partida pro nome
      // de umo perfil registrada (impostor) — sem prova, nome
      // reservado não entra
      let syncName = me.name;
      const submittedName = cleanName(args.name);
      if (me.verified !== 1 && submittedName && submittedName !== me.name) {
        const profileRows = await db.select().from(schema.profiles);
        const reserved = profileRows.some(
          (a) =>
            nameKey(a.name) === nameKey(submittedName) ||
            isTruncatedVariant(submittedName, a.name) ||
            isTruncatedVariant(a.name, submittedName),
        );
        if (!reserved) syncName = submittedName;
      }
      // prêmio e skin de patente limitados aos pontos que o
      // servidor conhece deste aparelho (ranking): snapshot
      // não inventa Prata/Ouro/Platina/Diamante/Mestre. A
      // consulta só acontece quando o snapshot pede algo de
      // patente (prêmio, Dourada ou skin trancada)
      let rewardCap = 0;
      let knownPoints = START_POINTS;
      let knownWins = 0;
      const snap = args.snapshot;
      if (
        snap &&
        (snap.reward > 0 ||
          snap.skin === "dourada" ||
          (SKIN_UNLOCK_POINTS[snap.character] ?? 0) > 0)
      ) {
        const cached = knownPointsCache.get(args.token);
        if (cached && now - cached.at < 15_000) {
          knownPoints = cached.points;
          knownWins = cached.wins;
        } else {
          const profileRows = await db
            .select()
            .from(schema.players)
            .where(eq(schema.players.token, args.token))
            .limit(1);
          knownPoints = profileRows[0]?.points ?? START_POINTS;
          knownWins = profileRows[0]?.wins ?? 0;
          knownPointsCache.set(args.token, {
            points: knownPoints,
            wins: knownWins,
            at: now,
          });
        }
        rewardCap = rewardTierForPoints(knownPoints);
      }
      const prevSnapshot = snapshotOf(me);
      const cleanSnapshot = args.snapshot && !staleSnapshot
        ? sanitizeSnapshot(prevSnapshot, args.snapshot, {
            phase,
            moveKey: syncKey,
            weapon: me.weapon,
            rewardCap,
            knownPoints,
            knownWins,
            prevAt: me.updatedAt,
            now,
          })
        : null;
      // só grava quando algo mudou de verdade (posição/vida/nome)
      // ou pra renovar a presença: snapshot repetido (parado,
      // esperando, tela final) e snapshot velho em voo não viram
      // escrita — era uma escrita por sync, 20x/s por jogador,
      // disputando o banco com o sync do rival
      const snapshotChanged =
        cleanSnapshot !== null &&
        (prevSnapshot === null || !sameSnapshot(prevSnapshot, cleanSnapshot));
      const presenceStale = now - me.updatedAt >= 1000;
      let meRow: RoomPlayerRow = me;
      if (snapshotChanged || syncName !== me.name || presenceStale) {
        await db
          .update(schema.roomPlayers)
          .set({
            name: syncName,
            ...(cleanSnapshot ? snapshotColumns(cleanSnapshot) : {}),
            // arma é a da entrada na sala, o estado não troca
            weapon: me.weapon,
            updatedAt: now,
          })
          .where(and(eq(schema.roomPlayers.code, args.code), eq(schema.roomPlayers.slot, args.slot)));
        meRow = { ...me, name: syncName, updatedAt: now };
      }
      const validEvents = sanitizeEvents(
        args.events,
        {
          phase,
          round: room?.round ?? 1,
          eventKey: syncKey,
          weapon: me.weapon,
          snapshot: cleanSnapshot,
          prevSnapshot,
          now,
        },
      );
      for (const ev of validEvents) {
        await insertRoomEvent(ctx, args.code, args.slot, ev, now);
      }
      const roomChanged =
        validEvents.length > 0
          ? await processEvents(ctx, args.code, args.slot, validEvents, now)
          : false;
      // "sala viva" só precisa renovar de vez em quando (a limpeza
      // apaga sala parada há muito tempo): escrever isso em todo
      // sync era uma escrita a mais somando no lag
      if (!room || now - room.updatedAt > 20_000) {
        await db
          .update(schema.rooms)
          .set({ updatedAt: now })
          .where(eq(schema.rooms.code, args.code));
      }
      // poda a fila de eventos antigos (ninguém volta mais de 400
      // eventos): raramente e fora da luta, pra poda não virar
      // um pico de lag no meio da troca de tiros
      if (args.lastSeq > 0 && phase !== "play" && Math.random() < 0.02) {
        await deleteRoomEvents(ctx, args.code, args.lastSeq - 400);
      }
      // sem invalidateQueries aqui: o jogo busca o estado da sala
      // na mão a cada sync (não usa query automática nenhuma), e
      // invalidar 20x/s por jogador só pesava no servidor.
      // Sala/jogador já lidos vão junto: buildState só busca o
      // rival e os eventos (relê a sala só se um evento mexeu nela)
      return buildState(ctx, args.code, args.slot, args.lastSeq, now, {
        room: roomChanged ? undefined : room,
        me: roomChanged ? undefined : meRow,
      });
    },
  }),

  leaveRoom: defineAction({
    description: "Sai da sala x1 e avisa o rival.",
    request: z.object({ code: codeSchema, slot: z.number().int().min(0).max(1), token: tokenSchema }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      const me = await getPlayer(ctx, args.code, args.slot);
      if (!me || me.token !== args.token) return { ok: false };
      // sair da sala de uma ranqueada JOGANDO de verdade é
      // abandono e perde a derrota no servidor, venha o aviso de
      // onde vier (botão Sair, fechar o jogo, voltar). Partida já
      // decidida conta o resultado dela (vitória não vira derrota
      // por sair na tela final); contagem/entrada e rival que
      // saiu primeiro não contam nada pra quem ficou.
      const room = await getRoom(ctx, args.code);
      const active = await db
        .select()
        .from(schema.rankedMatches)
        .where(
          and(
            eq(schema.rankedMatches.status, "active"),
            eq(schema.rankedMatches.roomCode, args.code),
            eq(schema.rankedMatches.token, args.token),
          ),
        );
      let forfeitedAny = false;
      for (const row of active) {
        if (await settleByRoomVerdict(ctx, row, now)) continue;
        await settleRankedMatch(ctx, row, "forfeited", now);
        forfeitedAny = true;
      }
      // o abandono já avisou o rival e liberou a vaga
      if (forfeitedAny) return { ok: true };
      await insertRoomEvent(
        ctx,
        args.code,
        args.slot,
        { type: "leave", data: null },
        now,
      );
      // marca como fora há muito tempo: a vaga libera e o rival vê offline
      await db
        .update(schema.roomPlayers)
        .set({ token: `left-${now}`, name: null, verified: 0, avatarBlobKey: null, ...NO_SNAPSHOT, rematch: 0, updatedAt: now - STALE_MS - 1000 })
        .where(and(eq(schema.roomPlayers.code, args.code), eq(schema.roomPlayers.slot, args.slot)));
      if (args.slot === 0 && room?.phase === "waiting") {
        // quem criou cancelou antes de alguém entrar: a sala
        // acaba de verdade e o código para de valer (antes ele
        // continuava aceitando entrada pra uma partida sem o
        // dono da sala). Pra jogar, é só criar outra sala.
        await deleteRoomEvents(ctx, args.code);
        await db
          .delete(schema.roomPlayers)
          .where(eq(schema.roomPlayers.code, args.code));
        await db.delete(schema.rooms).where(eq(schema.rooms.code, args.code));
      } else if (args.slot === 0) {
        // quem criou saiu no meio/fim: a sala volta a esperar
        // (o código continua valendo pra revanche/reconexão)
        await db
          .update(schema.rooms)
          .set({ phase: "waiting", phaseAt: now, updatedAt: now })
          .where(eq(schema.rooms.code, args.code));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  findMatch: defineDurableAction({
    description:
      "Procura partida da Ranqueada BR agora (só com o perfil aberto; sem perfil devolve needsProfile): se tiver outro jogador procurando, cria a sala e pareia os dois; senão entra na fila de espera.",
    request: z.object({
      token: tokenSchema,
      weapon: weaponSchema,
      name: playerNameSchema,
      // perfil aberto neste aparelho (obrigatório pra ranqueada):
      // prova o perfil e o selo de verificado
      profileKey: profileKeySchema,
      arena: arenaSchema.default("classica"),
      points: z.number().int().min(0).max(100000).default(1000),
    }),
    response: z.object({
      status: z.enum(["searching", "matched", "needsProfile"]),
      code: z.string().nullable(),
      slot: z.number(),
      arena: arenaSchema,
      verified: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      // quem abandonou ranqueada e sumiu perde a derrota antes
      // de qualquer busca nova valer
      await sweepStaleRankedMatches(ctx, now);
      // anti-spam na fila de busca
      if (!(await hitRateLimit(ctx, "find_match", args.token, 30, 60_000, now))) {
        return { status: "searching" as const, code: null, slot: 0, arena: args.arena, verified: false };
      }
      const identity = await provenIdentity(ctx, args.name, {
        profileKey: args.profileKey,
      });
      // pontos da busca são os que o servidor conhece (perfil
      // aberto ou registro do ranking deste aparelho), nunca o
      // total que o celular manda
      const provenProfile = await profileByProof(ctx, {
        profileKey: args.profileKey,
      });
      // Ranqueada BR só com perfil: sem perfil provado (chave do perfil
      // desta abertura), não entra na fila — o jogo mostra a
      // tela de perfis deste celular.
      // Treino Contra Bot e X1 Local não passam por aqui.
      if (!provenProfile) {
        return {
          status: "needsProfile" as const,
          code: null,
          slot: 0,
          arena: args.arena,
          verified: false,
        };
      }
      args.points = normalizePoints(provenProfile.points);
      // limpa fila velha: procurando sem heartbeat há 30s desistiu;
      // matched antigo já entrou na sala (ou abandonou)
      await db
        .delete(schema.matchQueue)
        .where(
          and(
            eq(schema.matchQueue.status, "searching"),
            lt(schema.matchQueue.updatedAt, now - 30_000),
          ),
        );
      await db
        .delete(schema.matchQueue)
        .where(
          and(
            eq(schema.matchQueue.status, "matched"),
            lt(schema.matchQueue.updatedAt, now - 2 * 60_000),
          ),
        );
      // busca nova começa do zero (não volta pra partida antiga)
      await db.delete(schema.matchQueue).where(eq(schema.matchQueue.token, args.token));
      // quem tá esperando há mais tempo entra primeiro; arena é a dele
      const waiters = await db
        .select()
        .from(schema.matchQueue)
        .where(
          and(
            eq(schema.matchQueue.status, "searching"),
            ne(schema.matchQueue.token, args.token),
            gt(schema.matchQueue.updatedAt, now - 15_000),
          ),
        )
        .orderBy(asc(schema.matchQueue.createdAt))
        .limit(5);
      for (const waiter of waiters) {
        // reivindica o jogador da fila: só um pareamento ganha ele
        const claimed = await db
          .update(schema.matchQueue)
          .set({ status: "matched", updatedAt: now })
          .where(
            and(
              eq(schema.matchQueue.token, waiter.token),
              eq(schema.matchQueue.status, "searching"),
            ),
          )
          .returning({ token: schema.matchQueue.token });
        if (claimed.length === 0) continue;
        // cria a sala já com os dois dentro e a contagem andando
        let code: string | null = null;
        for (let attempt = 0; attempt < 12 && !code; attempt++) {
          const candidate = randomCode();
          if (await getRoom(ctx, candidate)) continue;
          code = candidate;
        }
        if (!code) {
          await db
            .update(schema.matchQueue)
            .set({ status: "searching" })
            .where(eq(schema.matchQueue.token, waiter.token));
          break;
        }
        await db.insert(schema.rooms).values({
          code,
          phase: "countdown",
          round: 1,
          score0: 0,
          score1: 0,
          phaseAt: now + COUNTDOWN_MS + 600,
          winner: null,
          arena: waiter.arena,
          createdAt: now,
          updatedAt: now,
        });
        await db.insert(schema.roomPlayers).values([
          {
            code,
            slot: 0,
            token: waiter.token,
            name: waiter.name,
            verified: waiter.verified,
            avatarBlobKey: waiter.avatarBlobKey,
            weapon: waiter.weapon,
            ...NO_SNAPSHOT,
            rematch: 0,
            updatedAt: now,
          },
          {
            code,
            slot: 1,
            token: args.token,
            name: identity.name,
            verified: identity.verified ? 1 : 0,
            avatarBlobKey: identity.avatarBlobKey,
            weapon: args.weapon,
            ...NO_SNAPSHOT,
            rematch: 0,
            updatedAt: now,
          },
        ]);
        await db
          .update(schema.matchQueue)
          .set({ roomCode: code, slot: 0, updatedAt: now })
          .where(eq(schema.matchQueue.token, waiter.token));
        await db.insert(schema.matchQueue).values({
          token: args.token,
          name: identity.name,
          verified: identity.verified ? 1 : 0,
          avatarBlobKey: identity.avatarBlobKey,
          weapon: args.weapon,
          arena: waiter.arena,
          points: args.points,
          status: "matched",
          roomCode: code,
          slot: 1,
          createdAt: now,
          updatedAt: now,
        });
        ctx.invalidateQueries();
        return { status: "matched" as const, code, slot: 1, arena: waiter.arena, verified: identity.verified };
      }
      // ninguém procurando: entra na fila e espera o próximo
      await db.insert(schema.matchQueue).values({
        token: args.token,
        name: identity.name,
        verified: identity.verified ? 1 : 0,
        avatarBlobKey: identity.avatarBlobKey,
        weapon: args.weapon,
        arena: args.arena,
        points: args.points,
        status: "searching",
        roomCode: null,
        slot: null,
        createdAt: now,
        updatedAt: now,
      });
      ctx.invalidateQueries();
      return { status: "searching" as const, code: null, slot: 0, arena: args.arena, verified: identity.verified };
    },
  }),

  pollMatch: defineAction({
    description:
      "Espera a busca de partida online achar adversário (espera longa no servidor, sem depender de timer do celular) e mantém o jogador vivo na fila.",
    request: z.object({
      token: tokenSchema,
      // quanto tempo o servidor segura a resposta esperando parear
      waitMs: z.number().int().min(0).max(20000).default(0),
    }),
    response: z.object({
      status: z.enum(["searching", "matched", "gone"]),
      code: z.string().nullable(),
      slot: z.number(),
      arena: arenaSchema,
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const deadline = Date.now() + args.waitMs;
      let lastBeat = 0;
      for (;;) {
        const now = Date.now();
        const rows = await db
          .select()
          .from(schema.matchQueue)
          .where(eq(schema.matchQueue.token, args.token))
          .limit(1);
        const row = rows[0] ?? null;
        if (!row)
          return { status: "gone" as const, code: null, slot: 0, arena: "classica" as const };
        if (row.status === "matched" && row.roomCode) {
          return {
            status: "matched" as const,
            code: row.roomCode,
            slot: row.slot ?? 0,
            arena: row.arena,
          };
        }
        // heartbeat na fila a cada poucos segundos
        if (now - lastBeat >= 4000) {
          lastBeat = now;
          await db
            .update(schema.matchQueue)
            .set({ updatedAt: now })
            .where(eq(schema.matchQueue.token, args.token));
        }
        if (now >= deadline) {
          return { status: "searching" as const, code: null, slot: 0, arena: row.arena };
        }
        await new Promise((r) => setTimeout(r, Math.min(600, deadline - now)));
      }
    },
  }),

  cancelMatch: defineAction({
    description: "(Herdada do online, sem tela neste jogo offline.) Sai da fila de busca de partida online.",
    request: z.object({ token: tokenSchema }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.matchQueue).where(eq(schema.matchQueue.token, args.token));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  startRankedMatch: defineDurableAction({
    description:
      "Registra no servidor a partida ranqueada que começou (busca online, contra jogador real ou contra o Bot), pra abandono no meio descontar a derrota mesmo fechando o jogo.",
    request: z.object(rankedMatchRequest),
    response: rankedResultSchema,
    async handler(ctx, args): Promise<RankedResult> {
      const now = Date.now();
      await sweepStaleRankedMatches(ctx, now);
      // Ranqueada BR só com perfil aberto: partida nova sem perfil
      // provado não registra (o jogo mostra os perfis antes).
      // Registro que já existe continua valendo — re-registrar a
      // mesma partida e fechar abandono antigo não são bloqueados.
      const existing = await getRankedMatch(ctx, args.matchId);
      if (!existing) {
        const provenProfile = await profileByProof(ctx, {
          profileKey: args.profileKey,
        });
        if (!provenProfile) {
          return { ok: false, status: "cancelled", delta: 0, points: START_POINTS, alreadyResolved: true };
        }
      }
      const row = await ensureRankedMatch(ctx, args, now);
      if (!row) {
        return { ok: false, status: "cancelled", delta: 0, points: START_POINTS, alreadyResolved: true };
      }
      if (row.status !== "active") {
        return {
          ok: true,
          status: row.status,
          delta: row.delta,
          points: normalizePoints(row.pointsAfter ?? row.pointsBefore),
          alreadyResolved: true,
        };
      }
      // começar outra ranqueada com uma antiga ainda aberta:
      // antiga já terminada conta o resultado de verdade dela
      // (vitória não vira derrota porque o aviso dela atrasou);
      // antiga na MESMA sala/vaga é reconexão/registro repetido,
      // cancela o duplicado sem contar nada; só antiga jogando
      // de verdade e largada pra começar outra é abandono
      const db = ctx.db<typeof schema>();
      const others = await db
        .select()
        .from(schema.rankedMatches)
        .where(eq(schema.rankedMatches.status, "active"));
      for (const other of others) {
        if (other.id === row.id) continue;
        const samePlayer =
          row.profileId !== null
            ? other.profileId === row.profileId
            : other.token === args.token;
        if (!samePlayer) continue;
        const sameSeat =
          other.kind === "online" &&
          row.kind === "online" &&
          other.roomCode !== null &&
          other.roomCode === row.roomCode &&
          other.slot === row.slot;
        if (sameSeat) {
          await settleRankedMatch(ctx, other, "cancelled", now);
          continue;
        }
        if (await settleByRoomVerdict(ctx, other, now)) continue;
        await settleRankedMatch(ctx, other, "forfeited", now);
      }
      const current = await getRankedMatch(ctx, row.id);
      return {
        ok: true,
        status: current?.status ?? "active",
        delta: current?.delta ?? 0,
        points: normalizePoints(current?.pointsAfter ?? row.pointsBefore),
        alreadyResolved: current?.status !== "active",
      };
    },
  }),

  forfeitRankedMatch: defineDurableAction({
    description:
      "Abandona a partida ranqueada em andamento: desconta na hora, no servidor, os pontos de derrota da patente (uma vez só) e devolve a pontuação nova já descontada.",
    request: z.object(rankedMatchRequest),
    response: rankedResultSchema,
    async handler(ctx, args): Promise<RankedResult> {
      const now = Date.now();
      const row = await ensureRankedMatch(ctx, args, now);
      if (!row) {
        return { ok: false, status: "cancelled", delta: 0, points: START_POINTS, alreadyResolved: true };
      }
      if (row.status !== "active") {
        return {
          ok: true,
          status: row.status,
          delta: row.delta,
          points: normalizePoints(row.pointsAfter ?? row.pointsBefore),
          alreadyResolved: true,
        };
      }
      // abandono só conta em partida jogando de verdade:
      // terminada conta o resultado dela; busca/entrada/contagem
      // e rival que saiu primeiro cancelam sem derrota
      if (row.kind === "online") {
        const verdict = await rankedRoomVerdict(ctx, row, now);
        if (verdict !== "undecided") {
          return settleRankedMatch(
            ctx,
            row,
            verdict === "gone" ? "cancelled" : verdict,
            now,
          );
        }
      } else if (now - row.createdAt < COUNTDOWN_MS) {
        // fechou/saiu ainda na contagem contra o Bot: a partida
        // nem começou, não conta derrota
        return settleRankedMatch(ctx, row, "cancelled", now);
      }
      return settleRankedMatch(ctx, row, "forfeited", now);
    },
  }),

  resolveRankedMatch: defineDurableAction({
    description:
      "Termina a partida ranqueada no servidor (vitória, derrota ou rival que saiu primeiro) e aplica o ganho/perda da patente uma vez só.",
    request: z.object({
      ...rankedMatchRequest,
      outcome: z.enum(["won", "lost", "cancelled"]),
    }),
    response: rankedResultSchema,
    async handler(ctx, args): Promise<RankedResult> {
      const now = Date.now();
      const row = await ensureRankedMatch(ctx, args, now);
      if (!row) {
        return { ok: false, status: "cancelled", delta: 0, points: START_POINTS, alreadyResolved: true };
      }
      if (row.status !== "active") {
        return {
          ok: true,
          status: row.status,
          delta: row.delta,
          points: normalizePoints(row.pointsAfter ?? row.pointsBefore),
          alreadyResolved: true,
        };
      }
      // no online, quem manda no resultado é a sala: partida
      // terminada conta vitória/derrota de verdade mesmo se o
      // aviso do celular disser outra coisa ou chegar depois de
      // alguém sair da tela final (a sala volta a esperar, mas
      // placar/vencedor ficam gravados)
      let outcome = args.outcome;
      if (row.kind === "online") {
        const verdict = await rankedRoomVerdict(ctx, row, now);
        if (verdict === "won" || verdict === "lost") outcome = verdict;
      }
      // vitória só vale com partida de verdade: no online, a sala
      // tem que ter encerrado com esse jogador vencedor no
      // servidor; contra o Bot, a partida tem que ter durado o
      // tempo de uma partida de verdade (primeiro a 4 rodadas) —
      // sem sinal de vida durante ela, porque contra o Bot o
      // jogo roda 100% local, sem rede. E ganho de vitória só entra
      // uma vez por intervalo — inventar partida atrás de partida
      // não sobe patente. Quem jogou de verdade e caiu numa
      // trava dessas só espera: o jogo tenta de novo no menu e o
      // ganho entra, sem perder nada.
      if (outcome === "won") {
        const stillActive: RankedResult = {
          ok: true,
          status: "active",
          delta: 0,
          points: normalizePoints(row.pointsBefore),
          alreadyResolved: false,
        };
        if (row.kind === "online") {
          const room = row.roomCode ? await getRoom(ctx, row.roomCode) : null;
          const verdict = await rankedRoomVerdict(ctx, row, now);
          if (!room || verdict !== "won") {
            return stillActive;
          }
          // quem reivindica a vitória tem que ser o jogador da
          // vaga vencedora na sala (mesmo token, ou a vaga já
          // liberada porque ele saiu da tela final), registrado
          // enquanto a partida tava valendo — conhecer o código
          // de uma sala encerrada não rende vitória pra ninguém,
          // e a mesma sala não paga vitória duas vezes com
          // registros novos
          const seat =
            row.roomCode && row.slot !== null
              ? await getPlayer(ctx, row.roomCode, row.slot)
              : null;
          if (
            !seat ||
            (seat.token !== row.token && !seat.token.startsWith("left-"))
          ) {
            return settleRankedMatch(ctx, row, "cancelled", now);
          }
          if (row.createdAt > room.phaseAt + 120_000) {
            return settleRankedMatch(ctx, row, "cancelled", now);
          }
          const db = ctx.db<typeof schema>();
          const paid = await db
            .select()
            .from(schema.rankedMatches)
            .where(
              and(
                eq(schema.rankedMatches.kind, "online"),
                eq(schema.rankedMatches.roomCode, row.roomCode ?? ""),
                eq(schema.rankedMatches.slot, row.slot ?? -1),
                eq(schema.rankedMatches.status, "won"),
              ),
            );
          if (paid.some((other) => other.id !== row.id)) {
            return settleRankedMatch(ctx, row, "cancelled", now);
          }
        } else if (now - row.createdAt < 30_000) {
          return stillActive;
        }
        const winSubject = row.profileId ?? row.token;
        if (!(await hitRateLimit(ctx, "ranked_win", winSubject, 1, 60_000, now))) {
          return stillActive;
        }
      }
      return settleRankedMatch(ctx, row, outcome, now);
    },
  }),

  rankedHeartbeat: defineAction({
    description:
      "Sinal de vida da partida ranqueada online em andamento: mostra que o jogador continua nela (ou que o jogo foi pra segundo plano, pra abandono descontar se ele não voltar). Contra o Bot não há sinal: a partida é 100% local.",
    request: z.object({
      matchId: rankedMatchIdSchema,
      token: tokenSchema,
      hidden: z.boolean().default(false),
    }),
    response: rankedResultSchema,
    async handler(ctx, args): Promise<RankedResult> {
      const now = Date.now();
      const row = await getRankedMatch(ctx, args.matchId);
      if (!row || row.token !== args.token) {
        return { ok: false, status: "cancelled", delta: 0, points: START_POINTS, alreadyResolved: true };
      }
      if (row.status !== "active") {
        return {
          ok: true,
          status: row.status,
          delta: row.delta,
          points: normalizePoints(row.pointsAfter ?? row.pointsBefore),
          alreadyResolved: true,
        };
      }
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.rankedMatches)
        .set({
          updatedAt: now,
          heartbeatCount: row.heartbeatCount + 1,
          // foi pra segundo plano: marca a hora (voltar rápido
          // limpa; ficar fora vira abandono na varredura)
          hiddenAt: args.hidden ? (row.hiddenAt ?? now) : null,
        })
        .where(eq(schema.rankedMatches.id, row.id));
      return {
        ok: true,
        status: "active",
        delta: 0,
        points: normalizePoints(row.pointsBefore),
        alreadyResolved: false,
      };
    },
  }),

  syncProfile: defineDurableAction({
    description:
      "Guarda no servidor o nome e os pontos do jogador e devolve o top global na ordem dos melhores ranks, com a posição dele.",
    request: z.object({
      token: tokenSchema,
      name: z
        .string()
        .trim()
        .min(2, "O nome precisa de pelo menos 2 letras.")
        .max(16, "O nome pode ter no máximo 16 letras."),
      points: z.number().int().min(0).max(100000),
      // perfil aberto neste aparelho (opcional): prova que os
      // registros repetidos desse nome são do mesmo jogador
      profileKey: profileKeySchema,
      // país escolhido no perfil neste aparelho (só vale sem
      // perfil provado; com perfil, o país salvo nele manda)
      country: countrySchema.optional(),
    }),
    response: leaderboardSchema,
    async handler(ctx, args): Promise<Leaderboard> {
      args.points = normalizePoints(args.points);
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      // abandono de quem fechou o jogo e sumiu desconta antes da
      // tabela montar: o ranking já mostra a pontuação nova
      await sweepStaleRankedMatches(ctx, now);
      // anti-spam: sync de perfil legítimo é 1x/min no menu + fim
      // de partida; flood só recebe a tabela, sem gravar nada
      if (!(await hitRateLimit(ctx, "sync_profile", args.token, 40, 60_000, now))) {
        return buildLeaderboard(ctx, args.token, now, false, args.name);
      }
      // nome limpo: sem caracteres de controle nem espaços duplicados
      let name = cleanName(args.name);
      // Com o perfil aberto, o nome oficial é o nome completo da
      // perfil — mesmo se o aparelho mandar outro nome (ex.: editado
      // no campo antigo do ranking, "danielser" em vez de
      // "jogadorx"), o ranking guarda e mostra o do perfil, igual
      // em todo lugar. Fundir/apagar registro de outro aparelho só
      // com o perfil provando que o nome é dele. Sem prova, o sync
      // mexe só no registro deste aparelho — a tabela mesmo assim
      // mostra um jogador por nome, com a maior patente dele
      // (buildLeaderboard).
      let proven = false;
      const provenProfile = await profileByProof(ctx, {
        profileKey: args.profileKey,
      });
      if (provenProfile) {
        proven = true;
        name = provenProfile.name;
      }
      // registros do ranking lidos DEPOIS da prova do perfil: a
      // restauração da conta do dono (profileByKey) já igualou
      // pontos/XP/vitórias e zerou as derrotas lá, e ler antes
      // ressuscitaria os números velhos do reset neste sync
      const rows = await db.select().from(schema.players);
      const mine = rows.find((r) => r.token === args.token) ?? null;
      const key = nameKey(name);
      if (!proven) {
        // Sem o perfil aberto, sync nenhum cria jogador novo com
        // nome que já é de alguém: nem o nome exato de um perfil ou
        // de um registro do ranking, nem esse nome cortado
        // (faltando as últimas letras). É isso que impedia o nome
        // cortado antigo de voltar como um segundo jogador quando
        // um aparelho desatualizado sincronizava sem o perfil. Quem
        // já tem o registro com esse nome exato neste aparelho
        // continua atualizando ele normalmente; quem é o dono da
        // perfil entra com o nome dele e funde tudo.
        const profileRows = await db.select().from(schema.profiles);
        const submittedKey = nameKey(name);
        const mineHasSubmitted =
          mine !== null && nameKey(mine.name) === submittedKey;
        const nameTaken =
          profileRows.some((a) => nameKey(a.name) === submittedKey) ||
          rows.some(
            (r) => r.token !== args.token && nameKey(r.name) === submittedKey,
          );
        const truncatedOfSomeone =
          profileRows.some((a) => isTruncatedVariant(name, a.name)) ||
          rows.some(
            (r) => r.token !== args.token && isTruncatedVariant(name, r.name),
          );
        // e o contrário também: estender o nome de outro jogador
        // por 1-3 letras (ex.: sincronizar "jogadorx" quando o
        // registro de outro aparelho é "danielser") não cria
        // registro que funde/herda o dele. Renomear o próprio
        // registro cortado pro nome completo continua valendo: o
        // token deste aparelho prova que o registro é dele.
        const extendsSomeone =
          profileRows.some((a) => isTruncatedVariant(a.name, name)) ||
          rows.some(
            (r) => r.token !== args.token && isTruncatedVariant(r.name, name),
          );
        if (
          (truncatedOfSomeone || nameTaken || extendsSomeone) &&
          !mineHasSubmitted
        ) {
          return buildLeaderboard(ctx, args.token, now, true, name);
        }
      }
      // Registros repetidos do mesmo jogador: mesmo nome do perfil
      // (mudando só maiúscula/minúscula) vindo de outro aparelho/
      // token. Com o perfil provada pela chave do perfil, esses fundem num
      // registro só, mantendo a maior patente/pontos dele, e os
      // repetidos são apagados do servidor. Registro com o nome
      // cortado de outro aparelho NÃO é apagado nem tem pontos
      // transferido aqui: sem prova de que ele é do dono do perfil,
      // apagar seria deixar umo perfil nova estendendo o nome de
      // outro jogador roubar o registro dele. O cortado funde na
      // exibição do ranking (buildLeaderboard) e a migração apaga
      // o cortado quando já existe o registro do nome completo.
      const duplicates = proven
        ? rows.filter((r) => r.token !== args.token && nameKey(r.name) === key)
        : [];
      // Anti-hacker de pontos: o total mandado só vale dentro do
      // que uma partida muda (ganho/perda da patente atual) a
      // partir do total que o servidor já conhece — registro deste
      // aparelho, repetidos fundidos, ou 1.000 pra quem tá entrando
      // no ranking agora. Com o perfil aberto, o total dela (que o
      // servidor já provou) também é teto confiável. Salto
      // impossível é cortado, e ganho novo atrás de ganho em
      // segundos não sobe ainda (o próximo sync aceita).
      // registro deste aparelho com nome de OUTRA conta é da
      // conta anterior neste celular: não entra em pontos, XP
      // nem histórico desta conta (só a linha é reaproveitada
      // com os números dela, sem herdar nada)
      const mineSamePlayer =
        mine !== null && isSamePlayerName(mine.name, name);
      const prevPoints = Math.max(
        mineSamePlayer && mine
          ? normalizePoints(mine.points)
          : START_POINTS,
        ...duplicates.map((r) => normalizePoints(r.points)),
      );
      const trustedCeiling = provenProfile
        ? Math.max(prevPoints, normalizePoints(provenProfile.points))
        : prevPoints;
      let points = clampPointsDelta(prevPoints, args.points, trustedCeiling);
      if (points > prevPoints && points > trustedCeiling) {
        const gainOk = await pointsGainAllowed(
          ctx,
          "points_up_profile", args.token,
          now,
        );
        if (!gainOk) points = Math.max(prevPoints, Math.min(points, trustedCeiling));
      }
      // aparelho com total de antes do abandono não ressuscita
      // os pontos descontados no servidor
      if (
        points > prevPoints &&
        (await recentForfeitBlocksRaise(ctx, args.token, provenProfile, now))
      ) {
        points = prevPoints;
      }
      // XP do nível do perfil: fundir registros repetidos DO
      // MESMO nome nunca perde XP — vale o maior entre este
      // aparelho (só se o registro dele já é deste jogador),
      // os repetidos e o perfil provado, e o perfil fica
      // igualado. Conta trocada neste celular começa do XP
      // dela: nível de outra conta nunca vaza pra cá.
      const xp = Math.max(
        0,
        mineSamePlayer ? (mine?.xp ?? 0) : 0,
        ...duplicates.map((r) => r.xp),
        provenProfile?.xp ?? 0,
      );
      // histórico do online e país fundem igual ao XP: maior
      // total conhecido deste jogador, país do perfil manda
      const wins = Math.max(
        0,
        mineSamePlayer ? (mine?.wins ?? 0) : 0,
        ...duplicates.map((r) => r.wins),
        provenProfile?.wins ?? 0,
      );
      const losses = Math.max(
        0,
        mineSamePlayer ? (mine?.losses ?? 0) : 0,
        ...duplicates.map((r) => r.losses),
        provenProfile?.losses ?? 0,
      );
      const country =
        provenProfile?.country ??
        args.country ??
        (mineSamePlayer ? mine?.country : undefined) ??
        "BR";
      for (const dup of duplicates) {
        await db.delete(schema.players).where(eq(schema.players.token, dup.token));
      }
      if (mine) {
        await db
          .update(schema.players)
          .set({ name, points, xp, wins, losses, country, updatedAt: now })
          .where(eq(schema.players.token, args.token));
      } else {
        await db.insert(schema.players).values({
          token: args.token,
          name,
          points,
          xp,
          wins,
          losses,
          country,
          createdAt: now,
          updatedAt: now,
        });
      }
      if (provenProfile) {
        const sameName = await sameNameProfiles(ctx, provenProfile.name);
        for (const other of sameName) {
          if (other.xp < xp || other.wins < wins || other.losses < losses) {
            await db
              .update(schema.profiles)
              .set({
                xp: Math.max(other.xp, xp),
                wins: Math.max(other.wins, wins),
                losses: Math.max(other.losses, losses),
                updatedAt: now,
              })
              .where(eq(schema.profiles.profileId, other.profileId));
          }
        }
      }
      ctx.invalidateQueries();
      return buildLeaderboard(ctx, args.token, now, false, name);
    },
  }),

  getLeaderboard: defineDurableAction({
    description:
      "Devolve o top global na ordem dos melhores ranks (jogadores reais de qualquer patente, nome, patente e pontos), a posição de quem pediu e quantos estão online agora.",
    request: z.object({ token: tokenSchema }),
    response: leaderboardSchema,
    async handler(ctx, args): Promise<Leaderboard> {
      const now = Date.now();
      await sweepStaleRankedMatches(ctx, now);
      return buildLeaderboard(ctx, args.token, now);
    },
  }),

  enterProfile: defineDurableAction({
    description:
      "Entrar/Criar Conta com nome de usuário e senha (sem e-mail), antes do menu, na conta própria do Rush Strike Offline: Entrar abre direto o perfil existente com a senha certa em qualquer celular; Criar Conta cria perfil novo já com senha, nascendo do zero (1.000 pontos, Bronze I) — só a conta exata do dono (danielserra) já nasce/recupera verificada, Ouro IV com 2.135 pontos, Nv. 8 (1.200 XP) e ID 10000001, criando ou recuperando com a senha dele. Devolve a chave do perfil pra ficar salva neste aparelho.",
    request: z.object({
      // "login" = Entrar, "register" = Criar Conta
      mode: z.enum(["login", "register"]),
      name: z
        .string()
        .trim()
        .min(2, "O nome de usuário precisa de pelo menos 2 letras.")
        .max(16, "O nome de usuário pode ter no máximo 16 letras."),
      password: z
        .string()
        .min(4, "A senha precisa de pelo menos 4 letras ou números.")
        .max(64, "A senha pode ter no máximo 64 letras ou números."),
      points: z.number().int().min(0).max(100000),
      // token deste aparelho: prova que um registro do ranking com
      // esse nome (ou com ele cortado) é do próprio jogador
      token: tokenSchema.optional(),
      // chave do perfil salva neste aparelho: o cliente só manda
      // a chave do perfil salvo com ESTE nome exato. Prova de
      // posse pra definir a senha de um perfil antigo ainda sem
      // senha no Entrar; pro dono exato salvo aqui, dentro da
      // janela de reparo, também recupera a conta se a linha
      // dela/senha sumiu na cópia velha (v217). Na janela curta
      // da v218 ela nem precisa conferir no servidor: a linha
      // e o registro da chave sumiram, e é o nome exato sem
      // senha definida que reivindica a conta uma vez
      profileKey: profileKeySchema,
    }),
    response: profileSchema,
    // v224: Entrar nunca estoura erro genérico — falha
    // inesperada ou Neon lento demais viram server_loading
    // e a tela tenta de novo sozinha; só o dono exato no
    // ENTRAR dentro da janela de hoje roda no banco local
    // mesmo com a baixa lenta/falhando, restaura a conta
    // dele e espelha pro Neon quando der
    fallback: (args) =>
      serverLoadingProfile(cleanName(args.name), args.points),
    onSlowPull: (args) =>
      args.mode === "login" &&
      isOwnerProfileName(cleanName(args.name)) &&
      Date.now() < OWNER_CLAIM_UNTIL_MS
        ? "proceed"
        : "fallback",
    async handler(ctx, args): Promise<Profile> {
      args.points = normalizePoints(args.points);
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      const name = cleanName(args.name);
      const fail = (
        error: string,
        errorCode: Profile["errorCode"],
        suggestedName: string | null = null,
      ): Profile => ({
        ok: false,
        error,
        errorCode,
        suggestedName,
        profileKey: null,
        name,
        points: args.points,
        rank: rankName(args.points),
        verified: false,
        created: false,
      });
      // abandonou a ranqueada fechando o jogo e voltou: o
      // desconto já vale antes de a entrada devolver os
      // pontos, então a pontuação que aparece já é a nova
      await sweepBeforeProfileEntry(ctx, now);
      // Recuperação simplificada do dono (v223, print das
      // 21:49: aba sem perfil salvo, ENTRAR danielserra =
      // "usuário não encontrado"): só hoje, só ENTRAR, só o
      // nome EXATO dele e só enquanto a marca de uso único
      // não existir. Sem perfil salvo e sem token do aparelho
      // ele recria/restaura a conta, define a senha digitada
      // uma vez e a marca fecha a janela — depois, só senha
      // certa. Nome parecido nunca entra aqui.
      const ownerSimpleClaim =
        args.mode === "login" &&
        isOwnerProfileName(name) &&
        now < OWNER_CLAIM_UNTIL_MS &&
        !(await ownerRepairMarks(ctx)).has(OWNER_SIMPLE_CLAIM_MARK);
      // anti força bruta: tentar senha atrás de senha (ou nome
      // atrás de nome) seguidos espera um pouquinho. A
      // recuperação simplificada acima não conta aqui: ele já
      // tentou entrar várias vezes hoje e travar o Entrar que
      // define a senha uma vez só repetiria o print das 21:49
      if (
        !ownerSimpleClaim &&
        !(await hitRateLimit(
          ctx,
          "open_profile",
          nameKey(name),
          20,
          10 * 60_000,
          now,
        ))
      ) {
        return fail(
          "Muitas tentativas seguidas com esse nome. Espera um pouquinho e tenta de novo!",
          "rate_limited",
        );
      }
      const allProfiles = await db.select().from(schema.profiles);
      const allPlayers = await db.select().from(schema.players);
      const takenNames = [
        ...allProfiles.map((a) => a.name),
        ...allPlayers.map((pl) => pl.name),
      ];
      // v217 (print do dono no Render, 2026-12-28 19:49): perfil
      // salvo danielserra neste celular, ele tocou ENTRAR e caiu
      // na aba CRIAR CONTA com o campo virado danielserra1234 e
      // aviso de nome igual/quase igual ao do ranking. Causa:
      // neste banco só tinha o registro dele no ranking, sem a
      // linha da conta — o Entrar respondeu "usuário não
      // encontrado", a tela trocou sozinha pra Criar Conta e lá
      // a trava anti-imitação tratou o dono exato como imitador
      // e sugeriu danielserra1234. Correção: o cliente só manda
      // profileKey quando o perfil salvo neste aparelho tem
      // ESTE nome exato, e o servidor confere essa chave contra
      // o registro dela em profile_saves (chave emitida pelo
      // servidor, espelhada no Neon): ela precisa estar ligada
      // à conta exata do dono — ou, se a linha da conta caiu na
      // cópia velha (o caso do print), ter prova positiva desse
      // vínculo no histórico guardado (partida no nome dele com
      // esse profile_id, marca de reparo dele, ou token deste
      // aparelho no registro dele do ranking). Chave inventada,
      // chave de outra conta e chave órfã sem vínculo com o
      // dono não recuperam nada. Dentro da janela de reparo, esse
      // perfil salvo do dono exato recupera a conta dele no
      // Entrar (define a senha digitada uma vez se a senha/
      // linha sumiu), sem sugerir nome parecido. Limites: só
      // nome EXATO danielserra, só na janela, e só quando não
      // há senha conferível guardada — hash que confere
      // continua exigindo a senha certa, nunca é redefinido por
      // cima. Nome parecido (danielserra1234 e afins) continua
      // recusado/sugerido pela anti-imitação, sem selo nem
      // pontos dele.
      // v218 (print das 20:11, deploy 6c9f430 já Live): nem a
      // linha da conta nem o registro da chave existiam mais,
      // então a prova acima não tinha onde conferir e o Entrar
      // respondeu "usuário não encontrado" pro próprio dono.
      // A pedido explícito e urgente dele, janela curta de
      // reivindicação só pro nome EXATO danielserra e só
      // enquanto não houver senha definida pra ele (até
      // 2026-12-28 23:59:59 -03): a primeira ação durável já
      // recriou a linha sem senha (repairOwnerMirrorRows) e
      // este Entrar define a senha digitada uma vez e cai no
      // lobby — sem Criar Conta, sem 1234, sem repetir senha.
      // Definiu a senha, a janela fecha na hora; conta com
      // senha nunca é redefinida por ela, nome parecido não
      // ganha nada e, vencido o prazo, volta a exigência
      // normal. Ele entra imediatamente depois do deploy e
      // não compartilha o link antes disso.
      let ownerSavedOnDevice = false;
      if (
        isOwnerProfileName(name) &&
        now < OWNER_RECOVERY_UNTIL_MS &&
        args.profileKey
      ) {
        const savedKeyRow = await savedKeyRowFor(ctx, args.profileKey);
        if (savedKeyRow) {
          const linkedProfile = allProfiles.find(
            (a) => a.profileId === savedKeyRow.profileId,
          );
          if (linkedProfile) {
            ownerSavedOnDevice = isOwnerProfileName(linkedProfile.name);
          } else {
            // perfil da chave sumiu deste banco (o print): a
            // chave órfã só vale com prova positiva ligando ela
            // à conta exata do dono — partida ranqueada
            // registrada com esse profile_id no nome dele, marca
            // de reparo desse profile_id, ou o token deste
            // aparelho batendo com o registro dele no ranking.
            // Chave órfã sem esse vínculo (de outra conta que
            // sumiu, por exemplo) não recupera nada, e partida
            // dela em outro nome barra de vez
            const matchRows = await db.select().from(schema.rankedMatches);
            const marks = await ownerRepairMarks(ctx);
            const tiedToOwner =
              matchRows.some(
                (r) =>
                  r.profileId === savedKeyRow.profileId &&
                  r.name !== null &&
                  isOwnerProfileName(r.name),
              ) ||
              marks.has(`profile:${savedKeyRow.profileId}`) ||
              (args.token !== undefined &&
                allPlayers.some(
                  (pl) =>
                    isOwnerProfileName(pl.name) && pl.token === args.token,
                ));
            const tiedToOther = matchRows.some(
              (r) =>
                r.profileId === savedKeyRow.profileId &&
                r.name !== null &&
                !isOwnerProfileName(r.name),
            );
            ownerSavedOnDevice = tiedToOwner && !tiedToOther;
          }
        }
      }
      // Prova do aparelho pra janela curta de hoje (v222):
      // só saber o nome público danielserra NÃO reivindica a
      // conta. Quem reivindica é o celular onde o perfil
      // exato dele tá salvo (o cliente só manda a chave do
      // perfil salvo com este nome) E o token deste aparelho
      // batendo com o registro dele no ranking — token é
      // sorteado no aparelho, guardado no servidor e não
      // aparece pra ninguém; chave inventada sem o token
      // certo não prova nada, e sem registro dele no ranking
      // a janela não reivindica (vale chave salva validada
      // no servidor ou o dono dentro do app). Link aberto em
      // outro celular, sem o perfil salvo dele, não define
      // senha nenhuma;
      // com o hash guardado, nem janela precisa: entra com a
      // senha que ele já definiu, em qualquer aparelho.
      const ownerExactPlayerRows = allPlayers.filter((pl) =>
        isOwnerProfileName(pl.name),
      );
      const claimDeviceProof =
        ownerSavedOnDevice ||
        (!!args.profileKey &&
          args.token !== undefined &&
          ownerExactPlayerRows.some((pl) => pl.token === args.token));
      // Nome que já tem perfil: Entrar abre com a senha certa
      // (em qualquer celular) e continua de onde estava
      // (patente, pontos, XP, histórico, visuais, ajustes e
      // HUD preservados, sem resetar nada). Perfil antigo
      // ainda sem senha define a senha em Criar Conta com o
      // mesmo nome, só provando a posse pela sessão salva no
      // aparelho dele — só saber o nome NÃO abre nem toma o
      // perfil de ninguém, porque o nome aparece no ranking.
      // A conta verificada do dono (danielserra) entra em
      // qualquer lugar — dentro da Muse e no link público
      // (Render/Fly) — com a senha certa dela ou a chave salva
      // no aparelho dele; sem prova, ninguém se passa por ele,
      // e nome parecido não ganha selo nenhum.
      const sameName = allProfiles.filter(
        (a) => nameKey(a.name) === nameKey(name),
      );
      if (sameName.length > 0) {
        const verifiedProfile = sameName.find((a) => a.verified === 1);
        const proofProfile = await profileByKey(
          ctx,
          args.profileKey,
        );
        // Recuperação da conta do dono: só pro nome EXATO dele,
        // só enquanto a conta não tiver senha conferível, e só
        // com prova de posse DE VERDADE — chave salva validada
        // no servidor como sendo desta conta, ou ele abrindo
        // como dono dentro do app. Só apresentar uma chave
        // qualquer NÃO prova nada (v215: presença de chave
        // inventada não recupera conta de ninguém, nem a dele).
        // Com a prova, a senha digitada no Entrar vira a senha
        // da conta e restaura verificado/Ouro IV mínimo
        // coerente, subindo pro Neon na mesma ação durável —
        // sem Criar Conta nem repetir a senha. Conta verificada
        // com senha só abre com a senha certa dela. Nenhuma
        // outra conta ganha nada com isso.
        // v218: reivindicação da conta apagada — nome EXATO,
        // janela curta aberta e NENHUMA linha dele com senha
        // definida (a recriada pela primeira ação durável vem
        // sem senha). É só neste estado que o Entrar define a
        // senha digitada sem a chave registrada; definiu,
        // fechou, e o próximo Entrar exige essa senha.
        const ownerClaim =
          // v223: recuperação simplificada de hoje — nome
          // exato no ENTRAR, sem perfil salvo/token, define a
          // senha digitada uma vez (marca fecha a janela),
          // tenha a linha sumido, esteja sem senha ou com um
          // hash que não é mais o dele
          ownerSimpleClaim ||
          (isOwnerProfileName(name) &&
            now < OWNER_CLAIM_UNTIL_MS &&
            claimDeviceProof &&
            !sameName.some((a) => a.passwordHash));
        const ownerRecovery =
          isOwnerProfileName(name) &&
          now < OWNER_RECOVERY_UNTIL_MS &&
          (ctx.viewer?.isOwner === true ||
            (proofProfile !== null &&
              sameName.some((a) => a.profileId === proofProfile.profileId))) &&
          // fecha assim que a conta recuperada tiver senha:
          // verificada com senha só abre com a senha dela
          !(verifiedProfile && sameName.some((a) => a.passwordHash));
        const provenOwner =
          ownerRecovery ||
          ownerClaim ||
          (isOwnerProfileName(name) && ctx.viewer?.isOwner === true) ||
          (proofProfile !== null &&
            sameName.some((a) => a.profileId === proofProfile.profileId));
        let profile =
          verifiedProfile ??
          sameName.reduce((best, a) => (a.points > best.points ? a : best));
        // perfis repetidos do mesmo nome (de antes de o nome
        // ser único): a senha vale se bater com qualquer um
        // deles, e depois fica igualada em todos
        const passwordRows = sameName.filter((a) => a.passwordHash);
        const openExisting = async (
          passwordDefined = false,
        ): Promise<Profile> => {
          // só chega aqui quem provou a posse DE VERDADE
          // (v216): senha certa no Entrar, sessão salva
          // validada como sendo desta conta, ou dono no app —
          // ou a reivindicação curta da v218 definindo a senha
          // da conta exata recriada sem senha. A conta do dono
          // restaura selo, XP e patente na hora, uma vez só
          // (marca de reparo; na reivindicação o piso vale
          // neste Entrar e fecha com a senha definida), sem a
          // trava de data que bloqueava a conta resetada no
          // Render mesmo com a senha certa — Entrar entra
          // direto, sem Criar Conta nem repetir a senha
          if (ownerSimpleClaim) {
            // v223: este Entrar é a recuperação simplificada
            // de hoje (nome exato, sem perfil salvo/token).
            // Restaura só a conta dele no estado que ele
            // confirmou — Ouro IV 2.135, verificado, 1.200 XP
            // (Nv. 7), 7 vitórias/0 derrotas, ID 10000001 se
            // estiver livre ou já for dele — sem rebaixar
            // valor maior já provado, e grava a marca de uso
            // único que fecha a janela na hora. Conta, marca
            // e registro do ranking sobem pro Neon no
            // neonPush desta mesma ação durável; depois,
            // só a senha certa abre.
            const ownerIdFree = !allProfiles.some(
              (a) =>
                a.playerId === OWNER_PLAYER_ID &&
                !isOwnerProfileName(a.name),
            );
            const restoredPoints = Math.max(
              OWNER_RESTORE_POINTS,
              ...sameName.map((a) => normalizePoints(a.points)),
              ...ownerExactPlayerRows.map((p) =>
                normalizePoints(p.points),
              ),
            );
            const restoredXp = Math.max(
              OWNER_RESTORE_XP,
              ...sameName.map((a) => a.xp),
              ...ownerExactPlayerRows.map((p) => p.xp),
            );
            const restoredWins = Math.max(
              OWNER_RESTORE_WINS,
              ...sameName.map((a) => a.wins),
              ...ownerExactPlayerRows.map((p) => p.wins),
            );
            for (const other of sameName) {
              other.verified = 1;
              other.points = restoredPoints;
              other.xp = restoredXp;
              other.wins = restoredWins;
              other.losses = 0;
              if (ownerIdFree) other.playerId = OWNER_PLAYER_ID;
              other.updatedAt = now;
              await db
                .update(schema.profiles)
                .set({
                  verified: 1,
                  points: restoredPoints,
                  xp: restoredXp,
                  wins: restoredWins,
                  losses: 0,
                  ...(ownerIdFree
                    ? { playerId: OWNER_PLAYER_ID }
                    : {}),
                  updatedAt: now,
                })
                .where(
                  eq(schema.profiles.profileId, other.profileId),
                );
            }
            for (const player of ownerExactPlayerRows) {
              await db
                .update(schema.players)
                .set({
                  points: restoredPoints,
                  xp: restoredXp,
                  wins: restoredWins,
                  losses: 0,
                  updatedAt: now,
                })
                .where(eq(schema.players.token, player.token));
            }
            profile = {
              ...profile,
              verified: 1,
              points: restoredPoints,
              xp: restoredXp,
              wins: restoredWins,
              losses: 0,
              playerId: ownerIdFree
                ? OWNER_PLAYER_ID
                : profile.playerId,
              updatedAt: now,
            };
            await markOwnerRepaired(
              ctx,
              [OWNER_SIMPLE_CLAIM_MARK],
              now,
            );
          }
          profile = await restoreOwnerProfile(
            ctx,
            profile,
            now,
            true,
            // piso Ouro IV neste Entrar só na recuperação de
            // hoje (v223, marca fecha a janela) ou definindo
            // a senha na reivindicação antiga; depois da
            // marca/prazo, derrota de verdade vale normalmente
            ownerSimpleClaim || (passwordDefined && ownerClaim),
          );
          const points = await mergedProfilePoints(ctx, profile);
          const profileKey = await issueSave(ctx, profile);
          ctx.invalidateQueries();
          return {
            ok: true,
            error: null,
            profileKey,
            name: profile.name,
            points,
            rank: rankName(points),
            verified: profile.verified === 1,
            playerId:
              profile.playerId ??
              sameName.find((a) => a.playerId !== null)?.playerId ??
              null,
            xp: profile.xp,
            wins: profile.wins,
            losses: profile.losses,
            country: profile.country,
            avatarUrl: await avatarUrlOf(ctx, profile.avatarBlobKey),
            created: false,
            claimed: true,
            hasPassword: true,
            passwordDefined,
          };
        };
        if (args.mode === "login") {
          // Entrar direto (v215): conta existente com a senha
          // certa entra aqui, sem Criar Conta e sem repetir a
          // senha. Se a conta ainda não tem senha conferível
          // neste banco (perfil antigo sem senha, senha apagada
          // por cópia velha do espelho, hash que não confere)
          // mas a posse tá provada neste aparelho (chave salva
          // dele, dono no app, recuperação do dono), a senha
          // digitada no Entrar vira a senha da conta e ele
          // entra na hora — mesma prova que Criar Conta
          // pedia, sem a volta extra. Sem prova, nada muda:
          // ninguém define senha de conta alheia só sabendo o
          // nome, e senha errada continua sendo senha errada
          // (nunca redefine por cima de hash que confere).
          const definePasswordAndEnter = async (): Promise<Profile> => {
            const passwordHash = await hashPassword(args.password);
            for (const other of sameName) {
              await db
                .update(schema.profiles)
                .set({ passwordHash, updatedAt: now })
                .where(eq(schema.profiles.profileId, other.profileId));
            }
            return openExisting(true);
          };
          if (passwordRows.length === 0) {
            // sem senha guardada (apagada pela cópia velha ou
            // perfil antigo): posse provada — ou, pro dono
            // exato, perfil salvo neste aparelho dentro da
            // janela de reparo (v217) — define a senha
            // digitada no Entrar uma vez e entra direto
            if (provenOwner || ownerSavedOnDevice) {
              return definePasswordAndEnter();
            }
            return fail(
              `O nome ${profile.name} já tem perfil, mas ainda não tem senha definida. A senha só pode ser definida no celular onde esse perfil tá salvo. Se esse perfil não é teu, cria tua conta com outro nome.`,
              "password_not_set",
            );
          }
          let matchedHash: string | null = null;
          let unsupportedHash = false;
          for (const row of passwordRows) {
            const verdict = await verifyPassword(
              args.password,
              row.passwordHash,
            );
            if (verdict === "ok") {
              matchedHash = row.passwordHash;
              break;
            }
            if (verdict === "unsupported") unsupportedHash = true;
          }
          if (
            !matchedHash &&
            unsupportedHash &&
            (provenOwner || ownerSavedOnDevice)
          ) {
            // hash que não dá pra conferir aqui, mas a posse
            // tá provada neste aparelho: define a senha
            // digitada e entra direto, sem perder nada
            return definePasswordAndEnter();
          }
          if (!matchedHash) {
            // v223: recuperação simplificada de hoje — o hash
            // guardado não bate com a senha que ele digitou
            // (conta que sumiu/voltou entre deploys), então
            // esta senha digitada vira a senha da conta dele
            // uma vez, a marca fecha a janela e ele cai no
            // lobby. Depois, senha errada volta a ser senha
            // errada pra todo mundo, inclusive pra ele.
            if (ownerSimpleClaim) {
              return definePasswordAndEnter();
            }
            return fail(
              `Senha errada pro nome ${profile.name}. O nome tá certo — confere a senha e tenta de novo!`,
              "wrong_password",
            );
          }
          // senha certa: iguala o hash em todas as linhas do
          // nome e, se ele era de voltas antigas (ex.: 120.000
          // da v182), regrava nas voltas atuais pra próxima
          // entrada conferir direto em qualquer servidor
          const matchedIterations = Number(matchedHash.split("$")[1] ?? 0);
          const hashToSave =
            matchedIterations === PASSWORD_ITERATIONS
              ? matchedHash
              : await hashPassword(args.password);
          for (const other of sameName) {
            if (other.passwordHash !== hashToSave) {
              await db
                .update(schema.profiles)
                .set({ passwordHash: hashToSave, updatedAt: now })
                .where(eq(schema.profiles.profileId, other.profileId));
            }
          }
          return openExisting();
        }
        // Criar Conta com nome que já tem perfil: só define
        // (ou troca, se esqueceu) a senha quem prova a posse
        // pela sessão salva neste aparelho — ou o dono dentro
        // do app dele, pro nome verificado. Dono exato salvo
        // neste aparelho sem senha guardada, na janela de
        // reparo (v217), também define e entra na conta dele
        // aqui — nunca recebe sugestão de nome parecido. Com
        // senha guardada, vale o Entrar com a senha certa.
        if (
          !provenOwner &&
          !(ownerSavedOnDevice && passwordRows.length === 0)
        ) {
          if (passwordRows.length > 0) {
            return fail(
              `O nome ${profile.name} já tem conta com senha. Toca em Entrar e usa tua senha pra abrir teu perfil.`,
              "password_exists",
            );
          }
          const suggestedName = suggestFreeName(name, takenNames);
          return fail(
            `O nome ${profile.name} já é de um perfil salvo em outro celular e ainda não tem senha, então não dá pra definir a senha dele aqui — é pra ninguém pegar o perfil de outro jogador.${suggestedName ? ` Já deixei o nome ${suggestedName} no campo pra ti: toca em CRIAR CONTA pra criar tua conta com ele!` : " Escolhe um nome novo pra criar tua conta!"}`,
            "name_taken",
            suggestedName,
          );
        }
        const passwordHash = await hashPassword(args.password);
        for (const other of sameName) {
          await db
            .update(schema.profiles)
            .set({ passwordHash, updatedAt: now })
            .where(eq(schema.profiles.profileId, other.profileId));
        }
        return openExisting(true);
      }
      // conta do dono que não existe neste banco (Render/Neon
      // novo, ou linha apagada pela cópia velha — o print da
      // v217, em que só o nome dele tinha sobrado no ranking):
      // ele mesmo, abrindo como dono dentro do app, OU o perfil
      // exato danielserra salvo neste aparelho dentro da janela
      // de reparo, recria/recupera a conta verificada dele — no
      // Entrar também, definindo a senha digitada uma vez, sem
      // ir em Criar Conta repetir a senha e sem a trava
      // anti-imitação sugerir danielserra1234 pro dono. Sem o
      // perfil salvo neste aparelho e fora do app, só digitar
      // o nome dele NÃO cria nem recupera conta verificada pra
      // ninguém, e nome parecido continua recusado abaixo.
      // v218: a linha e o registro da chave sumiram de vez
      // (print das 20:11) e a primeira ação durável já recria
      // a linha sem senha antes deste handler; se ela ainda
      // não tiver sido recriada (reparo já encerrado neste
      // processo ou falha passageira), a janela curta de
      // reivindicação — pedido explícito do dono, só nome
      // exato, só até 2026-12-28 23:59:59 -03 e fechando com
      // a senha definida aqui — recria e entra neste Entrar,
      // no mínimo coerente, sem Criar Conta nem 1234.
      const ownerRecovery =
        isOwnerProfileName(name) &&
        ctx.viewer?.isOwner === true &&
        now < OWNER_RECOVERY_UNTIL_MS;
      const ownerClaimRecovery =
        // v223: nome exato no ENTRAR de hoje recria a conta
        // mesmo sem perfil salvo/token (print das 21:49)
        ownerSimpleClaim ||
        (isOwnerProfileName(name) &&
          now < OWNER_CLAIM_UNTIL_MS &&
          claimDeviceProof);
      const ownerSavedRecovery = ownerSavedOnDevice || ownerClaimRecovery;
      // Rush Strike Offline (pedido do dono, 2026-12-29): a
      // conta exata danielserra ainda não existe neste banco —
      // ele recupera no Entrar com a senha dele (a digitada
      // vira a senha da conta) ou cria em Criar Conta, e já
      // entra verificado, Ouro IV 2.135 pontos, Nv. 8, ID
      // 10000001. Depois de definida a senha, só ela abre a
      // conta. Nome parecido continua usuário não encontrado
      // no Entrar e conta comum (Bronze I) no Criar Conta.
      const ownerOfflineClaim = isOwnerProfileName(name);
      // Entrar com nome que não tem perfil: usuário não
      // encontrado, sem rodeio — a tela fica no Entrar (v217:
      // nunca troca sozinha pra Criar Conta) e quem quiser
      // criar conta toca na aba Criar Conta
      if (
        args.mode === "login" &&
        !ownerRecovery &&
        !ownerSavedRecovery &&
        !ownerOfflineClaim
      ) {
        return fail(
          `Usuário não encontrado: não tem conta com o nome ${name}. Confere o nome ou toca em Criar Conta pra criar a tua!`,
          "user_not_found",
        );
      }
      // Nome quase igual ao de quem já tá no ranking não cria
      // conta nova, em nenhuma direção: nem o nome cortado de um
      // perfil/jogador, nem o nome de um jogador estendido por
      // 1-3 letras. Também não cria conta com o nome exato de um
      // registro do ranking de outro aparelho. A exceção é o
      // próprio jogador: se todos os registros com esse nome (ou
      // com ele cortado) são deste aparelho (mesmo token), ele só
      // tá criando a conta do nome que já usa. Quem é novo
      // recebe um nome livre parecido já preenchido na tela.
      const truncatedOfSomeone =
        allProfiles.some((a) => isTruncatedVariant(name, a.name)) ||
        allPlayers.some((pl) => isTruncatedVariant(name, pl.name));
      const extendsProfile = allProfiles.some((a) =>
        isTruncatedVariant(a.name, name),
      );
      const relatedPlayers = allPlayers.filter(
        (pl) =>
          nameKey(pl.name) === nameKey(name) ||
          isTruncatedVariant(pl.name, name),
      );
      const ownsRelatedPlayers = relatedPlayers.every(
        (pl) => args.token !== undefined && pl.token === args.token,
      );
      // Anti-hacker: perfil novo não nasce com ponto inventado. O
      // total inicial é o que o servidor já conhece deste aparelho
      // (registro do ranking dele) mais no máximo o ganho de uma
      // partida — ou, sem registro nenhum, no máximo um ganho acima
      // dos 1.000 iniciais.
      const knownPoints =
        relatedPlayers.length > 0 && ownsRelatedPlayers
          ? Math.max(...relatedPlayers.map((pl) => normalizePoints(pl.points)))
          : START_POINTS;
      args.points = Math.max(
        knownPoints,
        clampPointsDelta(knownPoints, args.points),
      );
      if (
        !ownerRecovery &&
        !ownerSavedRecovery &&
        !ownerOfflineClaim &&
        (truncatedOfSomeone ||
          extendsProfile ||
          (relatedPlayers.length > 0 && !ownsRelatedPlayers))
      ) {
        const suggestedName = suggestFreeName(name, takenNames);
        return fail(
          `O nome ${name} é igual ou quase igual ao de um jogador que já tá no ranking!${suggestedName ? ` Já deixei o nome ${suggestedName} no campo pra ti — é só tocar em CRIAR CONTA pra criar tua conta com ele, ou mudar o nome do teu jeito.` : " Escolhe um nome bem diferente pra criar tua conta."}`,
          "name_taken",
          suggestedName,
        );
      }
      // anti-spam de contas: criar conta atrás de conta com o
      // mesmo aparelho é bloqueado por um tempo. Tentativa
      // recusada na validação acima não conta — só a conta
      // criada de verdade conta, na hora de gravar.
      const subject = args.token ?? nameKey(name);
      if (
        // recuperação do dono no Entrar não é spam de conta
        // nova: não trava nas tentativas que ele já fez hoje
        !ownerSavedRecovery &&
        !ownerOfflineClaim &&
        (!(await peekRateLimit(ctx, "create_profile_key", subject, 10, 60 * 60_000, now)) ||
          !(await hitRateLimit(ctx, "create_profile_key", subject, 10, 60 * 60_000, now)))
      ) {
        return fail(
          "Muitas contas criadas seguidas neste aparelho. Espera um pouquinho e tenta de novo!",
          "rate_limited",
        );
      }
      // conta nova já nasce com a senha guardada só como hash
      const newPasswordHash = await hashPassword(args.password);
      for (let attempt = 0; attempt < 12; attempt++) {
        // ID interno do perfil novo (nunca mostrado pro
        // jogador): sorteado na hora, só conferido contra
        // colisão e gravado como está; abrir o perfil depois
        // usa esse ID gravado, nunca um novo cálculo daqui
        const profileId = await newProfileId(
          `${randomProfileCode()}-${randomProfileCode()}`,
        );
        const existing = await db
          .select()
          .from(schema.profiles)
          .where(eq(schema.profiles.profileId, profileId))
          .limit(1);
        if (existing[0]) continue;
        // conta nova só nasce verificada se for o nome exato
        // do dono (danielserra) criando/recuperando com a
        // senha dele neste jogo (ver OFFLINE_OWNER_MARK).
        // Nome parecido nunca entra neste caminho:
        // selo/pontos não vazam pra danielserra1234 nem pra
        // outra conta, que nasce Bronze I sem selo.
        const ownerCreating = ownerOfflineClaim;
        // histórico da recuperação só dos registros do nome
        // EXATO dele no ranking — registro de nome parecido
        // não entra nem sai daqui
        // Rush Strike Offline: conta nova nasce do zero
        // (1.000 pontos, Bronze I, 0 XP, 0 vitórias/derrotas)
        // pra todo mundo — menos a conta exata do dono, que a
        // pedido dele já nasce/recupera com o estado dele:
        // verificado, Ouro IV 2.135 pontos, 1.200 XP (Nv. 8),
        // 7 vitórias/0 derrotas, ID 10000001.
        const startPoints = ownerCreating
          ? OWNER_RESTORE_POINTS
          : START_POINTS;
        if (ownerCreating) {
          // ID 10000001 é só dele: se outra conta pegou antes
          // neste banco, ela ganha o próximo livre aqui
          await claimOwnerPlayerId(ctx, now);
        }
        const profile: ProfileRow = {
          profileId,
          name,
          passwordHash: newPasswordHash,
          points: startPoints,
          xp: ownerCreating ? OWNER_RESTORE_XP : 0,
          wins: ownerCreating ? OWNER_RESTORE_WINS : 0,
          losses: 0,
          country: "BR",
          verified: ownerCreating ? 1 : 0,
          // ID do jogador já nasce com a conta nova: próximo
          // número livre depois dos IDs que já existem e nunca
          // muda depois. A conta do dono fica com 10000001 se
          // estiver livre.
          playerId: ownerCreating
            ? OWNER_PLAYER_ID
            : // 10000001 é reservado pro dono: outra conta
              // começa do 10000002 pra frente
              Math.max(
                PLAYER_ID_START,
                ...allProfiles.map((a) => a.playerId ?? 0),
              ) + 1,
          avatarBlobKey: null,
          setWeapon: null,
          setRedWeapon: null,
          setFps: null,
          setQuality: null,
          setShowFps: null,
          setMusicOn: null,
          setArena: null,
          setCharacter: null,
          setRedCharacter: null,
          setSkin: null,
          setDifficulty: null,
          setControlsOpacity: null,
          createdAt: now,
          updatedAt: now,
        };
        await db.insert(schema.profiles).values(profile);
        if (ownerCreating) {
          // conta recuperada já nasce reparada e marcada
          // (v216): piso não levanta de novo depois de derrota
          await markOwnerRepaired(
            ctx,
            [
              `profile:${profile.profileId}`,
              ...relatedPlayers
                .filter((pl) => isOwnerProfileName(pl.name))
                .map((pl) => `player:${pl.token}`),
              // v223: marca de uso único fecha a janela da
              // recuperação simplificada neste Entrar
              ...(ownerSimpleClaim ? [OWNER_SIMPLE_CLAIM_MARK] : []),
              // piso do dono neste jogo já aplicado na
              // criação/recuperação: derrota depois vale
              OFFLINE_OWNER_MARK,
            ],
            now,
          );
          offlineOwnerFloorApplied = true;
          // o registro dele no ranking (resetado no Neon)
          // acompanha a recuperação na mesma ação, pra subir
          // pro Neon junto com o perfil
          for (const pl of relatedPlayers) {
            if (!isOwnerProfileName(pl.name)) continue;
            await db
              .update(schema.players)
              .set({
                points: Math.max(startPoints, normalizePoints(pl.points)),
                xp: Math.max(profile.xp, pl.xp),
                wins: Math.max(profile.wins, pl.wins),
                // derrotas preservadas (v216), menos o 0D
                // confirmado na recuperação de hoje (v223)
                losses: ownerCreating
                  ? 0
                  : Math.max(profile.losses, pl.losses),
                updatedAt: now,
              })
              .where(eq(schema.players.token, pl.token));
          }
        }
        const profileKey = await issueSave(ctx, profile);
        ctx.invalidateQueries();
        return {
          ok: true,
          error: null,
          profileKey,
          name,
          points: startPoints,
          rank: rankName(startPoints),
          verified: ownerCreating,
          playerId: profile.playerId,
          xp: profile.xp,
          wins: profile.wins,
          losses: profile.losses,
          country: profile.country,
          avatarUrl: null,
          // recuperação do dono (v217/v218) não é conta nova:
          // é a conta exata dele voltando com a senha digitada
          // definida uma vez — a tela avisa isso, sem mandar
          // criar outra conta nem repetir a senha, e cai no
          // lobby já com o mínimo coerente restaurado
          created:
            !ownerSavedRecovery &&
            !(ownerOfflineClaim && args.mode === "login"),
          hasPassword: true,
          passwordDefined:
            ownerSavedRecovery ||
            (ownerOfflineClaim && args.mode === "login"),
        };
      }
      return fail("Não consegui criar tua conta agora. Tenta de novo!", null);
    },
  }),

  refreshProfile: defineDurableAction({
    description:
      "Busca o perfil provado pela chave do perfil salva neste aparelho e devolve nome, pontos, rank e se ele já tem senha (perfil antigo sem senha define a dele no Entrar, sem repetir); a conta verificada do dono abre com a chave salva dele dentro ou fora do app.",
    request: z.object({
      profileKey: profileKeySchema,
    }),
    response: profileSchema,
    // v224: perfil salvo também nunca estoura erro genérico
    fallback: () => serverLoadingProfile("", START_POINTS),
    async handler(ctx, args): Promise<Profile> {
      // abandonou a ranqueada fechando o jogo e voltou: o
      // desconto já vale antes de o perfil devolver os pontos,
      // então a pontuação que aparece já é a nova, descontada
      await sweepBeforeProfileEntry(ctx, Date.now());
      const bySave = await profileByKeyRaw(
        ctx,
        args.profileKey,
      );
      if (bySave) {
        const points = await mergedProfilePoints(ctx, bySave);
        // perfil repetido do mesmo nome pode já ter a senha
        // definida numa das linhas: vale qualquer uma
        const sameName = await sameNameProfiles(ctx, bySave.name);
        return {
          ok: true,
          error: null,
          profileKey: args.profileKey ?? null,
          name: bySave.name,
          points,
          rank: rankName(points),
          verified: bySave.verified === 1,
          playerId:
            bySave.playerId ??
            sameName.find((a) => a.playerId !== null)?.playerId ??
            null,
          xp: Math.max(bySave.xp, ...sameName.map((a) => a.xp)),
          wins: Math.max(bySave.wins, ...sameName.map((a) => a.wins)),
          losses: Math.max(bySave.losses, ...sameName.map((a) => a.losses)),
          country: bySave.country,
          avatarUrl: await avatarUrlOf(ctx, bySave.avatarBlobKey),
          created: false,
          hasPassword: sameName.some((a) => a.passwordHash),
        };
      }
      return {
        ok: false,
        error:
          "O perfil salvo neste celular não conferiu no servidor. Entra com teu nome e senha, ou cria tua conta — nada foi apagado.",
        profileKey: null,
        name: "",
        points: START_POINTS,
        rank: rankName(START_POINTS),
        verified: false,
        created: false,
      };
    },
  }),

  forgetProfile: defineDurableAction({
    description:
      "Remove um perfil deste aparelho: apaga a chave do perfil dele no servidor e a cópia salva aqui sai da lista (os outros perfis deste celular e os HUDs deles não são tocados).",
    request: z.object({
      profileKey: z.string().trim().min(8).max(128),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // apaga a linha da chave tanto no prefixo novo quanto no
      // antigo (perfil que ainda não abriu depois da troca)
      for (const keyHash of [
        await hashProfileKey(args.profileKey),
        await hashProfileKeyLegacy(args.profileKey),
      ]) {
        await db
          .delete(schema.savedProfileKeys)
          .where(eq(schema.savedProfileKeys.keyHash, keyHash));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  saveProfile: defineDurableAction({
    description:
      "Salva os pontos atuais no perfil aberto do jogador, pra patente ficar guardada no servidor.",
    request: z.object({
      profileKey: profileKeySchema,
      points: z.number().int().min(0).max(100000),
    }),
    response: z.object({ ok: z.boolean(), points: z.number() }),
    async handler(ctx, args) {
      args.points = normalizePoints(args.points);
      const db = ctx.db<typeof schema>();
      const profile = await profileByProof(ctx, {
        profileKey: args.profileKey,
      });
      if (!profile) return { ok: false, points: args.points };
      const now = Date.now();
      // anti-spam de salvamento
      if (!(await hitRateLimit(ctx, "save_profile", profile.profileId, 40, 60_000, now))) {
        return { ok: false, points: normalizePoints(profile.points) };
      }
      // Anti-hacker de pontos, igual ao ranking: comparado com o
      // total que o perfil já tem no servidor, o total mandado só
      // sobe o ganho de uma partida da patente atual (e ganho novo
      // atrás de ganho em segundos espera o próximo sync) e só
      // desce a perda de uma partida. Salto impossível é cortado.
      const sameName = await sameNameProfiles(ctx, profile.name);
      const prevPoints = Math.max(
        normalizePoints(profile.points),
        ...sameName.map((a) => normalizePoints(a.points)),
      );
      let points = clampPointsDelta(prevPoints, args.points);
      if (points > prevPoints) {
        const gainOk = await pointsGainAllowed(
          ctx,
          "points_up_profile_total", profile.profileId,
          now,
        );
        if (!gainOk) points = prevPoints;
      }
      // total de antes do abandono não ressuscita o desconto
      if (
        points > prevPoints &&
        (await recentForfeitBlocksRaise(ctx, "", profile, now))
      ) {
        points = prevPoints;
      }
      // salva em todas os perfis do mesmo nome: entrar com
      // qualquer uma delas mostra a mesma patente/pontos
      for (const other of sameName) {
        await db
          .update(schema.profiles)
          .set({ points, updatedAt: now })
          .where(eq(schema.profiles.profileId, other.profileId));
      }
      ctx.invalidateQueries();
      return { ok: true, points };
    },
  }),

  setCountry: defineDurableAction({
    description:
      "Salva o país do perfil do jogador (escolhido na tela do perfil) no perfil e no registro dele no ranking.",
    request: z.object({
      token: tokenSchema,
      country: countrySchema,
      profileKey: profileKeySchema,
    }),
    response: z.object({ ok: z.boolean(), country: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      if (!(await hitRateLimit(ctx, "set_country", args.token, 20, 60_000, now))) {
        return { ok: false, country: args.country };
      }
      const profile = await profileByProof(ctx, {
        profileKey: args.profileKey,
      });
      let saved = false;
      if (profile) {
        const sameName = await sameNameProfiles(ctx, profile.name);
        for (const other of sameName.length > 0 ? sameName : [profile]) {
          await db
            .update(schema.profiles)
            .set({ country: args.country, updatedAt: now })
            .where(eq(schema.profiles.profileId, other.profileId));
        }
        // registros do ranking do nome do perfil acompanham
        const playerRows = await db.select().from(schema.players);
        for (const row of playerRows) {
          if (
            (row.token === args.token &&
              isSamePlayerName(row.name, profile.name)) ||
            nameKey(row.name) === nameKey(profile.name)
          ) {
            await db
              .update(schema.players)
              .set({ country: args.country, updatedAt: now })
              .where(eq(schema.players.token, row.token));
          }
        }
        saved = true;
      } else {
        const updated = await db
          .update(schema.players)
          .set({ country: args.country, updatedAt: now })
          .where(eq(schema.players.token, args.token))
          .returning({ token: schema.players.token });
        saved = updated.length > 0;
      }
      ctx.invalidateQueries();
      return { ok: saved, country: args.country };
    },
  }),

  getProfileSettings: defineDurableAction({
    description:
      "Devolve os ajustes salvos no perfil do jogador (arma, arena, FPS, gráficos Baixo/Alto, música, personagem, skin, layout e transparência dos botões), provado pela chave do perfil dele; sem chave do perfil válida ou sem ajuste salvo devolve null.",
    request: z.object({ profileKey: profileKeySchema }),
    response: z.object({ settings: profileSettingsSchema.nullable() }),
    async handler(ctx, args) {
      const profile = await profileByKey(ctx, args.profileKey);
      if (!profile) return { settings: null };
      return { settings: await profileSettingsOf(ctx, profile) };
    },
  }),
  saveProfileSettings: defineDurableAction({
    description:
      "Guarda os ajustes do jogador nas colunas do perfil dele, provado pela chave do perfil dele.",
    request: z.object({
      profileKey: profileKeySchema,
      settings: profileSettingsSchema,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const profile = await profileByKey(ctx, args.profileKey);
      if (!profile) return { ok: false };
      const now = Date.now();
      if (
        !(await hitRateLimit(
          ctx,
          "profile_settings",
          profile.profileId,
          120,
          60_000,
          now,
        ))
      ) {
        return { ok: false };
      }
      const db = ctx.db<typeof schema>();
      const st = args.settings;
      await db
        .update(schema.profiles)
        .set({
          setWeapon: st.weapon,
          setRedWeapon: st.redWeapon,
          setFps: st.fps,
          setQuality: st.graphics,
          setShowFps: st.showFps ? 1 : 0,
          setMusicOn: st.musicOn ? 1 : 0,
          setArena: st.arena,
          setCharacter: st.character,
          setRedCharacter: st.redCharacter,
          setSkin: st.skin,
          setDifficulty: st.difficulty,
          setControlsOpacity: st.controlsOpacity,
          updatedAt: now,
        })
        .where(eq(schema.profiles.profileId, profile.profileId));
      // layout dos botões: uma linha por botão em
      // profile_control_spots; sem layout, apaga as linhas
      await db
        .delete(schema.profileControlSpots)
        .where(
          eq(schema.profileControlSpots.profileId, profile.profileId),
        );
      if (st.controlsLayout) {
        const layout = st.controlsLayout;
        await db.insert(schema.profileControlSpots).values(
          (["joy", "fire", "shield", "kit", "grenade"] as const).map(
            (control) => ({
              profileId: profile.profileId,
              control,
              x: layout[control].x,
              y: layout[control].y,
              scale: layout[control].scale,
            }),
          ),
        );
      }
      return { ok: true };
    },
  }),

  setAvatarPhoto: defineDurableAction({
    description:
      "Guarda a foto de perfil pública do jogador (JPEG quadrado comprimido no aparelho) no perfil provado pela chave do perfil dele; aparece pra todo mundo no banner, perfil, Top Regional e partida online. Ninguém troca a foto de outro perfil.",
    request: z.object({
      profileKey: z.string().trim().min(8).max(128),
      // JPEG quadrado em base64 (o jogo corta e comprime pra
      // 256×256 antes de mandar)
      imageBase64: z.string().min(100).max(220_000),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      avatarUrl: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const profile = await profileByKey(ctx, args.profileKey);
      if (!profile) {
        return {
          ok: false,
          error: "Abre teu perfil neste celular pra trocar a foto dele.",
          avatarUrl: null,
        };
      }
      const now = Date.now();
      if (
        !(await hitRateLimit(ctx, "avatar_photo", profile.profileId, 20, 3_600_000, now))
      ) {
        return {
          ok: false,
          error: "Muitas trocas de foto seguidas. Espera um pouquinho e tenta de novo!",
          avatarUrl: await avatarUrlOf(ctx, profile.avatarBlobKey),
        };
      }
      const bytes = decodeAvatarJpeg(args.imageBase64);
      if (!bytes) {
        return {
          ok: false,
          error: "Essa imagem não conferiu. Escolhe outra foto da galeria e tenta de novo!",
          avatarUrl: await avatarUrlOf(ctx, profile.avatarBlobKey),
        };
      }
      // chave nova a cada troca: a URL muda e nenhum celular
      // fica mostrando a foto antiga do cache
      const key = `avatar/${profile.profileId.slice(0, 16)}-${now}.jpg`;
      await ctx.blobs.put(key, bytes, { contentType: "image/jpeg" });
      const db = ctx.db<typeof schema>();
      const sameName = await sameNameProfiles(ctx, profile.name);
      const oldKeys = new Set(
        sameName
          .map((a) => a.avatarBlobKey)
          .filter((k): k is string => !!k && k !== key),
      );
      for (const other of sameName.length > 0 ? sameName : [profile]) {
        await db
          .update(schema.profiles)
          .set({ avatarBlobKey: key, updatedAt: now })
          .where(eq(schema.profiles.profileId, other.profileId));
      }
      for (const oldKey of oldKeys) {
        await ctx.blobs.delete(oldKey).catch(() => {});
      }
      ctx.invalidateQueries();
      return { ok: true, error: null, avatarUrl: await avatarUrlOf(ctx, key) };
    },
  }),

  removeAvatarPhoto: defineDurableAction({
    description:
      "Remove a foto de perfil pública do jogador do perfil provado pela chave do perfil dele; o avatar volta a mostrar o visual equipado.",
    request: z.object({
      profileKey: z.string().trim().min(8).max(128),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const profile = await profileByKey(ctx, args.profileKey);
      if (!profile) {
        return { ok: false, error: "Abre teu perfil neste celular pra remover a foto." };
      }
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      const sameName = await sameNameProfiles(ctx, profile.name);
      const oldKeys = new Set(
        sameName
          .map((a) => a.avatarBlobKey)
          .filter((k): k is string => !!k),
      );
      for (const other of sameName.length > 0 ? sameName : [profile]) {
        await db
          .update(schema.profiles)
          .set({ avatarBlobKey: null, updatedAt: now })
          .where(eq(schema.profiles.profileId, other.profileId));
      }
      for (const oldKey of oldKeys) {
        await ctx.blobs.delete(oldKey).catch(() => {});
      }
      ctx.invalidateQueries();
      return { ok: true, error: null };
    },
  }),

  // ---------- ID do jogador + amigos ----------
  // Tela Amigos: meu ID, buscar pelo ID do amigo, pedido,
  // aceitar/recusar e lista de amigos. Tudo provado pela
  // chave do perfil de quem pede e persistido no servidor
  // (profile_friends, espelhado no Neon igual às contas).
  // Sala X1 continua por código, como sempre.
  getFriends: defineDurableAction({
    description:
      "Devolve o ID numérico do jogador e a lista de amigos dele (amigos, pedidos recebidos e pedidos enviados), provado pela chave do perfil.",
    request: z.object({ profileKey: profileKeySchema }),
    response: friendsSchema,
    async handler(ctx, args): Promise<Friends> {
      const actor = await friendActor(ctx, args.profileKey);
      if (!actor) {
        return {
          ok: false,
          error: "Entra na tua conta pra ver teus amigos.",
          myPlayerId: null,
          friends: [],
          incoming: [],
          outgoing: [],
        };
      }
      return buildFriends(ctx, actor.myPlayerId);
    },
  }),

  searchPlayerById: defineDurableAction({
    description:
      "Busca um jogador pelo ID numérico dele pra adicionar como amigo: devolve nome, patente, nível (sem XP), selo de verificado se tiver e a relação atual (amigo, pedido pendente ou nenhuma).",
    request: z.object({
      profileKey: profileKeySchema,
      playerId: z.number().int().min(1).max(999_999_999),
    }),
    response: friendActionSchema,
    async handler(ctx, args): Promise<FriendAction> {
      const actor = await friendActor(ctx, args.profileKey);
      if (!actor) {
        return {
          ok: false,
          error: "Entra na tua conta pra buscar um amigo pelo ID.",
          relation: "none",
          player: null,
        };
      }
      const now = Date.now();
      if (
        !(await hitRateLimit(
          ctx,
          "friend_search",
          String(actor.myPlayerId),
          60,
          60_000,
          now,
        ))
      ) {
        return {
          ok: false,
          error: "Muitas buscas seguidas. Espera um pouquinho e tenta de novo!",
          relation: "none",
          player: null,
        };
      }
      const db = ctx.db<typeof schema>();
      const allProfiles = await db.select().from(schema.profiles);
      const player = await friendCardOf(ctx, args.playerId, allProfiles);
      if (!player) {
        return {
          ok: false,
          error: `Nenhum jogador com o ID ${args.playerId}. Confere o número com teu amigo e tenta de novo!`,
          relation: "none",
          player: null,
        };
      }
      const rows = await db.select().from(schema.profileFriends);
      return {
        ok: true,
        error: null,
        relation: friendRelationOf(rows, actor.myPlayerId, args.playerId),
        player,
      };
    },
  }),

  sendFriendRequest: defineDurableAction({
    description:
      "Manda pedido de amizade pro jogador do ID informado: não adiciona a si mesmo, não duplica pedido nem amizade, e pedido já pendente continua pendente.",
    request: z.object({
      profileKey: profileKeySchema,
      playerId: z.number().int().min(1).max(999_999_999),
    }),
    response: friendActionSchema,
    async handler(ctx, args): Promise<FriendAction> {
      const actor = await friendActor(ctx, args.profileKey);
      if (!actor) {
        return {
          ok: false,
          error: "Entra na tua conta pra adicionar um amigo.",
          relation: "none",
          player: null,
        };
      }
      const db = ctx.db<typeof schema>();
      const allProfiles = await db.select().from(schema.profiles);
      const player = await friendCardOf(ctx, args.playerId, allProfiles);
      if (!player) {
        return {
          ok: false,
          error: `Nenhum jogador com o ID ${args.playerId}. Confere o número com teu amigo e tenta de novo!`,
          relation: "none",
          player: null,
        };
      }
      if (args.playerId === actor.myPlayerId) {
        return {
          ok: false,
          error: "Esse ID é o teu! Pede o ID do teu amigo pra adicionar ele.",
          relation: "self",
          player,
        };
      }
      const rows = await db.select().from(schema.profileFriends);
      const relation = friendRelationOf(
        rows,
        actor.myPlayerId,
        args.playerId,
      );
      if (relation === "friend") {
        return {
          ok: true,
          error: null,
          relation,
          player,
        };
      }
      if (relation === "pending_out") {
        return { ok: true, error: null, relation, player };
      }
      if (relation === "pending_in") {
        // ele já te pediu: adicionar de volta aceita o pedido
        const now = Date.now();
        await db
          .update(schema.profileFriends)
          .set({ status: "accepted", updatedAt: now })
          .where(
            and(
              eq(schema.profileFriends.requesterPlayerId, args.playerId),
              eq(
                schema.profileFriends.addresseePlayerId,
                actor.myPlayerId,
              ),
            ),
          );
        ctx.invalidateQueries();
        return { ok: true, error: null, relation: "friend", player };
      }
      const now = Date.now();
      if (
        !(await hitRateLimit(
          ctx,
          "friend_request",
          String(actor.myPlayerId),
          30,
          3_600_000,
          now,
        ))
      ) {
        return {
          ok: false,
          error: "Muitos pedidos seguidos. Espera um pouquinho e tenta de novo!",
          relation: "none",
          player,
        };
      }
      await db.insert(schema.profileFriends).values({
        requesterPlayerId: actor.myPlayerId,
        addresseePlayerId: args.playerId,
        status: "pending",
        createdAt: now,
        updatedAt: now,
      });
      ctx.invalidateQueries();
      return { ok: true, error: null, relation: "pending_out", player };
    },
  }),

  respondFriendRequest: defineDurableAction({
    description:
      "Aceita ou recusa um pedido de amizade recebido, pelo ID de quem pediu: aceitar vira amigo na lista dos dois, recusar apaga o pedido.",
    request: z.object({
      profileKey: profileKeySchema,
      playerId: z.number().int().min(1).max(999_999_999),
      accept: z.boolean(),
    }),
    response: friendActionSchema,
    async handler(ctx, args): Promise<FriendAction> {
      const actor = await friendActor(ctx, args.profileKey);
      if (!actor) {
        return {
          ok: false,
          error: "Entra na tua conta pra responder o pedido.",
          relation: "none",
          player: null,
        };
      }
      const db = ctx.db<typeof schema>();
      const allProfiles = await db.select().from(schema.profiles);
      const player = await friendCardOf(ctx, args.playerId, allProfiles);
      const rows = await db.select().from(schema.profileFriends);
      const relation = friendRelationOf(
        rows,
        actor.myPlayerId,
        args.playerId,
      );
      if (relation !== "pending_in") {
        return {
          ok: false,
          error:
            relation === "friend"
              ? "Vocês já são amigos!"
              : "Esse pedido não tá mais esperando resposta.",
          relation,
          player,
        };
      }
      const now = Date.now();
      if (args.accept) {
        await db
          .update(schema.profileFriends)
          .set({ status: "accepted", updatedAt: now })
          .where(
            and(
              eq(schema.profileFriends.requesterPlayerId, args.playerId),
              eq(
                schema.profileFriends.addresseePlayerId,
                actor.myPlayerId,
              ),
            ),
          );
      } else {
        await db
          .delete(schema.profileFriends)
          .where(
            and(
              eq(schema.profileFriends.requesterPlayerId, args.playerId),
              eq(
                schema.profileFriends.addresseePlayerId,
                actor.myPlayerId,
              ),
            ),
          );
      }
      ctx.invalidateQueries();
      return {
        ok: true,
        error: null,
        relation: args.accept ? "friend" : "none",
        player,
      };
    },
  }),

  removeFriend: defineDurableAction({
    description:
      "Remove um amigo (ou cancela um pedido enviado) pelo ID dele: some da lista dos dois lados.",
    request: z.object({
      profileKey: profileKeySchema,
      playerId: z.number().int().min(1).max(999_999_999),
    }),
    response: friendActionSchema,
    async handler(ctx, args): Promise<FriendAction> {
      const actor = await friendActor(ctx, args.profileKey);
      if (!actor) {
        return {
          ok: false,
          error: "Entra na tua conta pra remover um amigo.",
          relation: "none",
          player: null,
        };
      }
      const db = ctx.db<typeof schema>();
      const allProfiles = await db.select().from(schema.profiles);
      const player = await friendCardOf(ctx, args.playerId, allProfiles);
      const rows = await db.select().from(schema.profileFriends);
      const relation = friendRelationOf(
        rows,
        actor.myPlayerId,
        args.playerId,
      );
      if (relation !== "friend" && relation !== "pending_out") {
        return {
          ok: false,
          error: "Esse jogador não tá na tua lista de amigos.",
          relation,
          player,
        };
      }
      const row = rows.find(
        (r) =>
          (r.requesterPlayerId === actor.myPlayerId &&
            r.addresseePlayerId === args.playerId) ||
          (r.requesterPlayerId === args.playerId &&
            r.addresseePlayerId === actor.myPlayerId),
      );
      if (row) {
        await db
          .delete(schema.profileFriends)
          .where(
            and(
              eq(
                schema.profileFriends.requesterPlayerId,
                row.requesterPlayerId,
              ),
              eq(
                schema.profileFriends.addresseePlayerId,
                row.addresseePlayerId,
              ),
            ),
          );
      }
      ctx.invalidateQueries();
      return { ok: true, error: null, relation: "none", player };
    },
  }),

  // Músicas do dono (menu e partida): os arquivos exatos que ele
  // mandou moram em ctx.blobs no servidor e embutidos como
  // texto no pacote standalone (server/src/assets/*-data.ts,
  // sem arquivo de música solto no repositório). Guardar só
  // aceita os bytes exatos (tamanho + SHA-256 conferidos):
  // ninguém troca a música do jogo por essa ação. O servidor
  // standalone semeia os blobs na abertura; o celular só pede
  // as URLs públicas pra tocar, igual à foto de perfil.
  getMusicUrls: defineAction({
    description:
      "Devolve as URLs públicas das músicas do menu e da partida do Rush Strike (arquivos do dono guardados no servidor do jogo), ou null enquanto elas ainda não foram semeadas.",
    request: z.object({}),
    response: z.object({
      menuUrl: z.string().nullable(),
      matchUrl: z.string().nullable(),
    }),
    async handler(ctx) {
      return {
        menuUrl: await musicUrlOf(ctx, "menu"),
        matchUrl: await musicUrlOf(ctx, "match"),
      };
    },
  }),

  saveMusicTrack: defineAction({
    description:
      "Guarda uma música do dono (menu ou partida) no servidor do jogo; só aceita os bytes exatos do arquivo original dele (tamanho e SHA-256 conferidos), qualquer outro arquivo é recusado.",
    request: z.object({
      track: z.enum(["menu", "match"]),
      fileBase64: z.string().min(1000).max(5_200_000),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const spec = MUSIC_TRACKS[args.track];
      const bytes = decodeBase64Bytes(args.fileBase64);
      if (!bytes || bytes.length !== spec.size) {
        return { ok: false, error: "Arquivo não confere com a música original." };
      }
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      if (toHex(new Uint8Array(digest)) !== spec.sha256) {
        return { ok: false, error: "Arquivo não confere com a música original." };
      }
      await ctx.blobs.put(spec.key, bytes, {
        contentType: "audio/mpeg",
        public: true,
      });
      ctx.invalidateQueries();
      return { ok: true, error: null };
    },
  }),

  seedMusicTracks: defineAction({
    description:
      "Se as músicas do dono ainda não estiverem no servidor do jogo, pede pra semeadura gravar os arquivos originais embutidos do menu e da partida; se já estiverem, não faz nada.",
    request: z.object({}),
    response: z.object({ ok: z.boolean(), seeded: z.boolean() }),
    async handler(ctx) {
      const menu = await musicUrlOf(ctx, "menu");
      const match = await musicUrlOf(ctx, "match");
      if (menu && match) return { ok: true, seeded: false };
      const now = Date.now();
      if (!(await hitRateLimit(ctx, "music_seed", "music", 6, 3_600_000, now))) {
        return { ok: true, seeded: false };
      }
      try {
        await ctx.agent.spawnTask(
          "Grave as duas músicas originais embutidas em server/src/assets/menu-music-data.ts e server/src/assets/match-music-data.ts nos blobs music/menu-music.mp3 e music/match-music.mp3, sem alterar nenhum byte.",
          { expectsAction: "saveMusicTrack" },
        );
      } catch {
        return { ok: false, seeded: false };
      }
      return { ok: true, seeded: true };
    },
  }),
} satisfies ActionsModule;
