const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("dustyLauncher", {
  openReleases: () => ipcRenderer.invoke("launcher:open-releases")
});