// Native BMS v81 GPU triangle-strip deform backdrop tracker, extended for Blur my Shell Plus
// to support baked-in Wobbly Windows, Resize, and Magic Lamp effects (as well as external Compiz).

const DEFORM_EFFECTS = [
    'wobbly-compiz-effect',
    'minimize-magic-lamp-effect',
    'unminimize-magic-lamp-effect',
];

function find_deform_effect(actor) {
    if (!actor)
        return null;
    for (const name of DEFORM_EFFECTS) {
        const effect = actor.get_effect(name);
        if (effect?.enabled)
            return effect;
    }
    return null;
}

export function watch_compiz_windows(connections, meta_windows) {
    const deforming_windows = new Map();
    let update_id = 0;

    const stop_updates = () => {
        if (update_id) {
            global.stage.disconnect(update_id);
            update_id = 0;
        }
    };

    const refresh_backdrops = () => {
        for (const [window, previous_capture] of deforming_windows) {
            const actor = window.get_compositor_private();
            const effect = find_deform_effect(actor);
            if (!effect) {
                previous_capture?.setDeformEffect(null);
                deforming_windows.delete(window);
                continue;
            }

            const capture = window.bg_manager?._bms_pipeline?.captureEffect;
            if (capture !== previous_capture) {
                previous_capture?.setDeformEffect(null);
                deforming_windows.set(window, capture);
            }
            capture?.setDeformEffect(effect);

            // Clutter.DeformEffect can animate its cached window texture without repainting children;
            // dirty the window before it paints so the blur captures the current backdrop via GPU mesh.
            if (window.blur_actor?.mapped)
                actor.queue_redraw();
        }
        if (deforming_windows.size === 0)
            stop_updates();
    };

    const track = window => {
        if (!window)
            return;
        const actor = window.get_compositor_private();
        if (!find_deform_effect(actor))
            return;

        if (!deforming_windows.has(window))
            deforming_windows.set(window, null);
        if (!update_id)
            update_id = global.stage.connect('before-update', refresh_backdrops);
    };

    const animation_signals = [
        [global.display, global.display.connect_after('grab-op-begin',
            (_, window) => track(window))],
        ...['size-change', 'size-changed', 'minimize', 'unminimize'].map(signal => [
            global.window_manager,
            global.window_manager.connect_after(signal, (_, actor) => track(actor?.meta_window)),
        ]),
    ];
    meta_windows.forEach(track);

    return () => {
        stop_updates();
        for (const capture of deforming_windows.values())
            capture?.setDeformEffect(null);
        deforming_windows.clear();
        for (const [object, id] of animation_signals)
            object.disconnect(id);
    };
}
