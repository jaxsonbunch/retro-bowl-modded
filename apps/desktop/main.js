"use strict";
const { app, BrowserWindow, Menu, shell } = require("electron");
const fs = require("fs");
const http = require("http");
const path = require("path");
const updater = require("./updater");
const discord = require("./discord");
const config = require("./config.json");

// A fixed address, so saves are still there next launch.
const PORT = 27431;
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".ttf": "font/ttf",
  ".otf": "font/otf", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".wasm": "application/wasm"
};

function gameFolder() {
  return app.isPackaged ? path.join(process.resourcesPath, "game")
    : path.join(__dirname, "..", "..", "retro-bowl-ultimate", "game");
}
function serve(bundled, dir) {
  // Read once: an update that lands mid-game applies on the next launch.
  const index = updater.readIndex(dir);
  return new Promise((ok, fail) => {
    const server = http.createServer((request, response) => {
      let file;
      try { file = decodeURIComponent(new URL(request.url, "http://x").pathname).slice(1) || "index.html"; }
      catch (e) { response.writeHead(400).end(); return; }
      if (file.split(/[\\/]/).includes("..")) { response.writeHead(403).end(); return; }
      fs.readFile(updater.resolve(bundled, dir, index, file), (error, data) => {
        if (error) { response.writeHead(404).end(); return; }
        response.writeHead(200, { "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream" });
        response.end(data);
      });
    });
    server.on("error", fail);
    server.listen(PORT, "127.0.0.1", ok);
  });
}
function open() {
  const window = new BrowserWindow({
    width: 1280, height: 720, icon: path.join(__dirname, "icon.png"), backgroundColor: "#3b2850", autoHideMenuBar: true,
    title: "Retro Bowl Ultimate"
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "F11") window.setFullScreen(!window.isFullScreen());
  });
  window.loadURL("http://127.0.0.1:" + PORT + "/index.html");
  return window;
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    const window = BrowserWindow.getAllWindows()[0];
    if (window) { window.restore(); window.focus(); }
  });
  app.whenReady().then(async () => {
    if (process.platform !== "darwin") Menu.setApplicationMenu(null);
    const bundled = gameFolder();
    const dir = path.join(app.getPath("userData"), "update");
    await serve(bundled, dir);
    open();
    discord.start(config.discordClientId);
    updater.update(bundled, dir).catch(() => {});
  });
  app.on("window-all-closed", () => app.quit());
}
