; Instalator „Books by Paker” – NSIS 3, kodowanie UTF-8
Unicode true
ManifestDPIAware true
!define APPNAME "Books by Paker"
!define EXE "Books by Paker.exe"
!ifndef VERSION
  !define VERSION "0.2.17"
!endif
!ifndef SRCDIR
  !define SRCDIR "dist\win-unpacked"
!endif
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\PakerBooks"

!ifdef LEGACY ; 32 bity, Windows 7 i nowsze
OutFile "Books-Windows7.exe"
InstallDir "$PROGRAMFILES32\Books by Paker"
!else
OutFile "Books-Setup-${VERSION}.exe"
InstallDir "$PROGRAMFILES64\Books by Paker"
!endif
InstallDirRegKey HKLM "${UNINSTKEY}" "InstallLocation"
RequestExecutionLevel admin
SetCompressor /SOLID lzma
SetCompressorDictSize 64
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APPNAME}"
VIAddVersionKey "FileDescription" "Instalator ${APPNAME}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Copyright © 2026 PakerSoft (pakersoft.com) – licencja GPL v3"
VIAddVersionKey "CompanyName" "Paker"

!include "MUI2.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!ifdef LEGACY
  !include "WinVer.nsh"
!endif
!include "nsDialogs.nsh"
!include "skroty.nsh"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "welcome.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "welcome.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "header.bmp"
!define MUI_ABORTWARNING
!define MUI_LANGDLL_REGISTRY_ROOT "HKLM"
!define MUI_LANGDLL_REGISTRY_KEY "Software\Paker\Books"
!define MUI_LANGDLL_REGISTRY_VALUENAME "InstallerLanguage"

!define MUI_WELCOMEPAGE_TITLE "$(T_WELCOME)"
!ifdef LEGACY
  !define MUI_WELCOMEPAGE_TEXT "$(T_WELCOME_TEXT)$\r$\n$\r$\n$(T_WIN7)"
!else
  !define MUI_WELCOMEPAGE_TEXT "$(T_WELCOME_TEXT)"
!endif

!define MUI_PAGE_CUSTOMFUNCTION_SHOW WelcomeAnimShow
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE WelcomeAnimLeave
!insertmacro MUI_PAGE_WELCOME
Page custom LangPageShow LangPageLeave

; ───── animowany ekran powitalny (4 klatki, kolejność tam i z powrotem) ─────
Var AnimIdx
Var AnimImg
Function WelcomeAnimShow
  InitPluginsDir
  File "/oname=$PLUGINSDIR\wa1.bmp" "welcome-1.bmp"
  File "/oname=$PLUGINSDIR\wa2.bmp" "welcome-2.bmp"
  File "/oname=$PLUGINSDIR\wa3.bmp" "welcome-3.bmp"
  File "/oname=$PLUGINSDIR\wa4.bmp" "welcome-4.bmp"
  StrCpy $AnimIdx 0
  StrCpy $AnimImg ""
  ; Play only when Windows allows client-area animation.
  Push $0
  Push $1
  System::Call 'user32::SystemParametersInfoW(i 0x1042, i 0, *i .r0, i 0)i.r1'
  ${If} $1 != 0
  ${AndIf} $0 != 0
    ${NSD_CreateTimer} WelcomeAnimTick 200
  ${EndIf}
  Pop $1
  Pop $0
FunctionEnd
Function WelcomeAnimTick
  Push $0
  IntOp $AnimIdx $AnimIdx + 1
  ${If} $AnimIdx >= 6
    ${NSD_KillTimer} WelcomeAnimTick
    StrCpy $AnimIdx 0
  ${EndIf}
  ${If} $AnimIdx > 3
    IntOp $0 7 - $AnimIdx
  ${Else}
    IntOp $0 $AnimIdx + 1
  ${EndIf}
  ${If} $AnimImg != ""
    ${NSD_FreeImage} $AnimImg
  ${EndIf}
  ${NSD_SetStretchedImage} $mui.WelcomePage.Image "$PLUGINSDIR\wa$0.bmp" $AnimImg
  Pop $0
FunctionEnd
Function WelcomeAnimLeave
  ${NSD_KillTimer} WelcomeAnimTick
FunctionEnd

!insertmacro MUI_PAGE_LICENSE "license.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES

!define MUI_FINISHPAGE_TITLE "$(T_FINISH)"
!define MUI_FINISHPAGE_TEXT "$(T_FINISH_TEXT)"
!define MUI_FINISHPAGE_RUN ""
!define MUI_FINISHPAGE_RUN_TEXT "$(T_RUN)"
!define MUI_FINISHPAGE_RUN_FUNCTION RunAsUser
!define MUI_PAGE_CUSTOMFUNCTION_SHOW FinishImgShow
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!define LP_FULL
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Polish"
!insertmacro MUI_LANGUAGE "German"
!insertmacro MUI_LANGUAGE "French"
!insertmacro MUI_LANGUAGE "Spanish"
!insertmacro MUI_LANGUAGE "Italian"
!insertmacro MUI_LANGUAGE "PortugueseBR"
!insertmacro MUI_LANGUAGE "Dutch"
!insertmacro MUI_LANGUAGE "Czech"
!insertmacro MUI_LANGUAGE "Slovak"
!insertmacro MUI_LANGUAGE "Ukrainian"
!insertmacro MUI_LANGUAGE "Russian"
!insertmacro MUI_LANGUAGE "Turkish"
!insertmacro MUI_LANGUAGE "SimpChinese"
!include "langpage.nsh"
!ifdef LEGACY
  !include "win7.nsh"
!endif
!insertmacro MUI_RESERVEFILE_LANGDLL

LangString APPTITLE ${LANG_POLISH} "Książki by Paker"
LangString T_WELCOME ${LANG_POLISH} "Książki by Paker"
LangString T_WELCOME_TEXT ${LANG_POLISH} "Czytnik e-booków: EPUB, FB2, komiksy CBZ i pliki tekstowe, z biblioteką, spisem treści, zakładkami, zapamiętywaniem miejsca, wyborem czcionki i motywu. Działa też na Androidzie i w przeglądarce.$\r$\n$\r$\nProgram niczego nie wysyła z Twojego komputera; książki zostają tylko na nim."
LangString T_FINISH_TEXT ${LANG_POLISH} "Książki by Paker jest zainstalowany.$\r$\n$\r$\nProgram niczego nie wysyła z Twojego komputera; książki zostają tylko na nim."
LangString T_RUN ${LANG_POLISH} "Uruchom Książki by Paker"
LangString M_SHORTCUT ${LANG_POLISH} "otworzy każdą e-książkę"
LangString APPTITLE ${LANG_ENGLISH} "Books by Paker"
LangString T_WELCOME ${LANG_ENGLISH} "Books by Paker"
LangString T_WELCOME_TEXT ${LANG_ENGLISH} "E-book reader: EPUB, FB2, CBZ comics and text files, with a library, table of contents, bookmarks, remembered position, and font and theme choice. Also on Android and in the browser.$\r$\n$\r$\nThe program sends nothing from your computer; your books stay only on it."
LangString T_FINISH_TEXT ${LANG_ENGLISH} "Books by Paker is installed.$\r$\n$\r$\nThe program sends nothing from your computer; your books stay only on it."
LangString T_RUN ${LANG_ENGLISH} "Run Books by Paker"
LangString M_SHORTCUT ${LANG_ENGLISH} "opens every e-book"
LangString APPTITLE ${LANG_GERMAN} "Bücher by Paker"
LangString T_WELCOME ${LANG_GERMAN} "Bücher by Paker"
LangString T_WELCOME_TEXT ${LANG_GERMAN} "E-Book-Reader: EPUB, FB2, CBZ-Comics und Textdateien, mit Bibliothek, Inhaltsverzeichnis, Lesezeichen, gemerkter Position sowie Schrift- und Designwahl. Auch für Android und im Browser.$\r$\n$\r$\nDas Programm sendet nichts von Ihrem Computer; Ihre Bücher bleiben nur dort."
LangString T_FINISH_TEXT ${LANG_GERMAN} "Bücher by Paker wurde installiert.$\r$\n$\r$\nDas Programm sendet nichts von Ihrem Computer; Ihre Bücher bleiben nur dort."
LangString T_RUN ${LANG_GERMAN} "Bücher by Paker starten"
LangString M_SHORTCUT ${LANG_GERMAN} "öffnet jedes E-Book"
LangString APPTITLE ${LANG_FRENCH} "Livres by Paker"
LangString T_WELCOME ${LANG_FRENCH} "Livres by Paker"
LangString T_WELCOME_TEXT ${LANG_FRENCH} "Lecteur d’e-books : EPUB, FB2, bandes dessinées CBZ et fichiers texte, avec bibliothèque, table des matières, signets, position mémorisée, choix de la police et du thème. Aussi sur Android et dans le navigateur.$\r$\n$\r$\nLe programme n’envoie rien depuis votre ordinateur ; vos livres y restent uniquement."
LangString T_FINISH_TEXT ${LANG_FRENCH} "Livres by Paker est installé.$\r$\n$\r$\nLe programme n’envoie rien depuis votre ordinateur ; vos livres y restent uniquement."
LangString T_RUN ${LANG_FRENCH} "Lancer Livres by Paker"
LangString M_SHORTCUT ${LANG_FRENCH} "ouvre tous les e-books"
LangString APPTITLE ${LANG_SPANISH} "Libros by Paker"
LangString T_WELCOME ${LANG_SPANISH} "Libros by Paker"
LangString T_WELCOME_TEXT ${LANG_SPANISH} "Lector de libros electrónicos: EPUB, FB2, cómics CBZ y archivos de texto, con biblioteca, índice, marcadores, posición recordada y elección de fuente y tema. También en Android y en el navegador.$\r$\n$\r$\nEl programa no envía nada desde tu equipo; tus libros se quedan solo en él."
LangString T_FINISH_TEXT ${LANG_SPANISH} "Libros by Paker está instalado.$\r$\n$\r$\nEl programa no envía nada desde tu equipo; tus libros se quedan solo en él."
LangString T_RUN ${LANG_SPANISH} "Ejecutar Libros by Paker"
LangString M_SHORTCUT ${LANG_SPANISH} "abre cualquier libro electrónico"
LangString APPTITLE ${LANG_ITALIAN} "Libri by Paker"
LangString T_WELCOME ${LANG_ITALIAN} "Libri by Paker"
LangString T_WELCOME_TEXT ${LANG_ITALIAN} "Lettore di e-book: EPUB, FB2, fumetti CBZ e file di testo, con libreria, indice, segnalibri, posizione ricordata e scelta di carattere e tema. Anche su Android e nel browser.$\r$\n$\r$\nIl programma non invia nulla dal computer; i tuoi libri restano solo lì."
LangString T_FINISH_TEXT ${LANG_ITALIAN} "Libri by Paker è installato.$\r$\n$\r$\nIl programma non invia nulla dal computer; i tuoi libri restano solo lì."
LangString T_RUN ${LANG_ITALIAN} "Avvia Libri by Paker"
LangString M_SHORTCUT ${LANG_ITALIAN} "apre ogni e-book"
LangString APPTITLE ${LANG_PORTUGUESEBR} "Livros by Paker"
LangString T_WELCOME ${LANG_PORTUGUESEBR} "Livros by Paker"
LangString T_WELCOME_TEXT ${LANG_PORTUGUESEBR} "Leitor de e-books: EPUB, FB2, quadrinhos CBZ e arquivos de texto, com biblioteca, sumário, marcadores, posição lembrada e escolha de fonte e tema. Também no Android e no navegador.$\r$\n$\r$\nO programa não envia nada do seu computador; seus livros ficam só nele."
LangString T_FINISH_TEXT ${LANG_PORTUGUESEBR} "Livros by Paker foi instalado.$\r$\n$\r$\nO programa não envia nada do seu computador; seus livros ficam só nele."
LangString T_RUN ${LANG_PORTUGUESEBR} "Executar Livros by Paker"
LangString M_SHORTCUT ${LANG_PORTUGUESEBR} "abre qualquer e-book"
LangString APPTITLE ${LANG_DUTCH} "Boeken by Paker"
LangString T_WELCOME ${LANG_DUTCH} "Boeken by Paker"
LangString T_WELCOME_TEXT ${LANG_DUTCH} "E-boekenlezer: EPUB, FB2, CBZ-strips en tekstbestanden, met bibliotheek, inhoudsopgave, bladwijzers, onthouden positie en keuze van lettertype en thema. Ook op Android en in de browser.$\r$\n$\r$\nHet programma verzendt niets van uw computer; uw boeken blijven alleen daar."
LangString T_FINISH_TEXT ${LANG_DUTCH} "Boeken by Paker is geïnstalleerd.$\r$\n$\r$\nHet programma verzendt niets van uw computer; uw boeken blijven alleen daar."
LangString T_RUN ${LANG_DUTCH} "Boeken by Paker starten"
LangString M_SHORTCUT ${LANG_DUTCH} "opent elk e-boek"
LangString APPTITLE ${LANG_CZECH} "Knihy by Paker"
LangString T_WELCOME ${LANG_CZECH} "Knihy by Paker"
LangString T_WELCOME_TEXT ${LANG_CZECH} "Čtečka e-knih: EPUB, FB2, komiksy CBZ a textové soubory, s knihovnou, obsahem, záložkami, zapamatovanou pozicí a volbou písma a motivu. Také pro Android a v prohlížeči.$\r$\n$\r$\nProgram z vašeho počítače nic neodesílá; knihy zůstávají jen v něm."
LangString T_FINISH_TEXT ${LANG_CZECH} "Knihy by Paker je nainstalován.$\r$\n$\r$\nProgram z vašeho počítače nic neodesílá; knihy zůstávají jen v něm."
LangString T_RUN ${LANG_CZECH} "Spustit Knihy by Paker"
LangString M_SHORTCUT ${LANG_CZECH} "otevře každou e-knihu"
LangString APPTITLE ${LANG_SLOVAK} "Knihy by Paker"
LangString T_WELCOME ${LANG_SLOVAK} "Knihy by Paker"
LangString T_WELCOME_TEXT ${LANG_SLOVAK} "Čítačka e-kníh: EPUB, FB2, komiksy CBZ a textové súbory, s knižnicou, obsahom, záložkami, zapamätanou pozíciou a voľbou písma a motívu. Aj pre Android a v prehliadači.$\r$\n$\r$\nProgram z vášho počítača nič neodosiela; knihy ostávajú len v ňom."
LangString T_FINISH_TEXT ${LANG_SLOVAK} "Knihy by Paker je nainštalovaný.$\r$\n$\r$\nProgram z vášho počítača nič neodosiela; knihy ostávajú len v ňom."
LangString T_RUN ${LANG_SLOVAK} "Spustiť Knihy by Paker"
LangString M_SHORTCUT ${LANG_SLOVAK} "otvorí každú e-knihu"
LangString APPTITLE ${LANG_UKRAINIAN} "Книги by Paker"
LangString T_WELCOME ${LANG_UKRAINIAN} "Книги by Paker"
LangString T_WELCOME_TEXT ${LANG_UKRAINIAN} "Читалка е-книг: EPUB, FB2, комікси CBZ і текстові файли, з бібліотекою, змістом, закладками, запам’ятовуванням місця та вибором шрифту й теми. Також на Android і в браузері.$\r$\n$\r$\nПрограма нічого не надсилає з вашого комп’ютера; книги залишаються лише на ньому."
LangString T_FINISH_TEXT ${LANG_UKRAINIAN} "Книги by Paker встановлено.$\r$\n$\r$\nПрограма нічого не надсилає з вашого комп’ютера; книги залишаються лише на ньому."
LangString T_RUN ${LANG_UKRAINIAN} "Запустити Книги by Paker"
LangString M_SHORTCUT ${LANG_UKRAINIAN} "відкриє будь-яку е-книгу"
LangString APPTITLE ${LANG_RUSSIAN} "Книги by Paker"
LangString T_WELCOME ${LANG_RUSSIAN} "Книги by Paker"
LangString T_WELCOME_TEXT ${LANG_RUSSIAN} "Читалка электронных книг: EPUB, FB2, комиксы CBZ и текстовые файлы, с библиотекой, оглавлением, закладками, запоминанием места и выбором шрифта и темы. Также на Android и в браузере.$\r$\n$\r$\nПрограмма ничего не отправляет с вашего компьютера; книги остаются только на нём."
LangString T_FINISH_TEXT ${LANG_RUSSIAN} "Книги by Paker установлен.$\r$\n$\r$\nПрограмма ничего не отправляет с вашего компьютера; книги остаются только на нём."
LangString T_RUN ${LANG_RUSSIAN} "Запустить Книги by Paker"
LangString M_SHORTCUT ${LANG_RUSSIAN} "откроет любую электронную книгу"
LangString APPTITLE ${LANG_TURKISH} "Kitaplar by Paker"
LangString T_WELCOME ${LANG_TURKISH} "Kitaplar by Paker"
LangString T_WELCOME_TEXT ${LANG_TURKISH} "E-kitap okuyucu: EPUB, FB2, CBZ çizgi romanlar ve metin dosyaları; kitaplık, içindekiler, yer imleri, hatırlanan konum, yazı tipi ve tema seçimi ile. Android’de ve tarayıcıda da.$\r$\n$\r$\nProgram bilgisayarınızdan hiçbir şey göndermez; kitaplarınız yalnızca onda kalır."
LangString T_FINISH_TEXT ${LANG_TURKISH} "Kitaplar by Paker yüklendi.$\r$\n$\r$\nProgram bilgisayarınızdan hiçbir şey göndermez; kitaplarınız yalnızca onda kalır."
LangString T_RUN ${LANG_TURKISH} "Kitaplar by Paker uygulamasını çalıştır"
LangString M_SHORTCUT ${LANG_TURKISH} "her e-kitabı açar"
LangString APPTITLE ${LANG_SIMPCHINESE} "图书 by Paker"
LangString T_WELCOME ${LANG_SIMPCHINESE} "图书 by Paker"
LangString T_WELCOME_TEXT ${LANG_SIMPCHINESE} "电子书阅读器：支持 EPUB、FB2、CBZ 漫画和文本文件，带书库、目录、书签、记忆阅读位置以及字体和主题选择。也支持 Android 和浏览器。$\r$\n$\r$\n程序不会从你的电脑发送任何内容；你的书只保存在本机。"
LangString T_FINISH_TEXT ${LANG_SIMPCHINESE} "图书 by Paker 已安装。$\r$\n$\r$\n程序不会从你的电脑发送任何内容；你的书只保存在本机。"
LangString T_RUN ${LANG_SIMPCHINESE} "运行 图书 by Paker"
LangString M_SHORTCUT ${LANG_SIMPCHINESE} "打开任何电子书"
Name "$(APPTITLE)"
BrandingText "$(APPTITLE) ${VERSION}"
LangString T_FINISH ${LANG_POLISH} "Gotowe"
LangString T_FINISH ${LANG_ENGLISH} "Done"
LangString M_X64 ${LANG_POLISH} "Ten program wymaga 64-bitowego Windows 10 lub 11."
LangString M_X64 ${LANG_ENGLISH} "This program requires 64-bit Windows 10 or 11."

LangString T_FINISH ${LANG_GERMAN} "Fertig"
LangString M_X64 ${LANG_GERMAN} "Dieses Programm benötigt Windows 10 oder 11 (64 Bit)."
LangString T_FINISH ${LANG_FRENCH} "Terminé"
LangString M_X64 ${LANG_FRENCH} "Ce programme nécessite Windows 10 ou 11 en 64 bits."
LangString T_FINISH ${LANG_SPANISH} "Listo"
LangString M_X64 ${LANG_SPANISH} "Este programa requiere Windows 10 u 11 de 64 bits."
LangString T_FINISH ${LANG_ITALIAN} "Fine"
LangString M_X64 ${LANG_ITALIAN} "Questo programma richiede Windows 10 o 11 a 64 bit."
LangString T_FINISH ${LANG_PORTUGUESEBR} "Concluído"
LangString M_X64 ${LANG_PORTUGUESEBR} "Este programa requer Windows 10 ou 11 de 64 bits."
LangString T_FINISH ${LANG_DUTCH} "Klaar"
LangString M_X64 ${LANG_DUTCH} "Dit programma vereist 64-bits Windows 10 of 11."
LangString T_FINISH ${LANG_CZECH} "Hotovo"
LangString M_X64 ${LANG_CZECH} "Tento program vyžaduje 64bitový Windows 10 nebo 11."
LangString T_FINISH ${LANG_SLOVAK} "Hotovo"
LangString M_X64 ${LANG_SLOVAK} "Tento program vyžaduje 64-bitový Windows 10 alebo 11."
LangString T_FINISH ${LANG_UKRAINIAN} "Готово"
LangString M_X64 ${LANG_UKRAINIAN} "Для програми потрібна 64-бітна Windows 10 або 11."
LangString T_FINISH ${LANG_RUSSIAN} "Готово"
LangString M_X64 ${LANG_RUSSIAN} "Для программы нужна 64-разрядная Windows 10 или 11."
LangString T_FINISH ${LANG_TURKISH} "Bitti"
LangString M_X64 ${LANG_TURKISH} "Bu program 64 bit Windows 10 veya 11 gerektirir."
LangString T_FINISH ${LANG_SIMPCHINESE} "完成"
LangString M_X64 ${LANG_SIMPCHINESE} "本程序需要 64 位 Windows 10 或 11。"

; Uruchomienie programu na koncie użytkownika (bez uprawnień administratora) – przez Eksploratora.
Function RunAsUser
  Exec '"$WINDIR\explorer.exe" "$INSTDIR\${EXE}"'
FunctionEnd

Var FinImg
Function FinishImgShow
  InitPluginsDir
  File "/oname=$PLUGINSDIR\fin.bmp" "welcome.bmp"
  ${NSD_SetStretchedImage} $mui.FinishPage.Image "$PLUGINSDIR\fin.bmp" $FinImg
FunctionEnd

Section "Program" SecMain
  SectionIn RO
  SetShellVarContext all
  ; zamknij działającą wersję (aktualizacja)
  nsExec::Exec 'taskkill /im "${EXE}" /f'
  Sleep 400
  ; folder instalacji zawsze kończy się na „Books by Paker” – odinstalowanie nie usunie cudzych plików
  ${GetFileName} "$INSTDIR" $0
  ${If} $0 != "Books by Paker"
    StrCpy $INSTDIR "$INSTDIR\Books by Paker"
  ${EndIf}
!ifdef LEGACY
  !insertmacro PakerInnaKopia "${UNINSTKEY}"
!endif
  SetOutPath "$INSTDIR"
  ; stary interfejs usuwany, by nie zostały nieużywane pliki po aktualizacji
  Delete "$INSTDIR\Uninstall Books by Paker.exe"
  Delete "$DESKTOP\Books by Paker.lnk"
  File /r /x "*.pdb" "${SRCDIR}\*.*"
  File "license.txt"
  WriteUninstaller "$INSTDIR\Odinstaluj.exe"

  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\App Paths\${EXE}" "" "$INSTDIR\${EXE}"
  Delete "$SMPROGRAMS\Boeken by Paker.lnk"
  Delete "$SMPROGRAMS\Books by Paker.lnk"
  Delete "$SMPROGRAMS\Bücher by Paker.lnk"
  Delete "$SMPROGRAMS\Kitaplar by Paker.lnk"
  Delete "$SMPROGRAMS\Knihy by Paker.lnk"
  Delete "$SMPROGRAMS\Książki by Paker.lnk"
  Delete "$SMPROGRAMS\Libri by Paker.lnk"
  Delete "$SMPROGRAMS\Libros by Paker.lnk"
  Delete "$SMPROGRAMS\Livres by Paker.lnk"
  Delete "$SMPROGRAMS\Livros by Paker.lnk"
  Delete "$SMPROGRAMS\Книги by Paker.lnk"
  Delete "$SMPROGRAMS\图书 by Paker.lnk"
  Delete "$SMPROGRAMS\Books by Paker.lnk"
  CreateShortCut "$SMPROGRAMS\$(APPTITLE).lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0 SW_SHOWNORMAL "" "$(M_SHORTCUT)"

  WriteRegStr HKLM "${UNINSTKEY}" "DisplayName" "$(APPTITLE)"
  WriteRegStr HKLM "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\${EXE},0"
  WriteRegStr HKLM "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKLM "${UNINSTKEY}" "Publisher" "pakersoft.com"
  WriteRegStr HKLM "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Odinstaluj.exe"'
  WriteRegStr HKLM "${UNINSTKEY}" "QuietUninstallString" '"$INSTDIR\Odinstaluj.exe" /S'
  WriteRegDWORD HKLM "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINSTKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKLM "${UNINSTKEY}" "EstimatedSize" "$0"

  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

; po cichej aktualizacji z programu (/S /RUN) – uruchom nową wersję na koncie użytkownika
Function .onInstSuccess
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/RUN" $R1
  ${IfNot} ${Errors}
    Exec '"$WINDIR\explorer.exe" "$INSTDIR\${EXE}"'
  ${EndIf}
FunctionEnd

Function .onInit
  Call LangParse
!ifdef LEGACY
  ${IfNot} ${AtLeastWin7}
    MessageBox MB_ICONSTOP "$(M_WIN7)"
    Abort
  ${EndIf}
  ${If} ${RunningX64} ; ten sam wpis co wydanie 64-bitowe, żeby widział go Menedżer
    SetRegView 64
  ${EndIf}
!else
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "$(M_X64)"
    Abort
  ${EndIf}
  SetRegView 64
!endif
FunctionEnd

Function un.onInit
  !insertmacro MUI_UNGETLANGUAGE
  ${If} ${RunningX64}
    SetRegView 64
  ${EndIf}
FunctionEnd

Section "Uninstall"
  SetShellVarContext all
  nsExec::Exec 'taskkill /im "${EXE}" /f'
  Sleep 300
  DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\App Paths\${EXE}"
  DeleteRegKey HKLM "Software\Paker\Books"
  !insertmacro PakerUsunSkroty "$INSTDIR\${EXE}" all
  Delete "$SMPROGRAMS\Boeken by Paker.lnk"
  Delete "$SMPROGRAMS\Books by Paker.lnk"
  Delete "$SMPROGRAMS\Bücher by Paker.lnk"
  Delete "$SMPROGRAMS\Kitaplar by Paker.lnk"
  Delete "$SMPROGRAMS\Knihy by Paker.lnk"
  Delete "$SMPROGRAMS\Książki by Paker.lnk"
  Delete "$SMPROGRAMS\Libri by Paker.lnk"
  Delete "$SMPROGRAMS\Libros by Paker.lnk"
  Delete "$SMPROGRAMS\Livres by Paker.lnk"
  Delete "$SMPROGRAMS\Livros by Paker.lnk"
  Delete "$SMPROGRAMS\Книги by Paker.lnk"
  Delete "$SMPROGRAMS\图书 by Paker.lnk"
  Delete "$SMPROGRAMS\Books by Paker.lnk"
  !include "uninstall-files.nsh"
  Delete "$INSTDIR\license.txt"
  Delete "$INSTDIR\Odinstaluj.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKLM "${UNINSTKEY}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd
