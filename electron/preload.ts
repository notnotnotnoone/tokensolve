// The narrow bridge the window uses.
import { contextBridge, ipcRenderer } from "electron";
import type { AppState, Harness } from "../src/lib/api.ts";

const harness: Harness = {
  invoke: (command, args) => ipcRenderer.invoke("harness:invoke", command, args),
  onState: (listen) => void ipcRenderer.on("harness:state", (_event, state: AppState) => listen(state)),
};
contextBridge.exposeInMainWorld("harness", harness);
