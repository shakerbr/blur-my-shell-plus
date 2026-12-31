# Changelog

## v1.4.2 (2026-12-31)

- **Empty-Pipeline Fast Path (`dynamic_surface.js`):** Automatically disables `captureEffect`, hides `contentActor`, and releases GPU targets when a surface pipeline has zero effects and no active corner rounding (e.g., an empty `panel` pipeline), re-enabling and repainting immediately on pipeline or corner updates.
- **Safe `captureGeneration` Blur Reuse (`capture.js`, `dual_kawase_blur.js`, `shader_effect.js`):** Tracks a monotonic `captureGeneration` incremented only on real capture blits, deformed captures, target switches, reallocations, or invalidations, allowing `DualKawaseBlur` and `SurfaceShaderEffect` to skip redundant input/blur passes when the captured backdrop has not changed (clone paints stay isolated and output uniforms still update every frame).
- **Single Async Per-PID `/proc` Probe (`window_opacity.js`, `applications/index.js`, `menus.js`, `subsurface_blur.js`):** Replaces duplicate synchronous `/proc/<pid>/maps` reads with one cancellable async per-PID probe (reading Snap `environ` asynchronously only when needed), refcounted cleanup on window unmanage, and scoped `on_resolved` callbacks that reconcile opacity/subsurface tracking for matching windows (`meta_window` or root ancestor PID) without redrawing unrelated bubbles.
- **Cached Subsurface Blur Settings & Geometry Dedup (`subsurface_blur.js`, `capture.js`):** Caches `menuOpacity`, blur `radius`, and `brightness` in `SubsurfacePopups` (refreshed in `enable()`, on opacity/pipeline updates, and on `changed::pipelines`) to remove per-frame GSettings/pipeline lookups from `vfunc_paint_node()`, and reuses exported `framebufferCorners` / `geometryFromCorners` from `capture.js`.
- **One-Shot `'damaged'` Hook (`windowTracker.js`):** Replaces the permanent per-window `'damaged'` signal listener in `RoundedWindow` with a self-disconnecting one-shot hook armed only on maximize/fullscreen transitions, keeping rounded-corner state sync accurate without firing up to 60×/sec during typing, scrolling, or video.
- **Unmapped Sharp-Buffer VRAM Release (`sharpRoundedCornersEffect.js`):** Watches `notify::mapped` on the effect actor and schedules `DelayedRelease` to free sharp rounded-corner textures after 5 s while unmapped, cancelling cleanly on remap or actor detach.

## v1.4.1 (2026-12-30)

- **Non-GTK Application Menu Opacity (`menu-opacity`):** Added **Applications → Menu opacity** (`menu-opacity`, range `50–255`, default `220`, visible when **Blur menus** is on) so opaque Wayland `xdg_popup` menus (Chrome, Electron/VS Code, Firefox, Qt) get smooth frosted translucency over live blur while real GTK3/GTK4/libadwaita popovers using CSS transparency are automatically skipped (`255`).
- **Live Subsurface Bubble Blur for Chromium / Electron (`subsurface_blur.js`):** Added `SubsurfaceBlurEffect` + `SubsurfacePopups` (using `Clutter.LayerNode.new_to_framebuffer` with zero private Mutter APIs) to live-blur floating `WaylandBubble` subsurfaces — including Chrome's Omnibox dropdown, Site Info, Profile, Extensions, Downloads, Tab Search, Bookmarks star, and Passwords — masked cleanly via `smoothstep(0.35, 0.65, a)` to preserve crisp outer drop shadows and Omnibox's transparent URL-bar cutout while letting rectangular opaque video/WebGL surfaces pass through untouched.
- **Maximized Chromium Titlebar, GTK3 Titlebars & GTK4 Widget Contrast Fixes:** Broadened `.chromium` frosted tab-bar styling to `headerbar.titlebar.chromium` (keeping `solid-csd` opaque) so restored and maximized Chrome titlebars render identically; fixed GTK3 `headerbar` / `.titlebar` (focused and `:backdrop`) to match window `alpha(@theme_bg_color, 0.75)` instead of `0%` clear glass (keeping nested `.titlebar headerbar` and `.sidebar` transparent); and added `.chromium`-scoped contrast fixes (`mix(@theme_selected_bg_color, @theme_fg_color, 0.45)`) for checked toggle switches, dialog links, sliders, and scrollbars across dark and light GTK themes.

## v1.4.0 (2026-12-30)

- **Core Upstream Upgrade — Blur my Shell `v78` → `v81`:** Rebased onto BMS v81 (fused Dual Kawase Blur passes, adaptive brightness, `opaque-when-above`, improved panel/dock/popup handling, and native `Cogl.Primitive` GPU triangle-strip deformation mesh), cleanly preserving all Blur my Shell Plus features.
- **Core Upstream Upgrade — Rounded Window Corners Native `v9 (51.2)` → `v13 (51.4)`:** Brings HDR offscreen support, optional **Accent When Focused** (`outline-accent`) outline, shutdown crash fix, and improved maximized/tiled window styling — re-patched onto `MetaSurfaceActor` so BMS backdrop blur stays outside RWCN's FBO.
- **GPU-Accelerated Mesh Blur for Wobbly Windows & Magic Lamp:** Extended `components/applications/compiz_windows_effect.js` to drive BMS v81's native GPU triangle-strip backdrop mesh for `wobbly-compiz-effect`, `minimize-magic-lamp-effect`, and `unminimize-magic-lamp-effect`, replacing our custom JS deformation hooks and switching Magic Lamp visibility watchers to synchronous `connect_after`.
- **Live Overview Blur Fix & Texture Guard:** Guarded BMS v81's `inClone && actor.mapped` capture shortcut with `!Main.overview.visible` so Overview window previews capture the real live Overview background instead of a static desktop snapshot, and guarded `ensureFramebuffer()` against invalid/oversized `Cogl.Texture2D` allocations.
- **Optional Frosted Background Tint Toggles (`tint-background`):** Added a **Frosted background tint** switch under **Shell → Popups**, **Shell → App Folders**, and **Shell → Dash** (default `false`) to optionally restore classic BMS semi-transparent dark (`rgba(30, 30, 33, 0.5)`) / light (`rgba(255, 255, 255, 0.65)`) glass tinting using `StTheme`-compatible CSS selectors.
- **Native-Transparent Apps List (`native-transparent-apps`):** Added a configurable **Applications → Native-transparent apps** list using BMS's native `ApplicationRow` + window picker so apps that render their own transparency skip whole-window opacity fading while keeping full blur behind them.
- **GTK3, Plain-GTK4 & Chromium GTK Mode CSS Fixes:** Updated `gtk_transparency.js` and `gtk-transparency/` templates to use `var(--window-bg-color, @theme_bg_color)` and `var(--popover-bg-color, @theme_bg_color)` (fixing plain non-libadwaita GTK4 apps whose windows/popovers previously resolved to `alpha = 0`), cleared Yaru's opaque `headerbar` `background-image` gradient in both GTK3 and GTK4, added GTK3 `popover.background` glass tinting, and added `.chromium`-scoped rules (using Chromium's official GTK style class) that keep scraped Chrome/Electron bubbles and menus opaque while clearing CSD corner backing (`window.background.csd.chromium`) for a seamless frosted-glass tab strip with zero corner seams.
- **Application Menu Blur Polish:** Added null/zero-size guards, minimum size filtering (`>= 32×32`) and `8px` corner-radius cap for `OVERRIDE_OTHER` Wayland popups, `child-added` z-order enforcement, and `window_actor` `notify::size` repaints in `menus.js` / `popup_mask.js`.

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
