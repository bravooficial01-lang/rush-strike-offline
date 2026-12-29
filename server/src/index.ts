// Servidor standalone do Rush Strike Offline (Render/GitHub).
//
// Rota igual à do Rush Strike principal fora da Muse: Bun serve
// o cliente compilado (client/dist), as ações do jogo em
// POST /actions e os blobs (músicas/fotos) em GET /blobs/*,
// ouvindo em process.env.PORT (o Render injeta a porta).
//
// Banco: SQLite local em DATA_DIR/rush-strike-offline.sqlite.
// Se NEON_DATABASE_URL existir no ambiente do servidor, conta,
// pontos/Top Regional, perfil/HUD, amigos, histórico ranqueado
// e foto de perfil espelham num Neon próprio deste jogo, em
// tabelas com prefixo offline_* — nunca nas tabelas do Rush
// Strike online, mesmo se a string apontar pro mesmo projeto
// Neon. Sem a variável, roda só no banco local (no Render free
// o disco é temporário: sem Neon, conta/pontos resetam em
// redeploy/restart). A string de conexão só existe no painel
// do servidor: nunca no código, nunca no chat.
//
// As músicas do dono vêm embutidas como texto
// (server/src/assets/*-data.ts, data URI base64) e são
// semeadas nos blobs na abertura, byte a byte, com tamanho e
// SHA-256 conferidos. Nenhum .mp3/.webp/.woff2 solto no repo.

import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, extname, join, normalize, relative, resolve } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import type { BlobHead, BlobPutOptions, BlobStore, Ctx } from "@hatch/space-sdk";
import { Actions } from "./actions";
import {
  matchMusicBytes,
  matchMusicDataUri,
  matchMusicSha256,
} from "./assets/match-music-data";
import {
  menuMusicBytes,
  menuMusicDataUri,
  menuMusicSha256,
} from "./assets/menu-music-data";
import { runNeonHttpSql, validNeonConnectionString } from "./neon-http";
import * as schema from "./schema";

const ROOT_DIR = resolve(import.meta.dir, "../..");
const DRIZZLE_DIR = join(ROOT_DIR, "drizzle");
const CLIENT_DIST_DIR = join(ROOT_DIR, "client", "dist");
const DATA_DIR = resolve(process.env.DATA_DIR ?? join(ROOT_DIR, "data"));
const DB_PATH = resolve(
  process.env.DATABASE_PATH ?? join(DATA_DIR, "rush-strike-offline.sqlite"),
);
const BLOBS_DIR = join(DATA_DIR, "blobs");
const parsedPort = Number(process.env.PORT ?? 3000);
const PORT = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 3000;
const HOST = process.env.HOST ?? "0.0.0.0";

mkdirSync(DATA_DIR, { recursive: true });
mkdirSync(BLOBS_DIR, { recursive: true });
mkdirSync(dirname(DB_PATH), { recursive: true });

// ---- SQLite local + migrações ----
const sqlite = new Database(DB_PATH, { create: true });
sqlite.exec("PRAGMA journal_mode = WAL;");
sqlite.exec("PRAGMA busy_timeout = 5000;");
sqlite.exec("PRAGMA foreign_keys = OFF;");

function runMigrations(): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS _local_migrations (
      tag TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);
  const journalPath = join(DRIZZLE_DIR, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
    entries: Array<{ idx: number; tag: string }>;
  };
  const applied = new Set(
    (
      sqlite.query("SELECT tag FROM _local_migrations").all() as Array<{
        tag: string;
      }>
    ).map((r) => r.tag),
  );
  const insertMigration = sqlite.prepare(
    "INSERT INTO _local_migrations (tag, applied_at) VALUES (?, ?)",
  );
  let appliedCount = 0;
  for (const entry of journal.entries) {
    if (applied.has(entry.tag)) continue;
    const sql = readFileSync(join(DRIZZLE_DIR, `${entry.tag}.sql`), "utf8");
    sqlite.transaction(() => {
      sqlite.exec(sql);
      insertMigration.run(entry.tag, Date.now());
    })();
    appliedCount += 1;
  }
  console.log(
    appliedCount > 0
      ? `[db] ${appliedCount} migração(ões) aplicada(s) em ${DB_PATH}`
      : `[db] Banco local pronto (${DB_PATH})`,
  );
}

runMigrations();
const orm = drizzle(sqlite, { schema });

// ---- Blobs locais (músicas e fotos de perfil) ----
function safeBlobPath(key: string): string {
  const cleaned = normalize(key)
    .replace(/^(\.\.(\/|\\|$))+/, "")
    .replace(/^\/+/, "");
  const full = resolve(BLOBS_DIR, cleaned);
  if (!full.startsWith(BLOBS_DIR + "/")) {
    throw new Error("Invalid blob key");
  }
  return full;
}

function encodeBlobUrl(key: string): string {
  return "/blobs/" + key.split("/").map(encodeURIComponent).join("/");
}

const MIME_BY_EXT: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ico": "image/x-icon",
};

function guessMime(path: string): string {
  return MIME_BY_EXT[extname(path).toLowerCase()] ?? "application/octet-stream";
}

function readBlobContentType(full: string): string {
  const metaPath = `${full}.meta.json`;
  if (existsSync(metaPath)) {
    try {
      const meta = JSON.parse(readFileSync(metaPath, "utf8")) as {
        contentType?: string;
      };
      if (meta.contentType) return meta.contentType;
    } catch {
      // meta ilegível: vale o tipo pela extensão
    }
  }
  return guessMime(full);
}

let neonDirty = false;

function createBlobStore(): BlobStore {
  return {
    async getUrl(key: string): Promise<string> {
      const full = safeBlobPath(key);
      if (!existsSync(full)) throw new Error(`Blob not found: ${key}`);
      return encodeBlobUrl(key);
    },
    async head(key: string): Promise<BlobHead | null> {
      const full = safeBlobPath(key);
      if (!existsSync(full)) return null;
      const st = statSync(full);
      return { key, size: st.size, contentType: readBlobContentType(full) };
    },
    async put(
      key: string,
      data: Uint8Array | ArrayBuffer | string,
      options?: BlobPutOptions,
    ): Promise<void> {
      const full = safeBlobPath(key);
      mkdirSync(dirname(full), { recursive: true });
      const bytes =
        typeof data === "string"
          ? new TextEncoder().encode(data)
          : data instanceof ArrayBuffer
            ? new Uint8Array(data)
            : data;
      writeFileSync(full, bytes);
      const contentType = options?.contentType ?? guessMime(full);
      writeFileSync(`${full}.meta.json`, JSON.stringify({ contentType }), "utf8");
      if (key.startsWith("avatar/")) neonDirty = true;
    },
    async delete(key: string): Promise<void> {
      const full = safeBlobPath(key);
      if (existsSync(full)) rmSync(full, { force: true });
      const metaPath = `${full}.meta.json`;
      if (existsSync(metaPath)) rmSync(metaPath, { force: true });
      if (key.startsWith("avatar/")) neonDirty = true;
    },
  };
}

const blobStore = createBlobStore();

// Músicas embutidas como texto: decodifica, confere tamanho e
// SHA-256 exatos e semeia o blob que o jogo pede por URL.
function seedMusicFromEmbedded(): void {
  const tracks = [
    {
      key: "music/menu-music.mp3",
      dataUri: menuMusicDataUri,
      bytes: menuMusicBytes,
      sha256: menuMusicSha256,
    },
    {
      key: "music/match-music.mp3",
      dataUri: matchMusicDataUri,
      bytes: matchMusicBytes,
      sha256: matchMusicSha256,
    },
  ];
  for (const track of tracks) {
    const dst = safeBlobPath(track.key);
    if (existsSync(dst) && statSync(dst).size === track.bytes) continue;
    const base64 = track.dataUri.slice(track.dataUri.indexOf(",") + 1);
    const bytes = Buffer.from(base64, "base64");
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (bytes.length !== track.bytes || digest !== track.sha256) {
      console.error(`[blobs] Música embutida não conferiu: ${track.key}`);
      continue;
    }
    mkdirSync(dirname(dst), { recursive: true });
    writeFileSync(dst, bytes);
    writeFileSync(
      `${dst}.meta.json`,
      JSON.stringify({ contentType: "audio/mpeg" }),
      "utf8",
    );
    console.log(`[blobs] Música semeada ${track.key} (${bytes.length} bytes)`);
  }
}

seedMusicFromEmbedded();

// ---- Espelho Neon opcional (tabelas offline_*) ----
type SqlValue = string | number | null;
type Row = Record<string, SqlValue>;
type ColumnType = "text" | "bigint" | "double precision";
interface ColumnSpec {
  name: string;
  type: ColumnType;
}
interface TableSpec {
  local: string;
  remote: string;
  pk: string[];
  columns: ColumnSpec[];
}

const text = (name: string): ColumnSpec => ({ name, type: "text" });
const bigint = (name: string): ColumnSpec => ({ name, type: "bigint" });
const dbl = (name: string): ColumnSpec => ({ name, type: "double precision" });

// Tabelas duráveis do offline: conta, Top Regional, sessão,
// HUD, amigos, histórico ranqueado, marcas e rate limit.
// Sala/fila/eventos (herdados do online, sem tela aqui) ficam
// só no local. Foto de perfil vai em offline_blobs.
const TABLE_SPECS: TableSpec[] = [
  {
    local: "profiles",
    remote: "offline_profiles",
    pk: ["profile_id"],
    columns: [
      text("profile_id"), text("name"), text("password_hash"),
      bigint("points"), bigint("xp"), bigint("wins"), bigint("losses"),
      text("country"), bigint("verified"), bigint("player_id"),
      text("avatar_blob_key"), text("set_weapon"), text("set_red_weapon"),
      bigint("set_fps"), text("set_quality"), bigint("set_show_fps"),
      bigint("set_music_on"), text("set_arena"), text("set_character"),
      text("set_red_character"), text("set_skin"), text("set_difficulty"),
      dbl("set_controls_opacity"), bigint("created_at"), bigint("updated_at"),
    ],
  },
  {
    local: "players",
    remote: "offline_players",
    pk: ["token"],
    columns: [
      text("token"), text("name"), bigint("points"), bigint("xp"),
      bigint("wins"), bigint("losses"), text("country"),
      bigint("created_at"), bigint("updated_at"),
    ],
  },
  {
    local: "profile_saves",
    remote: "offline_profile_saves",
    pk: ["key_hash"],
    columns: [
      text("key_hash"), text("profile_id"),
      bigint("created_at"), bigint("updated_at"),
    ],
  },
  {
    local: "profile_control_spots",
    remote: "offline_profile_control_spots",
    pk: ["profile_id", "control"],
    columns: [text("profile_id"), text("control"), dbl("x"), dbl("y"), dbl("scale")],
  },
  {
    local: "profile_friends",
    remote: "offline_profile_friends",
    pk: ["requester_player_id", "addressee_player_id"],
    columns: [
      bigint("requester_player_id"), bigint("addressee_player_id"),
      text("status"), bigint("created_at"), bigint("updated_at"),
    ],
  },
  {
    local: "ranked_matches",
    remote: "offline_ranked_matches",
    pk: ["id"],
    columns: [
      text("id"), text("token"), text("profile_id"), text("name"),
      text("kind"), text("room_code"), bigint("slot"), text("status"),
      bigint("points_before"), bigint("delta"), bigint("points_after"),
      bigint("hidden_at"), bigint("heartbeat_count"),
      bigint("created_at"), bigint("updated_at"), bigint("resolved_at"),
    ],
  },
  {
    local: "owner_repairs",
    remote: "offline_owner_repairs",
    pk: ["subject"],
    columns: [text("subject"), bigint("repaired_at"), bigint("updated_at")],
  },
  {
    local: "action_attempts",
    remote: "offline_action_attempts",
    pk: ["purpose", "subject"],
    columns: [
      text("purpose"), text("subject"), bigint("count"),
      bigint("window_start"), bigint("updated_at"),
    ],
  },
];

interface BlobRow {
  key: string;
  content_type: string;
  data_base64: string;
  updated_at: number;
}

interface Snapshot {
  tables: Record<string, Row[]>;
  blobs: BlobRow[];
}

const neonConnectionString = validNeonConnectionString(
  process.env.NEON_DATABASE_URL,
);
const neonEnabled = neonConnectionString !== null;
let neonReady = !neonEnabled;
let neonLastSnapshotHash: string | null = null;
let neonInitPromise: Promise<boolean> | null = null;
let neonLastAttemptAt = 0;
let neonRetryTimer: ReturnType<typeof setTimeout> | null = null;

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function createTableSql(spec: TableSpec): string {
  const cols = spec.columns
    .map((c) => `${quoteIdent(c.name)} ${c.type}`)
    .join(", ");
  const pk = spec.pk.map(quoteIdent).join(", ");
  return `CREATE TABLE IF NOT EXISTS ${quoteIdent(spec.remote)} (${cols}, PRIMARY KEY (${pk}))`;
}

const CREATE_BLOBS_SQL =
  'CREATE TABLE IF NOT EXISTS "offline_blobs" ("key" text, "content_type" text, "data_base64" text, "updated_at" bigint, PRIMARY KEY ("key"))';

function listAvatarBlobKeys(): string[] {
  const avatarDir = join(BLOBS_DIR, "avatar");
  if (!existsSync(avatarDir)) return [];
  const keys: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (!entry.name.endsWith(".meta.json")) {
        keys.push(relative(BLOBS_DIR, full).split("\\").join("/"));
      }
    }
  };
  walk(avatarDir);
  return keys.sort();
}

function localSnapshot(): Snapshot {
  const tables: Record<string, Row[]> = {};
  for (const spec of TABLE_SPECS) {
    const cols = spec.columns.map((c) => quoteIdent(c.name)).join(", ");
    const order = spec.pk.map(quoteIdent).join(", ");
    tables[spec.local] = sqlite
      .query(`SELECT ${cols} FROM ${quoteIdent(spec.local)} ORDER BY ${order}`)
      .all() as Row[];
  }
  const blobs: BlobRow[] = listAvatarBlobKeys().map((key) => {
    const full = safeBlobPath(key);
    return {
      key,
      content_type: readBlobContentType(full),
      data_base64: readFileSync(full).toString("base64"),
      updated_at: Math.round(statSync(full).mtimeMs),
    };
  });
  return { tables, blobs };
}

function snapshotHasData(snapshot: Snapshot): boolean {
  return (
    snapshot.blobs.length > 0 ||
    TABLE_SPECS.some(
      (spec) =>
        spec.local !== "action_attempts" &&
        (snapshot.tables[spec.local]?.length ?? 0) > 0,
    )
  );
}

function snapshotHash(snapshot: Snapshot): string {
  return createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
}

function rowKey(spec: TableSpec, row: Row): string {
  return JSON.stringify(spec.pk.map((col) => row[col] ?? null));
}

function rowUpdatedAt(row: Row): number {
  const value = row["updated_at"];
  return typeof value === "number" ? value : 0;
}

function mergeRow(spec: TableSpec, remote: Row, local: Row): Row {
  // Linha mais nova manda; campo vazio dela herda da outra
  // (senha/selo/foto/ID nunca somem por cópia velha).
  let base = rowUpdatedAt(local) >= rowUpdatedAt(remote) ? local : remote;
  let other = base === local ? remote : local;
  if (
    spec.local === "ranked_matches" &&
    base["status"] === "active" &&
    other["status"] !== "active" &&
    other["status"] !== null
  ) {
    const swap = base;
    base = other;
    other = swap;
  }
  const merged: Row = { ...base };
  for (const col of spec.columns) {
    if (merged[col.name] === null || merged[col.name] === undefined) {
      merged[col.name] = other[col.name] ?? null;
    }
  }
  if (spec.local === "profiles") {
    merged["verified"] = Math.max(
      Number(remote["verified"] ?? 0),
      Number(local["verified"] ?? 0),
    );
  }
  return merged;
}

function mergeSnapshots(remote: Snapshot, local: Snapshot): Snapshot {
  const tables: Record<string, Row[]> = {};
  for (const spec of TABLE_SPECS) {
    const byKey = new Map<string, Row>();
    for (const row of remote.tables[spec.local] ?? []) {
      byKey.set(rowKey(spec, row), row);
    }
    for (const row of local.tables[spec.local] ?? []) {
      const key = rowKey(spec, row);
      const existing = byKey.get(key);
      byKey.set(key, existing ? mergeRow(spec, existing, row) : row);
    }
    tables[spec.local] = [...byKey.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, row]) => row);
  }
  const blobByKey = new Map<string, BlobRow>();
  for (const blob of remote.blobs) blobByKey.set(blob.key, blob);
  for (const blob of local.blobs) {
    const existing = blobByKey.get(blob.key);
    if (!existing || blob.updated_at >= existing.updated_at) {
      blobByKey.set(blob.key, blob);
    }
  }
  return {
    tables,
    blobs: [...blobByKey.values()].sort((a, b) =>
      a.key < b.key ? -1 : a.key > b.key ? 1 : 0,
    ),
  };
}

function replaceLocalSnapshot(snapshot: Snapshot): void {
  sqlite.transaction(() => {
    for (const spec of [...TABLE_SPECS].reverse()) {
      sqlite.exec(`DELETE FROM ${quoteIdent(spec.local)}`);
    }
    for (const spec of TABLE_SPECS) {
      const rows = snapshot.tables[spec.local] ?? [];
      if (rows.length === 0) continue;
      const cols = spec.columns.map((c) => quoteIdent(c.name)).join(", ");
      const placeholders = spec.columns.map(() => "?").join(", ");
      const insert = sqlite.prepare(
        `INSERT INTO ${quoteIdent(spec.local)} (${cols}) VALUES (${placeholders})`,
      );
      for (const row of rows) {
        insert.run(...spec.columns.map((c) => row[c.name] ?? null));
      }
    }
  })();
  const wanted = new Set(snapshot.blobs.map((b) => b.key));
  for (const key of listAvatarBlobKeys()) {
    if (!wanted.has(key)) {
      const full = safeBlobPath(key);
      rmSync(full, { force: true });
      rmSync(`${full}.meta.json`, { force: true });
    }
  }
  for (const blob of snapshot.blobs) {
    const full = safeBlobPath(blob.key);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, Buffer.from(blob.data_base64, "base64"));
    writeFileSync(
      `${full}.meta.json`,
      JSON.stringify({ contentType: blob.content_type }),
      "utf8",
    );
  }
}

interface NeonQuery {
  query: string;
  params: SqlValue[];
}

async function runNeon(queries: NeonQuery[]): Promise<Row[][]> {
  if (!neonConnectionString) return queries.map(() => []);
  const result = await runNeonHttpSql(neonConnectionString, queries);
  if (!result.enabled || result.error) {
    throw new Error(result.error ?? "Neon desligado neste servidor");
  }
  return result.results as Row[][];
}

function insertQueries(
  remoteTable: string,
  columns: string[],
  rows: Row[],
  maxRowsPerQuery: number,
): NeonQuery[] {
  const queries: NeonQuery[] = [];
  const cols = columns.map(quoteIdent).join(", ");
  for (let start = 0; start < rows.length; start += maxRowsPerQuery) {
    const chunk = rows.slice(start, start + maxRowsPerQuery);
    const params: SqlValue[] = [];
    const tuples = chunk.map((row) => {
      const placeholders = columns.map((col) => {
        params.push(row[col] ?? null);
        return `$${params.length}`;
      });
      return `(${placeholders.join(", ")})`;
    });
    queries.push({
      query: `INSERT INTO ${quoteIdent(remoteTable)} (${cols}) VALUES ${tuples.join(", ")}`,
      params,
    });
  }
  return queries;
}

async function pushSnapshotToNeon(snapshot: Snapshot): Promise<void> {
  const hash = snapshotHash(snapshot);
  if (hash === neonLastSnapshotHash) {
    neonDirty = false;
    return;
  }
  const queries: NeonQuery[] = [
    ...TABLE_SPECS.map((spec) => ({ query: createTableSql(spec), params: [] })),
    { query: CREATE_BLOBS_SQL, params: [] },
  ];
  for (const spec of TABLE_SPECS) {
    queries.push({
      query: `DELETE FROM ${quoteIdent(spec.remote)}`,
      params: [],
    });
    const rows = snapshot.tables[spec.local] ?? [];
    const perQuery = Math.max(1, Math.floor(900 / spec.columns.length));
    queries.push(
      ...insertQueries(
        spec.remote,
        spec.columns.map((c) => c.name),
        rows,
        perQuery,
      ),
    );
  }
  queries.push({ query: 'DELETE FROM "offline_blobs"', params: [] });
  queries.push(
    ...insertQueries(
      "offline_blobs",
      ["key", "content_type", "data_base64", "updated_at"],
      snapshot.blobs as unknown as Row[],
      5,
    ),
  );
  // Lote único na API HTTP do Neon: ou sobe tudo, ou nada.
  await runNeon(queries);
  neonLastSnapshotHash = hash;
  neonDirty = false;
}

function convertRemoteRow(
  spec: TableSpec,
  raw: Record<string, string | number | boolean | null>,
): Row {
  const row: Row = {};
  for (const col of spec.columns) {
    const value = raw[col.name] ?? null;
    row[col.name] =
      value === null
        ? null
        : col.type === "text"
          ? String(value)
          : Number(value);
  }
  return row;
}

async function pullFromNeon(): Promise<void> {
  const queries: NeonQuery[] = [
    ...TABLE_SPECS.map((spec) => ({ query: createTableSql(spec), params: [] })),
    { query: CREATE_BLOBS_SQL, params: [] },
    ...TABLE_SPECS.map((spec) => ({
      query: `SELECT ${spec.columns.map((c) => quoteIdent(c.name)).join(", ")} FROM ${quoteIdent(spec.remote)} ORDER BY ${spec.pk.map(quoteIdent).join(", ")}`,
      params: [],
    })),
    {
      query:
        'SELECT "key", "content_type", "data_base64", "updated_at" FROM "offline_blobs" ORDER BY "key"',
      params: [],
    },
  ];
  const results = await runNeon(queries);
  const selectOffset = TABLE_SPECS.length + 1;
  const remoteTables: Record<string, Row[]> = {};
  TABLE_SPECS.forEach((spec, index) => {
    remoteTables[spec.local] = (results[selectOffset + index] ?? []).map(
      (raw) =>
        convertRemoteRow(
          spec,
          raw as Record<string, string | number | boolean | null>,
        ),
    );
  });
  const remoteBlobs: BlobRow[] = (results[selectOffset + TABLE_SPECS.length] ?? []).map(
    (raw) => ({
      key: String(raw["key"] ?? ""),
      content_type: String(raw["content_type"] ?? "image/jpeg"),
      data_base64: String(raw["data_base64"] ?? ""),
      updated_at: Number(raw["updated_at"] ?? 0),
    }),
  );
  const remote: Snapshot = { tables: remoteTables, blobs: remoteBlobs };
  const local = localSnapshot();
  const merged = mergeSnapshots(remote, local);
  replaceLocalSnapshot(merged);
  neonReady = true;
  const remoteHash = snapshotHash(remote);
  if (snapshotHash(merged) === remoteHash) {
    neonLastSnapshotHash = remoteHash;
    neonDirty = false;
  } else {
    // Local tinha conta que o Neon ainda não tinha (primeira
    // vez ligando o Neon): sobe o mesclado na mesma abertura.
    neonLastSnapshotHash = remoteHash;
    neonDirty = true;
    await pushSnapshotToNeon(merged);
  }
  console.log(
    `[neon] Espelho offline_* pronto (${merged.tables["profiles"]?.length ?? 0} perfil(is), Top Regional persistente)`,
  );
}

function startNeonInit(): Promise<boolean> {
  if (!neonEnabled || neonReady) return Promise.resolve(true);
  if (neonInitPromise) return neonInitPromise;
  neonLastAttemptAt = Date.now();
  neonInitPromise = (async () => {
    try {
      await pullFromNeon();
      return true;
    } catch (error) {
      console.warn(
        "[neon] Não consegui baixar as contas do Neon agora:",
        error instanceof Error ? error.message : error,
      );
      neonDirty = snapshotHasData(localSnapshot());
      return false;
    } finally {
      neonInitPromise = null;
    }
  })();
  return neonInitPromise;
}

async function ensureNeonBeforeDurable(): Promise<boolean> {
  if (!neonEnabled || neonReady) return true;
  if (Date.now() - neonLastAttemptAt >= 5_000 || neonInitPromise) {
    await startNeonInit();
  }
  if (neonReady) return true;
  // Neon configurado mas inalcançável e banco local vazio:
  // não inventa "usuário não encontrado" nem cria conta por
  // cima da que mora no Neon — pede pra tentar de novo.
  if (snapshotHasData(localSnapshot())) {
    neonDirty = true;
    return true;
  }
  return false;
}

// Ações duráveis serializadas: baixa/espelho do Neon e a ação
// nunca se cruzam com outra escrita de conta/pontos.
let durableQueue: Promise<unknown> = Promise.resolve();
function enqueueDurable<T>(task: () => Promise<T>): Promise<T> {
  const run = durableQueue.then(task, task);
  durableQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function scheduleNeonRetry(): void {
  if (!neonEnabled || neonRetryTimer) return;
  neonRetryTimer = setTimeout(() => {
    neonRetryTimer = null;
    void enqueueDurable(async () => {
      await pushAfterDurable();
    });
  }, 15_000);
  neonRetryTimer.unref?.();
}

async function pushAfterDurable(): Promise<void> {
  if (!neonEnabled) return;
  if (!neonReady) {
    neonDirty = true;
    return;
  }
  try {
    await pushSnapshotToNeon(localSnapshot());
  } catch (error) {
    neonDirty = true;
    console.warn(
      "[neon] Espelho falhou agora, tento de novo em seguida:",
      error instanceof Error ? error.message : error,
    );
    scheduleNeonRetry();
  }
}

const DURABLE_ACTIONS = new Set([
  "createRoom", "joinRoom", "leaveRoom", "findMatch", "cancelMatch",
  "startRankedMatch", "forfeitRankedMatch", "resolveRankedMatch",
  "rankedHeartbeat", "syncProfile", "getLeaderboard", "enterProfile",
  "refreshProfile", "forgetProfile", "saveProfile", "setCountry",
  "getProfileSettings", "saveProfileSettings", "setAvatarPhoto",
  "removeAvatarPhoto", "getFriends", "searchPlayerById",
  "sendFriendRequest", "respondFriendRequest", "removeFriend",
]);

// ---- Contexto das ações ----
function createCtx(): Ctx {
  return {
    db: (<TSchema extends Record<string, unknown>>() =>
      orm as unknown as import("drizzle-orm/bun-sqlite").BunSQLiteDatabase<TSchema>),
    blobs: blobStore,
    async executePrivileged(contract, args) {
      if (contract?.name !== "neonSql") {
        throw new Error(
          `ctx.executePrivileged(${contract?.name ?? "?"}) não existe neste servidor`,
        );
      }
      if (!neonConnectionString) {
        return { enabled: false, results: [], error: null } as never;
      }
      const { queries } = args as {
        queries: Parameters<typeof runNeonHttpSql>[1];
      };
      return runNeonHttpSql(neonConnectionString, queries) as never;
    },
    viewer: {
      // Só pra uso local/temporário do dono (criar a conta
      // verificada antes de divulgar). NUNCA ligar no Render
      // público: todo visitante viraria "dono" pro servidor.
      isOwner: process.env.RUSH_STRIKE_OWNER === "1",
    },
    invalidateQueries() {
      // Servidor standalone não empurra invalidação: o cliente
      // atualiza pelas respostas das ações e pelo polling dele.
    },
    agent: {
      async spawnTask() {
        seedMusicFromEmbedded();
        return { ok: true };
      },
    },
  };
}

// ---- HTTP ----
function serveFileWithRanges(
  req: Request,
  filePath: string,
  contentType: string,
  cacheControl: string,
): Response {
  const total = statSync(filePath).size;
  const rangeHeader = req.headers.get("range");
  if (rangeHeader && rangeHeader.startsWith("bytes=")) {
    const [startRaw, endRaw] = rangeHeader.slice(6).split("-");
    const start = startRaw ? Number(startRaw) : 0;
    const end = endRaw ? Math.min(Number(endRaw), total - 1) : total - 1;
    if (
      Number.isInteger(start) &&
      Number.isInteger(end) &&
      start >= 0 &&
      end >= start &&
      start < total
    ) {
      return new Response(Bun.file(filePath).slice(start, end + 1), {
        status: 206,
        headers: {
          "Content-Type": contentType,
          "Content-Length": String(end - start + 1),
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Accept-Ranges": "bytes",
          "Cache-Control": cacheControl,
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
  }
  return new Response(Bun.file(filePath), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(total),
      "Accept-Ranges": "bytes",
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function handleAction(req: Request): Promise<Response> {
  let body: { action?: unknown; args?: unknown };
  try {
    body = (await req.json()) as { action?: unknown; args?: unknown };
  } catch {
    return Response.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }
  const actionName = typeof body?.action === "string" ? body.action : "";
  const actionMap = Actions as Record<
    string,
    (typeof Actions)[keyof typeof Actions]
  >;
  const def = Object.prototype.hasOwnProperty.call(actionMap, actionName)
    ? actionMap[actionName]
    : undefined;
  if (!def) {
    return Response.json(
      { error: `Ação desconhecida: ${actionName}` },
      { status: 404 },
    );
  }
  const parsed = def.request.safeParse(body.args ?? {});
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => ({
      path: issue.path.map((p) => (typeof p === "symbol" ? String(p) : p)),
      message: issue.message,
    }));
    return Response.json(
      { error: issues[0]?.message ?? "Dados inválidos.", issues },
      { status: 400 },
    );
  }

  const execute = async (): Promise<Response> => {
    const durable = DURABLE_ACTIONS.has(actionName);
    if (durable && !(await ensureNeonBeforeDurable())) {
      return Response.json(
        {
          error:
            "O servidor ainda tá carregando as contas. Espera uns segundinhos e tenta de novo!",
        },
        { status: 503, headers: { "Retry-After": "3" } },
      );
    }
    try {
      const result = await def.handler(createCtx(), parsed.data as never);
      return Response.json(result, { status: 200 });
    } catch (err) {
      console.error(`[action:${actionName}] error:`, err);
      return Response.json(
        { error: "Erro interno no servidor do jogo." },
        { status: 500 },
      );
    } finally {
      if (durable) await pushAfterDurable();
    }
  };

  return DURABLE_ACTIONS.has(actionName) ? enqueueDurable(execute) : execute();
}

void startNeonInit();

const server = Bun.serve({
  hostname: HOST,
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    const pathname = url.pathname;

    if (pathname === "/health" && req.method === "GET") {
      return Response.json({
        ok: true,
        game: "Rush Strike Offline",
        version: "v1.0",
        neon: neonEnabled ? (neonReady ? "ready" : "loading") : "local",
        neonDirty: neonEnabled ? neonDirty : false,
      });
    }

    if (pathname === "/actions" && req.method === "POST") {
      return handleAction(req);
    }

    if (
      pathname.startsWith("/blobs/") &&
      (req.method === "GET" || req.method === "HEAD")
    ) {
      const rawKey = pathname.slice("/blobs/".length);
      let decodedKey: string;
      try {
        decodedKey = rawKey.split("/").map(decodeURIComponent).join("/");
      } catch {
        return new Response("Bad Request", { status: 400 });
      }
      if (decodedKey.endsWith(".meta.json")) {
        return new Response("Not Found", { status: 404 });
      }
      try {
        const full = safeBlobPath(decodedKey);
        if (!existsSync(full) || statSync(full).isDirectory()) {
          return new Response("Not Found", { status: 404 });
        }
        const cacheControl = decodedKey.startsWith("music/")
          ? "public, max-age=86400"
          : "public, max-age=3600";
        return serveFileWithRanges(
          req,
          full,
          readBlobContentType(full),
          cacheControl,
        );
      } catch {
        return new Response("Forbidden", { status: 403 });
      }
    }

    if (req.method === "GET" || req.method === "HEAD") {
      const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      const candidate = resolve(CLIENT_DIST_DIR, rel);
      if (
        candidate.startsWith(CLIENT_DIST_DIR + "/") &&
        existsSync(candidate) &&
        !statSync(candidate).isDirectory()
      ) {
        const cacheControl =
          rel === "index.html"
            ? "no-cache"
            : "public, max-age=31536000, immutable";
        return serveFileWithRanges(req, candidate, guessMime(candidate), cacheControl);
      }
      const indexHtml = join(CLIENT_DIST_DIR, "index.html");
      if (!extname(rel) && existsSync(indexHtml)) {
        return serveFileWithRanges(req, indexHtml, "text/html; charset=utf-8", "no-cache");
      }
    }

    return new Response("Not Found", { status: 404 });
  },
});

console.log(
  `[server] Rush Strike Offline em http://${server.hostname}:${server.port} (Neon ${neonEnabled ? "configurado, tabelas offline_*" : "desligado, só banco local"})`,
);
