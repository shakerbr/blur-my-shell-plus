/// Window effects like the wobbly windows draw a window through a deformed mesh, after the window
/// and its blur were painted flat. The blur then moves with the mesh instead of showing what really
/// is behind each part of the window. A deformation tells the blur where the mesh draws each point,
/// so that it can take its backdrop from there.

export const WINDOW_DEFORM_EFFECT = 'wobbly-compiz-effect';
const DEFORM_EFFECT_NAMES = [
    WINDOW_DEFORM_EFFECT,
    'minimize-magic-lamp-effect',
    'unminimize-magic-lamp-effect',
];

/// A margin is kept in steps, so that the capture isn't reallocated at every frame.
const MARGIN_STEP = 32;
const MARGIN_MAX = 1280;

/// The deformation of the window the actor is the direct child of, if one is running.
///
/// Returns `{ map, margin, offset }` where `map(x, y)` gives where the window actor draws the
/// point at (x, y) of its coordinates, `margin` is how far outside of itself the blur may need to
/// look, and `offset` is the position of the actor in the window actor.
export function find_deformation(actor) {
    const window_actor = actor.get_parent();
    if (!window_actor?.get_effect)
        return null;
    let effect = null;
    for (const name of DEFORM_EFFECT_NAMES) {
        effect = window_actor.get_effect(name);
        if (effect)
            break;
    }
    const deformation = effect?.getDeformation?.();
    if (!deformation)
        return null;

    // it only grows during a deformation, so that the capture isn't resized at every frame
    const needed = Math.min(
        MARGIN_MAX,
        Math.max(MARGIN_STEP, Math.ceil(deformation.span() / MARGIN_STEP) * MARGIN_STEP)
    );
    const margin = Math.max(needed, effect._bms_margin ?? 0);
    effect._bms_margin = margin;
    return {
        map: deformation.map,
        controlPoints: deformation.controlPoints ?? null,
        margin,
        offset: [actor.x, actor.y],
    };
}

/// A deformation only rebuilds the mesh at each frame, the window actor keeps drawing the flat
/// texture it already rendered. The blur in that texture is made for one state of the deformation,
/// so it has to be rendered again at every frame of it, or it stays behind the window.
export function refresh_blur(window_actor) {
    const pipeline = window_actor?.meta_window?.bg_manager?._bms_pipeline;
    if (pipeline?.actor?.mapped)
        pipeline.repaint_effect();
}
