// Redirección temporal del protocolo claude:// durante el inicio de sesión de un perfil.
//
// Problema: Claude Desktop registra claude:// en HKCU\Software\Classes\claude con el comando
// `Claude.exe -- "%1"` (sin carpeta de datos). Cuando el navegador devuelve el enlace de login,
// Windows abre Claude con la configuración habitual y el enlace acaba en la cuenta principal.
//
// Solución: mientras un perfil espera el login, Clods apunta ese comando a sí mismo
// (`Clods.exe --protocol-forward "%1"`), reenvía el enlace a la instancia del perfil correcto
// con --user-data-dir y restaura el comando original. Se reafirma cada pocos segundos porque
// Claude vuelve a escribir la clave cada vez que arranca una instancia.
//
// Clods solo toca la clave del protocolo; nunca ve ni guarda el contenido de las sesiones,
// aunque el enlace pase por él (se reenvía tal cual y no se escribe en el registro de errores).
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const log = require('./log');

const KEY = 'HKCU\\Software\\Classes\\claude\\shell\\open\\command';
const stateFile = path.join(log.appDataDir, 'login-redirect.json');
const TIMEOUT_MS = 10 * 60 * 1000;

let ownCommand = null;
let timer = null;
let state = null; // { profileId, original, startedAt }

function reg(args) {
  return new Promise((resolve, reject) => {
    execFile('reg.exe', args, { windowsHide: true, encoding: 'utf8' }, (err, stdout, stderr) => {
      if (err) { err.stderr = stderr; return reject(err); }
      resolve(stdout);
    });
  });
}

async function readCommand() {
  try {
    const out = await reg(['query', KEY, '/ve']);
    const m = out.match(/REG_(?:EXPAND_)?SZ\s+(.*)$/m);
    return m ? m[1].trim() : null;
  } catch {
    return null;
  }
}

function writeCommand(value) {
  return reg(['add', KEY, '/ve', '/t', 'REG_SZ', '/d', value, '/f']);
}

function isOurs(cmd) {
  return !!cmd && /--protocol-forward/i.test(cmd);
}

function init(command) {
  ownCommand = command;
}

function loadState() {
  try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return null; }
}
function saveState(s) {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify(s, null, 2), 'utf8');
}

async function start(profileId) {
  const current = await readCommand();
  const prev = loadState();
  // Si ya apuntaba a Clods (p. ej. tras un cierre inesperado), conservamos el original guardado.
  const original = isOurs(current) ? (prev && prev.original) || null : current;
  state = { profileId, original, startedAt: Date.now() };
  saveState(state);
  await writeCommand(ownCommand);
  log.info(`Redirección de claude:// activada para el perfil "${profileId}"`);
  clearInterval(timer);
  timer = setInterval(async () => {
    if (!state) return;
    if (Date.now() - state.startedAt > TIMEOUT_MS) {
      log.info('Redirección de claude:// caducada (10 min)');
      await stop();
      return;
    }
    const cur = await readCommand();
    if (!isOurs(cur)) {
      // Claude ha vuelto a registrar el protocolo al arrancar: lo apuntamos otra vez a Clods
      // (guardando el valor nuevo como original, por si cambió la versión de Claude).
      if (cur) { state.original = cur; saveState(state); }
      try { await writeCommand(ownCommand); } catch (e) { log.warn('No se pudo reafirmar la redirección', e); }
    }
  }, 2000);
  return state;
}

async function stop() {
  clearInterval(timer);
  timer = null;
  const s = state || loadState();
  state = null;
  if (!s) return;
  try {
    const cur = await readCommand();
    if (isOurs(cur) || cur === null) {
      if (s.original) await writeCommand(s.original);
      else await reg(['delete', 'HKCU\\Software\\Classes\\claude', '/f']).catch(() => {});
    }
    log.info('Redirección de claude:// desactivada; comando original restaurado');
  } catch (e) {
    log.error('No se pudo restaurar el comando original de claude://', e);
  }
  try { fs.unlinkSync(stateFile); } catch { /* ignore */ }
}

// Al arrancar Clods: si quedó una redirección a medias de una ejecución anterior, se restaura.
async function recover() {
  const s = loadState();
  if (s && !state) {
    log.warn('Encontrada redirección de claude:// pendiente de una ejecución anterior; restaurando');
    state = s;
    await stop();
  }
}

function active() {
  return state ? { profileId: state.profileId, startedAt: state.startedAt, expiresAt: state.startedAt + TIMEOUT_MS } : null;
}

function pendingProfileId() {
  const s = state || loadState();
  if (!s || Date.now() - s.startedAt > TIMEOUT_MS) return null;
  return s.profileId;
}

module.exports = { init, start, stop, recover, active, pendingProfileId, readCommand, KEY };
