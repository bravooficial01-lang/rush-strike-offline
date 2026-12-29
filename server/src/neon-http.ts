// Conversa HTTP com o banco externo (Neon/Postgres).
//
// Só a chamada em si: recebe a string de conexão já pronta e
// as consultas montadas por server/src/index.ts (espelho das
// tabelas offline_* deste jogo), e devolve as linhas. Quem lê
// a variável de ambiente NEON_DATABASE_URL é o servidor
// standalone (server/src/index.ts), sempre do lado do servidor,
// nunca o cliente nem o código das ações. Sem pacote novo: é a
// API HTTP do Neon (POST https://<host>/sql).

export type NeonHttpQuery = {
  query: string;
  params: (string | number | null | string[])[];
};

export type NeonHttpResult = {
  // false = sem NEON_DATABASE_URL neste servidor: jogo segue só no banco local
  enabled: boolean;
  results: Record<string, string | number | boolean | null>[][];
  error: string | null;
};

export async function runNeonHttpSql(
  connectionString: string,
  queries: NeonHttpQuery[],
): Promise<NeonHttpResult> {
  try {
    const host = new URL(connectionString).host;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(`https://${host}/sql`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Neon-Connection-String": connectionString,
        },
        body: JSON.stringify(
          queries.length === 1 ? queries[0] : { queries },
        ),
        signal: controller.signal,
      });
      if (!response.ok) {
        // motivo do Neon junto do status (v224): o log do
        // servidor mostra QUAL comando foi recusado, em vez
        // de só o número — e quem chama distingue erro de
        // SQL (4xx, cai pro comando a comando) de falha de
        // rede/tempo pelo prefixo "Neon respondeu 4xx"
        let detail = "";
        try {
          const body = (await response.json()) as {
            message?: string;
          };
          if (typeof body.message === "string" && body.message) {
            detail = `: ${body.message.slice(0, 200)}`;
          }
        } catch {
          // corpo ilegível: vale só o status
        }
        return {
          enabled: true,
          results: [],
          error: `Neon respondeu ${response.status}${detail}`,
        };
      }
      const data = (await response.json()) as {
        rows?: Record<string, string | number | boolean | null>[];
        results?: {
          rows?: Record<string, string | number | boolean | null>[];
        }[];
      };
      const results = Array.isArray(data.results)
        ? data.results.map((r) => r.rows ?? [])
        : [data.rows ?? []];
      return { enabled: true, results, error: null };
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    return {
      enabled: true,
      results: [],
      error:
        error instanceof Error ? error.message : "falha ao falar com o Neon",
    };
  }
}

// string de conexão válida ou null (variável vazia/errada no
// painel conta como desligado, sem quebrar o jogo)
export function validNeonConnectionString(
  url: string | undefined | null,
): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!/^postgres(ql)?:\/\//i.test(trimmed)) return null;
  return trimmed;
}
