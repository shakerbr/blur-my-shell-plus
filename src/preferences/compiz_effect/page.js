/// Preferences of the wobbly windows, from Compiz windows effect (hermes83), as a page.
import Adw from 'gi://Adw';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

import { SettingsData } from '../../components/compiz_effect/settings_data.js';

const PRESETS = [
    { code: 'S', label: 'Subtle', friction: 1.5, springK: 1.0, speedupFactor: 6.0, mass: 80.0 },
    { code: 'R', label: 'Realistic', friction: 3.5, springK: 3.8, speedupFactor: 12.0, mass: 70.0 },
    { code: 'E', label: 'Exaggerated', friction: 5.0, springK: 4.2, speedupFactor: 15.0, mass: 50.0 },
    { code: 'X', label: 'Extreme', friction: 7.0, springK: 5.5, speedupFactor: 19.0, mass: 25.0 },
    { code: 'P', label: 'Personalized' },
];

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

function toggle(setting) {
    const row = new Adw.SwitchRow();
    row.active = setting.get();
    row.connect('notify::active', () => {
        if (row.active !== setting.get())
            setting.set(row.active);
    });
    return row;
}

function row(title, widget) {
    const action_row = new Adw.ActionRow({ title });
    action_row.add_suffix(widget);
    action_row.set_activatable_widget(widget);
    return action_row;
}

export const CompizPage = GObject.registerClass({
    GTypeName: 'BmsCompizPage',
}, class CompizPage extends Adw.PreferencesPage {
    constructor(gsettings) {
        super({});

        const data = new SettingsData(gsettings);

        const preset = new Gtk.DropDown({
            model: Gtk.StringList.new(PRESETS.map(p => p.label)),
            valign: Gtk.Align.CENTER,
        });
        preset.selected = Math.max(0, PRESETS.findIndex(p => p.code === data.PRESET.get()));

        const friction = slider(data.FRICTION, 1.0, 10.0, 1);
        const spring = slider(data.SPRING_K, 1.0, 10.0, 1);
        const speedup = slider(data.SPEEDUP_FACTOR, 2.0, 40.0, 1);
        const mass = slider(data.MASS, 20.0, 80.0, 0);

        const physics = [
            row('Friction', friction), row('Spring', spring),
            row('Speedup Factor', speedup), row('Mass', mass),
        ];

        const behavior = new Adw.PreferencesGroup({ title: 'Wobbly Windows' });
        behavior.add(row('Preset', preset));
        physics.forEach(r => behavior.add(r));
        this.add(behavior);

        const x_tiles = slider(data.X_TILES, 3.0, 20.0, 0);
        const y_tiles = slider(data.Y_TILES, 3.0, 20.0, 0);
        const maximize = toggle(data.MAXIMIZE_EFFECT);
        maximize.title = 'Maximize effect';
        const resize = toggle(data.RESIZE_EFFECT);
        resize.title = 'Resize effect';

        const mesh = new Adw.PreferencesGroup({ title: 'Mesh and Effects' });
        mesh.add(row('X Tiles', x_tiles));
        mesh.add(row('Y Tiles', y_tiles));
        mesh.add(maximize);
        mesh.add(resize);
        this.add(mesh);

        const update_visibility = () =>
            physics.forEach(r => r.visible = data.PRESET.get() === 'P');
        update_visibility();

        preset.connect('notify::selected', () => {
            const chosen = PRESETS[preset.selected];
            if (chosen.code === data.PRESET.get())
                return;

            data.PRESET.set(chosen.code);
            if (chosen.code !== 'P') {
                data.FRICTION.set(chosen.friction);
                data.SPRING_K.set(chosen.springK);
                data.SPEEDUP_FACTOR.set(chosen.speedupFactor);
                data.MASS.set(chosen.mass);
                friction.set_value(chosen.friction);
                spring.set_value(chosen.springK);
                speedup.set_value(chosen.speedupFactor);
                mass.set_value(chosen.mass);
            }
            update_visibility();
        });

        const reset = new Adw.ButtonRow({ title: 'Reset to Defaults' });
        reset.add_css_class('destructive-action');
        reset.connect('activated', () => {
            ['preset', 'friction', 'spring-k', 'speedup-factor-divider', 'mass',
                'x-tiles', 'y-tiles', 'maximize-effect', 'resize-effect']
                .forEach(key => gsettings.reset(key));

            preset.selected = Math.max(0, PRESETS.findIndex(p => p.code === data.PRESET.get()));
            friction.set_value(data.FRICTION.get());
            spring.set_value(data.SPRING_K.get());
            speedup.set_value(data.SPEEDUP_FACTOR.get());
            mass.set_value(data.MASS.get());
            x_tiles.set_value(data.X_TILES.get());
            y_tiles.set_value(data.Y_TILES.get());
            maximize.active = data.MAXIMIZE_EFFECT.get();
            resize.active = data.RESIZE_EFFECT.get();
            update_visibility();
        });
        const reset_group = new Adw.PreferencesGroup();
        reset_group.add(reset);
        this.add(reset_group);
    }
});
