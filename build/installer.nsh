; Final builds have their own appId/GUID. Do not inspect, relocate, uninstall,
; or clean up Preview installations, shortcuts, or profiles.
; Keep stock NSIS directory selection and upgrade handling for the final GUID.
; electron-builder otherwise derives this cache from the npm package name,
; which is shared with historical Preview builds.
!ifdef APP_INSTALLER_STORE_FILE
  !undef APP_INSTALLER_STORE_FILE
  !define APP_INSTALLER_STORE_FILE "minibiblio-desktop-updater\installer.exe"
!endif

!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customInit
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/allusers" $R1
  ${IfNot} ${Errors}
    MessageBox MB_OK|MB_ICONSTOP "MiniBiblio installs for the current Windows user only." /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}
  ${If} $installMode != "CurrentUser"
    MessageBox MB_OK|MB_ICONSTOP "MiniBiblio cannot replace a machine-wide installation." /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}
!macroend
