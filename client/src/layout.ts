// Layout personalizado dos botões da partida (editor estilo Free
// Fire nas Configurações): posição e tamanho de cada botão —
// joystick, atirar, escudo, kit e granada — e a transparência de
// todos eles, guardados nos ajustes do perfil (ver settings.ts);
// sem perfil aberto, valem só nesta abertura.
//
// A posição é guardada em fração da tela (0..1), então o mesmo
// layout vale em qualquer tamanho de celular. O tamanho é um
// multiplicador do tamanho padrão daquele botão (1 = padrão).
// Sem layout salvo (null), o jogo usa as posições de sempre.

import {
  settings,
  updateSettings,
  type ControlId,
  type ControlSpot,
  type ControlsLayout,
} from "./settings";

export type { ControlId, ControlSpot, ControlsLayout };

export const CONTROL_IDS: ControlId[] = ["joy", "fire", "shield", "kit", "grenade"];

export const CONTROL_LABEL: Record<ControlId, string> = {
  joy: "Joystick",
  fire: "Atirar",
  shield: "Escudo",
  kit: "Cura",
  grenade: "Granada",
};

// raio padrão de cada botão nos modos robô/online (no mesmo
// celular o jogo aumenta todos em 25% por cima disso)
export const CONTROL_BASE_R: Record<ControlId, number> = {
  joy: 58,
  fire: 40,
  shield: 33,
  kit: 23,
  grenade: 27,
};

export const CONTROL_SCALE_MIN = 0.6;
export const CONTROL_SCALE_MAX = 1.8;

// transparência dos botões na partida: o padrão é um pouco
// transparente (70% visível, pedido do dono) pra não atrapalhar
// a arena; quem quiser mais forte aumenta no editor de botões
// das Configurações, até 100%, e fica salvo no perfil. O mínimo
// não deixa o botão sumir de vez, senão ninguém acha onde apertar.
export const CONTROLS_OPACITY_MIN = 0.25;
export const CONTROLS_OPACITY_MAX = 1;
export const CONTROLS_OPACITY_DEFAULT = 0.7;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function clampSpot(spot: ControlSpot): ControlSpot {
  return {
    x: clamp(Number.isFinite(spot.x) ? spot.x : 0.5, 0.02, 0.98),
    y: clamp(Number.isFinite(spot.y) ? spot.y : 0.5, 0.02, 0.98),
    scale: clamp(
      Number.isFinite(spot.scale) ? spot.scale : 1,
      CONTROL_SCALE_MIN,
      CONTROL_SCALE_MAX,
    ),
  };
}

// posições padrão (jogador de baixo) pra uma tela W×H:
// joystick embaixo à esquerda, tiro embaixo à direita, escudo
// acima do tiro, granada na diagonal baixa entre os dois —
// deslocada pra perto do tiro pra não cobrir o personagem no
// spawn inicial — e cura no meio da borda inferior. Isto só
// vale pro HUD padrão/editor zerado: layout salvo no perfil
// nunca é movido por esto perfil.
export function defaultControlsLayout(w: number, h: number): ControlsLayout {
  const ix = Math.max(72, Math.min(w, h) * 0.2);
  const iy = Math.max(84, Math.min(w, h) * 0.23);
  const spot = (x: number, y: number): ControlSpot => ({
    x: clamp(x / Math.max(1, w), 0.02, 0.98),
    y: clamp(y / Math.max(1, h), 0.02, 0.98),
    scale: 1,
  });
  return {
    joy: spot(ix, h - iy),
    fire: spot(w - ix, h - iy),
    shield: spot(w - ix, h - iy - 92),
    kit: spot(w / 2, h - 36),
    grenade: spot(w - ix - 76, h - iy - 34),
  };
}

// layout guardado nos ajustes do perfil; null = nunca editou
// ou voltou ao padrão
export function loadControlsLayout(): ControlsLayout | null {
  const saved = settings.controlsLayout;
  if (!saved) return null;
  const fallback = defaultControlsLayout(window.innerWidth, window.innerHeight);
  const layout = {} as ControlsLayout;
  for (const id of CONTROL_IDS) {
    const spot = saved[id];
    layout[id] =
      spot && typeof spot.x === "number" && typeof spot.y === "number"
        ? clampSpot({
            x: spot.x,
            y: spot.y,
            scale: typeof spot.scale === "number" ? spot.scale : 1,
          })
        : fallback[id];
  }
  return layout;
}

export function saveControlsLayout(layout: ControlsLayout | null) {
  updateSettings({ controlsLayout: layout });
}

export function clampControlsOpacity(opacity: number): number {
  return clamp(
    Number.isFinite(opacity) ? opacity : CONTROLS_OPACITY_DEFAULT,
    CONTROLS_OPACITY_MIN,
    CONTROLS_OPACITY_MAX,
  );
}

// transparência guardada nos ajustes do perfil
export function loadControlsOpacity(): number {
  return clampControlsOpacity(settings.controlsOpacity);
}

export function saveControlsOpacity(opacity: number) {
  updateSettings({ controlsOpacity: clampControlsOpacity(opacity) });
}
