import Adw from 'gi://Adw';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

import { ui_template } from '../resources.js';
import { bind_settings } from '../bind_settings.js';
import { ApplicationRow } from '../widgets/application_row.js';

import '../widgets/blur_mode_row.js';

export const Applications = GObject.registerClass({
    GTypeName: 'Applications',
    Template: ui_template('pages/applications.ui'),
    InternalChildren: [
        'blur',
        'blur_mode_row',
        'pipeline_auto_mode_switch',
        'pipeline_choose_row',
        'pipeline_choose_auto_light_row',
        'pipeline_choose_auto_dark_row',
        'corner_radius',
        'rounded_corners',
        'corner_when_maximized',
        'opacity',
        'dynamic_opacity',
        'opaque_when_above',
        'blur_on_overview',
        'unblur_when_fullscreen',
        'blur_menus',
        'menu_corner_radius',
        'enable_all',
        'whitelist',
        'add_whitelist',
        'blacklist',
        'add_blacklist'
    ],
}, class Applications extends Adw.PreferencesPage {
    constructor(preferences, preferences_window, pipelines_manager, pipelines_page) {
        super({});
        this._preferences_window = preferences_window;

        this.preferences = preferences;
        this.pipelines_manager = pipelines_manager;
        this.pipelines_page = pipelines_page;

        this._blur_mode_row.initialize(this.preferences.applications);
        this._pipeline_choose_row.initialize(
            this.preferences.applications, 'PIPELINE',
            this.pipelines_manager, this.pipelines_page
        );
        this._pipeline_choose_auto_light_row.initialize(
            this.preferences.applications, 'PIPELINE_LIGHT',
            this.pipelines_manager, this.pipelines_page
        );
        this._pipeline_choose_auto_dark_row.initialize(
            this.preferences.applications, 'PIPELINE_DARK',
            this.pipelines_manager, this.pipelines_page
        );

        bind_settings(this.preferences.applications, [
            ['blur', this._blur, 'active'],
            ['pipeline-auto-mode', this._pipeline_auto_mode_switch, 'active'],
            ['opacity', this._opacity, 'value'],
            ['dynamic-opacity', this._dynamic_opacity, 'active'],
            ['opaque-when-above', this._opaque_when_above, 'active'],
            ['corner-radius', this._corner_radius, 'value'],
            ['rounded-corners', this._rounded_corners, 'selected'],
            ['corner-when-maximized', this._corner_when_maximized, 'active'],
            ['blur-on-overview', this._blur_on_overview, 'active'],
            ['unblur-when-fullscreen', this._unblur_when_fullscreen, 'active'],
            ['blur-menus', this._blur_menus, 'active'],
            ['menu-corner-radius', this._menu_corner_radius, 'value'],
            ['enable-all', this._enable_all, 'active'],
        ]);

        this._enable_all.bind_property(
            'active', this._whitelist, 'visible',
            GObject.BindingFlags.SYNC_CREATE | GObject.BindingFlags.INVERT_BOOLEAN
        );
        this._enable_all.bind_property(
            'active', this._blacklist, 'visible',
            GObject.BindingFlags.SYNC_CREATE
        );

        this._lists = {
            whitelist: { group: this._whitelist, key: 'WHITELIST', rows: [] },
            blacklist: { group: this._blacklist, key: 'BLACKLIST', rows: [] },
        };
        this._add_whitelist.connect('clicked', () => this.add_window(this._lists.whitelist));
        this._add_blacklist.connect('clicked', () => this.add_window(this._lists.blacklist));

        this._add_menu_opacity_row();
        this._add_gtk_transparency_group();

        this.add_windows_from_settings();

        this.preferences.connect('reset', () => {
            this.remove_all_windows();
            this.add_windows_from_settings();
        });
    }

    _add_menu_opacity_row() {
        const menuOpacityRow = new Adw.SpinRow({
            title: 'Menu opacity',
            subtitle: 'Opacity of non-GTK application menus (Chrome, Electron, Firefox, Qt) over blur (255 = opaque)',
            adjustment: new Gtk.Adjustment({
                lower: 50,
                upper: 255,
                step_increment: 5,
                page_increment: 15,
                value: this.preferences.applications.MENU_OPACITY,
            }),
        });

        bind_settings(this.preferences.applications, [
            ['menu-opacity', menuOpacityRow, 'value'],
        ]);

        this._blur_menus.bind_property(
            'active', menuOpacityRow, 'visible',
            GObject.BindingFlags.SYNC_CREATE
        );

        let group = this._blur_menus.get_parent();
        while (group && !(group instanceof Adw.PreferencesGroup))
            group = group.get_parent();
        group?.add(menuOpacityRow);
    }

    _add_gtk_transparency_group() {
        const group = new Adw.PreferencesGroup({
            title: 'GTK Transparent Background',
            description: 'Manages bms-transparent-bg.css in ~/.config/gtk-3.0 and gtk-4.0 (background opacity only, without touching window decorations). Newly opened GTK apps pick up changes.',
        });

        const toggle = new Adw.SwitchRow({
            title: 'Enable GTK transparent background CSS',
            subtitle: 'Keeps GTK3/GTK4 text and icons 100% crisp while letting blur show through',
        });

        const opacityRow = new Adw.SpinRow({
            title: 'GTK background opacity',
            subtitle: 'Alpha value applied to window and popover backgrounds (0.30 – 1.00)',
            digits: 2,
            adjustment: new Gtk.Adjustment({
                lower: 0.30,
                upper: 1.00,
                step_increment: 0.05,
                page_increment: 0.10,
                value: this.preferences.applications.GTK_TRANSPARENT_BG_OPACITY,
            }),
        });

        bind_settings(this.preferences.applications, [
            ['gtk-transparent-bg', toggle, 'active'],
            ['gtk-transparent-bg-opacity', opacityRow, 'value'],
        ]);

        toggle.bind_property(
            'active', opacityRow, 'visible',
            GObject.BindingFlags.SYNC_CREATE
        );

        group.add(toggle);
        group.add(opacityRow);
        this.add(group);

        const nativeGroup = new Adw.PreferencesGroup({
            title: 'Native-transparent apps',
            description: 'Apps that render their own transparency (e.g. Chrome with GTK theme, transparent terminals). Skips whole-window opacity fade so content stays 100% crisp while still blurring behind them.',
        });

        const addNativeButton = new Gtk.Button({
            css_classes: ['flat'],
            valign: Gtk.Align.CENTER,
            child: new Adw.ButtonContent({
                icon_name: 'list-add-symbolic',
                label: 'Add window',
            }),
        });
        nativeGroup.header_suffix = addNativeButton;

        this._lists.native_transparent = {
            group: nativeGroup,
            key: 'NATIVE_TRANSPARENT_APPS',
            rows: [],
        };
        addNativeButton.connect('clicked', () => this.add_window(this._lists.native_transparent));

        this.add(nativeGroup);
    }

    add_windows_from_settings() {
        for (const list of Object.values(this._lists)) {
            this.preferences.applications[list.key].forEach(
                app_name => this.add_window(list, app_name)
            );
        }
    }

    add_window(list, app_name = null) {
        const row = new ApplicationRow(this._preferences_window, app_name, {
            on_changed: () => this.save_list(list),
            on_removed: removed => this.remove_window(list, removed),
        });
        list.rows.push(row);
        list.group.add(row);
    }

    remove_window(list, row) {
        row.cleanup();
        list.group.remove(row);
        list.rows.splice(list.rows.indexOf(row), 1);
        this.save_list(list);
    }

    remove_all_windows() {
        for (const list of Object.values(this._lists)) {
            list.rows.forEach(row => {
                row.cleanup();
                list.group.remove(row);
            });
            list.rows = [];
        }
    }

    save_list(list) {
        this.preferences.applications[list.key] = list.rows
            .map(row => row.text)
            .filter(app_name => app_name !== '');
    }

    cleanup() {
        Object.values(this._lists).forEach(list => list.rows.forEach(row => row.cleanup()));
    }
});
