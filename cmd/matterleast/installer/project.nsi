Unicode true

!define UNINST_KEY_NAME "MatterLeast.Go"
!include "wails_tools.nsh"
!include "MUI2.nsh"

Name "${INFO_PRODUCTNAME}"
OutFile "..\..\bin\${INFO_PROJECTNAME}-${ARCH}-installer.exe"
InstallDir "$LOCALAPPDATA\Programs\MatterBeast"
ManifestDPIAware true
VIProductVersion "${INFO_PRODUCTVERSION}.0"
VIFileVersion "${INFO_PRODUCTVERSION}.0"
VIAddVersionKey "ProductName" "${INFO_PRODUCTNAME}"
VIAddVersionKey "CompanyName" "${INFO_COMPANYNAME}"
VIAddVersionKey "FileDescription" "MatterBeast Installer"
VIAddVersionKey "FileVersion" "${INFO_PRODUCTVERSION}"
VIAddVersionKey "ProductVersion" "${INFO_PRODUCTVERSION}"

!define MUI_ICON "..\icon.ico"
!define MUI_UNICON "..\icon.ico"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"

Function .onInstSuccess
    Exec '"$INSTDIR\${PRODUCT_EXECUTABLE}"'
FunctionEnd

Function .onInit
    !insertmacro wails.checkArchitecture
    Call WaitForUpdateProcess
FunctionEnd

Function WaitForUpdateProcess
    ${GetParameters} $R0
    ClearErrors
    ${GetOptions} $R0 "/WAITPID=" $0
    IfErrors wait_done
    IntCmp $0 0 wait_failed wait_failed

    SetRegView 64
    ReadRegStr $R1 HKCU "${UNINST_KEY}" "DisplayIcon"
    StrCmp $R1 "" wait_failed
    ${GetParent} "$R1" $INSTDIR
    IfFileExists "$INSTDIR\${PRODUCT_EXECUTABLE}" 0 wait_failed

    ; SYNCHRONIZE keeps a reference to the old process until it exits.
    System::Call 'kernel32::OpenProcess(i 0x00100000, i 0, i r0) p .r1 ?e'
    Pop $2
    StrCmp $1 0 wait_missing
    System::Call 'kernel32::WaitForSingleObject(p r1, i 30000) i .r2'
    System::Call 'kernel32::CloseHandle(p r1)'
    StrCmp $2 0 wait_done wait_failed

    wait_missing:
    ; ERROR_INVALID_PARAMETER means the old process has already exited.
    StrCmp $2 87 wait_done

    wait_failed:
    SetErrorLevel 1
    MessageBox MB_OK|MB_ICONSTOP "Не удалось дождаться закрытия MatterBeast. Откройте приложение и повторите обновление."
    Abort
    wait_done:
    ClearErrors
FunctionEnd

Section
    !insertmacro wails.setShellContext
    !insertmacro wails.webview2runtime
    SetOutPath "$INSTDIR"
    ClearErrors
    !insertmacro wails.files
    IfErrors install_failed
    SetRegView 64
    ReadRegStr $R9 HKCU "${UNINST_KEY}" "DisplayIcon"
    File "/oname=logo.png" "..\..\appicon.png"
    WriteRegStr HKCU "Software\Classes\CLSID\{29E840C2-F519-48AD-8E37-81F0A6B36F81}\LocalServer32" "" '$\"$INSTDIR\${PRODUCT_EXECUTABLE}$\"'
    !insertmacro wails.writeUninstaller
    ${If} $R9 == "$LOCALAPPDATA\Programs\MatterLeast Go\MatterLeast.exe"
        Delete "$SMPROGRAMS\MatterLeast (Go).lnk"
        Delete "$DESKTOP\MatterLeast.lnk"
        Delete "$LOCALAPPDATA\Programs\MatterLeast Go\MatterLeast.exe"
        Delete "$LOCALAPPDATA\Programs\MatterLeast Go\uninstall.exe"
        RMDir "$LOCALAPPDATA\Programs\MatterLeast Go"
        DeleteRegValue HKCU "Software\RegisteredApplications" "MatterLeast"
    ${EndIf}
    CreateShortcut "$SMPROGRAMS\MatterBeast.lnk" "$INSTDIR\${PRODUCT_EXECUTABLE}"
    CreateShortcut "$DESKTOP\MatterBeast.lnk" "$INSTDIR\${PRODUCT_EXECUTABLE}"
    ExecWait '"$INSTDIR\${PRODUCT_EXECUTABLE}" --register-protocol' $0
    ${If} $0 != 0
        DetailPrint "Не удалось зарегистрировать ссылки Mattermost. Это можно сделать в настройках приложения."
    ${EndIf}
    Goto install_done

    install_failed:
    SetErrorLevel 1
    Abort "Не удалось обновить приложение. Закройте MatterBeast и запустите установщик снова."

    install_done:
SectionEnd

Section "uninstall"
    !insertmacro wails.setShellContext
    SetRegView 64
    ReadRegStr $0 HKCU "Software\Classes\mattermost\shell\open\command" ""
    ${If} $0 == '$\"$INSTDIR\${PRODUCT_EXECUTABLE}$\" --open-link $\"%1$\"'
        DeleteRegValue HKCU "Software\Classes\mattermost\shell\open\command" ""
        DeleteRegKey /ifempty HKCU "Software\Classes\mattermost\shell\open\command"
        DeleteRegKey /ifempty HKCU "Software\Classes\mattermost\shell\open"
        DeleteRegKey /ifempty HKCU "Software\Classes\mattermost\shell"
        DeleteRegValue HKCU "Software\Classes\mattermost" "URL Protocol"
        DeleteRegValue HKCU "Software\Classes\mattermost" ""
        DeleteRegKey /ifempty HKCU "Software\Classes\mattermost"
    ${EndIf}
    ReadRegStr $0 HKCU "Software\Classes\MatterLeast.Go.URL\shell\open\command" ""
    ${If} $0 == '$\"$INSTDIR\${PRODUCT_EXECUTABLE}$\" --open-link $\"%1$\"'
        DeleteRegKey HKCU "Software\Classes\MatterLeast.Go.URL"
        DeleteRegKey HKCU "Software\MatterLeast.Go\Capabilities"
        ReadRegStr $1 HKCU "Software\RegisteredApplications" "MatterBeast"
        ${If} $1 == "Software\MatterLeast.Go\Capabilities"
            DeleteRegValue HKCU "Software\RegisteredApplications" "MatterBeast"
        ${EndIf}
    ${EndIf}
    Delete "$SMPROGRAMS\MatterBeast.lnk"
    Delete "$DESKTOP\MatterBeast.lnk"
    ReadRegStr $0 HKCU "Software\Classes\CLSID\{29E840C2-F519-48AD-8E37-81F0A6B36F81}\LocalServer32" ""
    ${If} $0 == '$\"$INSTDIR\${PRODUCT_EXECUTABLE}$\"'
        DeleteRegKey HKCU "Software\Classes\CLSID\{29E840C2-F519-48AD-8E37-81F0A6B36F81}"
        DeleteRegKey HKCU "Software\Classes\AppUserModelId\MatterBeast"
    ${EndIf}
    Delete "$INSTDIR\logo.png"
    Delete "$INSTDIR\${PRODUCT_EXECUTABLE}"
    Delete "$INSTDIR\uninstall.exe"
    RMDir "$INSTDIR"
    !insertmacro wails.deleteUninstaller
SectionEnd
