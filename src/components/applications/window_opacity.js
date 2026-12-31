import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
// BMS-GTK-PATCH v2

Gio._promisify(Gio.File.prototype, 'load_contents_async');

export const BLUR_ACTOR_NAME = 'bms-application-blurred-widget';

const DEBUG = false; // logs: journalctl -f -o cat /usr/bin/gnome-shell | grep BMS-GTK

// Manual overrides: lowercase WM_CLASS / instance / GTK app ID / sandbox ID
const FORCE_OPACITY = [   // always get the opacity effect
    // 'com.example.someapp',
];
const FORCE_GTK = [       // never faded (GTK-like handling)
    // 'org.example.gtkapp',
];

// Flatpak runtimes whose apps are GTK
const GTK_RUNTIMES = ['org.gnome.platform', 'org.gnome.sdk'];

const GTK_LIBS = ['libgtk-4.so', 'libgtk-3.so'];

const CHROMIUM_MARKERS = ['icudtl.dat', 'v8_context_snapshot', 'libcef'];

// Loaded alongside GTK, but the app draws its own content, so GTK CSS has no effect on it
const NON_GTK_MARKERS = [
    'libxul.so',                     // Firefox / Thunderbird
    'icudtl.dat',                    // Chromium / Electron / CEF
    'v8_context_snapshot',           // Chromium / Electron
    'libffmpeg.so',                  // Electron
    'libcef',                        // CEF
    'libQt6Core', 'libQt5Core',      // Qt
    'libflutter_linux_gtk',          // Flutter
    'libwebkit2gtk', 'libwebkitgtk', // WebKitGTK / Tauri (web content stays opaque)
    'libjvm.so',                     // Java / JVM
];

const TEXT_DECODER = new TextDecoder();

function log(msg) {
    if (DEBUG)
        console.log(`BMS-GTK: ${msg}`);
}

/// Changes the opacity of a window's content above its blur, remembering the original opacity of
/// each child to restore it.
export class WindowOpacity {
    _flatpak_runtime(app_id) {
        const dirs = [
            GLib.build_filenamev([GLib.get_user_data_dir(), 'flatpak']),
            '/var/lib/flatpak',
        ];
        for (const dir of dirs) {
            const path = `${dir}/app/${app_id}/current/active/metadata`;
            if (!GLib.file_test(path, GLib.FileTest.EXISTS))
                continue;
            try {
                const kf = new GLib.KeyFile();
                kf.load_from_file(path, GLib.KeyFileFlags.NONE);
                return kf.get_string('Application', 'runtime').toLowerCase();
            } catch (_) {}
        }
        return null;
    }

    async _snap_has_transparent_css(pid, gtk_lib, cancellable) {
        const gtk_dir = gtk_lib.includes('gtk-4') ? 'gtk-4.0' : 'gtk-3.0';
        try {
            const [bytes] = await Gio.File
                .new_for_path(`/proc/${pid}/environ`)
                .load_contents_async(cancellable);

            const xdg = TEXT_DECODER
                .decode(bytes)
                .split('\x00')
                .find(entry => entry.startsWith('XDG_CONFIG_HOME='))
                ?.slice('XDG_CONFIG_HOME='.length);
            const dir = `${xdg || GLib.get_user_config_dir()}/${gtk_dir}`;
            return GLib.file_test(`${dir}/gtk.css`, GLib.FileTest.EXISTS)
                && GLib.file_test(`${dir}/transparent_bg.css`, GLib.FileTest.EXISTS);
        } catch (_) {
            return false;
        }
    }

    _maps_say_gtk(entry, check_snap_css) {
        if (!entry.mapsOk)
            return [false, entry.mapsError || 'maps unreadable', false];
        if (!entry.gtkLib)
            return [false, 'no gtk lib loaded', false];
        if (entry.nonGtkMarker)
            return [false, `non-gtk marker: ${entry.nonGtkMarker}`, true];
        if (check_snap_css && entry.hasSnap && !entry.snapHasCss)
            return [false, 'snap gtk without transparent_bg.css', true];
        return [true, `${entry.gtkLib}, no non-gtk marker`, true];
    }

    _pid_entry(pid, meta_window) {
        let entry = this.pid_cache.get(pid);
        if (!entry) {
            entry = {
                ready: false,
                isGtk: false,
                isChromium: false,
                mapsOk: false,
                mapsError: null,
                gtkLib: null,
                nonGtkMarker: null,
                hasSnap: false,
                snapHasCss: false,
            };
            this.pid_cache.set(pid, entry);
            if (meta_window)
                this._remember_pid_window(pid, meta_window);
            this._probe_pid(pid, entry);
        } else if (meta_window) {
            this._remember_pid_window(pid, meta_window);
        }
        return entry;
    }

    _remember_pid_window(pid, meta_window) {
        let windows = this.pid_windows.get(pid);
        if (!windows) {
            windows = new Set();
            this.pid_windows.set(pid, windows);
        }
        windows.add(meta_window);
        this.window_pids.set(meta_window, pid);
    }

    async _probe_pid(pid, entry) {
        const cancellable = this._cancellable;
        try {
            const [bytes] = await Gio.File
                .new_for_path(`/proc/${pid}/maps`)
                .load_contents_async(cancellable);
            const maps = TEXT_DECODER.decode(bytes);
            entry.mapsOk = true;
            entry.isChromium = CHROMIUM_MARKERS.some(marker => maps.includes(marker));
            entry.gtkLib = GTK_LIBS.find(lib => maps.includes(lib)) ?? null;
            if (entry.gtkLib) {
                entry.nonGtkMarker = NON_GTK_MARKERS.find(m => maps.includes(m)) ?? null;
                if (!entry.nonGtkMarker && maps.includes('/snap/')) {
                    entry.hasSnap = true;
                    entry.snapHasCss = await this._snap_has_transparent_css(
                        pid, entry.gtkLib, cancellable
                    );
                }
            }
            entry.isGtk = Boolean(entry.gtkLib)
                && !entry.nonGtkMarker
                && !(entry.hasSnap && !entry.snapHasCss);
        } catch (e) {
            if (cancellable.is_cancelled())
                return;
            entry.mapsError = `maps error: ${e.message}`;
        }
        if (cancellable.is_cancelled() || this.pid_cache.get(pid) !== entry)
            return;
        entry.ready = true;
        for (const callback of [...this._resolved_callbacks]) {
            try {
                callback(pid, entry);
            } catch (_) {}
        }
    }

    on_resolved(callback) {
        this._resolved_callbacks.add(callback);
        return () => this._resolved_callbacks.delete(callback);
    }

    forget_window(meta_window) {
        if (!meta_window)
            return;
        const pid = this.window_pids.get(meta_window);
        if (!pid)
            return;
        this.window_pids.delete(meta_window);
        const windows = this.pid_windows.get(pid);
        if (!windows)
            return;
        windows.delete(meta_window);
        if (windows.size > 0)
            return;
        this.pid_windows.delete(pid);
        this.pid_cache.delete(pid);
    }

    _window_ids(window_actor) {
        const win = window_actor?.meta_window;
        if (!win)
            return [];
        const wm_class = (win.get_wm_class?.() ?? '').toLowerCase();
        const wm_instance = (win.get_wm_class_instance?.() ?? '').toLowerCase();
        const gtk_app_id = (win.get_gtk_application_id?.() ?? '').toLowerCase();
        const sandbox_id = (win.get_sandboxed_app_id?.() ?? '').toLowerCase();
        return [...new Set([wm_class, wm_instance, gtk_app_id, sandbox_id].filter(Boolean))];
    }

    _is_native_transparent(window_actor) {
        if (this.native_cache.has(window_actor))
            return this.native_cache.get(window_actor);

        const configured = (this.settings?.applications?.NATIVE_TRANSPARENT_APPS ?? [])
            .map(entry => entry.trim().toLowerCase())
            .filter(Boolean);
        if (configured.length === 0) {
            this.native_cache.set(window_actor, false);
            return false;
        }

        const ids = this._window_ids(window_actor);
        const matched = ids.some(id => configured.includes(id));
        this.native_cache.set(window_actor, matched);
        return matched;
    }

    _is_chromium(window_actor) {
        const win = window_actor?.meta_window;
        const pid = win?.get_pid?.() ?? 0;
        if (pid <= 0)
            return false;
        const entry = this._pid_entry(pid, win);
        return entry.ready ? entry.isChromium : false;
    }

    _is_gtk(window_actor) {
        const win = window_actor?.meta_window;
        if (!win)
            return false;

        const wm_class = (win.get_wm_class?.() ?? '').toLowerCase();
        const gtk_app_id = (win.get_gtk_application_id?.() ?? '').toLowerCase();
        const raw_sandbox_id = win.get_sandboxed_app_id?.() ?? '';
        const sandbox_id = raw_sandbox_id.toLowerCase();
        const ids = this._window_ids(window_actor);

        let result = false, reason = '';

        if (ids.some(id => FORCE_OPACITY.includes(id))) {
            [result, reason] = [false, 'FORCE_OPACITY'];
        } else if (ids.some(id => FORCE_GTK.includes(id))) {
            [result, reason] = [true, 'FORCE_GTK'];
        } else {
            const pid = win.get_pid?.() ?? 0;

            if (pid > 0) {
                const entry = this._pid_entry(pid, win);
                if (!entry.ready)
                    return false;

                if (entry.isGtk) {
                    [result, reason] = [true, `${entry.gtkLib}, no non-gtk marker`];
                } else if (entry.gtkLib && entry.nonGtkMarker) {
                    [result, reason] = [false, `non-gtk marker: ${entry.nonGtkMarker}`];
                } else {
                    const runtime = raw_sandbox_id
                        ? this._flatpak_runtime(raw_sandbox_id) : null;
                    let conclusive;
                    [result, reason, conclusive] = this._maps_say_gtk(entry, !runtime);
                    if (!conclusive && runtime && GTK_RUNTIMES.some(r => runtime.startsWith(r)))
                        [result, reason] = [true, `flatpak runtime ${runtime} (${reason})`];
                    else if (runtime && !reason.includes(runtime))
                        reason += ` (flatpak runtime ${runtime})`;
                }
            } else {
                const runtime = raw_sandbox_id ? this._flatpak_runtime(raw_sandbox_id) : null;
                if (runtime && GTK_RUNTIMES.some(r => runtime.startsWith(r)))
                    [result, reason] = [true, `flatpak runtime ${runtime}`];
                else
                    [result, reason] = [false, 'no pid'];
            }
        }

        log(`${wm_class || gtk_app_id || '?'} [${sandbox_id || 'no sandbox'}] -> ${result ? 'GTK (skipped)' : 'faded'}: ${reason}`);
        return result;
    }

    constructor(settings = null) {
        this.settings = settings;
        this.originals = new WeakMap();
        this.native_cache = new WeakMap();
        this.pid_cache = new Map();
        this.pid_windows = new Map();
        this.window_pids = new WeakMap();
        this._resolved_callbacks = new Set();
        this._cancellable = new Gio.Cancellable();
    }

    /// A window has no actor before it is mapped and after it is unmanaged, and then nothing is shown
    /// to change.
    set(window_actor, opacity, blur_actor) {
        if (!window_actor)
            return;

        if (
            opacity !== 255
            && (
                this._is_native_transparent(window_actor)
                || (this.settings?.applications?.GTK_TRANSPARENT_BG && this._is_gtk(window_actor))
            )
        )
            opacity = 255;

        this._apply_opacity(window_actor, opacity, blur_actor);
    }

    /// Applies opacity to an application menu/popup actor above its blur, skipping real GTK
    /// popovers when managed GTK CSS transparency is active so they are never double-faded.
    set_popup(window_actor, root_actor, opacity, blur_actor) {
        if (!window_actor)
            return;

        const gtk_target = root_actor ?? window_actor;
        if (
            opacity !== 255
            && this.settings?.applications?.GTK_TRANSPARENT_BG
            && this._is_gtk(gtk_target)
        )
            opacity = 255;

        this._apply_opacity(window_actor, opacity, blur_actor);
    }

    _apply_opacity(window_actor, opacity, blur_actor) {
        let originals = this.originals.get(window_actor);
        if (!originals) {
            if (opacity === 255)
                return;
            originals = new Map();
            this.originals.set(window_actor, originals);
        }

        window_actor.get_children().forEach(child => {
            if (child === blur_actor || child.name === BLUR_ACTOR_NAME)
                return;

            if (opacity === 255) {
                if (originals.has(child)) {
                    child.opacity = originals.get(child);
                    originals.delete(child);
                }
                return;
            }

            if (!originals.has(child))
                originals.set(child, child.opacity);
            if (child.opacity !== opacity)
                child.opacity = opacity;
        });

        if (opacity === 255)
            this.originals.delete(window_actor);
    }

    restore(window_actor, child) {
        const originals = this.originals.get(window_actor);
        if (!originals?.has(child))
            return;

        child.opacity = originals.get(child);
        originals.delete(child);
        if (originals.size === 0)
            this.originals.delete(window_actor);
    }

    _clear_probe_cache() {
        this._cancellable.cancel();
        this._cancellable = new Gio.Cancellable();
        this.pid_cache = new Map();
        this.pid_windows = new Map();
        this.window_pids = new WeakMap();
    }

    clear_gtk_cache() {
        this._clear_probe_cache();
        this.native_cache = new WeakMap();
    }

    clear() {
        this._clear_probe_cache();
        this.originals = new WeakMap();
        this.native_cache = new WeakMap();
    }
}
