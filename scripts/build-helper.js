// Compila helper/ClodsHelper.cs con el compilador de C# que trae Windows (.NET Framework 4.x).
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'build', 'helper');
fs.mkdirSync(out, { recursive: true });

const candidates = [
  path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
  path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
];
const csc = candidates.find((p) => fs.existsSync(p));
if (!csc) {
  console.error('No encuentro csc.exe (.NET Framework 4). No puedo compilar ClodsHelper.');
  process.exit(1);
}
execFileSync(csc, [
  '/nologo', '/optimize+', '/target:exe', '/platform:anycpu',
  '/reference:System.Management.dll',
  `/out:${path.join(out, 'ClodsHelper.exe')}`,
  path.join(root, 'helper', 'ClodsHelper.cs'),
], { stdio: 'inherit' });
console.log('ClodsHelper.exe compilado en', out);
