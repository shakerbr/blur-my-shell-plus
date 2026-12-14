import Adw from 'gi://Adw';
import GObject from 'gi://GObject';

import { ui_template } from '../../resources.js';
import { initialize_legacy_blur_notice } from '../../legacy_blur_notice.js';
import { create_subpage } from '../../subpage.js';
import { Panel } from './panel.js';
import { Dash } from './dash.js';
import { PopupBlur } from './popup.js';
import { Overview } from './overview.js';
import { AppFolders } from './app_folders.js';
import { ComponentPage } from './component.js';
import { GeneralPage as RoundedGeneralPage } from '../../rounded_corners/generalPage.js';
import { AppsPage as RoundedAppsPage } from '../../rounded_corners/appsPage.js';
import { AppStylesPage as RoundedAppStylesPage } from '../../rounded_corners/appStylesPage.js';
import { GeneralStyle as RoundedGeneralStyle } from '../../rounded_corners/styleGroups.js';
import { CompizPage } from '../../compiz_effect/page.js';
import { MagicLampPage } from '../../magic_lamp/page.js';
import { TransparentMovingPage } from '../../transparent_moving/page.js';

import { ComponentRow } from '../../widgets/component_row.js';


export const ShellPage = GObject.registerClass({
    GTypeName: 'ShellPage',
    Template: ui_template('pages/shell/shell.ui'),
    InternalChildren: [
        'legacy_blur_notice',
        'panel_row',
        'dash_row',
        'popup_row',
        'overview_row',
        'appfolder_row',
        'lockscreen_row',
        'screenshot_row',
        'window_list_row',
        'coverflow_alt_tab_row'
    ],
}, class ShellPage extends Adw.PreferencesPage {
    constructor(preferences, pipelines_manager, pipelines_page, window, rc_settings = null, compiz_settings = null, magic_lamp_settings = null, transparent_moving_settings = null) {
        super({});

        this._window = window;
        this._subpages = new Map;

        initialize_legacy_blur_notice(this._legacy_blur_notice, preferences.settings);

        const pipelines = [pipelines_manager, pipelines_page];
        const component = component_preferences =>
            () => new ComponentPage(component_preferences, ...pipelines);

        this.add_component(this._panel_row, preferences.panel,
            () => new Panel(preferences, ...pipelines)
        );
        this.add_component(this._dash_row, preferences.dash_to_dock,
            () => new Dash(preferences, ...pipelines)
        );
        this.add_component(this._popup_row, preferences.popup,
            () => new PopupBlur(preferences, ...pipelines)
        );
        this.add_component(this._overview_row, preferences.overview,
            () => new Overview(preferences, ...pipelines)
        );
        this.add_component(this._appfolder_row, preferences.appfolder,
            () => new AppFolders(preferences, ...pipelines)
        );
        this.add_component(this._lockscreen_row, preferences.lockscreen,
            component(preferences.lockscreen)
        );
        this.add_component(this._screenshot_row, preferences.screenshot,
            component(preferences.screenshot)
        );
        this.add_component(this._window_list_row, preferences.window_list,
            component(preferences.window_list)
        );
        this.add_component(this._coverflow_alt_tab_row, preferences.coverflow_alt_tab,
            component(preferences.coverflow_alt_tab)
        );

        if (rc_settings || compiz_settings || magic_lamp_settings || transparent_moving_settings)
            this._add_window_effects_group(rc_settings, compiz_settings, magic_lamp_settings, transparent_moving_settings);
    }

    _add_window_effects_group(rc_settings, compiz_settings, magic_lamp_settings, transparent_moving_settings) {
        const group = new Adw.PreferencesGroup({ title: 'Window Effects' });
        const add_row = (icon, title, subtitle, gsettings, create_page) => {
            const row = new ComponentRow({ title, subtitle });
            row.icon = icon;
            row.initialize_setting(gsettings, 'enabled', () => this.open_subpage(row, create_page));
            group.add(row);
        };

        if (rc_settings) {
            add_row(
                'bms-rounded-corners-symbolic',
                'Rounded Window Corners',
                'Native window corner rounding, outlines, shadows, and sharpness',
                rc_settings,
                () => {
                    const general = new RoundedGeneralStyle(rc_settings);
                    return new RoundedGeneralPage(rc_settings, general, {
                        openApps: () => this._window.push_subpage(
                            create_subpage('Apps', new RoundedAppsPage(rc_settings))
                        ),
                        openAppStyles: () => this._window.push_subpage(
                            create_subpage('App Styles', new RoundedAppStylesPage(rc_settings, general, this._window))
                        ),
                    });
                }
            );
        }

        if (compiz_settings) {
            add_row(
                'bms-wobbly-windows-symbolic',
                'Wobbly Windows',
                'Compiz windows effect, with a blur that follows the wobble',
                compiz_settings,
                () => new CompizPage(compiz_settings)
            );
        }

        if (magic_lamp_settings) {
            add_row(
                'bms-magic-lamp-symbolic',
                'Magic Lamp',
                'Compiz-alike minimize/unminimize animation, synced with window blur',
                magic_lamp_settings,
                () => new MagicLampPage(magic_lamp_settings)
            );
        }

        if (transparent_moving_settings) {
            add_row(
                'bms-transparent-moving-symbolic',
                'Transparent Window Moving',
                'Make window surfaces semi-transparent while dragging or resizing',
                transparent_moving_settings,
                () => new TransparentMovingPage(transparent_moving_settings)
            );
        }

        this.add(group);
    }

    add_component(row, component_preferences, create_page) {
        row.initialize(component_preferences, () => this.open_subpage(row, create_page));
    }

    open_subpage(row, create_page) {
        let subpage = this._subpages.get(row);
        if (!subpage) {
            subpage = create_subpage(row.title, create_page());
            this._subpages.set(row, subpage);
        }
        this._window.push_subpage(subpage);
    }
});
