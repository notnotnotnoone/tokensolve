// The narrow bridge the window uses.
import { contextBridge, ipcRenderer } from "electron";
import type { AppState, TokenSolve } from "../src/lib/api.ts";

const api: TokenSolve = {
  invoke: (command, args) => ipcRenderer.invoke("tokensolve:invoke", command, args),
  onState: (listen) => void ipcRenderer.on("tokensolve:state", (_event, state: AppState) => listen(state)),
};
contextBridge.exposeInMainWorld("tokensolve", api);
