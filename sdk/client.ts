import { QueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import type { ActionDefinition, ActionsModule } from "./index";

export type ApiRequest<TClient, TName extends keyof TClient> =
  TClient[TName] extends (args: infer TArgs) => Promise<any> ? TArgs : never;

export type ApiResponse<TClient, TName extends keyof TClient> =
  TClient[TName] extends (...args: any[]) => Promise<infer TRes> ? TRes : never;

export type ActionClient<TActions extends ActionsModule> = {
  [K in keyof TActions]: TActions[K] extends ActionDefinition<infer TReq, infer TRes>
    ? (args: z.input<TReq>) => Promise<z.output<TRes>>
    : never;
};

export interface SpaceActionIssue {
  path?: (string | number)[];
  message: string;
}

export class SpaceActionError extends Error {
  readonly status: number;
  readonly issues: SpaceActionIssue[];
  readonly retryAfterMs?: number;

  constructor(
    message: string,
    status: number,
    issues: SpaceActionIssue[] = [],
    retryAfterMs?: number,
  ) {
    super(message);
    this.name = "SpaceActionError";
    this.status = status;
    this.issues = issues;
    this.retryAfterMs = retryAfterMs;
  }
}

export const spaceQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 5_000,
    },
  },
});

export function createActionClient<TActions extends ActionsModule>(
  endpoint = "./actions",
): ActionClient<TActions> {
  return new Proxy({} as ActionClient<TActions>, {
    get(_target, prop) {
      if (typeof prop !== "string") return undefined;
      return async (args: unknown) => {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: prop, args: args ?? {} }),
        });

        const retryAfterHeader = res.headers.get("retry-after");
        let retryAfterMs: number | undefined;
        if (retryAfterHeader) {
          const secs = Number(retryAfterHeader);
          if (Number.isFinite(secs) && secs >= 0) retryAfterMs = secs * 1000;
        }

        if (!res.ok) {
          let message = `Erro no servidor (${res.status}).`;
          let issues: SpaceActionIssue[] = [];
          try {
            const payload = (await res.json()) as {
              error?: string;
              message?: string;
              issues?: SpaceActionIssue[];
              retryAfterMs?: number;
            };
            if (typeof payload?.error === "string" && payload.error.trim()) {
              message = payload.error;
            } else if (typeof payload?.message === "string" && payload.message.trim()) {
              message = payload.message;
            }
            if (Array.isArray(payload?.issues)) {
              issues = payload.issues.filter(
                (i): i is SpaceActionIssue =>
                  Boolean(i) && typeof i.message === "string",
              );
            }
            if (typeof payload?.retryAfterMs === "number") {
              retryAfterMs = payload.retryAfterMs;
            }
          } catch {
            // Keep default message
          }
          throw new SpaceActionError(message, res.status, issues, retryAfterMs);
        }

        return await res.json();
      };
    },
  });
}
