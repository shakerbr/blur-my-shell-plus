# Changelog

## v1.1.0 (2026-12-14)

- **Baked Compiz-alike Magic Lamp Effect (`v25`):** Integrated `compiz-alike-magic-lamp-effect` directly into Blur my Shell Plus (`components/magic_lamp/`, `preferences/magic_lamp/`), preserving existing `dconf` settings and adding a **Magic Lamp** row with a live on/off toggle under the **Shell** tab.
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
