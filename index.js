const { app, BrowserWindow, ipcMain, dialog, Menu } = require("electron");
const { autoUpdater } = require("electron-updater");
const path = require("path");
const fs = require("fs");
const pty = require("node-pty");

let mainWindow;
const terminals = new Map();

function readDirectoryEntries(dirPath) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  return entries
    .filter((entry) => entry.name !== "node_modules" && entry.name !== ".git")
    .map((entry) => ({
      name: entry.name,
      path: path.join(dirPath, entry.name),
      isDirectory: entry.isDirectory(),
    }))
    .sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    show: false, // <-- keep it hidden at startup
    backgroundColor: "#1c1c1c", // <-- matches your dark theme, no white flash
    icon: path.join(__dirname, "icon.png"),
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: "#1c1c1c",
      symbolColor: "#d4d4d4",
      height: 44,
    },
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  Menu.setApplicationMenu(null);

  // Maximize and show only when the page is painted and ready
  mainWindow.once("ready-to-show", () => {
    mainWindow.maximize();
    mainWindow.show();
  });

  if (!app.isPackaged) {
    mainWindow.loadURL("http://localhost:5173");
  } else {
    mainWindow.loadFile(path.join(__dirname, "dist", "index.html"));
  }
}
// File & Folder IPC
ipcMain.handle("fs:openFolder", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openDirectory"],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const folderPath = result.filePaths[0];
  return {
    path: folderPath,
    name: path.basename(folderPath),
    entries: readDirectoryEntries(folderPath),
  };
});

ipcMain.handle("fs:openFile", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openFile"],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const filePath = result.filePaths[0];
  const content = fs.readFileSync(filePath, "utf-8");
  return {
    path: filePath,
    name: path.basename(filePath),
    content,
  };
});

ipcMain.handle("fs:readDir", (_event, dirPath) => {
  return readDirectoryEntries(dirPath);
});

ipcMain.handle("fs:readFile", (_event, filePath) => {
  return fs.readFileSync(filePath, "utf-8");
});

ipcMain.handle("fs:writeFile", (_event, filePath, content) => {
  fs.writeFileSync(filePath, content, "utf-8");
  return true;
});

ipcMain.handle("fs:createFile", (_event, filePath) => {
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, "", "utf-8");
  }
  return true;
});

ipcMain.handle("fs:createFolder", (_event, folderPath) => {
  if (!fs.existsSync(folderPath)) {
    fs.mkdirSync(folderPath, { recursive: true });
  }
  return true;
});

// Terminal IPC (node-pty)
ipcMain.handle("terminal:create", (_event, { id, shell, cwd }) => {
  const defaultShell =
    process.platform === "win32" ? "powershell.exe" : process.env.SHELL || "bash";
  const targetShell = shell || defaultShell;
  const targetCwd = cwd && fs.existsSync(cwd) ? cwd : process.cwd();

  const ptyProcess = pty.spawn(targetShell, [], {
    name: "xterm-color",
    cols: 80,
    rows: 24,
    cwd: targetCwd,
    env: process.env,
  });

  terminals.set(id, ptyProcess);

  ptyProcess.onData((data) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("terminal:data", { id, data });
    }
  });

  ptyProcess.onExit(({ exitCode }) => {
    terminals.delete(id);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("terminal:exit", { id, code: exitCode });
    }
  });

  return true;
});

ipcMain.on("terminal:resize", (_event, { id, cols, rows }) => {
  const ptyProcess = terminals.get(id);
  if (ptyProcess) {
    ptyProcess.resize(cols, rows);
  }
});

ipcMain.on("terminal:write", (_event, { id, data }) => {
  const ptyProcess = terminals.get(id);
  if (ptyProcess) {
    ptyProcess.write(data);
  }
});

ipcMain.on("terminal:kill", (_event, { id }) => {
  const ptyProcess = terminals.get(id);
  if (ptyProcess) {
    ptyProcess.kill();
    terminals.delete(id);
  }
});

app.whenReady().then(() => {
  createWindow();

  if (app.isPackaged) {
    autoUpdater.autoDownload = false;
    autoUpdater.checkForUpdates().catch(() => {});
  }
});

autoUpdater.on("update-available", (info) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("update-available", info.version);
  }
});

ipcMain.on("start-update", () => {
  autoUpdater.downloadUpdate().catch(() => {});
});

autoUpdater.on("update-downloaded", () => {
  autoUpdater.quitAndInstall();
});

app.on("window-all-closed", () => {
  for (const ptyProcess of terminals.values()) {
    ptyProcess.kill();
  }
  terminals.clear();
  if (process.platform !== "darwin") app.quit();
});
