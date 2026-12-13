import GLib from 'gi://GLib';

import { WindowTracker } from './windowTracker.js';

export class RoundedCornersComponent {
    constructor(extension) {
        this._extension = extension;
        this._tracker = null;
        this._settings = null;
        this._enabledId = 0;
        this.enabled = false;
    }

    enable() {
        if (!this._settings) {
            this._settings = this._extension.getSettings('org.gnome.shell.extensions.rounded-window-corners-native');
            this._enabledId = this._settings.connect('changed::enabled', () => this._syncEnabled());
            this._radiusId = this._settings.connect('changed::corner-radius', () => this._syncBmsCorners());
            this._maxId = this._settings.connect('changed::round-maximized', () => this._syncBmsCorners());
        }
        this._syncEnabled();
    }

    _syncBmsCorners() {
        if (!this._settings?.get_boolean('enabled'))
            return;
        const appSettings = this._extension._settings?.applications;
        if (!appSettings)
            return;
        const radius = this._settings.get_int('corner-radius');
        const roundMax = this._settings.get_boolean('round-maximized');
        if (appSettings.CORNER_RADIUS !== radius)
            appSettings.CORNER_RADIUS = radius;
        if (appSettings.CORNER_WHEN_MAXIMIZED !== roundMax)
            appSettings.CORNER_WHEN_MAXIMIZED = roundMax;
    }

    _syncEnabled() {
        const shouldEnable = this._settings.get_boolean('enabled');
        if (shouldEnable && !this.enabled) {
            const basePath = GLib.build_filenamev([this._extension.path, 'components', 'rounded_corners']);
            this._tracker = new WindowTracker(basePath, this._settings);
            this.enabled = true;
            this._syncBmsCorners();
        } else if (!shouldEnable && this.enabled) {
            this._tracker?.destroy();
            this._tracker = null;
            this.enabled = false;
        }
    }

    disable() {
        if (this._settings) {
            if (this._enabledId)
                this._settings.disconnect(this._enabledId);
            if (this._radiusId)
                this._settings.disconnect(this._radiusId);
            if (this._maxId)
                this._settings.disconnect(this._maxId);
        }
        this._enabledId = 0;
        this._radiusId = 0;
        this._maxId = 0;
        this._settings = null;
        this._tracker?.destroy();
        this._tracker = null;
        this.enabled = false;
    }
}
