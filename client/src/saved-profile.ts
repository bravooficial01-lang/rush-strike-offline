// Dados da abertura atual do jogo: token do aparelho, nome,
// pontos, XP, histórico, país, selo, perfil aberto, sala
// aberta e partida ranqueada em andamento. Quase tudo vale só
// enquanto o jogo tá aberto — a exceção são os perfis salvos
// neste celular: cada perfil guarda sua chave do perfil
// (sessão) neste aparelho depois de entrar com nome e
// senha, pra reabrir direto no menu e pra mais de uma
// pessoa jogar no mesmo celular trocando de conta sem
// apagar nada (cada um com pontos, patente, visual e HUD
// próprios). A senha em si NUNCA fica salva no aparelho.
// Trocar de conta nunca limpa o armazenamento: só muda qual
// perfil tá aberto agora.

export interface OpenRoom {
  code: string;
  slot: 0 | 1;
  arena?: string;
  matched?: boolean;
}

export interface RankedMatchOpen {
  kind: "online" | "bot";
  code?: string;
  slot?: 0 | 1;
  matchId?: string;
  outcome?: "won" | "lost" | "forfeited" | "cancelled";
  startedAt?: number;
}

// um perfil salvo neste celular: nick + chave do perfil dele aqui
export interface SavedProfile {
  name: string;
  profileKey: string;
}

const PROFILE_KEY_STORAGE = "rush-strike-offline-open-profile";
const NAME_STORAGE_KEY = "rush-strike-offline-player-name";
const PROFILES_STORAGE_KEY = "rush-strike-offline-profiles";
// nome antigo da chave do perfil aberto neste aparelho (do
// sistema de entrada anterior): lido uma única vez na
// migração abaixo e apagado em seguida, pra quem já tinha o
// perfil salvo aqui continuar abrindo direto no menu sem
// perder pontos, patente nem HUD
const LEGACY_PROFILE_KEY_STORAGE = "rush-strike-offline-session";

function storageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function storageSet(key: string, value: string | null) {
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    /* sem armazenamento neste aparelho: vale só nesta abertura */
  }
}

// migração da chave do perfil aberto: se ainda estiver no
// nome antigo deste aparelho, copia pro nome novo e apaga o
// antigo. Roda antes de qualquer leitura da chave; depois da
// primeira abertura na versão nova, o nome antigo some daqui.
function migrateOpenProfileKey() {
  const legacy = storageGet(LEGACY_PROFILE_KEY_STORAGE);
  if (!legacy) return;
  if (!storageGet(PROFILE_KEY_STORAGE)) {
    storageSet(PROFILE_KEY_STORAGE, legacy);
  }
  storageSet(LEGACY_PROFILE_KEY_STORAGE, null);
}

function writeSavedProfiles(profiles: SavedProfile[]) {
  storageSet(
    PROFILES_STORAGE_KEY,
    profiles.length > 0 ? JSON.stringify(profiles) : null,
  );
}

// perfis salvos neste celular, na ordem em que foram criados.
// Migração sem resetar nada: quem já tinha o perfil salvo da
// versão anterior (nas chaves antigas deste aparelho, ou na
// lista com o nome de campo anterior) entra na lista com o
// mesmo nick e a mesma chave do perfil, então pontos,
// patente, XP, histórico, visual equipado e HUD continuam
// exatamente de onde estavam.
export function loadSavedProfiles(): SavedProfile[] {
  migrateOpenProfileKey();
  let profiles: SavedProfile[] = [];
  try {
    const raw = storageGet(PROFILES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        profiles = parsed.flatMap((entry): SavedProfile[] => {
          if (!entry || typeof entry !== "object") return [];
          const record = entry as Record<string, unknown>;
          const name = record.name;
          if (typeof name !== "string") return [];
          // chave do perfil: campo atual, ou o outro texto
          // guardado junto do nick nas versões anteriores
          const key =
            typeof record.profileKey === "string"
              ? record.profileKey
              : Object.values(record).find(
                  (value): value is string =>
                    typeof value === "string" &&
                    value.length > 0 &&
                    value !== name,
                );
          return key ? [{ name, profileKey: key }] : [];
        });
      }
    }
  } catch {
    profiles = [];
  }
  const legacyToken = storageGet(PROFILE_KEY_STORAGE);
  if (
    legacyToken &&
    !profiles.some((profile) => profile.profileKey === legacyToken)
  ) {
    profiles = [
      { name: storageGet(NAME_STORAGE_KEY) ?? "", profileKey: legacyToken },
      ...profiles,
    ];
    writeSavedProfiles(profiles);
  }
  return profiles;
}

// guarda/atualiza um perfil neste celular e marca ele como o
// aberto agora (a chave do perfil aberto acompanha, pra
// reabrir direto nele na próxima vez)
export function rememberSavedProfile(name: string, profileKey: string) {
  const profiles = loadSavedProfiles();
  const existing = profiles.findIndex(
    (profile) =>
      profile.profileKey === profileKey ||
      (name.length > 0 &&
        profile.name.trim().toLowerCase() === name.trim().toLowerCase()),
  );
  if (existing >= 0) {
    profiles[existing] = { name, profileKey };
  } else {
    profiles.push({ name, profileKey });
  }
  writeSavedProfiles(profiles);
  storageSet(PROFILE_KEY_STORAGE, profileKey);
  storageSet(NAME_STORAGE_KEY, name || null);
}

// remove UM perfil deste celular (só a chave do perfil dele sai da
// lista; os outros perfis e os HUDs salvos de cada um ficam)
export function forgetSavedProfile(profileKey: string) {
  const profiles = loadSavedProfiles().filter(
    (profile) => profile.profileKey !== profileKey,
  );
  writeSavedProfiles(profiles);
  if (storageGet(PROFILE_KEY_STORAGE) === profileKey) {
    storageSet(PROFILE_KEY_STORAGE, null);
    storageSet(NAME_STORAGE_KEY, null);
  }
}

// chave do perfil aberto agora neste aparelho (a última que
// foi aberta aqui), pra reabrir direto no menu
export function loadSavedProfileKey(): string | null {
  migrateOpenProfileKey();
  return (
    storageGet(PROFILE_KEY_STORAGE) ??
    loadSavedProfiles()[0]?.profileKey ??
    null
  );
}
export function saveProfileKey(token: string | null) {
  storageSet(PROFILE_KEY_STORAGE, token);
}
export function loadSavedPlayerName(): string {
  return storageGet(NAME_STORAGE_KEY) ?? "";
}
export function savePlayerName(name: string) {
  storageSet(NAME_STORAGE_KEY, name || null);
}

// Progresso provado de cada perfil NESTE aparelho (pontos,
// XP, vitórias, derrotas da última vez que ele jogou aqui).
// Serve de trava contra cópia velha do servidor ao reentrar
// (v215: Ouro IV que voltou pra Ouro I): se o servidor
// devolver progresso atrás em tudo do que este aparelho já
// viu essa conta ter, é snapshot antigo e vale o daqui, que
// sobe de volta pro servidor. Derrota de verdade não é
// cópia velha (derruba pontos mas sobe derrotas/XP), então
// ela atualiza o cache normalmente. Um cache por nome: o
// progresso de uma conta nunca vaza pra outra neste celular.
// Senha continua nunca sendo salva aqui.
export interface ProgressCache {
  points: number;
  xp: number;
  wins: number;
  losses: number;
  // selo de verificado visto neste aparelho: abrir sem
  // internet mostra o selo certo; o servidor confirma depois
  verified?: boolean;
}

const PROGRESS_CACHE_PREFIX = "rush-strike-offline-progress-";

function progressCacheKey(name: string): string {
  return `${PROGRESS_CACHE_PREFIX}${name.trim().toLowerCase().slice(0, 32)}`;
}

export function loadProgressCache(name: string): ProgressCache | null {
  if (!name.trim()) return null;
  try {
    const raw = storageGet(progressCacheKey(name));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ProgressCache>;
    const num = (v: unknown) =>
      typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : null;
    const points = num(parsed.points);
    const xp = num(parsed.xp);
    const wins = num(parsed.wins);
    const losses = num(parsed.losses);
    if (points === null || xp === null || wins === null || losses === null) {
      return null;
    }
    return { points, xp, wins, losses, verified: parsed.verified === true };
  } catch {
    return null;
  }
}

// `next` está atrás de `prev` em tudo (e atrás em algo)?
// Então é cópia velha, não progresso novo.
export function progressIsStaleCopy(
  next: ProgressCache,
  prev: ProgressCache,
): boolean {
  const cols = ["points", "xp", "wins", "losses"] as const;
  return (
    cols.every((c) => next[c] <= prev[c]) &&
    cols.some((c) => next[c] < prev[c])
  );
}

export function saveProgressCache(name: string, progress: ProgressCache) {
  if (!name.trim()) return;
  const prev = loadProgressCache(name);
  // nunca rebaixa o cache com cópia velha: só grava progresso
  // que não esteja atrás em tudo do que já foi provado aqui
  if (prev && progressIsStaleCopy(progress, prev)) return;
  storageSet(progressCacheKey(name), JSON.stringify(progress));
}

export const savedGame: {
  token: string | null;
  playerName: string | null;
  points: number | null;
  xp: number | null;
  wins: number | null;
  losses: number | null;
  country: string | null;
  verified: boolean;
  savedProfileKey: string | null;
  room: OpenRoom | null;
  rankedMatch: RankedMatchOpen | null;
} = {
  token: null,
  playerName: null,
  points: null,
  xp: null,
  wins: null,
  losses: null,
  country: null,
  verified: false,
  savedProfileKey: loadSavedProfileKey(),
  room: null,
  rankedMatch: null,
};
