// SDK mínimo do servidor standalone (fora da Muse): só o que
// o código do jogo importa de "@hatch/space-sdk". Dentro da
// Muse quem fornece isso é o SDK de verdade.
//
// Inclui a ponte "privileged" (contrato + ctx.executePrivileged)
// usada pelo banco externo Neon: sem definePrivilegedContracts
// aqui, o contrato gerado (server/.generated/privileged.contract.ts)
// quebrava o build standalone do Render/Fly.io
// (bun run build exit code 1). Quem executa o contrato neste
// servidor é server/src/index.ts, lendo NEON_DATABASE_URL do
// ambiente; dentro da Muse é server/src/privileged.ts.

import { z } from "zod";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";

export { z };

export interface BlobHead {
  key: string;
  size: number;
  contentType?: string;
}

export interface BlobPutOptions {
  contentType?: string;
  public?: boolean;
}

export interface BlobStore {
  getUrl(key: string, options?: { public?: boolean }): Promise<string>;
  head(key: string): Promise<BlobHead | null>;
  put(key: string, data: Uint8Array | ArrayBuffer | string, options?: BlobPutOptions): Promise<void>;
  delete(key: string): Promise<void>;
}

// ---- Ponte privileged (mesmo formato do SDK da Muse) ----

export const PRIVILEGED_CONTRACT_BRAND =
  "@hatch/space-sdk/privileged-contract/v1" as const;

export interface PrivilegedContract<
  Name extends string = string,
  Req extends z.ZodTypeAny = z.ZodTypeAny,
  Res extends z.ZodTypeAny = z.ZodTypeAny,
> {
  readonly __brand: typeof PRIVILEGED_CONTRACT_BRAND;
  readonly name: Name;
  readonly request: Req;
  readonly response: Res;
  readonly capabilities?: readonly string[];
  readonly timeoutMs?: number;
}

export type PrivilegedContractSpec<
  Req extends z.ZodTypeAny = z.ZodTypeAny,
  Res extends z.ZodTypeAny = z.ZodTypeAny,
> = {
  readonly request: Req;
  readonly response: Res;
  readonly capabilities?: readonly string[];
  readonly timeoutMs?: number;
};

export type PrivilegedContractsFor<
  Specs extends Record<string, PrivilegedContractSpec>,
> = {
  readonly [Name in keyof Specs & string]: PrivilegedContract<
    Name,
    Specs[Name]["request"],
    Specs[Name]["response"]
  >;
};

export function definePrivilegedContracts<
  const Specs extends Record<string, PrivilegedContractSpec>,
>(specs: Specs): PrivilegedContractsFor<Specs> {
  const contracts: Record<string, PrivilegedContract> = {};
  for (const [name, spec] of Object.entries(specs)) {
    contracts[name] = {
      __brand: PRIVILEGED_CONTRACT_BRAND,
      name,
      request: spec.request,
      response: spec.response,
      ...(spec.capabilities !== undefined
        ? { capabilities: spec.capabilities }
        : {}),
      ...(spec.timeoutMs !== undefined ? { timeoutMs: spec.timeoutMs } : {}),
    };
  }
  return contracts as PrivilegedContractsFor<Specs>;
}

export const PRIVILEGED_HANDLERS_FORMAT =
  "hatch-space-privileged-handlers-v1" as const;

export type PrivilegedHandler<C extends PrivilegedContract = PrivilegedContract> = (
  args: z.infer<C["request"]>,
) => Promise<z.infer<C["response"]>> | z.infer<C["response"]>;

export interface PrivilegedHandlers {
  readonly format: typeof PRIVILEGED_HANDLERS_FORMAT;
  readonly entries: readonly {
    readonly contract: PrivilegedContract;
    readonly handler: PrivilegedHandler;
  }[];
}

export function definePrivilegedHandlers<
  const Contracts extends Record<string, PrivilegedContract>,
>(
  contracts: Contracts,
  handlers: { readonly [Name in keyof Contracts]?: PrivilegedHandler<Contracts[Name]> },
): PrivilegedHandlers {
  const entries: PrivilegedHandlers["entries"][number][] = [];
  for (const [key, handler] of Object.entries(handlers)) {
    if (handler === undefined) continue;
    const contract = contracts[key];
    if (!contract) {
      throw new Error(
        `privileged handler '${key}' does not have a contract descriptor`,
      );
    }
    entries.push({ contract, handler: handler as PrivilegedHandler });
  }
  return { format: PRIVILEGED_HANDLERS_FORMAT, entries };
}

export interface Ctx {
  db<TSchema extends Record<string, unknown> = Record<string, never>>(): BunSQLiteDatabase<TSchema>;
  blobs: BlobStore;
  viewer?: {
    isOwner?: boolean;
    id?: string;
  } | null;
  invalidateQueries(): void;
  agent: {
    spawnTask(prompt: string, options?: { expectsAction?: string }): Promise<unknown>;
  };
  // ponte pro lado do servidor (banco externo Neon): quem
  // implementa é server/src/index.ts deste repositório
  executePrivileged<C extends PrivilegedContract>(
    contract: C,
    args: z.infer<C["request"]>,
  ): Promise<z.infer<C["response"]>>;
}

export interface ActionDefinition<
  TReq extends z.ZodTypeAny = z.ZodTypeAny,
  TRes extends z.ZodTypeAny = z.ZodTypeAny,
> {
  description?: string;
  request: TReq;
  response: TRes;
  privileged?: readonly PrivilegedContract[];
  handler(ctx: Ctx, args: z.infer<TReq>): Promise<z.infer<TRes>> | z.infer<TRes>;
}

export type ActionsModule = Record<string, ActionDefinition<any, any>>;

export function defineAction<TReq extends z.ZodTypeAny, TRes extends z.ZodTypeAny>(
  def: ActionDefinition<TReq, TRes>,
): ActionDefinition<TReq, TRes> {
  return def;
}
