// Bundles the Electron shell and the agents' check command into dist-app.
import { rmSync } from "node:fs";
import esbuild from "esbuild";

rmSync("dist-app", { recursive: true, force: true });
for (const [from, to] of [["electron/main.ts", "main.cjs"], ["electron/preload.ts", "preload.cjs"], ["backend/check-cli.ts", "check.cjs"]]) {
  await esbuild.build({ entryPoints: [from], outfile: `dist-app/${to}`, bundle: true, platform: "node", format: "cjs", target: "node22", external: ["electron"], logLevel: "warning" });
}
