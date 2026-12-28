// Throwaway window. For hands-off runs: --press=launch --stop-after=4000 --close-after=8000 --shot=file.png
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, ipcMain } from "electron";
import { openDive } from "./dive.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const flag = (name) => app.commandLine.getSwitchValue(name);
const handsOff = ["press", "close-after", "shot"].some((f) => app.commandLine.hasSwitch(f));
app.setPath("userData", join(here, "../dives/window"));

// Electron is only ready once this file has loaded, so nothing here may wait for it at the top level.
void app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 460, height: 420, show: !handsOff, webPreferences: { nodeIntegration: true, contextIsolation: false } });
  const dive = openDive(join(here, "../dives/link-b"), (state) => {
    console.log(state.status, "| reports", state.reports.length, "| tokens", state.tokens);
    if (!win.isDestroyed()) win.webContents.send("state", state);
    if (handsOff && /^(Stopped|Done|Paused|Problem)/.test(state.status)) setTimeout(quit, 500);
  });
  async function quit() {
    if (flag("shot")) writeFileSync(flag("shot"), (await win.webContents.capturePage()).toPNG());
    app.quit();
  }
  ipcMain.on("launch", () => void dive.launch());
  ipcMain.on("stop", () => dive.stop());
  app.on("window-all-closed", () => app.quit());

  await win.loadFile(join(here, "index.html"));
  win.webContents.send("state", dive.state);
  const press = (id) => win.webContents.executeJavaScript(`document.getElementById("${id}").click()`);
  const later = (name, act) => flag(name) && setTimeout(act, Number(flag(name)));
  void dive.resume();
  if (flag("press")) void press(flag("press"));
  later("stop-after", () => press("stop"));
  later("close-after", () => {
    console.log("closing the window now");
    win.close();
  });
});
