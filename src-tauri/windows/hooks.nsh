; DreamSuite Harness Studio: before installing (a fresh install or an update), stop anything still running from the
; install folder: the Admin's or the speech engine's node.exe left by an older version (its updater ended the app
; without stopping them, so this installer could not replace node.exe and the update never applied in 0.1.56),
; and copies of the app that agents started with --mcp. Only processes whose program file lies
; in this install folder; the folder is passed in an environment variable, never pasted into the command.
!macro NSIS_HOOK_PREINSTALL
  System::Call 'Kernel32::SetEnvironmentVariable(t "DS_INSTDIR", t "$INSTDIR\")'
  nsExec::Exec `powershell.exe -NoProfile -NonInteractive -Command "Get-Process | Where-Object { $$_.Path -and $$_.Path.StartsWith($$env:DS_INSTDIR, [System.StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force -ErrorAction SilentlyContinue"`
  Pop $0
  Sleep 800
!macroend

; DreamSuite Harness Studio: uninstall clean-up: puts the machine back as it was, keeping data and settings
; when asked. See src/uninstall.rs.
; Updates (/UPDATE) never clean anything. Started from the app's Menu, Uninstall, the choices come as /DSKEEP=<data><settings>
; (1 keep, 0 remove). Started from Windows, the uninstaller asks; a passive or silent uninstall keeps both.
!macro NSIS_HOOK_PREUNINSTALL
  ${If} $UpdateMode <> 1
    !insertmacro CheckIfAppIsRunning "$INSTDIR\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"
    StrCpy $R1 "1"
    StrCpy $R2 "1"
    ClearErrors
    ${GetParameters} $R3
    ${GetOptions} $R3 "/DSKEEP=" $R0
    ${IfNot} ${Errors}
      ${If} $R0 == "00"
      ${OrIf} $R0 == "01"
      ${OrIf} $R0 == "10"
      ${OrIf} $R0 == "11"
        StrCpy $R1 $R0 1 0
        StrCpy $R2 $R0 1 1
      ${EndIf}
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
