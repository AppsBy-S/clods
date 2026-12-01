; Personalización del instalador NSIS de Clods (incluido por electron-builder)

!macro customUnInstall
  ; Las actualizaciones también ejecutan el desinstalador: en ese caso no se pregunta nada.
  ${ifNot} ${isUpdated}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "¿Quieres borrar también los datos de las cuentas de Clods (sesiones, lista de cuentas y accesos directos «Claude - ...» del escritorio)?$\r$\n$\r$\nSi eliges No (recomendado) se conservan las sesiones iniciadas y la lista de cuentas, y al reinstalar Clods todo seguirá igual.$\r$\n$\r$\nLa configuración habitual de Claude Desktop nunca se toca." /SD IDNO IDYES clods_delete_data IDNO clods_keep_data
    clods_delete_data:
      RMDir /r "$PROFILE\.clods\profiles"
      RMDir "$PROFILE\.clods"
      RMDir /r "$LOCALAPPDATA\Clods\app"
      RMDir "$LOCALAPPDATA\Clods"
      RMDir /r "$APPDATA\Clods"
      ; Accesos directos por cuenta creados por Clods ("Claude - <nombre>.lnk")
      FindFirst $0 $1 "$DESKTOP\Claude - *.lnk"
      clods_lnk_loop:
        StrCmp $1 "" clods_lnk_done
        Delete "$DESKTOP\$1"
        FindNext $0 $1
        Goto clods_lnk_loop
      clods_lnk_done:
      FindClose $0
      Goto clods_done
    clods_keep_data:
      RMDir /r "$LOCALAPPDATA\Clods\app"
    clods_done:
  ${endIf}
!macroend
