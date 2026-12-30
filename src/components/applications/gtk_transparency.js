import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const CSS_FILENAME = 'bms-transparent-bg.css';
const IMPORT_MARKER = '/* blur-my-shell-plus */';
const IMPORT_LINE = `@import '${CSS_FILENAME}'; ${IMPORT_MARKER}`;
const TEXT_DECODER = new TextDecoder();
const TEXT_ENCODER = new TextEncoder();

function gtk4Css(alpha) {
    const a = alpha.toFixed(2);
    return `/* Managed by Blur my Shell Plus — do not edit manually */
window.background { background-color: alpha(var(--window-bg-color, @theme_bg_color), ${a}); }

headerbar, .sidebar-pane, .navigation-sidebar, .content-pane { background-image: none; background-color: transparent; }

/* Keep menus/popovers readable in both libadwaita and plain GTK4 apps and remove outer box */
popover.background { background-color: transparent; }
popover > contents, popover.background > contents { background-image: none; background-color: alpha(var(--popover-bg-color, @theme_bg_color), ${a}); }

/* Chromium/Electron GTK mode: keep scraped UI colors opaque (fixing unblurred bubbles and
   light/dark menu polarity), clear CSD corner backing, frost both restored and maximized
   tab strips uniformly, and fix GTK4 theme mismatches on switches, links, sliders, and scrollbars */
window.background.chromium { background-color: var(--window-bg-color, @theme_bg_color); }
window.background.csd.chromium { background-color: transparent; background-image: none; }
headerbar.titlebar.chromium { background-image: none; background-color: alpha(var(--headerbar-bg-color, @theme_bg_color), ${a}); }
window.background.solid-csd.chromium headerbar.titlebar.chromium { background-color: var(--headerbar-bg-color, @theme_bg_color); }
button.text-button.toggle.chromium:checked { background-image: none; background-color: mix(@theme_selected_bg_color, @theme_fg_color, 0.45); }
label.link.chromium:link { color: mix(@theme_selected_bg_color, @theme_fg_color, 0.45); }
scale.chromium highlight.chromium { background-image: none; background-color: mix(@theme_selected_bg_color, @theme_fg_color, 0.45); }
scrollbar.chromium slider.chromium { background-image: none; background-color: alpha(@theme_fg_color, 0.45); }
scrollbar.chromium slider.chromium:hover { background-image: none; background-color: alpha(@theme_fg_color, 0.65); }
`;
}

function gtk3Css(alpha) {
    const a = alpha.toFixed(2);
    return `/* Managed by Blur my Shell Plus — do not edit manually */
window.background:not(.popup) { background-color: alpha(@theme_bg_color, ${a}); }

headerbar, .titlebar, headerbar:backdrop, .titlebar:backdrop { background-image: none; background-color: alpha(@theme_bg_color, ${a}); }
.titlebar headerbar, .titlebar headerbar:backdrop, .sidebar { background-image: none; background-color: transparent; }

/* Keep menus and popovers readable */
window.popup, menu, popover.background, .popup decoration { background-image: none; background-color: alpha(@theme_bg_color, ${a}); }

/* Chromium/Electron GTK3 mode: keep scraped UI colors opaque, clear CSD corner backing,
   frost both restored and maximized tab strips uniformly, and fix widget contrast */
window.background.chromium:not(.popup) { background-color: @theme_bg_color; }
window.background.csd.chromium, window.background.csd.chromium decoration.chromium { background-color: transparent; background-image: none; }
headerbar.titlebar.chromium { background-image: none; background-color: alpha(@theme_bg_color, ${a}); }
window.background.solid-csd.chromium headerbar.titlebar.chromium { background-color: @theme_bg_color; }
button.text-button.toggle.chromium:checked { background-image: none; background-color: mix(@theme_selected_bg_color, @theme_fg_color, 0.45); }
label.link.chromium:link { color: mix(@theme_selected_bg_color, @theme_fg_color, 0.45); }
scale.chromium highlight.chromium { background-image: none; background-color: mix(@theme_selected_bg_color, @theme_fg_color, 0.45); }
scrollbar.chromium slider.chromium { background-image: none; background-color: alpha(@theme_fg_color, 0.45); }
scrollbar.chromium slider.chromium:hover { background-image: none; background-color: alpha(@theme_fg_color, 0.65); }
`;
}

function writeText(path, text) {
    const file = Gio.File.new_for_path(path);
    const parent = file.get_parent();
    if (parent && !parent.query_exists(null))
        parent.make_directory_with_parents(null);
    file.replace_contents(
        TEXT_ENCODER.encode(text),
        null,
        false,
        Gio.FileCreateFlags.NONE,
        null
    );
}

function readText(path) {
    const file = Gio.File.new_for_path(path);
    if (!file.query_exists(null))
        return '';
    const [, bytes] = file.load_contents(null);
    return TEXT_DECODER.decode(bytes);
}

function ensureImport(gtkCssPath) {
    const content = readText(gtkCssPath);
    if (content.includes(IMPORT_MARKER) || content.includes(CSS_FILENAME))
        return;
    const prefix = content.length > 0 && !content.endsWith('\n') ? '\n' : '';
    writeText(gtkCssPath, `${content}${prefix}${IMPORT_LINE}\n`);
}

function removeImport(gtkCssPath) {
    const file = Gio.File.new_for_path(gtkCssPath);
    if (!file.query_exists(null))
        return;
    const lines = readText(gtkCssPath).split('\n');
    const filtered = lines.filter(line => !line.includes(IMPORT_MARKER) && !line.includes(CSS_FILENAME));
    if (filtered.length !== lines.length)
        writeText(gtkCssPath, filtered.join('\n'));
}

function grantFlatpakAccess() {
    if (!GLib.find_program_in_path('flatpak'))
        return;
    try {
        Gio.Subprocess.new(
            ['flatpak', 'override', '--user', '--filesystem=xdg-config/gtk-4.0:ro', '--filesystem=xdg-config/gtk-3.0:ro'],
            Gio.SubprocessFlags.NONE
        );
    } catch (_) {
        // Ignore if flatpak is unavailable in sandboxed environments
    }
}

export function apply_gtk_transparency(opacity = 0.75) {
    const alpha = Math.max(0.3, Math.min(1.0, Number(opacity) || 0.75));
    const configDir = GLib.get_user_config_dir();

    const gtk4Dir = GLib.build_filenamev([configDir, 'gtk-4.0']);
    writeText(GLib.build_filenamev([gtk4Dir, CSS_FILENAME]), gtk4Css(alpha));
    ensureImport(GLib.build_filenamev([gtk4Dir, 'gtk.css']));

    const gtk3Dir = GLib.build_filenamev([configDir, 'gtk-3.0']);
    writeText(GLib.build_filenamev([gtk3Dir, CSS_FILENAME]), gtk3Css(alpha));
    ensureImport(GLib.build_filenamev([gtk3Dir, 'gtk.css']));

    grantFlatpakAccess();
}

export function remove_gtk_transparency() {
    const configDir = GLib.get_user_config_dir();
    for (const ver of ['gtk-4.0', 'gtk-3.0']) {
        const dir = GLib.build_filenamev([configDir, ver]);
        removeImport(GLib.build_filenamev([dir, 'gtk.css']));
        const cssFile = Gio.File.new_for_path(GLib.build_filenamev([dir, CSS_FILENAME]));
        if (cssFile.query_exists(null)) {
            try {
                cssFile.delete(null);
            } catch (_) {}
        }
    }
}

export function sync_gtk_transparency(enabled, opacity) {
    if (enabled)
        apply_gtk_transparency(opacity);
    else
        remove_gtk_transparency();
}
