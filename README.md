# Rush Strike Offline — servidor standalone (Render/GitHub)

Jogo de tiro x1 pra celular, separado do Rush Strike online.
Criado por Daniel Serra. Rodapé do jogo: v1.0.

- Modos: **BOT** (treino), **X1 LOCAL** (dois jogadores no mesmo
  aparelho) e **RANQUEADA** sempre contra a IA, com contagem de
  10 segundos. Sem buscar jogador real e sem Sala X1 online.
- **Top Regional** de contas reais disputando pontos contra a IA.
  A partida roda no aparelho; o resultado sincroniza quando tiver
  internet.
- Conta nome+senha **própria deste jogo**: pontos, patente e XP
  separados do online. Todo mundo nasce do zero (1.000 pontos,
  Bronze I) — menos a conta exata do dono (**danielserra**), que
  já nasce/recupera verificada, Ouro IV com 2.135 pontos, Nv. 8
  (1.200 XP), 7 vitórias/0 derrotas e ID 10000001, criando ou
  recuperando com a senha dele. Depois de definida a senha, só
  ela abre a conta; o piso aplica uma vez e derrota depois
  derruba os pontos normalmente.
- 4 arenas que mudam a cada rodada, 6 armas, personagens/visuais
  por patente, gráficos Baixo/Alto e editor de botões.

## Pacote só texto (sem binário solto)

Este repositório não tem nenhum `.mp3`, `.webp` ou `.woff2`
solto: todos os assets binários estão embutidos como texto
(data URI base64) em arquivos `.ts`, byte a byte iguais aos
originais, com tamanho e SHA-256 no cabeçalho de cada arquivo.

- `client/src/assets/*-data.ts` — imagens do menu, sons de tiro,
  gemido de dano, voz "farmei aura", fontes e ícone.
- `server/src/assets/menu-music-data.ts` e
  `server/src/assets/match-music-data.ts` — músicas do menu e da
  partida. O servidor semeia os arquivos na abertura (conferindo
  tamanho e SHA-256) e serve por `/blobs/music/...`, com suporte
  a `Range` pro celular tocar sem baixar tudo de uma vez.
- `client/src/arena-art.ts` — miniaturas das arenas em texto.

## Rodar local

Requisito: Bun 1.2+.

```bash
bun install
bun run build
bun run start
```

Depois abra `http://localhost:3000`. A porta vem de
`process.env.PORT` (padrão 3000), o host de `HOST` (padrão
`0.0.0.0`) e os dados ficam em `DATA_DIR` (padrão `./data`):
SQLite em `data/rush-strike-offline.sqlite` e blobs (músicas e
fotos de perfil) em `data/blobs/`.

Comandos:

- Build: `bun install && bun run build`
- Start: `bun run start`
- Health check: `GET /health`

## Publicar no Render (link pra colocar no APK)

1. Suba o **conteúdo desta pasta** pra raiz do repositório
   `rush-strike-offline` no GitHub (não uma pasta dentro dele).
2. No Render, crie o serviço a partir desse repositório. O
   `render.yaml` já define serviço web Docker, plano free,
   health check `/health` e deploy automático a cada push.
   Sem Blueprint, os comandos são os mesmos: build
   `bun install && bun run build`, start `bun run start`
   (ou deploy pelo `Dockerfile`).
3. Quando ficar **Live**, o link do serviço (algo como
   `https://rush-strike-offline.onrender.com`, se o nome estiver
   livre) é o link que vai no criador de APK. O APK é a casca que
   abre esse link: atualizar o jogo é publicar no Render, sem
   gerar APK novo. Conta, Top Regional e a primeira carga das
   músicas precisam de internet; a partida contra a IA e o X1
   Local rodam no aparelho depois que o jogo carrega.

## Neon opcional (conta e Top Regional persistentes)

No plano free do Render o disco é temporário: sem banco externo,
conta, pontos e Top Regional resetam em redeploy/restart. Pra
persistir, ligue um Neon **próprio do offline**:

1. No Neon, crie um projeto ou banco separado pro Rush Strike
   Offline e copie a string de conexão (`postgresql://...`).
   Não reutilize a string do Rush Strike online: mesmo com as
   tabelas separadas (abaixo), banco separado evita confusão e
   apagar um jogo não apaga o outro.
2. No Render: serviço do jogo → **Environment** → **Add
   Environment Variable** → nome `NEON_DATABASE_URL`, valor = a
   string copiada → salvar e esperar o redeploy ficar Live.
   A string só existe no painel do Render: nunca no código,
   nunca no chat, nunca em print.
3. Na primeira abertura com a variável, o servidor cria as
   tabelas `offline_*` (contas, Top Regional, sessão, HUD,
   amigos, histórico ranqueado e fotos de perfil) e passa a
   espelhar tudo nelas a cada ação de conta/pontos. Servidor
   novo ou resetado baixa as contas de volta antes de responder
   Entrar/Criar Conta; se o Neon estiver fora do ar e o banco
   local estiver vazio, o jogo pede pra tentar de novo em vez de
   dizer que o usuário não existe.
4. Sem `NEON_DATABASE_URL`, nada quebra: o jogo roda só no
   SQLite local, como no teste local.

Ligue o Neon **antes de divulgar o link**. Se já existirem contas
só no banco local e o Neon estiver vazio, elas sobem sozinhas na
primeira abertura com a variável.

## Variáveis de ambiente

- `PORT` — porta do servidor (o Render injeta; padrão local 3000).
- `HOST` — padrão `0.0.0.0`.
- `DATA_DIR` — pasta do SQLite e dos blobs (padrão `./data`;
  no Render, `/app/data`).
- `DATABASE_PATH` — caminho do SQLite (padrão
  `<DATA_DIR>/rush-strike-offline.sqlite`).
- `NEON_DATABASE_URL` — opcional; string de conexão do Neon
  próprio do offline (ver acima).
- `RUSH_STRIKE_OWNER=1` — **só local/temporário**, pra o dono
  criar a conta verificada antes de divulgar. Nunca ligue no
  Render público: todo visitante viraria "dono" pro servidor.
  Depois de criar a conta e ela espelhar no Neon, desligue.

## Estrutura

- `client/src/App.tsx` — telas do jogo e ligação com o servidor.
- `client/src/game.ts` — motor da partida (canvas, armas, bot,
  arenas, personagens, sons).
- `client/src/theme.css` — visual de todas as telas.
- `client/src/assets/*-data.ts` — assets do cliente em texto.
- `server/src/actions.ts` — ações do servidor: contas, rank,
  Top Regional, perfil, amigos, foto e proteção anti-abuso.
- `server/src/index.ts` — servidor standalone (Bun): cliente
  compilado, `POST /actions`, `GET /blobs/*`, `GET /health`,
  SQLite local, semeadura das músicas e espelho Neon `offline_*`.
- `server/src/assets/*-data.ts` — músicas em texto.
- `server/src/neon-http.ts` — chamada HTTP ao Neon.
- `server/src/schema.ts` + `drizzle/` — tabelas e migração inicial
  (sem nenhuma conta semeada).
- `sdk/` — SDK mínimo local (`@hatch/space-sdk`): `defineAction`,
  cliente RPC e bundler do cliente com Tailwind.
- `render.yaml`, `Dockerfile`, `package.json`, `bun.lock` —
  publicação no Render/GitHub.
