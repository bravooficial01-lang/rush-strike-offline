import type { ActionsModule } from "./index";

export interface FieldHtmlProps {
  minLength?: number;
  maxLength?: number;
  required?: boolean;
}

export type ActionFieldsMap<TActions extends ActionsModule> = {
  [K in keyof TActions]: Record<string, FieldHtmlProps>;
};

// Macro do Bun: limites dos campos de entrada derivados dos
// esquemas Zod do servidor (enterProfile em server/src/actions.ts).
export function actionFields<TActions extends ActionsModule>(): ActionFieldsMap<TActions> {
  return {
    enterProfile: {
      name: { minLength: 2, maxLength: 16, required: true },
      password: { minLength: 4, maxLength: 64, required: true },
    },
  } as unknown as ActionFieldsMap<TActions>;
}
