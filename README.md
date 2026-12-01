# Clods

> **Proyecto no oficial.** Clods no está afiliado, respaldado ni mantenido por Anthropic. «Claude» y «Claude Desktop» son marcas de Anthropic y se mencionan solo para describir con qué programa funciona Clods. Úsalo bajo tu responsabilidad.

Selector de cuentas para **Claude Desktop** en Windows. Cada cuenta se abre en su propia instancia de Claude con su propia carpeta de datos, así que puedes tener varias cuentas abiertas a la vez y cada una conserva su sesión.

Clods **nunca lee, copia ni guarda** contraseñas, cookies ni sesiones: solo decide con qué carpeta de datos (`--user-data-dir`) se abre Claude.

## Cómo funciona

- **Cuenta principal**: abre Claude con su configuración habitual (sin `--user-data-dir`), así que sigue con la sesión que ya tenías.
- **Las demás cuentas**: abren Claude con `--user-data-dir="%USERPROFILE%\.clods\profiles\<id>"`.
- Claude de la Microsoft Store (MSIX) se abre con `IApplicationActivationManager::ActivateApplication` y el AUMID que se lee del manifiesto del paquete (`Claude_pzs8sxrjxfjjc!Claude` en este PC). Si eso falla, se usa el alias `claude-desktop.exe`. Si Claude está instalado de forma clásica, se busca `claude.exe` en las rutas habituales.
- Si pulsas una cuenta que ya está abierta, Claude (que bloquea una sola instancia por carpeta de datos) trae su ventana al frente en lugar de abrir otra.

### Por qué los perfiles no están en `%LOCALAPPDATA%`

Claude de la Store tiene activada la virtualización de escrituras en AppData. Todo lo que escribe en `%LOCALAPPDATA%` o `%APPDATA%` (salvo sus propias carpetas excluidas) acaba en `%LOCALAPPDATA%\Packages\Claude_...\LocalCache`. Esos datos se pierden si Claude se reinstala o se restablece, y Clods no los ve. Fuera de AppData no hay virtualización, por eso los perfiles van en `%USERPROFILE%\.clods\profiles`.

## Iniciar sesión en una cuenta nueva

La primera vez que abres una cuenta con carpeta propia, Claude pide iniciar sesión. Hazlo **con tu correo → «Continuar con correo» → el código que te llega**: todo ocurre dentro de esa ventana.

**No uses «Continuar con Google»** ni ningún otro inicio que abra el navegador. Ese inicio vuelve a la app con un enlace `claude://`. Windows entrega ese enlace con el registro del paquete de la Store, sin carpeta de datos, y por eso llega siempre a la cuenta principal. Lo he comprobado: aunque se cambie el comando de `HKCU\Software\Classes\claude`, Windows sigue usando el del paquete, así que Clods no puede redirigirlo de forma fiable. Clods lo explica en la propia ventana cuando abres una cuenta sin sesión.

## Uso

- **Tema**: el botón redondo de arriba a la derecha alterna entre antracita y crema. El icono de la ventana y de los accesos directos cambia con el tema; el del instalador y el `.exe` es siempre el oscuro.
- **Abrir una cuenta**: pulsa su botón. El punto verde indica que está abierta ahora mismo.
- **Añadir**: botón «+ Añadir cuenta». Pon un nombre y un color. Solo una cuenta puede usar «la configuración habitual de Claude».
- **Renombrar / cambiar color, crear acceso directo, abrir su carpeta o quitarla**: botón `⋯` de cada cuenta.
- **Quitar** una cuenta solo la saca de la lista y **conserva sus datos**. Si la vuelves a añadir con el mismo nombre, recupera su carpeta y su sesión. Para borrar también los datos, marca la casilla y confirma (con Claude cerrado para esa cuenta).
- **Acceso directo por cuenta**: crea en el escritorio «Claude - <nombre>», que ejecuta `Clods.exe --profile "<nombre>"` y abre esa cuenta sin pasar por el selector.

Archivos de Clods:

| Qué | Dónde |
|---|---|
| Lista de cuentas | `%APPDATA%\Clods\profiles.json` |
| Registro de errores | `%APPDATA%\Clods\clods.log` (botón «Ver registro») |
| Datos de cada cuenta | `%USERPROFILE%\.clods\profiles\<id>` |
| Caché interna de Clods | `%LOCALAPPDATA%\Clods\app` |
| Programa | `%LOCALAPPDATA%\Programs\Clods` |

## Instalar

Ejecuta `dist\Clods-setup.exe`. Se instala solo para tu usuario, sin permisos de administrador, con asistente en español y accesos directos en el escritorio y en el menú Inicio.

**SmartScreen:** el instalador no está firmado, así que Windows puede mostrar «Windows protegió su PC». Pulsa **«Más información» → «Ejecutar de todas formas»**.

**Desinstalar:** desde Configuración → Aplicaciones → Clods. Pregunta si quieres borrar los datos de las cuentas. Por defecto (**No**) se conservan las sesiones, la lista y los accesos directos por cuenta, y al reinstalar todo sigue igual. Si eliges **Sí**, se borran también los accesos directos «Claude - ...» del escritorio. La configuración habitual de Claude Desktop no se toca nunca.

## Compilar

Requisitos: Windows 10/11 x64, Node.js 20 o superior y .NET Framework 4.x (viene con Windows; se usa su `csc.exe` para compilar el pequeño auxiliar `ClodsHelper.exe`).

```powershell
npm install
npm run icon    # opcional: regenera build\icon.ico
npm start       # ejecutar en desarrollo
npm run dist    # genera dist\Clods-setup.exe
```

Estructura:

- `src/main.js`: proceso principal (ventana, accesos directos, `--profile`).
- `src/launcher.js`: detección de Claude y lanzamiento con `--user-data-dir`.
- `src/config.js`: `profiles.json` y carpetas de perfiles.
- `src/renderer/`: interfaz.
- `helper/ClodsHelper.cs`: auxiliar nativo (activación COM, lista de procesos de Claude, traer ventana al frente).
- `build/installer.nsh`: pregunta de borrado de datos al desinstalar.
- `poc/poc-launch.ps1`: la prueba de concepto del lanzamiento.

Tecnología: Electron + electron-builder (NSIS), porque es la opción conocida y genera directamente un instalador por usuario con desinstalador. El tamaño (~120 MB) no importa en una app que solo se abre unos segundos.

## Licencia

MIT. Consulta [LICENSE](LICENSE).
