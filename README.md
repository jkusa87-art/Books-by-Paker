# Książki by Paker / Books by Paker — otworzy każdą e-książkę

[English](README.en.md)

Czytnik książek z rodziny Paker.

| Format | Obsługa |
|---|---|
| EPUB 2 i 3 | tak (spis treści z `nav` lub NCX, obrazy, przypisy i odnośniki wewnątrz książki) |
| FB2, FB2.ZIP | tak (także kodowanie windows-1251, przypisy, obrazy, okładka) |
| CBZ (komiks w ZIP) | tak (strony w kolejności naturalnej, nawigacja klawiszami i dotknięciem brzegów) |
| TXT | tak (UTF-8/16, windows-1250/1251, dzielony na rozdziały) |
| MOBI, AZW, KFX | **nie** – przekonwertuj na EPUB (np. w Calibre) |
| Książki z DRM | **nie** |
| PDF | nie – do tego jest PDF Reader by Paker |

## Jak to działa
- Książki są kopiowane do **biblioteki w pamięci programu** (IndexedDB). Oryginały nie są zmieniane. Limit jednego pliku: 150 MB.
- Zapamiętywane jest miejsce, w którym skończyłeś czytać, oraz zakładki.
- Treść książki jest zamieniana na bezpieczny HTML przez białą listę znaczników. Skrypty, style, ramki, formularze i zdalne obrazy z książki są pomijane. Odnośniki zewnętrzne otwierają się dopiero po potwierdzeniu.
- Styl graficzny wydawcy (CSS) jest celowo pomijany: zostają nagłówki, akapity, wyróżnienia, listy, tabele i obrazy, a wygląd ustawiasz w programie.

## Ograniczenia
- Brak wyszukiwania tekstu wewnątrz książki i brak czytania na głos.
- Rozwinięty układ EPUB (stałe układy, komiksy w EPUB z nakładkami) może wyglądać gorzej niż w specjalistycznych czytnikach.
- Dane biblioteki mogą zostać usunięte, gdy system oczyści pamięć programu (w przeglądarce) lub po odinstalowaniu. Program prosi przeglądarkę o trwałe przechowywanie.

## Uruchomienie
- Komputer: `cd desktop && npm install && npm run sync && npm start`
- Strona: `./sync.sh` i otwórz `web/index.html`
- Android: `./sync.sh && cd android && gradle assembleDebug` (JDK 17 + Android SDK)
- Testy: `node tests/test.js`

## Wydanie
Wypchnij tag `vX.Y.Z` — workflow `Release` zbuduje APK, instalator Windows (`Books-Windows.exe`) i AppImage.

Licencja programu: GPL v3.
