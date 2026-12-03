'use strict';

const path = require('node:path');
const { app, BrowserWindow, Menu, Tray, dialog, ipcMain, session, shell, nativeImage } = require('electron');
const WebSocket = require('ws');
const config = require('./config');
const { createBridge, TOKEN } = require('./bridge');
const { runStartupUpdate, scheduleBackgroundUpdates } = require('./updater');

const icon = path.join(__dirname, '..', 'assets', 'icon.png');
let mainWindow = null, splash = null, tray = null, bridge = null, quitting = false;
let bridgeState = { running: false, tikfinity: 'waiting', cloud: 'idle', queued: 0, sent: 0, dropped: 0, lastEventAt: 0, reason: '' };

if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId('com.widcontact.desktop');

// ---- Navigation policy -----------------------------------------------------
function parse(address) { try { return new URL(address); } catch { return null; } }
const isWidContact = address => parse(address)?.origin === config.ORIGIN;
function isSignIn(address) {
  const url = parse(address);
  return Boolean(url && url.protocol === 'https:' && config.LOGIN_HOSTS.some(host => url.hostname === host || url.hostname.endsWith(`.${host}`)));
}
function openOutside(address) {
  const url = parse(address);
  if (url && (url.protocol === 'https:' || url.protocol === 'mailto:')) void shell.openExternal(url.href);
}
const securePreferences = extra => ({ contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, webviewTag: false, devTools: !app.isPackaged, ...extra });

function guard(contents) {
  contents.on('will-navigate', (event, address) => {
    if (isWidContact(address) || isSignIn(address)) return;
    event.preventDefault(); openOutside(address);
  });
  contents.on('will-redirect', (event, address) => {
    if (isWidContact(address) || isSignIn(address)) return;
    event.preventDefault(); openOutside(address);
  });
  contents.setWindowOpenHandler(({ url }) => {
    // Overlay previews and community pages open in their own window; everything else goes to the browser.
    if (isWidContact(url)) return { action: 'allow', overrideBrowserWindowOptions: { width: 1100, height: 760, icon, backgroundColor: '#03050c', autoHideMenuBar: true, webPreferences: securePreferences() } };
    openOutside(url);
    return { action: 'deny' };
  });
  contents.on('will-attach-webview', event => event.preventDefault());
}
app.on('web-contents-created', (_event, contents) => guard(contents));

// ---- Windows ---------------------------------------------------------------
function createSplash() {
  splash = new BrowserWindow({
    width: 460, height: 340, frame: false, resizable: false, maximizable: false, minimizable: false, show: false,
    backgroundColor: '#071322', icon, title: 'WidContact',
    webPreferences: securePreferences({ preload: path.join(__dirname, 'splash-preload.js') }),
  });
  splash.once('ready-to-show', () => splash?.show());
  splash.on('closed', () => { splash = null; });
  return splash.loadFile(path.join(__dirname, 'splash.html'), { query: { version: app.getVersion() } });
}
const splashStatus = status => { if (splash && !splash.isDestroyed()) splash.webContents.send('update:status', status); };

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1100, minHeight: 700, show: false,
    backgroundColor: '#03050c', icon, title: 'WidContact', autoHideMenuBar: true,
    webPreferences: securePreferences({ preload: path.join(__dirname, 'preload.js') }),
  });
  const contents = mainWindow.webContents;
  contents.setUserAgent(`${contents.getUserAgent()} WidContactDesktop/${app.getVersion()}`);
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) { event.preventDefault(); contents.reload(); }
  });
  contents.on('did-fail-load', (_event, code, _description, _address, isMainFrame) => {
    // -3 is a cancelled navigation, not a failure.
    if (isMainFrame && code !== -3) void mainWindow?.loadFile(path.join(__dirname, 'offline.html'));
  });
  contents.on('render-process-gone', () => { if (!quitting) void mainWindow?.loadURL(config.START_URL); });
  mainWindow.once('ready-to-show', () => { mainWindow?.show(); splash?.close(); });
  mainWindow.on('close', event => {
    if (quitting || !bridge) return;
    event.preventDefault();
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: 'question', title: 'WidContact', icon: nativeImage.createFromPath(icon),
      message: 'El conector LIVE está activo',
      detail: 'Si cierras WidContact, tus overlays dejarán de recibir eventos de TikFinity.',
      buttons: ['Seguir en segundo plano', 'Cerrar y desconectar', 'Cancelar'], defaultId: 0, cancelId: 2, noLink: true,
    });
    if (choice === 0) { ensureTray(); mainWindow.hide(); }
    if (choice === 1) { quitting = true; app.quit(); }
  });
  mainWindow.on('closed', () => { mainWindow = null; });
  return mainWindow.loadURL(config.START_URL);
}
function showMain() { if (!mainWindow) return; if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.show(); mainWindow.focus(); }
function ensureTray() {
  if (tray) return;
  tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 16, height: 16 }));
  tray.setToolTip('WidContact · conector LIVE activo');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir WidContact', click: showMain },
    { type: 'separator' },
    { label: 'Salir y desconectar', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', showMain);
}

// ---- TikFinity connector ---------------------------------------------------
function publishBridge(state) {
  bridgeState = state;
  if (!state.running) bridge = null;
  if (mainWindow && !mainWindow.isDestroyed() && isWidContact(mainWindow.webContents.getURL())) mainWindow.webContents.send('bridge:state', state);
}
function stopBridge() { const current = bridge; bridge = null; current?.stop('stopped'); }
// Only WidContact's own top-level page in the main window may control the connector.
function trusted(event) {
  return Boolean(mainWindow && event.sender === mainWindow.webContents && event.senderFrame === mainWindow.webContents.mainFrame && isWidContact(event.senderFrame.url));
}
ipcMain.handle('app:version', event => trusted(event) ? app.getVersion() : null);
ipcMain.handle('bridge:state', event => trusted(event) ? bridgeState : null);
ipcMain.handle('bridge:stop', event => { if (!trusted(event)) return null; stopBridge(); return bridgeState; });
ipcMain.handle('bridge:start', (event, token) => {
  if (!trusted(event) || typeof token !== 'string' || !TOKEN.test(token)) return null;
  stopBridge();
  bridge = createBridge({ endpoint: config.BRIDGE_ENDPOINT, tikfinityUrl: config.TIKFINITY_URL, token, WebSocketImpl: WebSocket, onState: publishBridge });
  return bridgeState;
});

// ---- Lifecycle -------------------------------------------------------------
app.on('second-instance', showMain);
app.on('before-quit', () => { quitting = true; stopBridge(); });
app.on('window-all-closed', () => app.quit());

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  const allowed = new Set(['clipboard-sanitized-write', 'fullscreen']);
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => callback(isWidContact(contents.getURL()) && allowed.has(permission)));
  session.defaultSession.setPermissionCheckHandler((_contents, permission, origin) => origin === config.ORIGIN && allowed.has(permission));

  await createSplash();
  if (app.isPackaged) {
    const installing = await runStartupUpdate({ status: splashStatus, timeoutMs: config.UPDATE_CHECK_TIMEOUT_MS });
    if (installing) return; // The updater restarts the app on the new version.
  }
  splashStatus({ phase: 'opening' });
  await createMainWindow().catch(() => {});
  if (app.isPackaged) scheduleBackgroundUpdates({
    everyMs: config.UPDATE_RECHECK_MS,
    onReady: version => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      void dialog.showMessageBox(mainWindow, {
        type: 'info', title: 'WidContact', icon: nativeImage.createFromPath(icon),
        message: `WidContact ${version} está lista`,
        detail: bridge ? 'Se instalará cuando cierres la aplicación, para no interrumpir tu LIVE.' : 'Se instalará al cerrar la aplicación. También puedes reiniciar ahora.',
        buttons: bridge ? ['Entendido'] : ['Reiniciar ahora', 'Más tarde'], defaultId: 0, cancelId: bridge ? 0 : 1, noLink: true,
      }).then(result => { if (!bridge && result.response === 0) { quitting = true; require('electron-updater').autoUpdater.quitAndInstall(true, true); } });
    },
  });
});
