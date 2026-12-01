const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const fs = require('fs');
const path = require('path');
const log = require('./log');
const config = require('./config');
const launcher = require('./launcher');

// Datos internos de Electron (caché de Clods) fuera de %APPDATA%\Clods, para dejar ahí solo profiles.json y el log.
app.setPath('userData', path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'Clods', 'app'));

const resources = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', 'build');
launcher.setHelperPath(app.isPackaged ? path.join(resources, 'ClodsHelper.exe') : path.join(resources, 'helper', 'ClodsHelper.exe'));
const THEME_BG = { dark: '#2b2d31', light: '#f4efe4' };
function currentTheme() { return config.load().theme === 'light' ? 'light' : 'dark'; }
function themeIcon(theme) { return path.join(resources, `icon-${theme || currentTheme()}.ico`); }

// Argumentos para que un acceso directo abra Clods (en desarrollo, electron.exe + carpeta de la app).
function selfArgs(extra) {
  return app.isPackaged ? extra : `"${app.getAppPath()}" ${extra}`;
}

function argValue(argv, name) {
  const i = argv.indexOf(name);
  if (i >= 0 && i + 1 < argv.length) return argv[i + 1];
  const pre = argv.find((a) => a.startsWith(name + '='));
  return pre ? pre.slice(name.length + 1) : null;
}

function findProfile(cfg, key) {
  if (!key) return null;
  const k = key.trim().toLowerCase();
  return cfg.profiles.find((p) => p.name.toLowerCase() === k) || cfg.profiles.find((p) => p.id === k) || null;
}

async function openProfile(p) {
  const dir = config.profileDir(p);
  const procs = await launcher.processes();
  const running = launcher.findProcess(procs, dir);
  const res = await launcher.launch(dir);
  if (running) {
    // Ya estaba abierto: Claude recibe la segunda activación y muestra su ventana; además la traemos al frente.
    setTimeout(() => launcher.focus(running.pid), 700);
  }
  return { ...res, wasRunning: !!running };
}

function errorBox(msg) {
  dialog.showErrorBox('Clods', msg);
}

// ---- Modos sin interfaz -------------------------------------------------------------------

async function handleProfileArg(name) {
  const cfg = config.load();
  const p = findProfile(cfg, name);
  if (!p) {
    errorBox(`No existe ninguna cuenta llamada "${name}" en Clods. Abre Clods para ver las cuentas disponibles.`);
    return;
  }
  try {
    await openProfile(p);
  } catch (e) {
    log.error(`No se pudo abrir el perfil "${name}" desde acceso directo`, e);
    errorBox(e.userFacing ? e.message : `No pude abrir "${p.name}". Revisa ${log.logFile}`);
  }
}

// ---- Arranque ---------------------------------------------------------------------------------

const argv = process.argv.slice(app.isPackaged ? 1 : 2);
const profileArg = argValue(argv, '--profile');

process.on('uncaughtException', (e) => log.error('Excepción no controlada', e));
process.on('unhandledRejection', (e) => log.error('Promesa rechazada sin controlar', e));

let win = null;

if (profileArg) {
  // Acceso directo de una cuenta: abre Claude con ese perfil y termina, sin mostrar el selector.
  app.whenReady().then(() => handleProfileArg(profileArg)).finally(() => app.quit());
} else if (!app.requestSingleInstanceLock()) {
  // Ya hay un Clods abierto: se trae al frente esa ventana.
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
  });

  app.whenReady().then(() => {
    createWindow();
    launcher.detect().catch(() => {});
  });

  app.on('window-all-closed', () => app.quit());
}

function createWindow() {
  Menu.setApplicationMenu(null);
  const theme = currentTheme();
  win = new BrowserWindow({
    width: 460,
    height: 600,
    minWidth: 380,
    minHeight: 420,
    title: 'Clods',
    icon: themeIcon(theme),
    backgroundColor: THEME_BG[theme],
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'), { query: { theme } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.on('closed', () => { win = null; });
}

// ---- IPC --------------------------------------------------------------------------------------

function wrap(fn) {
  return async (_e, ...args) => {
    try {
      return { ok: true, value: await fn(...args) };
    } catch (e) {
      log.error('Error en la interfaz', e);
      return { ok: false, error: e.userFacing ? e.message : `Ha ocurrido un error: ${e.message}. Detalles en ${log.logFile}` };
    }
  };
}

function userError(msg) { const e = new Error(msg); e.userFacing = true; return e; }

function shortcutPath(p) {
  const safe = p.name.replace(/[\\/:*?"<>|]/g, '').trim() || p.id;
  return path.join(app.getPath('desktop'), `Claude - ${safe}.lnk`);
}

function writeShortcut(p) {
  const target = shortcutPath(p);
  const ok = shell.writeShortcutLink(target, 'create', {
    target: process.execPath,
    args: selfArgs(`--profile "${p.name.replace(/"/g, '')}"`),
    description: `Abrir Claude con la cuenta "${p.name}" (Clods)`,
    icon: themeIcon(),
    iconIndex: 0,
    cwd: path.dirname(process.execPath),
  });
  if (!ok) throw userError('No pude crear el acceso directo en el escritorio.');
  log.info(`Acceso directo creado: ${target}`);
  return target;
}

ipcMain.handle('state', wrap(async () => {
  const cfg = config.load();
  const [claude, procs] = await Promise.all([launcher.detect(), launcher.processes()]);
  return {
    claude: { kind: claude.kind, version: claude.version || null },
    procsOk: procs !== null,
    profiles: cfg.profiles.map((p) => {
      const dir = config.profileDir(p);
      const proc = launcher.findProcess(procs, dir);
      return {
        ...p,
        dir,
        open: !!proc,
        hasData: dir ? fs.existsSync(path.join(dir, 'Local State')) : true,
        shortcut: fs.existsSync(shortcutPath(p)),
      };
    }),
  };
}));

ipcMain.handle('open', wrap(async (id) => {
  const cfg = config.load();
  const p = cfg.profiles.find((x) => x.id === id);
  if (!p) throw userError('Esa cuenta ya no existe.');
  return openProfile(p);
}));


function validateName(cfg, name, exceptId) {
  const n = (name || '').trim();
  if (!n) throw userError('Escribe un nombre para la cuenta.');
  if (n.length > 40) throw userError('El nombre es demasiado largo (máximo 40 caracteres).');
  if (/["\\/:*?<>|]/.test(n)) throw userError('El nombre no puede llevar estos caracteres: " \\ / : * ? < > |');
  if (cfg.profiles.some((p) => p.id !== exceptId && p.name.toLowerCase() === n.toLowerCase())) throw userError('Ya hay una cuenta con ese nombre.');
  return n;
}

ipcMain.handle('add', wrap(async ({ name, color, useDefault }) => {
  const cfg = config.load();
  const n = validateName(cfg, name);
  if (useDefault && cfg.profiles.some((p) => p.useDefault)) throw userError('Solo una cuenta puede usar la configuración habitual de Claude.');
  const p = { id: config.uniqueId(cfg, n), name: n, color: color || config.COLORS[cfg.profiles.length % config.COLORS.length], useDefault: !!useDefault };
  cfg.profiles.push(p);
  config.save(cfg);
  log.info(`Cuenta añadida: ${p.id}`);
  return p;
}));

ipcMain.handle('update', wrap(async ({ id, name, color, useDefault }) => {
  const cfg = config.load();
  const p = cfg.profiles.find((x) => x.id === id);
  if (!p) throw userError('Esa cuenta ya no existe.');
  const n = validateName(cfg, name, id);
  if (useDefault && cfg.profiles.some((x) => x.useDefault && x.id !== id)) throw userError('Solo una cuenta puede usar la configuración habitual de Claude.');
  const hadShortcut = fs.existsSync(shortcutPath(p));
  if (hadShortcut && n !== p.name) { try { fs.unlinkSync(shortcutPath(p)); } catch { /* ignore */ } }
  p.name = n;
  if (color) p.color = color;
  p.useDefault = !!useDefault;
  config.save(cfg);
  if (hadShortcut) writeShortcut(p);
  return p;
}));

ipcMain.handle('remove', wrap(async ({ id, deleteData }) => {
  const cfg = config.load();
  const p = cfg.profiles.find((x) => x.id === id);
  if (!p) return;
  const dir = config.profileDir(p);
  if (deleteData && dir) {
    const procs = await launcher.processes();
    if (launcher.findProcess(procs, dir)) throw userError(`"${p.name}" está abierta. Cierra esa ventana de Claude (también desde la bandeja del sistema) y vuelve a intentarlo.`);
    // Comprobación de seguridad: solo se borran carpetas dentro de %LOCALAPPDATA%\Clods\profiles
    const rel = path.relative(config.profilesRoot, dir);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw userError('Por seguridad no borro carpetas fuera de la carpeta de perfiles de Clods.');
    fs.rmSync(dir, { recursive: true, force: true });
    log.info(`Datos borrados: ${dir}`);
  }
  try { fs.unlinkSync(shortcutPath(p)); } catch { /* no había */ }
  cfg.profiles = cfg.profiles.filter((x) => x.id !== id);
  config.save(cfg);
  log.info(`Cuenta quitada de la lista: ${id} (datos ${deleteData && dir ? 'borrados' : 'conservados'})`);
}));

ipcMain.handle('shortcut', wrap(async (id) => {
  const cfg = config.load();
  const p = cfg.profiles.find((x) => x.id === id);
  if (!p) throw userError('Esa cuenta ya no existe.');
  return writeShortcut(p);
}));

ipcMain.handle('confirm-delete', wrap(async (name) => {
  const r = await dialog.showMessageBox(win, {
    type: 'warning',
    buttons: ['Cancelar', 'Borrar definitivamente'],
    defaultId: 0,
    cancelId: 0,
    title: 'Borrar datos de la cuenta',
    message: `¿Borrar la sesión y los datos locales de "${name}"?`,
    detail: 'Se cerrará la sesión de esa cuenta en este PC y tendrás que volver a iniciar sesión. Tus conversaciones siguen en tu cuenta de Claude. Esto no se puede deshacer.',
  });
  return r.response === 1;
}));

ipcMain.handle('open-folder', wrap(async (id) => {
  const cfg = config.load();
  const p = cfg.profiles.find((x) => x.id === id);
  const dir = p && config.profileDir(p);
  if (!dir) throw userError('Esta cuenta usa la carpeta habitual de Claude, que Clods no gestiona.');
  fs.mkdirSync(dir, { recursive: true });
  await shell.openPath(dir);
}));

ipcMain.handle('open-log', wrap(async () => {
  if (!fs.existsSync(log.logFile)) log.info('Registro creado');
  await shell.openPath(log.logFile);
}));

ipcMain.handle('colors', wrap(async () => config.COLORS));

ipcMain.handle('set-theme', wrap(async (theme) => {
  const t = theme === 'light' ? 'light' : 'dark';
  const cfg = config.load();
  cfg.theme = t;
  config.save(cfg);
  if (win) {
    win.setIcon(themeIcon(t));
    win.setBackgroundColor(THEME_BG[t]);
  }
  // Los accesos directos (el de Clods y los de cada cuenta) también cambian al icono del tema.
  const links = [
    path.join(app.getPath('desktop'), 'Clods.lnk'),
    path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Clods.lnk'),
    ...cfg.profiles.map(shortcutPath),
  ];
  for (const l of links) {
    if (!fs.existsSync(l)) continue;
    try { shell.writeShortcutLink(l, 'update', { icon: themeIcon(t), iconIndex: 0 }); } catch (e) { log.warn('No se pudo cambiar el icono de ' + l, e); }
  }
  return t;
}));
