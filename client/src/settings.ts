// Ajustes do jogador: arma, arena, FPS, gráficos (Baixo/Alto), música,
// personagem, skin, layout e transparência dos botões.
//
// Com o perfil aberto, os ajustes moram nas colunas do perfil
// no servidor do jogo: ao entrar, attachProfileSettings
// busca os ajustes do perfil e cada mudança volta pra ela
// pela ação saveProfileSettings. Sem perfil aberto, o ajuste
// vale só nesta abertura do jogo.
//
// O HUD (layout + transparência dos botões) tem ainda uma
// cópia no aparelho, uma por perfil
// (localStorage "hudLayout_<nome do perfil>"): ela entra em
// vigor na hora de abrir o perfil, antes da resposta do
// servidor, e
// segura o layout se um salvamento se perder (saiu rápido,
// sem rede). Sair do perfil NÃO apaga essa cópia — só a
// chave do perfil sai. Se o servidor voltar sem layout mas a cópia da
// perfil tiver um, o HUD da cópia volta e é regravado no
// servidor. Perfil diferente no mesmo celular tem a cópia
// dela, sem mexer na do outro.

import { api } from "./api";
import { normalizeArenaId } from "./game";
import type {
  ArenaId,
  CharacterId,
  FpsCap,
  GraphicsMode,
  SkinId,
  WeaponId,
} from "./game";

export type ControlId = "joy" | "fire" | "shield" | "kit" | "grenade";

export interface ControlSpot {
  // centro do botão, em fração da largura/altura da tela
  x: number;
  y: number;
  // multiplicador do tamanho padrão (0.6 = bem menor, 1.8 = bem maior)
  scale: number;
}

export type ControlsLayout = Record<ControlId, ControlSpot>;

export interface PlayerSettings {
  weapon: WeaponId;
  redWeapon: WeaponId;
  fps: FpsCap;
  // gráficos: "baixo" = visual antigo sem luz/sombra/efeitos
  // de tiro novos; "alto" = visual com luz, sombra e efeitos
  graphics: GraphicsMode;
  showFps: boolean;
  musicOn: boolean;
  arena: ArenaId;
  character: CharacterId;
  redCharacter: CharacterId;
  skin: SkinId;
  // nível do Bot do treino/Duo (Fácil/Normal/Difícil),
  // escolhido no menu e salvo no perfil
  difficulty: "facil" | "normal" | "dificil";
  controlsLayout: ControlsLayout | null;
  controlsOpacity: number;
}

// padrão do jogo (perfil que ainda não salvou ajuste nenhum
// começa daqui, nunca dos ajustes do perfil anterior neste
// aparelho)
const DEFAULT_SETTINGS: PlayerSettings = {
  weapon: "fuzil",
  redWeapon: "fuzil",
  fps: 120,
  graphics: "alto",
  showFps: true,
  musicOn: true,
  arena: "classica",
  character: "soldado",
  redCharacter: "soldado",
  skin: "padrao",
  difficulty: "normal",
  controlsLayout: null,
  // HUD novo/sem opacidade escolhida: 70% visível (ver layout.ts);
  // opacidade já escolhida e salva no perfil nunca é sobrescrita
  controlsOpacity: 0.7,
};

// ajustes valendo agora nesta abertura (padrão do jogo até a
// perfil entrar e trazer os dela)
export const settings: PlayerSettings = { ...DEFAULT_SETTINGS };

let savedProfileKey: string | null = null;
let profileName: string | null = null;
let dirty = false;
let saveTimer: number | undefined;
let saving = false;
// ajustes mexidos enquanto os do perfil estão chegando: a
// mudança nova do jogador ganha do valor salvo no perfil
let changedWhileAttaching: Set<keyof PlayerSettings> | null = null;
// enquanto os ajustes do perfil não chegam, NENHUM salvamento
// sai: salvar os ajustes inteiros nesse meio-tempo gravaria
// o padrão (ou o do perfil anterior) por cima do que tá salvo
// no perfil — era assim que o HUD personalizado sumia do
// servidor e voltava pro padrão na próxima abertura
let attaching = false;

// ---------- cópia do HUD no aparelho, uma por perfil ----------
interface HudCache {
  layout: ControlsLayout | null;
  opacity: number;
}

function hudCacheKey(name: string): string {
  return `hudLayout_offline_${name.trim().toLowerCase()}`;
}

function readHudCache(name: string | null): HudCache | null {
  if (!name) return null;
  try {
    const raw = window.localStorage.getItem(hudCacheKey(name));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<HudCache>;
    const layout =
      parsed.layout && typeof parsed.layout === "object"
        ? (parsed.layout as ControlsLayout)
        : null;
    const opacity =
      typeof parsed.opacity === "number" && Number.isFinite(parsed.opacity)
        ? Math.min(1, Math.max(0.25, parsed.opacity))
        : 0.7;
    return { layout, opacity };
  } catch {
    return null;
  }
}

function writeHudCache() {
  if (!profileName) return;
  try {
    const cache: HudCache = {
      layout: settings.controlsLayout,
      opacity: settings.controlsOpacity,
    };
    window.localStorage.setItem(
      hudCacheKey(profileName),
      JSON.stringify(cache),
    );
  } catch {
    /* sem espaço/permissão: o servidor continua sendo a fonte */
  }
}

async function save() {
  if (!savedProfileKey || !dirty || saving || attaching) return;
  const profileKey = savedProfileKey;
  saving = true;
  dirty = false;
  try {
    const res = await api.saveProfileSettings({
      profileKey,
      settings: { ...settings },
    });
    if (!res.ok) dirty = true;
  } catch {
    // sem rede agora: tenta de novo na próxima mudança
    dirty = true;
  } finally {
    saving = false;
    if (dirty && savedProfileKey === profileKey && !attaching) {
      scheduleSave(3000);
    }
  }
}

function scheduleSave(delay = 250) {
  if (!savedProfileKey || attaching) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void save(), delay);
}

// muda um ajuste: vale na hora e, com o perfil aberto, volta
// pro perfil no servidor; HUD mexido também atualiza a cópia
// do perfil neste aparelho na hora (inclusive voltar ao
// padrão, pra cópia não ressuscitar o layout antigo)
export function updateSettings(change: Partial<PlayerSettings>) {
  let changed = false;
  for (const key of Object.keys(change) as (keyof PlayerSettings)[]) {
    const value = change[key];
    if (value !== undefined && settings[key] !== value) {
      Object.assign(settings, { [key]: value });
      changedWhileAttaching?.add(key);
      changed = true;
    }
  }
  if (changed) {
    if ("controlsLayout" in change || "controlsOpacity" in change) {
      writeHudCache();
    }
    dirty = true;
    scheduleSave();
  }
}

// Entrou no perfil: o HUD da cópia desto perfil neste aparelho
// vale na hora (antes da partida), depois os ajustes salvos
// no perfil chegam do servidor e passam a valer — e cada
// mudança passa a salvar no perfil. Servidor sem layout mas
// cópia com layout: o HUD da cópia volta e é regravado no
// servidor. Perfil sem ajuste salvo ainda recebe os ajustes
// atuais desta abertura.
export async function attachProfileSettings(
  profileKey: string,
  name?: string,
): Promise<void> {
  savedProfileKey = profileKey;
  profileName = name ?? profileName;
  attaching = true;
  changedWhileAttaching = new Set();
  const cache = readHudCache(profileName);
  if (cache?.layout) {
    settings.controlsLayout = cache.layout;
    settings.controlsOpacity = cache.opacity;
  } else {
    // sem cópia desto perfil: o HUD do perfil anterior sai de
    // cena já, até o servidor mandar o desta (ou ficar o
    // padrão, se ela nunca editou)
    settings.controlsLayout = null;
    settings.controlsOpacity = 0.7;
  }
  try {
    const result = await api.getProfileSettings({ profileKey });
    if (savedProfileKey !== profileKey) return;
    const saved = result.settings;
    const changed = changedWhileAttaching;
    if (!saved) {
      // perfil ainda sem ajustes no servidor: vale o padrão do
      // jogo (nunca os ajustes/HUD do perfil anterior neste
      // aparelho — cado perfil tem os seus), menos o que o
      // jogador acabou de mexer e o HUD da cópia desto perfil,
      // que sobe pro servidor agora
      for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof PlayerSettings)[]) {
        if (changed.has(key)) continue;
        if (
          (key === "controlsLayout" || key === "controlsOpacity") &&
          cache?.layout
        ) {
          continue;
        }
        Object.assign(settings, { [key]: DEFAULT_SETTINGS[key] });
      }
      if (cache?.layout && !changed.has("controlsLayout")) dirty = true;
      return;
    }
    for (const key of Object.keys(saved) as (keyof PlayerSettings)[]) {
      if (key === "controlsLayout" || key === "controlsOpacity") continue;
      if (!changed.has(key)) {
        // arena salva com o id antigo ("faroeste", arena que
        // saiu na v208) cai na Porto Pirata que ocupou o lugar
        const value = key === "arena" ? normalizeArenaId(saved.arena) : saved[key];
        Object.assign(settings, { [key]: value });
      }
    }
    if (!changed.has("controlsLayout")) {
      if (saved.controlsLayout) {
        settings.controlsLayout = saved.controlsLayout;
        if (!changed.has("controlsOpacity")) {
          settings.controlsOpacity = saved.controlsOpacity;
        }
      } else if (cache?.layout) {
        // servidor sem layout (salvamento perdido/apagado) mas
        // a cópia do perfil neste aparelho tem: restaura e
        // regrava no servidor em vez de voltar pro padrão
        settings.controlsLayout = cache.layout;
        if (!changed.has("controlsOpacity")) {
          settings.controlsOpacity = cache.opacity;
        }
        dirty = true;
      } else {
        settings.controlsLayout = null;
        if (!changed.has("controlsOpacity")) {
          settings.controlsOpacity = saved.controlsOpacity;
        }
      }
    }
    // cópia do aparelho sempre espelha o HUD que valeu
    writeHudCache();
    if (changed.size > 0) dirty = true;
    else if (!dirty) dirty = false;
  } catch {
    /* sem rede agora: vale a cópia do aparelho nesta abertura */
  } finally {
    if (savedProfileKey === profileKey) {
      attaching = false;
      changedWhileAttaching = null;
      if (dirty) scheduleSave();
    }
  }
}

// Antes de sair do perfil: manda na hora qualquer ajuste que
// ainda tava esperando o salvamento agendado, pra fechar o
// editor e sair em seguida não perder o HUD. O retrato dos
// ajustes e a chave do perfil são capturados aqui, então mesmo que
// outro perfil entre logo depois, nada salva no perfil errada.
export async function flushProfileSettings(): Promise<void> {
  const profileKey = savedProfileKey;
  if (!profileKey || !dirty) return;
  // ajustes do perfil ainda chegando: espera eles valerem pra
  // não gravar o padrão por cima do salvo no perfil
  for (let i = 0; i < 50 && attaching && savedProfileKey === profileKey; i++) {
    await new Promise((resolve) => window.setTimeout(resolve, 100));
  }
  if (savedProfileKey !== profileKey) return;
  window.clearTimeout(saveTimer);
  const snapshot = { ...settings };
  dirty = false;
  try {
    const res = await api.saveProfileSettings({
      profileKey,
      settings: snapshot,
    });
    if (!res.ok) dirty = true;
  } catch {
    // sem rede: a cópia do HUD no aparelho segura o layout e
    // ele regrava no servidor na próxima abertura do perfil
    dirty = true;
  }
}

// Saiu do perfil: para de salvar ajustes nela. Só a chave do perfil
// sai — a cópia do HUD do perfil neste aparelho fica, e o que
// já tá valendo continua até fechar o jogo.
export function detachProfileSettings(profileKey?: string) {
  if (profileKey && savedProfileKey !== profileKey) return;
  savedProfileKey = null;
  profileName = null;
  attaching = false;
  changedWhileAttaching = null;
  dirty = false;
  window.clearTimeout(saveTimer);
}
