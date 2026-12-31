import Gio from 'gi://Gio';
import Meta from 'gi://Meta';

import { Connections } from '../../conveniences/connections.js';
import { get_pipeline_id } from '../../conveniences/style.js';
import { DynamicPipeline } from '../../render/dynamic_surface.js';
import { is_app_popup } from './window_rules.js';
import { attach_popup_mask } from './popup_mask.js';
import { SubsurfacePopups } from './subsurface_blur.js';
import { compute_scale, place_dynamic_blur } from './window_geometry.js';

const BLUR_ACTOR_NAME = 'bms-app-menu-blurred-widget';
// Skip tiny helper surfaces / tooltips exposed as OVERRIDE_OTHER (e.g. 1x1 Chrome anchors).
const MIN_OVERRIDE_POPUP_SIZE = 32;
// Chrome/Electron OVERRIDE_OTHER menus use tighter corner radii (~8px); avoid over-clipping them
// when menu-corner-radius is set higher for GTK4 popovers (default 15px).
const MAX_OVERRIDE_POPUP_RADIUS = 8;

/// Blurs the menus of applications, like GTK popovers, which are windows of their own.
export class ApplicationMenus {
    constructor(settings, effects_manager, rules, window_opacity = null) {
        this.settings = settings;
        this.effects_manager = effects_manager;
        this.rules = rules;
        this.window_opacity = window_opacity;
        this.subsurfaces = new SubsurfacePopups(settings, rules, window_opacity);
        this.connections = new Connections();
        // every window can turn out to be a menu, the blurred ones are mapped to their blur
        this.windows = new Map();
        this._opacityResolved = null;
    }

    enable() {
        this.mutter_gsettings = new Gio.Settings({ schema: 'org.gnome.mutter' });
        this.subsurfaces.enable();
        this._opacityResolved = this.window_opacity?.on_resolved?.(pid => {
            this.windows.forEach((menu, meta_window) => {
                const win_pid = meta_window.get_pid?.() ?? 0;
                const root_pid = meta_window.find_root_ancestor?.()?.get_pid?.() ?? 0;
                if (win_pid !== pid && root_pid !== pid)
                    return;
                if (menu)
                    this._apply_opacity(meta_window);
                if (win_pid === pid)
                    this.subsurfaces.track_window(meta_window);
            });
        });

        global.get_window_actors().forEach(window_actor => this.track(window_actor.meta_window));
        this.connections.connect(
            global.display,
            'window-created',
            (_display, meta_window) => this.track(meta_window)
        );
    }

    /// The window type of a popup is only known some time after it is created.
    track(meta_window) {
        this.windows.set(meta_window, null);
        this.subsurfaces.track_window(meta_window);
        this.connections.connect(
            meta_window, 'notify::window-type',
            () => {
                this.check_blur(meta_window);
                this.subsurfaces.track_window(meta_window);
            }
        );
        this.connections.connect(
            meta_window, 'notify::wm-class',
            () => this.subsurfaces.track_window(meta_window)
        );
        this.connections.connect(
            meta_window, 'size-changed',
            () => {
                if (!this.windows.get(meta_window))
                    this.check_blur(meta_window);
                this.subsurfaces.track_window(meta_window);
            }
        );
        this.connections.connect(
            meta_window, 'unmanaging',
            () => this.untrack(meta_window)
        );
        this.check_blur(meta_window);
    }

    _corner_radius_for(meta_window) {
        const radius = this.settings.applications.MENU_CORNER_RADIUS;
        if (meta_window.get_window_type() === Meta.WindowType.OVERRIDE_OTHER)
            return Math.min(radius, MAX_OVERRIDE_POPUP_RADIUS);
        return radius;
    }

    check_blur(meta_window) {
        if (this.windows.get(meta_window))
            return;

        const wtype = meta_window.get_window_type();
        const is_popup = is_app_popup(meta_window);
        const matches = is_popup && this.rules.matches_popup(meta_window);
        const frame = meta_window.get_frame_rect();

        if (this.settings.DEBUG && (
            wtype !== Meta.WindowType.NORMAL
            || meta_window.is_override_redirect()
            || !meta_window.get_wm_class()
        )) {
            const root = meta_window.find_root_ancestor();
            console.log(
                `[Blur my Shell > menus] cls=${meta_window.get_wm_class()} `
                + `root=${root?.get_wm_class()} type=${wtype} `
                + `override=${meta_window.is_override_redirect()} `
                + `client=${meta_window.get_client_type()} `
                + `size=${frame.width}x${frame.height} popup=${is_popup} match=${matches}`
            );
        }

        if (!is_popup || !matches)
            return;

        if (wtype === Meta.WindowType.OVERRIDE_OTHER
            && (frame.width < MIN_OVERRIDE_POPUP_SIZE || frame.height < MIN_OVERRIDE_POPUP_SIZE))
            return;

        this.blur(meta_window);
    }

    blur(meta_window) {
        const window_actor = meta_window.get_compositor_private();
        if (!window_actor)
            return;
        const pipeline = new DynamicPipeline(
            this.effects_manager,
            global.blur_my_shell._pipelines_manager,
            get_pipeline_id(this.settings.applications),
            { corner_radius: this._corner_radius_for(meta_window) }
        );
        const [blur_actor, bg_manager] = pipeline.create_background_with_effect(
            window_actor, BLUR_ACTOR_NAME
        );
        attach_popup_mask(pipeline, meta_window);
        this.windows.set(meta_window, { window_actor, pipeline, blur_actor, bg_manager });

        const repaint = () => {
            if (blur_actor.mapped)
                pipeline.repaint_effect();
        };
        const update_size = () => {
            place_dynamic_blur(
                blur_actor, meta_window, compute_scale(meta_window, this.mutter_gsettings)
            );
            repaint();
        };
        this.connections.connect(window_actor, 'child-added', () => {
            if (window_actor.get_first_child() !== blur_actor)
                window_actor.set_child_below_sibling(blur_actor, null);
            this._apply_opacity(meta_window);
        });
        this.connections.connect(window_actor, 'child-removed', (_, child) => {
            this.window_opacity?.restore(window_actor, child);
        });
        this.connections.connect(meta_window, 'size-changed', update_size);
        this.connections.connect(window_actor, 'notify::size', update_size);
        this.connections.connect(meta_window, 'position-changed', repaint);
        this.connections.connect(window_actor, ['notify::x', 'notify::y'], repaint);
        this._apply_opacity(meta_window);
        update_size();
    }

    _apply_opacity(meta_window) {
        const menu = this.windows.get(meta_window);
        if (!menu || !this.window_opacity)
            return;
        const root_actor = meta_window.find_root_ancestor()?.get_compositor_private() ?? null;
        this.window_opacity.set_popup(
            menu.window_actor,
            root_actor,
            this.settings.applications.MENU_OPACITY,
            menu.blur_actor
        );
    }

    untrack(meta_window) {
        const menu = this.windows.get(meta_window);
        this.windows.delete(meta_window);
        this.connections.disconnect_all_for(meta_window);
        this.window_opacity?.forget_window(meta_window);
        if (!menu)
            return;

        this.connections.disconnect_all_for(menu.window_actor);
        const window_actor = meta_window.get_compositor_private();
        if (window_actor)
            this.window_opacity?.set_popup(window_actor, null, 255, menu.blur_actor);
        menu.pipeline.destroy();
        menu.bg_manager.destroy();
        menu.blur_actor.destroy();
    }

    update_opacity() {
        this.windows.forEach((menu, meta_window) => {
            if (menu)
                this._apply_opacity(meta_window);
        });
        this.subsurfaces.update_opacity();
    }

    update_pipeline() {
        this.windows.forEach(menu => menu?.pipeline.change_pipeline_to(
            get_pipeline_id(this.settings.applications)
        ));
        this.subsurfaces.update_pipeline();
    }

    update_corner_radius() {
        this.windows.forEach((menu, meta_window) => menu?.pipeline.set_corner_radius(
            this._corner_radius_for(meta_window)
        ));
    }

    disable() {
        if (this._opacityResolved) {
            this._opacityResolved();
            this._opacityResolved = null;
        }
        this.subsurfaces.disable();
        [...this.windows.keys()].forEach(meta_window => this.untrack(meta_window));
        this.connections.disconnect_all();
        delete this.mutter_gsettings;
    }
}
