// Configuración de perfiles: %APPDATA%\Clods\profiles.json
// Las carpetas de datos de los perfiles propios van en %LOCALAPPDATA%\Clods\profiles\<id>
const fs = require('fs');
const path = require('path');
const log = require('./log');

const configFile = path.join(log.appDataDir, 'profiles.json');
const profilesRoot = path.join(process.env.LOCALAPPDATA || path.join(require('os').homedir(), 'AppData', 'Local'), 'Clods', 'profiles');

const COLORS = ['#FFB05C', '#5CD6BA', '#7AA2FF', '#FF7A8A', '#C792EA', '#E6D35C'];

function defaults() {
  return {
    version: 1,
    profiles: [
      { id: 'principal', name: 'Cuenta principal', color: COLORS[0], useDefault: true },
      { id: 'negocio', name: 'Cuenta negocio', color: COLORS[1], useDefault: false },
    ],
  };
}

function load() {
  try {
    const data = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    if (!data || !Array.isArray(data.profiles)) throw new Error('formato no válido');
    return data;
  } catch (e) {
    if (e.code !== 'ENOENT') {
      log.error('No se pudo leer profiles.json; se guarda copia y se usan valores por defecto', e);
      try { fs.copyFileSync(configFile, configFile + '.corrupto-' + Date.now()); } catch { /* ignore */ }
    }
    const d = defaults();
    save(d);
    return d;
  }
}

function save(cfg) {
  fs.mkdirSync(path.dirname(configFile), { recursive: true });
  const tmp = configFile + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), 'utf8');
  fs.renameSync(tmp, configFile);
}

function slug(name) {
  const s = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return s || 'perfil';
}

function uniqueId(cfg, name) {
  const base = slug(name);
  let id = base, n = 2;
  const taken = (x) => cfg.profiles.some((p) => p.id === x) || fs.existsSync(path.join(profilesRoot, x));
  while (taken(id)) id = `${base}-${n++}`;
  return id;
}

function profileDir(p) {
  return p.useDefault ? null : path.join(profilesRoot, p.id);
}

module.exports = { configFile, profilesRoot, COLORS, load, save, uniqueId, profileDir };
