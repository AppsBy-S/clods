const fs = require('fs');
const path = require('path');

const appDataDir = path.join(process.env.APPDATA || path.join(require('os').homedir(), 'AppData', 'Roaming'), 'Clods');
const logFile = path.join(appDataDir, 'clods.log');
const MAX = 1024 * 1024;

function write(level, msg, extra) {
  try {
    fs.mkdirSync(appDataDir, { recursive: true });
    try {
      if (fs.statSync(logFile).size > MAX) fs.renameSync(logFile, logFile + '.old');
    } catch { /* no existe aún */ }
    let line = `${new Date().toISOString()} [${level}] ${msg}`;
    if (extra !== undefined) line += ' ' + (extra instanceof Error ? (extra.stack || extra.message) : JSON.stringify(extra));
    fs.appendFileSync(logFile, line + '\n', 'utf8');
  } catch { /* no hay nada mejor que hacer */ }
}

module.exports = {
  appDataDir,
  logFile,
  info: (m, e) => write('info', m, e),
  warn: (m, e) => write('warn', m, e),
  error: (m, e) => write('error', m, e),
};
