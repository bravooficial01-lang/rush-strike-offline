FROM oven/bun:1.2

WORKDIR /app

COPY package.json bun.lock bunfig.toml tsconfig.base.json ./
COPY sdk ./sdk
COPY client ./client
COPY server ./server
COPY drizzle ./drizzle

RUN bun install && bun run build

ENV PORT=3000
ENV HOST=0.0.0.0
ENV DATA_DIR=/app/data
VOLUME ["/app/data"]
EXPOSE 3000

CMD ["bun", "run", "start"]
