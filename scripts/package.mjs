// Packs the built app for the computer it runs on, and zips it into release/.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { packager } from "@electron/packager";

const mac = process.platform === "darwin";
const arch = mac ? "arm64" : "x64";
const { name, productName, version, main, devDependencies } = JSON.parse(readFileSync("package.json", "utf8"));

// Only what's listed goes in, so nothing else lying in the folder can ship.
const stage = join("release", "stage");
rmSync("release", { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
for (const folder of ["dist", "dist-app", "prompts"]) cpSync(folder, join(stage, folder), { recursive: true });
writeFileSync(join(stage, "package.json"), JSON.stringify({ name, productName, version, main }));

// Not an archive: agents run dist-app/check.cjs with plain Node, which can't read inside one.
const [out] = await packager({ dir: stage, out: "release", platform: process.platform, arch, electronVersion: devDependencies.electron, asar: false, prune: false, appBundleId: "io.github.notnotnotnoone.mathharness" });

const zip = resolve("release", `Math-Harness-${version}-${mac ? "mac-apple-silicon" : "windows-x64"}.zip`);
if (mac) {
  const bundle = join(out, `${productName}.app`);
  // Apple Silicon won't open a changed app unless it's signed again, even by nobody.
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", bundle], { stdio: "inherit" });
  execFileSync("codesign", ["--verify", "--deep", "--strict", bundle], { stdio: "inherit" });
  execFileSync("ditto", ["-c", "-k", "--keepParent", bundle, zip], { stdio: "inherit" });
} else execFileSync("tar", ["-a", "-c", "-f", zip, "-C", "release", out.split(/[\\/]/).at(-1)], { stdio: "inherit" });

console.log(zip);
