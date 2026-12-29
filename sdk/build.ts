import tailwind from "bun-plugin-tailwind";
import { rmSync } from "node:fs";
import { resolve } from "node:path";

export async function buildClient(): Promise<void> {
  const clientDir = resolve(process.cwd(), "client");
  const outdir = resolve(clientDir, "dist");
  const entrypoint = resolve(clientDir, "index.html");

  rmSync(outdir, { recursive: true, force: true });

  const result = await Bun.build({
    entrypoints: [entrypoint],
    outdir,
    target: "browser",
    minify: true,
    sourcemap: "none",
    define: {
      "process.env.NODE_ENV": JSON.stringify("production"),
    },
    plugins: [tailwind],
  });

  if (!result.success) {
    for (const log of result.logs) {
      console.error(log);
    }
    throw new Error("Client build failed");
  }

  console.log(`Built ${result.outputs.length} client artifact(s) into ${outdir}`);
}
