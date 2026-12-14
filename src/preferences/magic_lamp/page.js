/// Preferences for Magic Lamp (from compiz-alike-magic-lamp-effect, hermes83), as a BMS Shell subpage.
import Adw from 'gi://Adw';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

import { SettingsData } from '../../components/magic_lamp/settings_data.js';

const EFFECTS = ['default', 'sine'];

function slider(setting, lower, upper, digits) {
    const scale = new Gtk.Scale({
        digits,
        adjustment: new Gtk.Adjustment({ lower, upper }),
        value_pos: Gtk.PositionType.RIGHT,
        hexpand: true,
        halign: Gtk.Align.END,
        draw_value: true,
    });
    scale.set_value(setting.get());
    scale.connect('value-changed', () => {
        if (scale.get_value() !== setting.get())
            setting.set(scale.get_value());
    });
    scale.set_size_request(260, 15);
    return scale;
}

function row(title, widget) {
    const action_row = new Adw.ActionRow({ title });
    action_row.add_suffix(widget);
    action_row.set_activatable_widget(widget);
    return action_row;
}

export const MagicLampPage = GObject.registerClass({
    GTypeName: 'BmsMagicLampPage',
}, class MagicLampPage extends Adw.PreferencesPage {
    constructor(gsettings) {
        super({});

        const data = new SettingsData(gsettings);

        const effect = new Gtk.DropDown({
            model: Gtk.StringList.new(EFFECTS),
            valign: Gtk.Align.CENTER,
        });
        effect.selected = Math.max(0, EFFECTS.indexOf(data.EFFECT.get()));
        effect.connect('notify::selected', () => {
            const chosen = EFFECTS[effect.selected];
            if (chosen && chosen !== data.EFFECT.get())
                data.EFFECT.set(chosen);
        });

        const duration = slider(data.DURATION, 100.0, 1000.0, 0);
        const x_tiles = slider(data.X_TILES, 3.0, 50.0, 0);
        const y_tiles = slider(data.Y_TILES, 3.0, 50.0, 0);

        const behavior = new Adw.PreferencesGroup({ title: 'Magic Lamp' });
        behavior.add(row('Effect', effect));
        behavior.add(row('Duration (ms)', duration));
        this.add(behavior);

        const mesh = new Adw.PreferencesGroup({ title: 'Mesh' });
        mesh.add(row('X Tiles', x_tiles));
        mesh.add(row('Y Tiles', y_tiles));
        this.add(mesh);

        const reset = new Adw.ButtonRow({ title: 'Reset to Defaults' });
        reset.add_css_class('destructive-action');
        reset.connect('activated', () => {
            ['effect', 'duration', 'x-tiles', 'y-tiles'].forEach(key => gsettings.reset(key));
            effect.selected = Math.max(0, EFFECTS.indexOf(data.EFFECT.get()));
            duration.set_value(data.DURATION.get());
            x_tiles.set_value(data.X_TILES.get());
            y_tiles.set_value(data.Y_TILES.get());
        });
        const reset_group = new Adw.PreferencesGroup();
        reset_group.add(reset);
        this.add(reset_group);
    }
});
