#include "chrome.h"

#include <cui/cui_app.h>

#include <string.h>

#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#endif

bool pm_chrome_translucent_supported(void) {
#ifdef _WIN32
    static int cached = -1;
    if (cached < 0) {
        typedef LONG (WINAPI *rtl_get_version_fn)(OSVERSIONINFOW *);
        OSVERSIONINFOW os;
        HMODULE ntdll = GetModuleHandleW(L"ntdll.dll");
        rtl_get_version_fn rtl = ntdll
            ? (rtl_get_version_fn)(void *)GetProcAddress(ntdll, "RtlGetVersion")
            : NULL;
        memset(&os, 0, sizeof os);
        os.dwOSVersionInfoSize = sizeof os;
        cached = rtl && rtl(&os) == 0 &&
                 (os.dwMajorVersion > 10 || (os.dwMajorVersion == 10 && os.dwBuildNumber >= 22000));
    }
    return cached != 0;
#else
    return false;
#endif
}

#ifdef _WIN32
static void apply_translucent(HWND hwnd, bool on) {
    typedef HRESULT (WINAPI *set_attr_fn)(HWND, DWORD, const void *, DWORD);
    HMODULE dwm = LoadLibraryW(L"dwmapi.dll");
    set_attr_fn set = dwm ? (set_attr_fn)(void *)GetProcAddress(dwm, "DwmSetWindowAttribute") : NULL;
    /* 38 = DWMWA_SYSTEMBACKDROP_TYPE, 3 = acrylic, 1 = none. Win11 only. */
    int backdrop = on ? 3 : 1;
    if (set) set(hwnd, 38, &backdrop, sizeof backdrop);

    LONG_PTR ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
    if (on) {
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex | WS_EX_LAYERED);
        SetLayeredWindowAttributes(hwnd, 0, 216, LWA_ALPHA);
    } else {
        SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA);
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex & ~(LONG_PTR)WS_EX_LAYERED);
    }
    SetWindowPos(hwnd, NULL, 0, 0, 0, 0,
                 SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
}
#endif

static void sync_translucent(bool on) {
    if (!pm_chrome_translucent_supported()) return;
#ifdef _WIN32
    static int applied = -1;
    int want = on ? 1 : 0;
    HWND hwnd;
    if (want == applied) return;
    hwnd = (HWND)cui_app_native_window(NULL);
    if (!hwnd) return;
    apply_translucent(hwnd, on);
    applied = want;
#else
    (void)on;
#endif
}

void pm_chrome_controls(cui_ctx *ui, pm_chrome *chrome, const char *translucent_label) {
    if (!chrome) return;
    cui_theme_toggle(ui);
    if (pm_chrome_translucent_supported())
        cui_switch(ui, translucent_label ? translucent_label : "Translucent", &chrome->translucent);
    else
        chrome->translucent = false;
    sync_translucent(chrome->translucent);
}
