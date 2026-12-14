/*
 * Compiz-alike-magic-lamp-effect for GNOME Shell (baked into Blur my Shell Plus)
 * Copyright (C) 2020 Mauro Pepe <https://github.com/hermes83/compiz-alike-magic-lamp-effect>
 * License: GPL-3.0-or-later
 */
'use strict';

export const MAGIC_LAMP_SCHEMA = 'org.gnome.shell.extensions.com.github.hermes83.compiz-alike-magic-lamp-effect';

export class SettingsData {
    constructor(settings) {
        this.EFFECT = {
            key: 'effect',
            get: function () { return settings.get_string(this.key); },
            set: function (v) { settings.set_string(this.key, v); }
        };

        this.DURATION = {
            key: 'duration',
            get: function () { return settings.get_double(this.key); },
            set: function (v) { settings.set_double(this.key, v); }
        };

        this.X_TILES = {
            key: 'x-tiles',
            get: function () { return settings.get_double(this.key); },
            set: function (v) { settings.set_double(this.key, v); }
        };

        this.Y_TILES = {
            key: 'y-tiles',
            get: function () { return settings.get_double(this.key); },
            set: function (v) { settings.set_double(this.key, v); }
        };
    }
}
