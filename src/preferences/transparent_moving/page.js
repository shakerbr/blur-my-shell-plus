/// Preferences for Transparent Window Moving (Noobsai), as a BMS Shell subpage.
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

export const TransparentMovingPage = GObject.registerClass({
    GTypeName: 'BmsTransparentMovingPage',
}, class TransparentMovingPage extends Adw.PreferencesPage {
    constructor(gsettings) {
        super({});

        const group = new Adw.PreferencesGroup({ title: 'Transparent Window Moving' });

        const opacityRow = new Adw.SpinRow({
            title: 'Window opacity (0–255)',
            subtitle: 'Opacity applied to the window surface while dragging or resizing',
            digits: 0,
            adjustment: new Gtk.Adjustment({
                lower: 0,
                upper: 255,
                step_increment: 5,
                page_increment: 25,
            }),
        });
        gsettings.bind('window-opacity', opacityRow, 'value', Gio.SettingsBindFlags.DEFAULT);

        const transitionRow = new Adw.SpinRow({
            title: 'Animation time (s)',
            subtitle: 'Fade duration when starting and ending a move or resize',
            digits: 2,
            adjustment: new Gtk.Adjustment({
                lower: 0.0,
                upper: 1.0,
                step_increment: 0.05,
                page_increment: 0.1,
            }),
        });
        gsettings.bind('transition-time', transitionRow, 'value', Gio.SettingsBindFlags.DEFAULT);

        const movingRow = new Adw.SwitchRow({
            title: 'Transparent on moving',
            subtitle: 'Fade window surface while dragging',
        });
        gsettings.bind('transparent-on-moving', movingRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        const resizingRow = new Adw.SwitchRow({
            title: 'Transparent on resizing',
            subtitle: 'Fade window surface while resizing',
        });
        gsettings.bind('transparent-on-resizing', resizingRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        group.add(opacityRow);
        group.add(transitionRow);
        group.add(movingRow);
        group.add(resizingRow);
        this.add(group);

        const reset = new Adw.ButtonRow({ title: 'Reset to Defaults' });
        reset.add_css_class('destructive-action');
        reset.connect('activated', () => {
            ['window-opacity', 'transition-time', 'transparent-on-moving', 'transparent-on-resizing']
                .forEach(key => gsettings.reset(key));
        });
        const resetGroup = new Adw.PreferencesGroup();
        resetGroup.add(reset);
        this.add(resetGroup);
    }
});
