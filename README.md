<div align="center">

<img src="assets/logo.svg" alt="Blur my Shell Plus Logo" width="120" height="120" />

# Blur my Shell Plus

**5-in-1 GNOME Shell extension unifying dynamic application blur, sharp rounded window corners, wobbly windows, Magic Lamp, transparent window moving, and built-in GTK glass—working together seamlessly on Wayland.**

[![CI](https://img.shields.io/github/actions/workflow/status/shakerbr/blur-my-shell-plus/ci.yml?branch=main&style=for-the-badge&logo=githubactions&logoColor=white&label=CI)](https://github.com/shakerbr/blur-my-shell-plus/actions/workflows/ci.yml)
[![GNOME Shell](https://img.shields.io/badge/GNOME%20Shell-46%20%E2%80%93%2051-4A86CF?style=for-the-badge&logo=gnome&logoColor=white)](https://extensions.gnome.org/)
[![Wayland](https://img.shields.io/badge/Session-Wayland%20Ready-26A269?style=for-the-badge)](https://wayland.freedesktop.org/)
[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-E66100?style=for-the-badge)](LICENSE)
[![Release](https://img.shields.io/github/v/release/shakerbr/blur-my-shell-plus?style=for-the-badge&color=813D9C)](https://github.com/shakerbr/blur-my-shell-plus/releases)

</div>

---

## Why This Exists

Running **Blur my Shell**, **Rounded Window Corners Native**, **Compiz Windows Effect**, **Compiz-alike Magic Lamp**, and **Transparent Window Moving** separately on GNOME Shell Wayland hits fundamental Clutter/Mutter rendering conflicts:

1. **Rounded Window Corners Native + BMS Dynamic Blur:** RWCN attaches its offscreen rounding/sharpness effect to `Meta.WindowActor`, trapping BMS's `bms-application-blurred-widget` inside an empty offscreen FBO—breaking dynamic blur in Normal view (with `Keep Windows Sharp` on) and in Overview.
2. **Compiz Wobbly Windows + BMS Dynamic Blur:** `Clutter.DeformEffect` paints the window and its blur flat first, then bends the mesh—dragging the flat backdrop along with the wobble so it mismatches the real background behind the window until the wobble settles.
3. **Magic Lamp + BMS Dynamic Blur:** Minimize/unminimize strips window blur on minimize and stretches a static snapshot of the resting rectangle along the funnel instead of showing the live background.
4. **Panel Gradient Proximity:** Upstream BMS only applies `.gradient-panel` when windows are *away* from the panel, not when a window is *near* it.
5. **GTK Opacity vs. Crisp Text:** Standard BMS fades the whole window (including text and icons), whereas managing GTK3/GTK4 background transparency CSS keeps text and icons 100% crisp.

### Architecture

```text
Meta.WindowActor  <── Compiz WobblyEffect / MagicLampEffect (Clutter.DeformEffect)
 ├── [0] bms-application-blurred-widget   <── Outside RWCN FBO; captures live backdrop
 │       └── GPU Bezier Cogl.Snippet      <── Per-pixel wobbly / funnel backdrop sampling
 └── [1] MetaSurfaceActorWayland          <── RWCN ShadowRoom + Rounded/SharpCornersEffect
                                              + Transparent Window Moving fade (WeakMap)
```

---

## Features

All four baked window effects live under a dedicated **Shell → Window Effects** section using BMS's native `ComponentRow` layout with custom 16×16 symbolic icons and live on/off toggles:

| Component | Highlights |
| :--- | :--- |
| **Baked Rounded Window Corners Native (`v9 / 51.2`)** | Targets `MetaSurfaceActor` directly so BMS's blur widget stays outside the offscreen FBO. Sharp rounded corners + live dynamic blur in Normal view, Overview, and maximized libadwaita apps. Auto-syncs `corner-radius` and `round-maximized` with BMS Applications. |
| **Baked Compiz Wobbly Windows (`v33`) + GPU Bezier Blur** | Expands backdrop capture dynamically during wobbles and evaluates the exact 4×4 bicubic Bezier patch **per pixel** inside a cached `Cogl.Snippet` (`TEXTURE_LOOKUP`) on a single quad—smooth in both horizontal and vertical movement with zero banding. Copies full capture immediately on FBO clear/resize (fixing late blur adaptation on unfullscreen/unmaximize). |
| **Baked Compiz Magic Lamp (`v25`) + Live Deformation Blur** | Built-in `compiz-alike-magic-lamp-effect` minimize/unminimize animations hooked into `render/backdrop/deformation.js` so the blurred backdrop updates live along the funnel instead of stretching a static snapshot. |
| **Baked Transparent Window Moving (`v22`)** | Fades `MetaSurfaceActor` smoothly on drag/resize (using a per-window `WeakMap`, fixing upstream multi-window same-PID opacity collisions) and restores exact pre-grab opacity on release. |
| **Built-in GTK Transparent Background Manager** | Toggleable **Applications → GTK Transparent Background** (`gtk-transparent-bg`, default `false`, plus configurable opacity `0.30 – 1.00`). Manages `bms-transparent-bg.css` in `~/.config/gtk-3.0/` and `~/.config/gtk-4.0/` (background/popover opacity only, never touching window decorations) + Flatpak read-only access. When turned off, GTK apps automatically fall back to standard BMS opacity fading. |
| **Panel Gradient Proximity Toggle (`gradient-panel-invert`)** | Adds **Invert gradient on proximity** under **Shell → Panel** so `.gradient-panel` / `.gradient-panel-reverse` applies when a window is *near* the panel (with blur) instead of when away. |
| **Extension Popup Blur Opt-In** | Supports `bms-popup-blur-target` with live themed corner radius (works seamlessly with [Floating App Grid](https://github.com/shakerbr/floating-app-grid)). |

---

## Installation

> **Requirements:** GNOME Shell 46–51 (tested on GNOME Shell 51 / Wayland), `glib-compile-schemas` (`libglib2.0-bin` on Ubuntu/Debian).

### Option 1 — Install from Git (Recommended)

```bash
git clone https://github.com/shakerbr/blur-my-shell-plus.git
cd blur-my-shell-plus
./install.sh
```

`install.sh` automatically compiles schemas, disables conflicting upstream extensions (`blur-my-shell`, `rounded-window-corners`, `compiz-windows-effect`, `compiz-alike-magic-lamp-effect`, `transparent-window-moving`), and installs `blur-my-shell-plus@shakerbr`.

> **GTK Transparent Background:** Enable it directly inside **Preferences → Applications → GTK Transparent Background** (or pass `./install.sh --gtk-css` if you prefer standalone `transparent_bg.css`).

### Option 2 — Install from GitHub Releases

Download `blur-my-shell-plus@shakerbr.shell-extension.zip` from the [Releases](https://github.com/shakerbr/blur-my-shell-plus/releases) page, disable the 5 upstream extensions if installed, then run:

```bash
gnome-extensions install --force blur-my-shell-plus@shakerbr.shell-extension.zip
gnome-extensions enable blur-my-shell-plus@shakerbr
```

> **Wayland note:** Log out and log back in after installing or updating so GNOME Shell loads the new ES modules.

### Build Locally

```bash
./build.sh
# Output: dist/blur-my-shell-plus@shakerbr.shell-extension.zip
```

### Uninstall

```bash
./install.sh --uninstall
```

---

## Troubleshooting & Tuning

- **Check GNOME Shell logs for errors:**
  ```bash
  journalctl -b /usr/bin/gnome-shell | grep -iE "blur|round|compiz|magic|gjs"
  ```
- **Performance on laptop GPUs:** Running `Keep Windows Sharp` + dynamic blur (`sigma = 30`) on all windows is GPU-intensive. Lowering **Applications → Sigma** to `15–20` gives a nearly identical look with noticeably smoother frame pacing.
- **Maximized libadwaita apps (e.g., Files / Settings):** Enable **Shell → Window Effects → Rounded Window Corners → Round libadwaita Apps** + **Round Maximized and Tiled Windows**.

---

## Upstream Versions, Corresponding Source & Credits

Licensed under **GPL-3.0-or-later** ([`LICENSE`](LICENSE)). See [`CHANGELOG.md`](CHANGELOG.md) for release history. Built on five upstream GPL-3.0-or-later extensions:

| Upstream Extension | Author | Base Version | License |
| :--- | :--- | :---: | :---: |
| [Blur my Shell](https://github.com/aunetx/blur-my-shell) (`blur-my-shell@aunetx`) | aunetx | v78 | GPL-3.0-or-later |
| [Rounded Window Corners Native](https://github.com/ztrahmet/rounded-window-corners) (`rounded-window-corners@ztrahmet.github.io`) | Ahmet Öztürk | v9 (`51.2`) | GPL-3.0-or-later |
| [Compiz windows effect](https://github.com/hermes83/compiz-windows-effect) (`compiz-windows-effect@hermes83.github.com`) | Mauro Pepe | v33 | GPL-3.0-or-later |
| [Compiz alike magic lamp effect](https://github.com/hermes83/compiz-alike-magic-lamp-effect) (`compiz-alike-magic-lamp-effect@hermes83.github.com`) | Mauro Pepe | v25 | GPL-3.0-or-later |
| [Transparent Window Moving](https://github.com/Noobsai/transparent-window-moving) (`transparent-window-moving@noobsai.github.com`) | Noobsai | v22 | GPL-3.0-or-later |

- Unmodified compiled UI/translation assets (`src/resources.gresource` and `src/locale/*/LC_MESSAGES/blur-my-shell@aunetx.mo`) come directly from upstream [Blur my Shell v78](https://github.com/aunetx/blur-my-shell), where their `.ui` and `.po` sources are hosted.
- All original copyright headers and GPL-3.0-or-later notices are preserved.

---

## Tracking Upstream Extensions

Run `python3 scripts/check-upstream.py` anytime (or let the weekly **Upstream Version Check** GitHub Actions workflow run every Monday) to compare [`upstream.json`](upstream.json) against the latest GNOME Extensions (EGO) and GitHub releases for all 5 upstream projects.
