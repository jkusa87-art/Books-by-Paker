#!/bin/bash
# buduj.sh <plik program.h> <ikona.ico> <wersja> <wynik.exe>  — wymaga g++-mingw-w64-x86-64
set -euo pipefail; H=$(realpath "$1"); I=$(realpath "$2"); V=$3; O=$(realpath -m "$4"); D=$(cd "$(dirname "$0")" && pwd); B=$(mktemp -d); trap 'rm -rf "$B"' EXIT
cp "$D/instalator.cpp" "$D/instalator.manifest" "$B"; cp "$H" "$B/program.h"; cp "$I" "$B/i.ico"; cd "$B"
python3 - "$D/teksty.txt" <<'P'
import json,sys
l=[x.split('|') for x in open(sys.argv[1],encoding='utf-8').read().split('\n') if x]
assert len(l)==14 and all(len(x)==10 and all(x) for x in l)
open('teksty.inc','w',encoding='utf-8').write(''.join('{'+','.join('L'+json.dumps(t,ensure_ascii=False) for t in x)+'},\n' for x in l))
P
N=$(grep -oP 'APP_EN "\K[^"]+' program.h); C="${V//./,},0"
printf '#include <windows.h>\n1 ICON "i.ico"\n1 24 "instalator.manifest"\n1 VERSIONINFO\nFILEVERSION %s\nPRODUCTVERSION %s\nBEGIN\n BLOCK "StringFileInfo" BEGIN BLOCK "040904B0" BEGIN\n VALUE "CompanyName","PakerSoft"\n VALUE "FileDescription","%s - online installer"\n VALUE "FileVersion","%s"\n VALUE "ProductName","%s"\n VALUE "ProductVersion","%s"\n VALUE "LegalCopyright","Copyright (C) 2026 PakerSoft (pakersoft.com)"\n END END\n BLOCK "VarFileInfo" BEGIN VALUE "Translation",0x0409,1200 END\nEND\n' "$C" "$C" "$N" "$V" "$N" "$V" > i.rc
x86_64-w64-mingw32-windres i.rc -O coff -o i.res
G=$(command -v x86_64-w64-mingw32-g++-posix || command -v x86_64-w64-mingw32-g++)
"$G" -std=c++17 -Os -Wall -Wextra -Wno-missing-field-initializers -D_WIN32_WINNT=0x0A00 -municode -mwindows -static -fno-exceptions -ffunction-sections -fdata-sections -Wl,--gc-sections -Wl,--dynamicbase -Wl,--nxcompat instalator.cpp i.res -o "$O" -lwinhttp -lbcrypt -lcomctl32 -lole32 -lshell32 -luser32 -lgdi32 -s
S=$(stat -c %s "$O"); echo "$(basename "$O") $S B"; [ "$S" -lt 1048576 ]
