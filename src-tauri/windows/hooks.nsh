; DreamSuite Harness Studio: uninstall clean-up (Goliath, 2026-12-12: "a proper uninstall procedure ... put the
; person's machine back to proper working order ... keep data, keep settings"). See src/uninstall.rs.
; Updates (/UPDATE) never clean anything. Started from the app's Menu, Uninstall, the choices come as /DSKEEP=<data><settings>
; (1 keep, 0 remove). Started from Windows, the uninstaller asks; a passive or silent uninstall keeps both.
!macro NSIS_HOOK_PREUNINSTALL
  ${If} $UpdateMode <> 1
    !insertmacro CheckIfAppIsRunning "$INSTDIR\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"
    StrCpy $R1 "1"
    StrCpy $R2 "1"
    ClearErrors
    ${GetOptions} $InstallerArgs "/DSKEEP=" $R0
    ${IfNot} ${Errors}
      StrCpy $R1 $R0 1 0
      StrCpy $R2 $R0 1 1
    ${ElseIf} $PassiveMode <> 1
    ${AndIfNot} ${Silent}
      MessageBox MB_YESNO|MB_ICONQUESTION "Keep your data?$\r$\n$\r$\nYes keeps your DreamSuite workspace folder (projects, runs, backups) and your encrypted key vault, so a later install picks them up.$\r$\nNo deletes them." IDYES dskeepdata
        StrCpy $R1 "0"
      dskeepdata:
      MessageBox MB_YESNO|MB_ICONQUESTION "Keep your settings?$\r$\n$\r$\nYes keeps the app's settings (screen lock, weather town, choices).$\r$\nNo deletes them." IDYES dskeepsettings
        StrCpy $R2 "0"
      dskeepsettings:
    ${EndIf}
    ; Removes the dreamsuite-keys entries from your agents' settings, then what you chose not to keep.
    ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --uninstall-clean $R1 $R2'
  ${EndIf}
!macroend
