# Prueba de concepto: lanzar Claude Desktop (MSIX) con --user-data-dir
# Metodo 1: IApplicationActivationManager::ActivateApplication
param(
    [Parameter(Mandatory)][string]$ProfileDir,
    [ValidateSet('com','alias','exe')][string]$Method = 'com',
    [string]$Url
)
$ErrorActionPreference = 'Stop'

$pkg = Get-AppxPackage -Name Claude | Select-Object -First 1
if (-not $pkg) { throw 'No encuentro Claude Desktop instalado (paquete MSIX).' }
$manifest = Get-AppxPackageManifest $pkg
$appId = ($manifest.Package.Applications.Application | Where-Object { $_.Executable -match 'Claude\.exe$' } | Select-Object -First 1).Id
$aumid = "$($pkg.PackageFamilyName)!$appId"
New-Item -ItemType Directory -Force $ProfileDir | Out-Null
$argsLine = "--user-data-dir=`"$ProfileDir`""
if ($Url) { $argsLine += " -- `"$Url`"" }
Write-Host "AUMID: $aumid"
Write-Host "Args : $argsLine"

switch ($Method) {
  'com' {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class AppAct {
  [ComImport, Guid("2e941141-7f97-4756-ba1d-9decde894a3d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IApplicationActivationManager {
    int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)] string appUserModelId, [MarshalAs(UnmanagedType.LPWStr)] string arguments, int options, out uint processId);
    int ActivateForFile(IntPtr a, IntPtr b, [MarshalAs(UnmanagedType.LPWStr)] string c, out uint d);
    int ActivateForProtocol(IntPtr a, IntPtr b, out uint c);
  }
  [ComImport, Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C")]
  class ApplicationActivationManager {}
  public static uint Activate(string aumid, string args) {
    var m = (IApplicationActivationManager)new ApplicationActivationManager();
    uint pid; int hr = m.ActivateApplication(aumid, args, 0, out pid);
    if (hr < 0) Marshal.ThrowExceptionForHR(hr);
    return pid;
  }
}
'@
    $procId = [AppAct]::Activate($aumid, $argsLine)
    Write-Host "PID: $procId"
  }
  'alias' {
    $alias = Join-Path $env:LOCALAPPDATA 'Microsoft\WindowsApps\claude-desktop.exe'
    $p = Start-Process -FilePath $alias -ArgumentList $argsLine -PassThru
    Write-Host "PID: $($p.Id)"
  }
  'exe' {
    $exe = Join-Path $pkg.InstallLocation 'app\Claude.exe'
    $p = Start-Process -FilePath $exe -ArgumentList $argsLine -PassThru
    Write-Host "PID: $($p.Id)"
  }
}
