# Changelog

## v1.3.0 (2026-12-14)

- **Baked Transparent Window Moving (`v22`):** Integrated `transparent-window-moving` directly into Blur my Shell Plus (`components/transparent_moving/`, `preferences/transparent_moving/`) using a `WeakMap` per window (fixing multi-window same-PID opacity collisions), a native Adwaita subpage, a custom frameless symbolic icon (`bms-transparent-moving-symbolic.svg`), and a live on/off toggle under **Shell → Window Effects**.
- **`install.sh` & `upstream.json`:** Automatically disables standalone `transparent-window-moving@noobsai.github.com` on install and tracks it in `scripts/check-upstream.py`.

## v1.2.0 (2026-12-14)

- **Built-in GTK Transparent Background Manager:** Added a toggleable **GTK Transparent Background** section under **Applications** (`gtk-transparent-bg`, default `false`, plus `gtk-transparent-bg-opacity` `0.30 – 1.00`) that non-destructively manages `bms-transparent-bg.css` in `~/.config/gtk-3.0/` and `~/.config/gtk-4.0/` (background/popover opacity only, never touching window decorations) and grants Flatpak read-only access. When turned off, GTK apps fall back to standard BMS opacity fading.
- **Frameless Native Symbolic Icons:** Refined the bespoke 16×16 symbolic SVG icons for **Rounded Window Corners**, **Wobbly Windows**, and **Magic Lamp** to match BMS's `1px` `currentColor` style with a subtle glass fill.
- **Automated Upstream Version Tracking:** Added `upstream.json`, `scripts/check-upstream.py`, and a weekly GitHub Actions workflow (`.github/workflows/upstream-check.yml`) that checks GNOME Extensions (EGO) and GitHub releases for all 4 upstream extensions and opens/updates a tracking issue whenever a new upstream version drops.

## v1.1.0 (2026-12-14)

- **Baked Compiz-alike Magic Lamp Effect (`v25`) + Live Deformation-Aware Blur:** Integrated `compiz-alike-magic-lamp-effect` directly into Blur my Shell Plus (`components/magic_lamp/`, `preferences/magic_lamp/`), preserving existing `dconf` settings and hooking Magic Lamp into `render/backdrop/deformation.js` so window blur follows the funnel live during minimize/unminimize.
- **Native `Window Effects` UI Section + Custom Symbolic Icons:** Grouped **Rounded Window Corners**, **Wobbly Windows**, and **Magic Lamp** under a dedicated **Window Effects** section in the **Shell** tab using BMS's native `ComponentRow` widget with bespoke 16×16 GNOME symbolic SVG icons.
- **`install.sh`:** Automatically disables standalone `compiz-alike-magic-lamp-effect@hermes83.github.com` when installing.

## v1.0.0 (2026-12-13)

Initial standalone release of **Blur my Shell Plus** (`blur-my-shell-plus@shakerbr`), unifying:
- **Blur my Shell** v78
- **Rounded Window Corners Native** v9 (`51.2`)
- **Compiz windows effect** v33

### Highlights
- **Rounded Window Corners (`MetaSurfaceActor` targeting):** Attaches rounding, outline, shadow, and `SharpRoundedCornersEffect` directly to `MetaSurfaceActor` instead of `Meta.WindowActor` so BMS's `bms-application-blurred-widget` stays outside the offscreen FBO — enabling sharp rounded corners + live dynamic blur in Normal view, Overview, and maximized libadwaita apps.
- **Auto-synced corners:** Automatically keeps BMS Applications `corner-radius` and `corner-when-maximized` in sync with RWCN's `corner-radius` and `round-maximized`.
- **Per-pixel GPU Bezier backdrop blur for Wobbly Windows:** Evaluates the exact 4×4 bicubic Bezier patch in a cached `Cogl.Snippet` (`TEXTURE_LOOKUP`) on a single quad, eliminating horizontal banding/stepping and lag during wobbles and unmaximize.
- **Instant backdrop adaptation on unfullscreen / resize:** Marks freshly allocated or cleared capture FBOs with `needsFullCapture` so the full backdrop is captured immediately on the same frame.
- **Magic Lamp blur sync:** Automatically hides window blur during `compiz-alike-magic-lamp-effect` minimize/unminimize animations and restores it via `notify::actor`.
- **Panel gradient proximity toggle (`gradient-panel-invert`):** Allows `.gradient-panel` / `.gradient-panel-reverse` to apply when a window is *near* the panel instead of away.
- **GTK-aware window opacity (`BMS-GTK-PATCH v2`):** Preserves crisp 100% text/icons on GTK3/GTK4/Flatpak GTK apps using CSS transparency while fading non-GTK apps.
- **Original BMS UI preserved:** Rounded Window Corners and Wobbly Windows live cleanly inside the **Shell** tab with live on/off toggles.
