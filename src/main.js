'use strict';

const path = require('node:path');
const { app, BrowserWindow, Menu, Tray, dialog, ipcMain, session, shell, nativeImage } = require('electron');
const config = require('./config');
const { runStartupUpdate, scheduleBackgroundUpdates } = require('./updater');

const icon = path.join(__dirname, '..', 'assets', 'icon.png');
let mainWindow = null, splash = null, tray = null, signIn = null, quitting = false;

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

// El inicio de sesión con TikTok se abre en su propia ventana, con su botón de cerrar: quien no
// quiera continuar la cierra y vuelve a WidContact tal como estaba. Antes ocupaba la ventana
// principal y no había forma de regresar.
function openSignIn(address) {
  if (signIn && !signIn.isDestroyed()) { signIn.focus(); return; }
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const child = new BrowserWindow({
    width: 520, height: 780, minWidth: 420, minHeight: 600, parent, modal: Boolean(parent), show: false,
    backgroundColor: '#ffffff', icon, title: 'Iniciar sesión con TikTok · cierra esta ventana para cancelar', autoHideMenuBar: true,
    webPreferences: securePreferences(),
  });
  signIn = child;
  let finished = false;
  // TikTok devuelve al usuario a WidContact: esa dirección se abre en la ventana principal.
  const finish = (event, address) => {
    if (finished || !isWidContact(address)) return;
    finished = true; event.preventDefault();
    if (mainWindow && !mainWindow.isDestroyed()) void mainWindow.loadURL(address);
    child.destroy();
  };
  child.webContents.on('will-navigate', finish);
  child.webContents.on('will-redirect', finish);
  child.on('page-title-updated', event => event.preventDefault());
  child.once('ready-to-show', () => child.show());
  child.on('closed', () => {
    if (signIn === child) signIn = null;
    // Cancelado: la página principal pudo quedar esperando; se recarga para dejarla lista.
    if (!finished && !quitting && mainWindow && !mainWindow.isDestroyed() && isWidContact(mainWindow.webContents.getURL())) mainWindow.webContents.reload();
  });
  void child.loadURL(address);
}

function guard(contents) {
  const fromMain = () => Boolean(mainWindow && !mainWindow.isDestroyed() && contents === mainWindow.webContents);
  const route = (event, address) => {
    if (isWidContact(address)) return;
    if (isSignIn(address)) { if (fromMain()) { event.preventDefault(); openSignIn(address); } return; }
    event.preventDefault(); openOutside(address);
  };
  contents.on('will-navigate', route);
  contents.on('will-redirect', route);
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

// ---- Page bridge -------------------------------------------------------------
// La conexión con el LIVE la hace el servidor de WidContact: la app solo informa su versión.
function trusted(event) {
  return Boolean(mainWindow && event.sender === mainWindow.webContents && event.senderFrame === mainWindow.webContents.mainFrame && isWidContact(event.senderFrame.url));
}
ipcMain.handle('app:version', event => trusted(event) ? app.getVersion() : null);

// ---- Lifecycle -------------------------------------------------------------
app.on('second-instance', showMain);
app.on('before-quit', () => { quitting = true; });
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
        detail: 'Se instalará al cerrar la aplicación. También puedes reiniciar ahora.',
        buttons: ['Reiniciar ahora', 'Más tarde'], defaultId: 0, cancelId: 1, noLink: true,
      }).then(result => { if (result.response === 0) { quitting = true; require('electron-updater').autoUpdater.quitAndInstall(true, true); } });
    },
  });
});
