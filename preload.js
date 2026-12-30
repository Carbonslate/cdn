const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("updaterAPI", {
  onUpdateAvailable: (callback) => {
    ipcRenderer.on("update-available", (_event, version) => callback(version));
  },
  startUpdate: () => {
    ipcRenderer.send("start-update");
  },
});

contextBridge.exposeInMainWorld("electronAPI", {
  openFolder: () => ipcRenderer.invoke("fs:openFolder"),
  openFile: () => ipcRenderer.invoke("fs:openFile"),
  readDir: (dirPath) => ipcRenderer.invoke("fs:readDir", dirPath),
  readFile: (filePath) => ipcRenderer.invoke("fs:readFile", filePath),
  writeFile: (filePath, content) =>
    ipcRenderer.invoke("fs:writeFile", filePath, content),
  createFile: (filePath) => ipcRenderer.invoke("fs:createFile", filePath),
  createFolder: (folderPath) => ipcRenderer.invoke("fs:createFolder", folderPath),

  createTerminal: (opts) => ipcRenderer.invoke("terminal:create", opts),
  writeTerminal: (id, data) => ipcRenderer.send("terminal:write", { id, data }),
  killTerminal: (id) => ipcRenderer.send("terminal:kill", { id }),
  onTerminalData: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("terminal:data", listener);
    return () => ipcRenderer.removeListener("terminal:data", listener);
  },
  onTerminalExit: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("terminal:exit", listener);
    return () => ipcRenderer.removeListener("terminal:exit", listener);
  },
  onMenuAction: (callback) => {
    const listener = (_event, action) => callback(action);
    ipcRenderer.on("menu:action", listener);
    return () => ipcRenderer.removeListener("menu:action", listener);
  },
});
