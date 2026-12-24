#ifndef PM_NATIVE_CHROME_H
#define PM_NATIVE_CHROME_H

#include <cui/cui.h>

/* Window chrome shared by the native sample apps.
 * Light and dark use CUI's theme toggle. Translucency is a Windows 11
 * window attribute; the switch is left out on every other system. */
typedef struct pm_chrome {
    bool translucent;
} pm_chrome;

bool pm_chrome_translucent_supported(void);

/* Sun/moon theme button, and the translucency switch when this Windows is 11.
 * Call once a frame. `translucent_label` is the switch text. */
void pm_chrome_controls(cui_ctx *ui, pm_chrome *chrome, const char *translucent_label);

#endif
