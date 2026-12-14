/*
 * Compiz-alike-magic-lamp-effect for GNOME Shell (baked into Blur my Shell Plus)
 * Copyright (C) 2020 Mauro Pepe <https://github.com/hermes83/compiz-alike-magic-lamp-effect>
 * License: GPL-3.0-or-later
 */
'use strict';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { MAGIC_LAMP_SCHEMA, SettingsData } from './settings_data.js';
import { MagicLampMinimizeEffect, MagicLampUnminimizeEffect } from './effects.js';

const MINIMIZE_EFFECT_NAME = 'minimize-magic-lamp-effect';
const UNMINIMIZE_EFFECT_NAME = 'unminimize-magic-lamp-effect';

export class MagicLampComponent {
    constructor(extension) {
        this._extension = extension;
        this.enabled = false;
        this._gsettings = null;
        this._enabledId = 0;
        this._minimizeId = 0;
        this._unminimizeId = 0;
        this.settingsData = null;
    }

    enable() {
        if (!this._gsettings) {
            this._gsettings = this._extension.getSettings(MAGIC_LAMP_SCHEMA);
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

        if (Main.wm._shouldAnimateActor) {
            Main.wm.original_minimizeMaximizeWindow_shouldAnimateActor = Main.wm._shouldAnimateActor;
            Main.wm._shouldAnimateActor = function (actor, types) {
                const stack = new Error().stack;
                if (stack && (stack.indexOf('_minimizeWindow') !== -1 || stack.indexOf('_unminimizeWindow') !== -1))
                    return false;
                return Main.wm.original_minimizeMaximizeWindow_shouldAnimateActor(actor, types);
            };
        }

        Main.wm._shellwm.original_completed_minimize = Main.wm._shellwm.completed_minimize;
        Main.wm._shellwm.completed_minimize = function () { return; };

        Main.wm._shellwm.original_completed_unminimize = Main.wm._shellwm.completed_unminimize;
        Main.wm._shellwm.completed_unminimize = function () { return; };

        this._minimizeId = global.window_manager.connect('minimize', (_e, actor) => {
            if (Main.overview.visible) {
                Main.wm._shellwm.original_completed_minimize(actor);
                return;
            }
            const icon = this._getIcon(actor);
            this._destroyActorEffect(actor);
            actor.add_effect_with_name(
                MINIMIZE_EFFECT_NAME,
                new MagicLampMinimizeEffect({ settingsData: this.settingsData, icon })
            );
        });

        this._unminimizeId = global.window_manager.connect('unminimize', (_e, actor) => {
            actor.show();
            if (Main.overview.visible) {
                Main.wm._shellwm.original_completed_unminimize(actor);
                return;
            }
            const icon = this._getIcon(actor);
            this._destroyActorEffect(actor);
            actor.add_effect_with_name(
                UNMINIMIZE_EFFECT_NAME,
                new MagicLampUnminimizeEffect({ settingsData: this.settingsData, icon })
            );
        });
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
        this.settingsData = null;

        if (this._minimizeId) {
            global.window_manager.disconnect(this._minimizeId);
            this._minimizeId = 0;
        }
        if (this._unminimizeId) {
            global.window_manager.disconnect(this._unminimizeId);
            this._unminimizeId = 0;
        }

        global.get_window_actors().forEach(actor => this._destroyActorEffect(actor));

        if (Main.wm.original_minimizeMaximizeWindow_shouldAnimateActor) {
            Main.wm._shouldAnimateActor = Main.wm.original_minimizeMaximizeWindow_shouldAnimateActor;
            Main.wm.original_minimizeMaximizeWindow_shouldAnimateActor = null;
        }
        if (Main.wm._shellwm.original_completed_minimize) {
            Main.wm._shellwm.completed_minimize = Main.wm._shellwm.original_completed_minimize;
            Main.wm._shellwm.original_completed_minimize = null;
        }
        if (Main.wm._shellwm.original_completed_unminimize) {
            Main.wm._shellwm.completed_unminimize = Main.wm._shellwm.original_completed_unminimize;
            Main.wm._shellwm.original_completed_unminimize = null;
        }
    }

    _getIcon(actor) {
        const [success, icon] = actor.meta_window.get_icon_geometry();
        if (success)
            return icon;

        const monitor = Main.layoutManager.monitors[actor.meta_window.get_monitor()];
        if (monitor && Main.overview.dash) {
            Main.overview.dash._redisplay();

            let dashIcon = null;
            const pid = actor.get_meta_window() ? actor.get_meta_window().get_pid() : null;
            if (pid) {
                Main.overview.dash._box.get_children()
                    .filter(el => el.child && el.child._delegate && el.child._delegate.app)
                    .forEach(el => {
                        const pids = el.child._delegate.app.get_pids();
                        if (pids && pids.indexOf(pid) >= 0) {
                            const pos = el.get_transformed_position();
                            if (pos && pos[0])
                                dashIcon = { x: pos[0], y: monitor.y + monitor.height, width: 0, height: 0 };
                        }
                    });
            }
            if (dashIcon)
                return dashIcon;

            return { x: monitor.x + monitor.width / 2, y: monitor.y + monitor.height, width: 0, height: 0 };
        }

        return { x: 0, y: 0, width: 0, height: 0 };
    }

    _destroyActorEffect(actor) {
        if (!actor)
            return;
        actor.get_effect(MINIMIZE_EFFECT_NAME)?.destroy();
        actor.get_effect(UNMINIMIZE_EFFECT_NAME)?.destroy();
    }
}
