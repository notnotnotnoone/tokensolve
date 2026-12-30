// Apple Silicon won't open a changed app unless it's signed again, even by nobody.
const { execFileSync } = require("node:child_process");
const { join } = require("node:path");

async function afterPack(context) {
  if (context.electronPlatformName !== "darwin") return;
  const app = join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", app], { stdio: "inherit" });
  execFileSync("codesign", ["--verify", "--deep", "--strict", app], { stdio: "inherit" });
}

module.exports = afterPack;
module.exports.default = afterPack;
