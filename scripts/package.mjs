// Packs the built app for the computer it runs on into a one-step installer in release/.
// Windows gets TokenSolve-Setup-<version>.exe; Mac gets TokenSolve-<version>-mac-apple-silicon.dmg.
import builder from "electron-builder";

const files = await builder.build({ config: "electron-builder.yml", publish: "never" });
for (const file of files) console.log(file);
