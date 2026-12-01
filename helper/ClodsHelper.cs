// ClodsHelper: pequeño auxiliar nativo para Clods.
// Comandos:
//   activate <AUMID> <argumentos>   -> activa la app empaquetada (IApplicationActivationManager) e imprime el PID
//   procs                            -> JSON con los procesos principales de Claude (pid, ruta, --user-data-dir, ventana)
//   focus <pid>                      -> trae al frente la ventana principal de ese proceso
// Nunca lee datos de las cuentas: solo lanza procesos y mira líneas de comandos.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Management;
using System.Runtime.InteropServices;
using System.Text;

static class ClodsHelper
{
    [ComImport, Guid("2e941141-7f97-4756-ba1d-9decde894a3d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IApplicationActivationManager
    {
        [PreserveSig] int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)] string appUserModelId, [MarshalAs(UnmanagedType.LPWStr)] string arguments, int options, out uint processId);
        [PreserveSig] int ActivateForFile(IntPtr a, IntPtr b, [MarshalAs(UnmanagedType.LPWStr)] string c, out uint d);
        [PreserveSig] int ActivateForProtocol(IntPtr a, IntPtr b, out uint c);
    }

    [ComImport, Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C")]
    class ApplicationActivationManager { }

    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);

    static int Main(string[] args)
    {
        Console.OutputEncoding = Encoding.UTF8;
        try
        {
            if (args.Length == 0) { Console.Error.WriteLine("Uso: ClodsHelper activate|procs|focus"); return 2; }
            switch (args[0])
            {
                case "activate": return Activate(args[1], args.Length > 2 ? args[2] : "");
                case "procs": return Procs();
                case "focus": return Focus(int.Parse(args[1]));
                default: Console.Error.WriteLine("Comando desconocido: " + args[0]); return 2;
            }
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine(ex.GetType().Name + ": " + ex.Message);
            return 1;
        }
    }

    static int Activate(string aumid, string arguments)
    {
        AllowSetForegroundWindow(-1); // ASFW_ANY: deja que Claude se ponga al frente
        var mgr = (IApplicationActivationManager)new ApplicationActivationManager();
        uint pid;
        int hr = mgr.ActivateApplication(aumid, arguments, 0, out pid);
        if (hr < 0) { Console.Error.WriteLine("ActivateApplication HRESULT 0x" + hr.ToString("X8")); return 3; }
        Console.WriteLine(pid);
        return 0;
    }

    static string JsonStr(string s)
    {
        if (s == null) return "null";
        var sb = new StringBuilder("\"");
        foreach (char c in s)
        {
            if (c == '"' || c == '\\') sb.Append('\\').Append(c);
            else if (c < 0x20) sb.AppendFormat("\\u{0:x4}", (int)c);
            else sb.Append(c);
        }
        return sb.Append('"').ToString();
    }

    // Extrae el valor de --user-data-dir de una línea de comandos (con o sin comillas).
    static string UserDataDir(string cmd)
    {
        const string key = "--user-data-dir=";
        int i = cmd.IndexOf(key, StringComparison.OrdinalIgnoreCase);
        if (i < 0) return null;
        i += key.Length;
        if (i < cmd.Length && cmd[i] == '"')
        {
            int end = cmd.IndexOf('"', i + 1);
            return end < 0 ? cmd.Substring(i + 1) : cmd.Substring(i + 1, end - i - 1);
        }
        int sp = cmd.IndexOf(' ', i);
        return sp < 0 ? cmd.Substring(i) : cmd.Substring(i, sp - i);
    }

    static int Procs()
    {
        var items = new List<string>();
        using (var searcher = new ManagementObjectSearcher("SELECT ProcessId, ExecutablePath, CommandLine FROM Win32_Process WHERE Name = 'claude.exe'"))
        {
            foreach (ManagementObject mo in searcher.Get())
            {
                string cmd = mo["CommandLine"] as string ?? "";
                if (cmd.IndexOf("--type=", StringComparison.OrdinalIgnoreCase) >= 0) continue; // procesos hijos de Chromium
                string exe = mo["ExecutablePath"] as string ?? "";
                // Solo Claude Desktop (no Claude Code u otros claude.exe)
                bool desktop = exe.IndexOf("\\WindowsApps\\Claude_", StringComparison.OrdinalIgnoreCase) >= 0
                               || exe.IndexOf("AnthropicClaude", StringComparison.OrdinalIgnoreCase) >= 0
                               || exe.IndexOf("\\Programs\\Claude\\", StringComparison.OrdinalIgnoreCase) >= 0
                               || exe.IndexOf("\\Program Files\\Claude\\", StringComparison.OrdinalIgnoreCase) >= 0;
                if (!desktop) continue;
                int pid = Convert.ToInt32(mo["ProcessId"]);
                bool window = false;
                try { window = Process.GetProcessById(pid).MainWindowHandle != IntPtr.Zero; } catch { }
                items.Add("{\"pid\":" + pid + ",\"exe\":" + JsonStr(exe) + ",\"userDataDir\":" + JsonStr(UserDataDir(cmd)) + ",\"window\":" + (window ? "true" : "false") + "}");
            }
        }
        Console.WriteLine("[" + string.Join(",", items) + "]");
        return 0;
    }

    static int Focus(int pid)
    {
        var p = Process.GetProcessById(pid);
        IntPtr h = p.MainWindowHandle;
        if (h == IntPtr.Zero) return 4;
        if (IsIconic(h)) ShowWindow(h, 9); // SW_RESTORE
        SetForegroundWindow(h);
        return 0;
    }
}
