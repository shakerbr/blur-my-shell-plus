/// Wobbly windows, from Compiz windows effect (hermes83), living inside Blur my Shell so that the
/// blur of a window can follow its deformation. See `render/backdrop/deformation.js`.
///
/// The logic is the one of the extension's `extension.js`, kept as is where it could be.
import Meta from 'gi://Meta';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { WINDOW_DEFORM_EFFECT } from '../../render/backdrop/deformation.js';
import { COMPIZ_SCHEMA, SettingsData } from './settings_data.js';
import { WobblyEffect } from './wobbly.js';
import { ResizeEffect } from './resize.js';

const RESIZE_OPS = [
    Meta.GrabOp.RESIZING_W, Meta.GrabOp.RESIZING_E, Meta.GrabOp.RESIZING_S, Meta.GrabOp.RESIZING_N,
    Meta.GrabOp.RESIZING_NW, Meta.GrabOp.RESIZING_NE, Meta.GrabOp.RESIZING_SE, Meta.GrabOp.RESIZING_SW,
];

export class CompizEffectComponent {
    constructor(extension) {
        this._extension = extension;
        this.enabled = false;
        this._ids = [];
        this._gsettings = null;
        this._enabledId = 0;
    }

    enable() {
        if (!this._gsettings) {
            this._gsettings = this._extension.getSettings(COMPIZ_SCHEMA);
            this._enabledId = this._gsettings.connect('changed::enabled', () => this._syncEnabled());
        }
        this._syncEnabled();
    }

    _syncEnabled() {
        const shouldEnable = this._gsettings.get_boolean('enabled');
        if (shouldEnable && !this.enabled)
            this._enableEffects();
        else if (!shouldEnable && this.enabled)
            this._disableEffects();
    }

    _enableEffects() {
        if (this.enabled)
            return;
        this.enabled = true;

        this.settingsData = new SettingsData(this._gsettings);
        const settings = this.settingsData;

        if (settings.PRESET.get() === 'P' &&
            settings.FRICTION.get() === 3.5 &&
            settings.SPRING_K.get() === 3.8 &&
            settings.SPEEDUP_FACTOR.get() === 12.0 &&
            settings.MASS.get() === 70.0)
            settings.PRESET.set('R');

        this.resizedActor = null;

        this._connect(global.display, 'grab-op-begin', (_display, window, op) => {
            const moving = op === Meta.GrabOp.MOVING || op === Meta.GrabOp.MOVING_UNCONSTRAINED;
            if (!moving && (!settings.RESIZE_EFFECT.get() || !RESIZE_OPS.includes(op)))
                return;

            const actor = window?.get_compositor_private();
            if (!actor)
                return;

            this._destroy_effect(actor);
            actor.remove_effect_by_name(WINDOW_DEFORM_EFFECT);

            actor.add_effect_with_name(WINDOW_DEFORM_EFFECT, moving
                ? new WobblyEffect({ settingsData: settings, op: 'move' })
                : new ResizeEffect({ settingsData: settings, op }));
        });

        this._connect(global.display, 'grab-op-end', (_display, window, _op) => {
            const actor = window?.get_compositor_private();
            actor?.get_effect(WINDOW_DEFORM_EFFECT)?.on_end_event(actor);
        });

        this._connect(global.window_manager, 'size-change', (_wm, actor, op, _oldFrame, _oldBuffer) => {
            if (!actor)
                return;

            this.resizedActor = actor;
            this.resizedActor.sourceRect = actor.meta_window.get_frame_rect();

            if (!op || op !== Meta.SizeChange.UNMAXIMIZE)
                return;

            const effect = actor.get_effect(WINDOW_DEFORM_EFFECT);
            if (!effect || effect.operationType !== 'move') {
                this._destroy_effect(actor);
                actor.add_effect_with_name(WINDOW_DEFORM_EFFECT,
                    new WobblyEffect({ settingsData: settings, op: 'unmaximized' }));
            }
        });

        this._connect(global.window_manager, 'size-changed', (_wm, actor) => {
            if (!actor || !this.resizedActor || actor !== this.resizedActor || !this.resizedActor.sourceRect) {
                this.resizedActor = null;
                return;
            }

            const sourceRect = this.resizedActor.sourceRect;
            const targetRect = actor.meta_window.get_frame_rect();
            this.resizedActor = null;

            const maximized = actor.metaWindow.get_maximize_flags();
            if (maximized) {
                this._destroy_effect(actor);

                if (!settings.MAXIMIZE_EFFECT.get())
                    return;

                const monitor = Main.layoutManager.monitors[actor.meta_window.get_monitor()];
                const touches_left = rect => rect.x === monitor.x;
                const touches_right = rect => rect.x + rect.width === monitor.x + monitor.width;

                if (maximized === Meta.MaximizeFlags.BOTH ||
                    (maximized === Meta.MaximizeFlags.VERTICAL && (
                        sourceRect.y !== targetRect.y ||
                        sourceRect.y + sourceRect.height !== targetRect.y + targetRect.height ||
                        touches_left(sourceRect) !== touches_left(targetRect) ||
                        touches_right(sourceRect) !== touches_right(targetRect)
                    )))
                    actor.add_effect_with_name(WINDOW_DEFORM_EFFECT,
                        new WobblyEffect({ settingsData: settings, op: 'maximized' }));
            } else {
                const effect = actor.get_effect(WINDOW_DEFORM_EFFECT);
                if (effect && effect.operationType === 'move') {
                    this._destroy_effect(actor);
                    actor.add_effect_with_name(WINDOW_DEFORM_EFFECT,
                        new WobblyEffect({ settingsData: settings, op: 'move' }));
                }
            }
        });

        this._connect(global.window_manager, 'destroy', (_wm, actor) => this._destroy_effect(actor));
    }

    disable() {
        if (this._enabledId && this._gsettings)
            this._gsettings.disconnect(this._enabledId);
        this._enabledId = 0;
        this._gsettings = null;
        this._disableEffects();
    }

    _disableEffects() {
        if (!this.enabled)
            return;
        this.enabled = false;

        this._ids.forEach(([object, id]) => object.disconnect(id));
        this._ids = [];

        global.get_window_actors().forEach(actor => this._destroy_effect(actor));

        this.resizedActor = null;
        this.settingsData = null;
    }

    _connect(object, signal, callback) {
        this._ids.push([object, object.connect(signal, callback)]);
    }

    _destroy_effect(actor) {
        actor?.get_effect(WINDOW_DEFORM_EFFECT)?.destroy();
    }
}
