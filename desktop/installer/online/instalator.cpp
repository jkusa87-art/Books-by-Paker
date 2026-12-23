// Mały instalator Paker: pobiera z GitHuba najnowsze wydanie programu, sprawdza sumę SHA-256 i uruchamia właściwy instalator.
// Budowanie: buduj.sh. Parametry: /sprawdz = tylko pobierz i sprawdź (kod 0 = dobrze), /lang=xx = język; reszta trafia do instalatora (np. /S).
#ifndef UNICODE
#define UNICODE
#define _UNICODE
#endif
#include <windows.h>
#include <commctrl.h>
#include <winhttp.h>
#include <bcrypt.h>
#include <shellapi.h>
#include <string>
#include <vector>
#include <atomic>
#include "program.h" // APP_NAMES[14], REPO, ASSET
typedef std::wstring ws;
enum { M_STATE = WM_APP + 1, M_PROGRESS, M_END, ID_BTN = 10, ID_RETRY };
enum { S_GET, S_CHECK, S_RUN, E_NET, E_SUM, E_DISK, E_RUN, S_CANCEL, S_RETRY, S_CLOSE };
static const char* CODES[14] = { "pl", "en", "de", "fr", "es", "it", "pt", "nl", "cs", "sk", "uk", "ru", "tr", "zh" };
static const wchar_t* TX[14][10] = {
#include "teksty.inc"
};
static int g_lang = 1; static HWND g_win, g_bar, g_text, g_btn, g_retry; static std::atomic<bool> g_stop{ false }; static bool g_test = false, g_busy = false; static ws g_args, g_dir; static HFONT g_big, g_font; static HANDLE g_file = INVALID_HANDLE_VALUE;
static const wchar_t* T(int k) { return TX[g_lang][k]; }

struct Net { HINTERNET s = 0, c = 0, r = 0; ~Net() { if (r) WinHttpCloseHandle(r); if (c) WinHttpCloseHandle(c); if (s) WinHttpCloseHandle(s); } };
// tylko https i tylko github.com; WinHTTP sam pilnuje certyfikatu i nie przechodzi z https na http
static bool get(const ws& path, ULONGLONG maxSize, bool(*part)(void*, const BYTE*, DWORD), void* ctx, bool progress) {
    Net n; n.s = WinHttpOpen(L"Paker-Instalator/1.0", WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, 0, 0, 0); if (!n.s) return false;
    DWORD tls = WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_2 | 0x2000; if (!WinHttpSetOption(n.s, WINHTTP_OPTION_SECURE_PROTOCOLS, &tls, sizeof tls)) { tls = WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_2; WinHttpSetOption(n.s, WINHTTP_OPTION_SECURE_PROTOCOLS, &tls, sizeof tls); }
    WinHttpSetTimeouts(n.s, 15000, 15000, 30000, 30000); n.c = WinHttpConnect(n.s, L"github.com", INTERNET_DEFAULT_HTTPS_PORT, 0); if (!n.c) return false;
    n.r = WinHttpOpenRequest(n.c, L"GET", path.c_str(), 0, 0, 0, WINHTTP_FLAG_SECURE); if (!n.r) return false;
    if (!WinHttpSendRequest(n.r, 0, 0, 0, 0, 0, 0) || !WinHttpReceiveResponse(n.r, 0)) return false;
    DWORD code = 0, z = sizeof code; WinHttpQueryHeaders(n.r, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, 0, &code, &z, 0); if (code != 200) return false;
    wchar_t len[32] = L""; z = sizeof len; ULONGLONG total = 0, done = 0; if (WinHttpQueryHeaders(n.r, WINHTTP_QUERY_CONTENT_LENGTH, 0, len, &z, 0)) total = _wcstoui64(len, 0, 10); if (total > maxSize) return false;
    std::vector<BYTE> b(1 << 16); ULONGLONG tick = 0;
    for (;;) { DWORD got = 0; if (g_stop || !WinHttpReadData(n.r, b.data(), (DWORD)b.size(), &got)) return false; if (!got) break; done += got; if (done > maxSize || !part(ctx, b.data(), got)) return false; ULONGLONG now = GetTickCount64(); if (progress && g_win && now - tick > 100) { tick = now; PostMessageW(g_win, M_PROGRESS, total ? (WPARAM)(done * 1000 / total) : 0, (LPARAM)(done >> 10)); } }
    return !total || done == total;
}
struct Hash { BCRYPT_ALG_HANDLE a = 0; BCRYPT_HASH_HANDLE h = 0; Hash() { if (!BCryptOpenAlgorithmProvider(&a, BCRYPT_SHA256_ALGORITHM, 0, 0)) if (BCryptCreateHash(a, &h, 0, 0, 0, 0, 0)) h = 0; } ~Hash() { if (h) BCryptDestroyHash(h); if (a) BCryptCloseAlgorithmProvider(a, 0); } bool add(const BYTE* p, DWORD n) { return h && !BCryptHashData(h, (PUCHAR)p, n, 0); } std::string hex() { BYTE d[32]; if (!h || BCryptFinishHash(h, d, 32, 0)) return ""; std::string s; for (BYTE x : d) { s += "0123456789abcdef"[x >> 4]; s += "0123456789abcdef"[x & 15]; } return s; } };
struct Out { HANDLE f; Hash h; bool disk = false; };
static std::string sumFor(const std::string& text, const std::string& name) { // „<sha256>  <plik>”
    size_t p = 0; while (p < text.size()) { size_t e = text.find('\n', p); if (e == std::string::npos) e = text.size(); std::string l = text.substr(p, e - p); p = e + 1; while (!l.empty() && (l.back() == '\r' || l.back() == ' ')) l.pop_back(); if (l.size() < 67) continue; size_t q = l.find_first_not_of(" *", 64); if (q == std::string::npos || l.substr(q) != name) continue; std::string h = l.substr(0, 64); bool ok = true; for (char& c : h) { if (c >= 'A' && c <= 'F') c += 32; if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) ok = false; } if (ok) return h; } return "";
}
static void cleanup() { if (g_file != INVALID_HANDLE_VALUE) CloseHandle(g_file); g_file = INVALID_HANDLE_VALUE; if (!g_dir.empty()) { DeleteFileW((g_dir + L"\\" ASSET).c_str()); RemoveDirectoryW(g_dir.c_str()); } g_dir.clear(); }
static int work() { // 0 = dobrze, inaczej numer komunikatu
    ws base = L"/" REPO L"/releases/latest/download/"; auto say = [](int k) { if (g_win) PostMessageW(g_win, M_STATE, k, 0); };
    say(S_GET); std::string sums; if (!get(base + L"SHA256SUMS.txt", 1 << 20, [](void* c, const BYTE* p, DWORD n) { ((std::string*)c)->append((const char*)p, n); return true; }, &sums, false)) return E_NET;
    std::string name; for (const wchar_t* p = ASSET; *p; p++) name += (char)*p; std::string want = sumFor(sums, name); if (want.empty()) return E_SUM;
    wchar_t t[MAX_PATH]; GetTempPathW(MAX_PATH, t); GUID g; if (CoCreateGuid(&g) != S_OK) return E_DISK; wchar_t id[24]; wsprintfW(id, L"Paker-%08x%04x%04x", g.Data1, g.Data2, g.Data3); g_dir = ws(t) + id; if (!CreateDirectoryW(g_dir.c_str(), 0)) { g_dir.clear(); return E_DISK; }
    Out o; ws file = g_dir + L"\\" ASSET; o.f = CreateFileW(file.c_str(), GENERIC_WRITE, 0, 0, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, 0); if (o.f == INVALID_HANDLE_VALUE) return E_DISK;
    bool ok = get(base + ASSET, 2000ull << 20, [](void* c, const BYTE* p, DWORD n) { Out* o = (Out*)c; DWORD w = 0; if (!WriteFile(o->f, p, n, &w, 0) || w != n) { o->disk = true; return false; } return o->h.add(p, n); }, &o, true); CloseHandle(o.f);
    if (!ok) return o.disk ? E_DISK : E_NET;
    say(S_CHECK); if (o.h.hex() != want) return E_SUM;
    // od sprawdzenia do uruchomienia nikt nie może podmienić pliku: trzymamy go otwartego tylko do odczytu i liczymy sumę jeszcze raz
    g_file = CreateFileW(file.c_str(), GENERIC_READ, FILE_SHARE_READ, 0, OPEN_EXISTING, 0, 0); if (g_file == INVALID_HANDLE_VALUE) return E_DISK; Hash h; std::vector<BYTE> b(1 << 20); DWORD n = 0; while (ReadFile(g_file, b.data(), (DWORD)b.size(), &n, 0) && n) h.add(b.data(), n); if (h.hex() != want) return E_SUM;
    if (g_test) return 0;
    say(S_RUN); CoInitializeEx(0, COINIT_APARTMENTTHREADED); SHELLEXECUTEINFOW x = { sizeof x }; x.fMask = SEE_MASK_NOCLOSEPROCESS | SEE_MASK_FLAG_NO_UI; x.lpFile = file.c_str(); x.lpParameters = g_args.c_str(); x.nShow = SW_SHOWNORMAL; if (!ShellExecuteExW(&x)) return GetLastError() == ERROR_CANCELLED ? S_CANCEL : E_RUN;
    if (g_win) PostMessageW(g_win, M_STATE, -1, 0);
    if (x.hProcess) { WaitForSingleObject(x.hProcess, INFINITE); CloseHandle(x.hProcess); } return 0;
}
static DWORD WINAPI thread(void*) { int r = work(); cleanup(); PostMessageW(g_win, M_END, r, 0); return 0; }
static void start() { g_stop = false; g_busy = true; SendMessageW(g_bar, PBM_SETPOS, 0, 0); SendMessageW(g_bar, PBM_SETSTATE, PBST_NORMAL, 0); ShowWindow(g_retry, SW_HIDE); SetWindowTextW(g_btn, T(S_CANCEL)); CloseHandle(CreateThread(0, 0, thread, 0, 0, 0)); }
static LRESULT CALLBACK proc(HWND h, UINT m, WPARAM w, LPARAM l) {
    switch (m) {
    case M_STATE: if ((int)w < 0) { ShowWindow(h, SW_HIDE); return 0; } SetWindowTextW(g_text, T((int)w)); if (w != S_GET) { SendMessageW(g_bar, PBM_SETPOS, 1000, 0); EnableWindow(g_btn, w != S_RUN); } return 0;
    case M_PROGRESS: { SendMessageW(g_bar, PBM_SETPOS, w, 0); wchar_t b[200]; wsprintfW(b, L"%s  %d MB", T(S_GET), (int)(l >> 10)); SetWindowTextW(g_text, b); return 0; }
    case M_END: g_busy = false; EnableWindow(g_btn, TRUE); if (w == 0 || g_stop) { DestroyWindow(h); return 0; } ShowWindow(h, SW_SHOW); if (w == S_CANCEL) { DestroyWindow(h); return 0; } SendMessageW(g_bar, PBM_SETSTATE, PBST_ERROR, 0); SetWindowTextW(g_text, T((int)w)); SetWindowTextW(g_btn, T(S_CLOSE)); ShowWindow(g_retry, SW_SHOW); return 0;
    case WM_COMMAND: if (LOWORD(w) == ID_RETRY) start(); else if (LOWORD(w) == ID_BTN || LOWORD(w) == IDCANCEL) SendMessageW(h, WM_CLOSE, 0, 0); return 0;
    case WM_CLOSE: if (g_busy) { g_stop = true; EnableWindow(g_btn, FALSE); return 0; } DestroyWindow(h); return 0;
    case WM_CTLCOLORSTATIC: SetBkMode((HDC)w, TRANSPARENT); return (LRESULT)GetStockObject(WHITE_BRUSH);
    case WM_DESTROY: PostQuitMessage(0); return 0;
    } return DefWindowProcW(h, m, w, l);
}
int WINAPI wWinMain(HINSTANCE hi, HINSTANCE, LPWSTR, int) {
    SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32); int ac = 0; LPWSTR* av = CommandLineToArgvW(GetCommandLineW(), &ac); wchar_t loc[LOCALE_NAME_MAX_LENGTH] = L""; LCIDToLocaleName(MAKELCID(GetUserDefaultUILanguage(), SORT_DEFAULT), loc, LOCALE_NAME_MAX_LENGTH, 0); bool silent = false;
    auto pick = [](const wchar_t* c) { for (int i = 0; i < 14; i++) if (towlower(c[0]) == CODES[i][0] && towlower(c[1]) == CODES[i][1]) g_lang = i; }; if (loc[0]) pick(loc);
    for (int i = 1; i < ac; i++) { ws a = av[i]; if (!lstrcmpiW(a.c_str(), L"/sprawdz")) { g_test = true; continue; } if (a.size() == 8 && !lstrcmpiW(a.substr(0, 6).c_str(), L"/lang=")) { pick(a.c_str() + 6); continue; } if (a == L"/S") silent = true; if (!g_args.empty()) g_args += L' '; g_args += a.find(L' ') == ws::npos ? a : L"\"" + a + L"\""; }
    if (g_test || silent) { int r = work(); cleanup(); return r; } // bez okna: próby i ciche wdrożenia
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2); INITCOMMONCONTROLSEX ic = { sizeof ic, ICC_PROGRESS_CLASS | ICC_STANDARD_CLASSES }; InitCommonControlsEx(&ic); int d = GetDpiForSystem(); auto S = [d](int v) { return MulDiv(v, d, 96); };
    WNDCLASSEXW c = { sizeof c }; c.hInstance = hi; c.lpfnWndProc = proc; c.lpszClassName = L"PakerInstalator"; c.hCursor = LoadCursor(0, IDC_ARROW); c.hbrBackground = (HBRUSH)GetStockObject(WHITE_BRUSH); c.hIcon = LoadIconW(hi, MAKEINTRESOURCEW(1)); RegisterClassExW(&c);
    DWORD st = WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX; RECT r = { 0, 0, S(460), S(190) }; AdjustWindowRectExForDpi(&r, st, 0, 0, d); int W = r.right - r.left, H = r.bottom - r.top; g_win = CreateWindowExW(WS_EX_CONTROLPARENT, c.lpszClassName, APP_NAMES[g_lang], st, (GetSystemMetrics(SM_CXSCREEN) - W) / 2, (GetSystemMetrics(SM_CYSCREEN) - H) / 2, W, H, 0, 0, hi, 0);
    g_big = CreateFontW(-S(20), 0, 0, 0, 600, 0, 0, 0, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI"); g_font = CreateFontW(-S(14), 0, 0, 0, 400, 0, 0, 0, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");
    auto mk = [&](const wchar_t* cls, const wchar_t* t, DWORD s, int x, int y, int w, int h, int id, HFONT f) { HWND k = CreateWindowExW(0, cls, t, WS_CHILD | s, S(x), S(y), S(w), S(h), g_win, (HMENU)(INT_PTR)id, hi, 0); SendMessageW(k, WM_SETFONT, (WPARAM)f, 0); return k; };
    HWND ico = mk(L"STATIC", 0, WS_VISIBLE | SS_ICON | SS_REALSIZECONTROL, 20, 20, 48, 48, 0, g_font); SendMessageW(ico, STM_SETICON, (WPARAM)LoadImageW(hi, MAKEINTRESOURCEW(1), IMAGE_ICON, S(48), S(48), 0), 0); mk(L"STATIC", APP_NAMES[g_lang], WS_VISIBLE | SS_NOPREFIX | SS_ENDELLIPSIS, 84, 18, 360, 28, 0, g_big); g_text = mk(L"STATIC", T(S_GET), WS_VISIBLE | SS_NOPREFIX, 84, 48, 360, 42, 0, g_font);
    g_bar = mk(PROGRESS_CLASSW, 0, WS_VISIBLE, 20, 100, 420, 14, 0, g_font); SendMessageW(g_bar, PBM_SETRANGE32, 0, 1000); g_retry = mk(L"BUTTON", T(S_RETRY), WS_TABSTOP | BS_DEFPUSHBUTTON, 170, 138, 150, 32, ID_RETRY, g_font); g_btn = mk(L"BUTTON", T(S_CANCEL), WS_VISIBLE | WS_TABSTOP, 330, 138, 110, 32, ID_BTN, g_font);
    ShowWindow(g_win, SW_SHOWNORMAL); SetForegroundWindow(g_win); start(); MSG m; while (GetMessageW(&m, 0, 0, 0) > 0) if (!IsDialogMessageW(g_win, &m)) { TranslateMessage(&m); DispatchMessageW(&m); } return 0;
}
