// Detección de Claude Desktop y lanzamiento con --user-data-dir.
// Orden de métodos (comprobado en la prueba de concepto):
//   1. App empaquetada (MSIX): IApplicationActivationManager::ActivateApplication con el AUMID leído del manifiesto.
//   2. Alias de ejecución de la app (claude-desktop.exe) si la activación COM falla.
//   3. Instalación clásica (claude.exe en rutas habituales).
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const log = require('./log');

let helperPath = null;
function setHelperPath(p) { helperPath = p; }

function run(file, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { windowsHide: true, timeout: opts.timeout || 30000, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        err.stdout = stdout; err.stderr = stderr;
        return reject(err);
      }
      resolve(stdout);
    });
  });
}

const DETECT_PS = `
$ErrorActionPreference = 'Stop'
$out = @{ msix = $null }
$pkgs = @(Get-AppxPackage -Name 'Claude*' | Where-Object { $_.PackageFamilyName -like 'Claude_*' })
foreach ($p in $pkgs) {
  $m = Get-AppxPackageManifest $p
  $app = @($m.Package.Applications.Application | Where-Object { $_.Executable -match '(^|\\\\)Claude\\.exe$' })[0]
  if ($app) {
    $out.msix = @{ family = $p.PackageFamilyName; appId = $app.Id; installLocation = $p.InstallLocation; version = $p.Version.ToString() }
    break
  }
}
$out | ConvertTo-Json -Compress
`;

let detected = null;
let detecting = null;

function exists(p) {
  // Los alias de ejecución de apps son puntos de análisis: existsSync puede devolver false aunque existan.
  try { fs.lstatSync(p); return true; } catch { return false; }
}

function detect(force = false) {
  if (detected && !force) return Promise.resolve(detected);
  if (!detecting) detecting = doDetect().finally(() => { detecting = null; });
  return detecting;
}

async function doDetect() {
  const result = { kind: null };
  try {
    const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const out = await run(ps, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', DETECT_PS]);
    const j = JSON.parse(out.trim() || '{}');
    if (j.msix && j.msix.appId) {
      const alias = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'claude-desktop.exe');
      Object.assign(result, {
        kind: 'msix',
        aumid: `${j.msix.family}!${j.msix.appId}`,
        family: j.msix.family,
        installLocation: j.msix.installLocation,
        version: j.msix.version,
        alias: exists(alias) ? alias : null,
      });
    }
  } catch (e) {
    log.warn('No se pudo consultar los paquetes de Windows (Get-AppxPackage)', e);
  }
  if (!result.kind) {
    const local = process.env.LOCALAPPDATA || '';
    const candidates = [
      path.join(local, 'AnthropicClaude', 'claude.exe'),
      path.join(local, 'Programs', 'Claude', 'Claude.exe'),
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Claude', 'Claude.exe'),
    ];
    const exe = candidates.find((c) => fs.existsSync(c));
    if (exe) Object.assign(result, { kind: 'classic', exe });
  }
  detected = result;
  log.info('Detección de Claude Desktop', result);
  return result;
}

function quoteArg(a) {
  return /[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a;
}

function buildArgs(userDataDir) {
  return userDataDir ? `--user-data-dir="${userDataDir}"` : '';
}

// Lanza (o trae al frente, si ya está abierta) la instancia de Claude de esa carpeta de datos.
async function launch(userDataDir) {
  const info = await detect();
  if (!info.kind) {
    const e = new Error('No encuentro Claude Desktop instalado. Instálalo desde la Microsoft Store o claude.ai/download y vuelve a abrir Clods.');
    e.userFacing = true;
    throw e;
  }
  if (userDataDir) fs.mkdirSync(userDataDir, { recursive: true });
  const args = buildArgs(userDataDir);

  if (info.kind === 'msix') {
    try {
      const out = await run(helperPath, ['activate', info.aumid, args]);
      log.info(`Activado ${info.aumid} (${args || 'sin argumentos'}) -> PID ${out.trim()}`);
      return { method: 'com', pid: Number(out.trim()) };
    } catch (e) {
      log.warn('Falló la activación COM; pruebo el alias de ejecución', { stderr: e.stderr, message: e.message });
      if (!info.alias) {
        detected = null;
        const err = new Error('No pude abrir Claude Desktop (falló la activación de la app). Revisa el registro de errores.');
        err.userFacing = true;
        throw err;
      }
      return spawnDetached(info.alias, args, 'alias');
    }
  }
  return spawnDetached(info.exe, args, 'classic');
}

function spawnDetached(exe, args, method) {
  return new Promise((resolve, reject) => {
    const child = spawn(`${quoteArg(exe)}${args ? ' ' + args : ''}`, [], { detached: true, stdio: 'ignore', shell: false, windowsVerbatimArguments: true });
    child.once('error', (e) => {
      log.error(`No se pudo lanzar ${exe}`, e);
      const err = new Error(`No pude abrir Claude Desktop (${e.code || e.message}).`);
      err.userFacing = true;
      reject(err);
    });
    child.once('spawn', () => {
      child.unref();
      log.info(`Lanzado ${exe} ${args} (método ${method}) -> PID ${child.pid}`);
      resolve({ method, pid: child.pid });
    });
  });
}

async function processes() {
  try {
    const out = await run(helperPath, ['procs'], { timeout: 15000 });
    return JSON.parse(out.trim() || '[]');
  } catch (e) {
    log.warn('No se pudo listar los procesos de Claude', { message: e.message, stderr: e.stderr });
    return null;
  }
}

async function focus(pid) {
  try { await run(helperPath, ['focus', String(pid)], { timeout: 5000 }); } catch { /* sin ventana visible: Claude la mostrará */ }
}

function norm(p) {
  return path.resolve(p).replace(/[\\/]+$/, '').toLowerCase();
}

// Devuelve el proceso principal de Claude que usa esa carpeta (null = configuración habitual).
function findProcess(procs, userDataDir) {
  if (!procs) return null;
  if (!userDataDir) return procs.find((p) => !p.userDataDir) || null;
  const target = norm(userDataDir);
  return procs.find((p) => p.userDataDir && norm(p.userDataDir) === target) || null;
}

module.exports = { setHelperPath, detect, launch, processes, focus, findProcess, buildArgs };
