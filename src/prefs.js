import Gdk from 'gi://Gdk';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import { update_from_old_settings } from './settings/settings_updater.js';
import { PipelinesManager } from './pipelines/pipelines_manager.js';
import { Settings } from './settings/settings.js';
import { KEYS } from './settings/keys.js';
import { cancel_pick } from './dbus/client.js';

import { ICONS_RESOURCE_PATH } from './preferences/resources.js';
import { addMenu } from './preferences/menu.js';
import { ShellPage } from './preferences/pages/shell/index.js';
import { Applications } from './preferences/pages/applications.js';
import { Pipelines } from './preferences/pages/pipelines/index.js';
import { COMPIZ_SCHEMA } from './components/compiz_effect/settings_data.js';
import { MAGIC_LAMP_SCHEMA } from './components/magic_lamp/settings_data.js';
import { TRANSPARENT_MOVING_SCHEMA } from './components/transparent_moving/schema.js';

import './preferences/widgets/pipeline_choose_row.js';


export default class BlurMyShellPreferences extends ExtensionPreferences {
    constructor(metadata) {
        super(metadata);

        const iconTheme = Gtk.IconTheme.get_for_display(Gdk.Display.get_default());
        iconTheme.add_resource_path(ICONS_RESOURCE_PATH);
        iconTheme.add_search_path(GLib.build_filenamev([this.path, 'preferences', 'icons']));
    }

    fillPreferencesWindow(window) {
        const gsettings = this.getSettings();
        update_from_old_settings(gsettings);

        const preferences = new Settings(KEYS, gsettings);
        const pipelines_manager = new PipelinesManager(preferences);

        addMenu(window, preferences);

        const pipelines_page = new Pipelines(preferences, pipelines_manager, window);
        const applications_page = new Applications(
            preferences, window, pipelines_manager, pipelines_page
        );

        const rc_settings = this.getSettings('org.gnome.shell.extensions.rounded-window-corners-native');
        window.add(new ShellPage(preferences, pipelines_manager, pipelines_page, window, rc_settings,
            this.getSettings(COMPIZ_SCHEMA),
            this.getSettings(MAGIC_LAMP_SCHEMA),
            this.getSettings(TRANSPARENT_MOVING_SCHEMA)));
        window.add(applications_page);
        window.add(pipelines_page);
        window.set_default_size(640, 840);

        window.connect('close-request', () => {
            cancel_pick();
            applications_page.cleanup();
            pipelines_page.cleanup();
            pipelines_manager.destroy();
            preferences.disconnect_all_settings();
            return false;
        });

        window.search_enabled = true;
    }
}
