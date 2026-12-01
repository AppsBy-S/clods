; Personalización del instalador NSIS de Clods (incluido por electron-builder)

!macro customUnInstall
  ; Las actualizaciones también ejecutan el desinstalador: en ese caso no se pregunta nada.
  ${ifNot} ${isUpdated}
    ; Si Clods se quedó como manejador de claude:// (inicio de sesión a medias), devolvemos el protocolo a Claude.
    ; (Claude vuelve a registrar su propio comando la próxima vez que se abre.)
    ReadRegStr $0 HKCU "Software\Classes\claude\shell\open\command" ""
    StrLen $2 $0
    StrCpy $3 0
    clods_scan:
      IntCmp $3 $2 clods_scan_done 0 clods_scan_done
      StrCpy $1 $0 18 $3
      StrCmp $1 "--protocol-forward" 0 clods_scan_next
        DeleteRegKey HKCU "Software\Classes\claude"
        Goto clods_scan_done
      clods_scan_next:
      IntOp $3 $3 + 1
      Goto clods_scan
    clods_scan_done:

    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "¿Quieres borrar también los datos de las cuentas de Clods?$\r$\n$\r$\nSi eliges No (recomendado) se conservan las sesiones iniciadas y la lista de cuentas, y al reinstalar Clods todo seguirá igual.$\r$\n$\r$\nLa configuración habitual de Claude Desktop nunca se toca." /SD IDNO IDYES clods_delete_data IDNO clods_keep_data
    clods_delete_data:
      RMDir /r "$LOCALAPPDATA\Clods\profiles"
      RMDir /r "$LOCALAPPDATA\Clods\app"
      RMDir "$LOCALAPPDATA\Clods"
      RMDir /r "$APPDATA\Clods"
      Goto clods_done
    clods_keep_data:
      RMDir /r "$LOCALAPPDATA\Clods\app"
    clods_done:
  ${endIf}
!macroend
