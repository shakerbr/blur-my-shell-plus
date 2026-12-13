# Blur my Shell Plus (`blur-my-shell-plus@shakerbr`)

A unified GNOME Shell extension combining **Blur my Shell**, **Rounded Window Corners Native**, and **Compiz Windows Effect** so that **dynamic application blur**, **sharp rounded corners (including in Overview & maximized windows)**, and **wobbly windows** all work together seamlessly on **GNOME Shell 51 / Wayland** — without offscreen-FBO conflicts or warped/lagging blur.

---

## Why This Exists

Running these three extensions separately on GNOME Shell Wayland causes fundamental Clutter/Mutter rendering conflicts:
1. **Rounded Window Corners Native + BMS Dynamic Blur:** RWCN attaches its offscreen rounding/sharpness effect to `Meta.WindowActor`, trapping BMS's `bms-application-blurred-widget` inside an empty offscreen FBO — killing dynamic blur in Normal view (with `Keep Windows Sharp` on) and in Overview.
2. **Compiz Wobbly Windows + BMS Dynamic Blur:** `Clutter.DeformEffect` paints the window and its blur flat first, then bends the mesh — dragging the un-deformed backdrop along with the wobble so it mismatches the real background behind the window until the wobble settles.
3. **Magic Lamp + BMS Dynamic Blur:** Minimize/unminimize stretches the rectangular blur actor along the magic lamp mesh.
4. **Panel Gradient Proximity:** Upstream BMS only applies `.gradient-panel` when windows are *away* from the panel, not when a window is *near* it.

---

## Features & Architecture

- **Baked Rounded Window Corners Native (`v9 / 51.2`):**
  - Attaches `ShadowRoomEffect`, `RoundedCornersEffect`, and `SharpRoundedCornersEffect` strictly to **`MetaSurfaceActor`** (leaving BMS's `bms-application-blurred-widget` outside the offscreen FBO).
  - Sharp, rounded windows **plus** live dynamic blur in Normal view, Overview, and maximized libadwaita apps.
  - Auto-syncs RWCN `corner-radius` and `round-maximized` with BMS Applications `corner-radius` and `corner-when-maximized`.
  - Lives cleanly inside BMS's **Shell** tab with a live on/off toggle.
- **Baked Compiz Wobbly Windows (`v33`) + Per-Pixel GPU Bezier Backdrop Blur:**
  - Expands BMS's backdrop capture region dynamically during wobbles and evaluates the exact 4×4 bicubic Bezier patch **per pixel** inside a cached `Cogl.Snippet` (`TEXTURE_LOOKUP`) on a single quad — smooth in both horizontal and vertical movement with zero banding/stepping.
  - Re-renders blur in lockstep with each deformation frame and copies the full capture on FBO clear/resize (fixing late adaptation on unfullscreen and unmaximize).
  - Lives inside BMS's **Shell** tab with a live on/off toggle.
- **Magic Lamp Blur Sync:**
  - Automatically detects `compiz-alike-magic-lamp-effect` (`minimize-magic-lamp-effect` / `unminimize-magic-lamp-effect`), hides `blur_actor` during the animation, and restores it cleanly on `notify::actor` — zero edits to Magic Lamp required.
- **Panel Gradient Proximity Inversion Toggle (`gradient-panel-invert`):**
  - Adds **Invert gradient on proximity** under **Shell → Panel** so `.gradient-panel` / `.gradient-panel-reverse` can apply when a window is *near* the panel (alongside blur) instead of when away.
- **GTK-Aware Window Opacity (`BMS-GTK-PATCH v2`):**
  - Detects native GTK3/GTK4 and Flatpak GTK apps so they rely on real CSS background transparency (keeping text/icons crisp at 100% opacity) while non-GTK apps (Chromium, Electron, Firefox, Qt, etc.) use BMS's window opacity fade.
  - Optional GTK3/GTK4 CSS included in [`gtk-transparency/`](gtk-transparency/).

---

## Installation

> **Requirements:** GNOME Shell 46–51 (tested on GNOME Shell 51 / Wayland), `glib-compile-schemas` (`libglib2.0-bin` on Ubuntu/Debian).

```bash
git clone https://github.com/shakerbr/blur-my-shell-plus.git
cd blur-my-shell-plus
./install.sh
```

To also install the optional GTK3/GTK4 transparent background CSS (and Flatpak override):
```bash
./install.sh --gtk-css
```

Then **log out and log back in** (required on Wayland to load new GNOME Shell extension modules).

### Uninstall
```bash
./install.sh --uninstall
```

---

## Upstream Versions & Credits

This project is licensed under **GPL-3.0-or-later** and builds directly on the work of three upstream GNOME Shell extensions:

| Upstream Extension | Author | Base Version | License |
|---|---|---|---|
| [Blur my Shell](https://github.com/aunetx/blur-my-shell) (`blur-my-shell@aunetx`) | aunetx | v78 | GPL-3.0-or-later |
| [Rounded Window Corners Native](https://github.com/ztrahmet/rounded-window-corners-native) (`rounded-window-corners@ztrahmet.github.io`) | Ahmet Öztürk | v9 (`51.2`) | GPL-3.0-or-later |
| [Compiz windows effect](https://github.com/hermes83/compiz-windows-effect) (`compiz-windows-effect@hermes83.github.com`) | Mauro Pepe | v33 | GPL-3.0-or-later |

All original copyright notices and GPL-3.0-or-later license headers are preserved.
