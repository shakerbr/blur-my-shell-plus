import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';

import { Connections } from '../../conveniences/connections.js';
import { get_pipeline_id } from '../../conveniences/style.js';
import { get_view_framebuffer } from '../../render/backdrop/painted_view.js';
import { addRectangle, setPaintOpacity } from '../../render/paint_nodes.js';
import { getKawaseConfiguration } from '../../effects/blur/kawase_sampling.js';
import {
    DOWNSAMPLE_CODE,
    DOWNSAMPLE_DECLARATIONS,
    ORIGINAL_REGION,
    SOURCE_REGION,
    UPSAMPLE_CODE,
    UPSAMPLE_DECLARATIONS,
    addPassNode,
    createPassPipeline,
    createRenderTarget,
    levelSize,
    projectRenderTarget,
    resizeRenderTarget,
    setFloat,
    setVector2,
} from '../../effects/blur/kawase_passes.js';
import {
    TEXTURE_REGION_SOURCE,
    TextureRegion,
    getTextureCapacity,
    largestViewSize,
    textureFits,
    textureRegionDeclarations,
} from '../../render/shader/texture_region.js';

const SUBSURFACE_BLUR_NAME = 'bms-subsurface-blur';
const MASK_REGION = 'mask_region';
const MIN_BUBBLE_SIZE = 32;
const PIXEL_EPSILON = 1 / 1024;
const DEFAULT_RADIUS = 30;
const DEFAULT_BRIGHTNESS = 0.7;

const blitFramebuffer = Cogl.Framebuffer.prototype.blit
    ? (source, ...args) => source.blit(...args)
    : Cogl.blit_framebuffer;

const MASKED_OUTPUT_DECLARATIONS = `
uniform float level_blend;
uniform float brightness;
uniform float menu_opacity;
${textureRegionDeclarations(SOURCE_REGION)}
${textureRegionDeclarations(ORIGINAL_REGION)}
${textureRegionDeclarations(MASK_REGION)}
${TEXTURE_REGION_SOURCE}
`;

// Composites the bubble subsurface (rendered into cogl_sampler2) over the Dual Kawase blurred
// live backdrop (cogl_sampler0 / cogl_sampler1) in one pass:
// - Floating bubbles have transparent outer corners (rounded corners / drop shadow); opaque
//   rectangular content/video subsurfaces have opaque corners and pass through untouched.
// - smoothstep(0.35, 0.65, bubble.a) excludes Chrome's soft outer drop shadow (alpha <= ~0.25)
//   and Omnibox's transparent URL-bar cutout (TopBackgroundView, alpha = 0) while matching every
//   rounded corner cleanly.
const MASKED_OUTPUT_CODE = `
vec2 uv = cogl_tex_coord_in[0].xy;
vec4 bubble = bms_sample_region(cogl_sampler2, uv * ${MASK_REGION}.xy, ${MASK_REGION});

float c00 = bms_sample_region(cogl_sampler2, vec2(0.0, 0.0), ${MASK_REGION}).a;
float c10 = bms_sample_region(cogl_sampler2, vec2(1.0, 0.0) * ${MASK_REGION}.xy, ${MASK_REGION}).a;
float c01 = bms_sample_region(cogl_sampler2, vec2(0.0, 1.0) * ${MASK_REGION}.xy, ${MASK_REGION}).a;
float c11 = bms_sample_region(cogl_sampler2, vec2(1.0, 1.0) * ${MASK_REGION}.xy, ${MASK_REGION}).a;
float is_bubble = step(min(min(c00, c10), min(c01, c11)), 0.5);

float coverage = smoothstep(0.35, 0.65, bubble.a) * is_bubble;
vec4 sourceColor = bms_sample_region(cogl_sampler1, uv * ${ORIGINAL_REGION}.xy, ${ORIGINAL_REGION});
vec4 filteredColor = sourceColor;
if (level_blend > 0.0) {
    vec4 blurred = bms_sample_region(cogl_sampler0, uv * ${SOURCE_REGION}.xy, ${SOURCE_REGION});
    filteredColor = mix(sourceColor, blurred, level_blend);
}
filteredColor.rgb *= brightness;
vec4 backdrop = filteredColor * coverage;

float eff_opacity = mix(1.0, menu_opacity, coverage);
vec4 fg = bubble * eff_opacity;
vec4 out_color = fg + backdrop * (1.0 - fg.a);
cogl_color_out = out_color * cogl_color_in.a;
`;

function framebufferCorners(actor, framebuffer) {
    const m = framebuffer.get_modelview_matrix()
        .multiply(framebuffer.get_projection_matrix())
        .to_float();
    const viewportX = framebuffer.get_viewport_x();
    const viewportY = framebuffer.get_viewport_y();
    const viewportWidth = framebuffer.get_viewport_width();
    const viewportHeight = framebuffer.get_viewport_height();
    return [[0, 0], [actor.width, 0], [0, actor.height], [actor.width, actor.height]]
        .map(([x, y]) => {
            const w = x * m[3] + y * m[7] + m[15];
            return [
                viewportX + ((x * m[0] + y * m[4] + m[12]) / w + 1) * viewportWidth / 2,
                viewportY + (1 - (x * m[1] + y * m[5] + m[13]) / w) * viewportHeight / 2,
            ];
        });
}

function geometryFromCorners(corners, framebuffer) {
    if (!corners.flat().every(Number.isFinite))
        return null;

    const xs = corners.map(point => point[0]);
    const ys = corners.map(point => point[1]);
    const sourceX = Math.floor(Math.min(...xs) + PIXEL_EPSILON);
    const sourceY = Math.floor(Math.min(...ys) + PIXEL_EPSILON);
    const width = Math.max(1, Math.ceil(Math.max(...xs) - PIXEL_EPSILON) - sourceX);
    const height = Math.max(1, Math.ceil(Math.max(...ys) - PIXEL_EPSILON) - sourceY);

    const clippedSourceX = Math.max(0, sourceX);
    const clippedSourceY = Math.max(0, sourceY);
    const destinationX = clippedSourceX - sourceX;
    const destinationY = clippedSourceY - sourceY;
    const copyWidth = Math.max(0, Math.min(
        width - destinationX,
        framebuffer.get_width() - clippedSourceX
    ));
    const copyHeight = Math.max(0, Math.min(
        height - destinationY,
        framebuffer.get_height() - clippedSourceY
    ));

    return {
        sourceX, sourceY,
        clippedSourceX, clippedSourceY,
        destinationX, destinationY,
        copyWidth, copyHeight,
        width, height,
    };
}

function getBlurParams(settings) {
    const manager = global.blur_my_shell?._pipelines_manager;
    const pipelineId = get_pipeline_id(settings.applications);
    const effects = manager?.pipelines?.[pipelineId]?.effects ?? [];
    for (const effect of effects) {
        if (effect.type === 'dual_kawase_blur' || effect.type === 'native_static_gaussian_blur') {
            return {
                radius: effect.params?.unscaled_radius ?? effect.params?.radius ?? effect.params?.sigma ?? DEFAULT_RADIUS,
                brightness: effect.params?.brightness ?? DEFAULT_BRIGHTNESS,
            };
        }
    }
    return {
        radius: settings.applications.SIGMA ?? DEFAULT_RADIUS,
        brightness: DEFAULT_BRIGHTNESS,
    };
}

/// Blurs the live pixels directly behind a floating Wayland subsurface bubble (such as Chrome's
/// Omnibox dropdown, Site Info, Extensions, Profile, Downloads, or Tab Search) by blitting from
/// the active framebuffer right before the subsurface paints, running Dual Kawase blur, rendering
/// the subsurface once into an offscreen mask/source target via `Clutter.LayerNode` (no private
/// Mutter APIs needed), and compositing both in one masked fragment pass.
const SubsurfaceBlurEffect = GObject.registerClass({
    GTypeName: 'BmsSubsurfaceBlurEffect',
}, class SubsurfaceBlurEffect extends Clutter.Effect {
    _init(settings, windowActor, container) {
        super._init();
        this._settings = settings;
        this._windowActor = windowActor;
        this._container = container;
        this._captureTarget = null;
        this._maskTarget = null;
        this._downTargets = [];
        this._upTargets = [];
        this._downPipelines = [];
        this._upPipelines = [];
        this._outputPipeline = null;
        this._regions = new Map();
        this._width = 0;
        this._height = 0;
        this._logicalWidth = 0;
        this._logicalHeight = 0;
        this._capacityWidth = 0;
        this._capacityHeight = 0;
        this._shrinkableSince = 0;
        this._context = null;
        this._appliedSampling = null;
        this._blurValid = false;
    }

    _releaseTargets() {
        this._captureTarget = null;
        this._maskTarget = null;
        this._downTargets = [];
        this._upTargets = [];
        this._downPipelines = [];
        this._upPipelines = [];
        this._outputPipeline = null;
        this._regions.clear();
        this._width = 0;
        this._height = 0;
        this._logicalWidth = 0;
        this._logicalHeight = 0;
        this._capacityWidth = 0;
        this._capacityHeight = 0;
        this._shrinkableSince = 0;
        this._context = null;
        this._appliedSampling = null;
        this._blurValid = false;
    }

    _createPass(source, context, declarations, code, original = null, mask = null) {
        const pipeline = createPassPipeline(context, source.texture, declarations, code);
        this._regions.set(pipeline, {
            source: new TextureRegion(pipeline, SOURCE_REGION),
            original: original ? new TextureRegion(pipeline, ORIGINAL_REGION) : null,
            mask: mask ? new TextureRegion(pipeline, MASK_REGION) : null,
        });
        if (!mask)
            setVector2(pipeline, 'halfpixel', 0.5 / source.width, 0.5 / source.height);
        if (original) {
            pipeline.set_layer_texture(1, original.texture);
            pipeline.set_layer_filters(1, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
            pipeline.set_layer_wrap_mode(1, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);
            setFloat(pipeline, 'level_blend', 1);
        }
        if (mask) {
            pipeline.set_layer_texture(2, mask.texture);
            pipeline.set_layer_filters(2, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
            pipeline.set_layer_wrap_mode(2, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);
        }
        return pipeline;
    }

    _ensureTargets(context, width, height, logicalWidth, logicalHeight, passes) {
        const limit = largestViewSize();
        const fits = this._context === context
            && this._captureTarget !== null
            && this._maskTarget !== null
            && textureFits(this, width, height, this._capacityWidth, this._capacityHeight);
        if (!fits) {
            const capacityWidth = getTextureCapacity(width, this._capacityWidth, limit.width);
            const capacityHeight = getTextureCapacity(height, this._capacityHeight, limit.height);
            this._releaseTargets();
            this._capacityWidth = capacityWidth;
            this._capacityHeight = capacityHeight;
            this._context = context;
        }

        const prevCount = this._downTargets.length;
        try {
            if (!this._captureTarget) {
                this._captureTarget = createRenderTarget(context, this._capacityWidth, this._capacityHeight);
                this._downTargets[0] = this._captureTarget;
            }
            if (!this._maskTarget)
                this._maskTarget = createRenderTarget(context, this._capacityWidth, this._capacityHeight);
            for (let level = this._downTargets.length; level <= passes; level++) {
                this._downTargets.push(createRenderTarget(
                    context,
                    levelSize(this._capacityWidth, level),
                    levelSize(this._capacityHeight, level)
                ));
            }
            for (let level = Math.max(1, this._downPipelines.length); level <= passes; level++) {
                this._downPipelines[level] = this._createPass(
                    this._downTargets[level - 1],
                    context,
                    DOWNSAMPLE_DECLARATIONS,
                    DOWNSAMPLE_CODE
                );
            }
            for (let level = Math.max(1, this._upTargets.length); level < passes; level++) {
                this._upTargets[level] = createRenderTarget(
                    context,
                    levelSize(this._capacityWidth, level),
                    levelSize(this._capacityHeight, level)
                );
                this._upPipelines[level] = this._createPass(
                    this._downTargets[level + 1],
                    context,
                    UPSAMPLE_DECLARATIONS,
                    UPSAMPLE_CODE,
                    this._downTargets[level]
                );
            }
            if (!this._outputPipeline) {
                this._outputPipeline = this._createPass(
                    this._downTargets[1],
                    context,
                    MASKED_OUTPUT_DECLARATIONS,
                    MASKED_OUTPUT_CODE,
                    this._captureTarget,
                    this._maskTarget
                );
            }
        } catch (_e) {
            this._releaseTargets();
            return false;
        }

        const resized = prevCount !== this._downTargets.length
            || this._width !== width || this._height !== height;
        if (!resized && this._logicalWidth === logicalWidth && this._logicalHeight === logicalHeight)
            return true;

        const bounds = { x: 0, y: 0, width: logicalWidth, height: logicalHeight };
        if (resized) {
            resizeRenderTarget(this._captureTarget, 0, width, height);
            resizeRenderTarget(this._maskTarget, 0, width, height);
            for (let level = 1; level < this._downTargets.length; level++)
                resizeRenderTarget(this._downTargets[level], level, width, height);
            for (let level = 1; level < this._upTargets.length; level++)
                resizeRenderTarget(this._upTargets[level], level, width, height);
            this._updateRegions();
        }
        projectRenderTarget(this._maskTarget, bounds);
        for (let level = 1; level < this._downTargets.length; level++)
            projectRenderTarget(this._downTargets[level], bounds);
        for (let level = 1; level < this._upTargets.length; level++)
            projectRenderTarget(this._upTargets[level], bounds);

        this._width = width;
        this._height = height;
        this._logicalWidth = logicalWidth;
        this._logicalHeight = logicalHeight;
        return true;
    }

    _updateRegions() {
        for (let level = 1; level < this._downPipelines.length; level++) {
            const pipeline = this._downPipelines[level];
            if (pipeline)
                this._regions.get(pipeline).source.update(this._downTargets[level - 1]);
        }
        for (let level = 1; level < this._upPipelines.length; level++) {
            const pipeline = this._upPipelines[level];
            if (pipeline) {
                const regions = this._regions.get(pipeline);
                regions.source.update(this._downTargets[level + 1]);
                regions.original.update(this._downTargets[level]);
            }
        }
        if (this._outputPipeline) {
            const outRegions = this._regions.get(this._outputPipeline);
            outRegions.source.update(this._downTargets[1]);
            outRegions.original.update(this._captureTarget);
            outRegions.mask.update(this._maskTarget);
        }
    }

    _updateSampling(passes, blend) {
        if (this._appliedSampling?.passes === passes && this._appliedSampling?.blend === blend)
            return;

        for (let level = passes - 1; level >= 1; level--) {
            const pipeline = this._upPipelines[level];
            const source = level === passes - 1
                ? this._downTargets[level + 1] : this._upTargets[level + 1];
            pipeline.set_layer_texture(0, source.texture);
            setFloat(pipeline, 'level_blend', level === passes - 1 ? blend : 1);
        }
        const outSource = passes === 1 ? this._downTargets[1] : this._upTargets[1];
        this._outputPipeline.set_layer_texture(0, outSource.texture);
        setFloat(this._outputPipeline, 'level_blend', passes === 1 ? blend : 1);
        this._appliedSampling = { passes, blend };
    }

    _isEligibleBubble(actor) {
        if (!actor || !this._windowActor || this._windowActor.is_destroyed?.())
            return false;
        // Root toplevel surface is always child 0 of MetaSurfaceContainerActorWayland
        if (this._container && actor === this._container.get_first_child())
            return false;
        if (actor.width < MIN_BUBBLE_SIZE || actor.height < MIN_BUBBLE_SIZE)
            return false;
        const [rootW, rootH] = this._windowActor.get_size();
        if (actor.x <= 2 && actor.y <= 2 && actor.width >= rootW - 4 && actor.height >= rootH - 4)
            return false;
        return true;
    }

    vfunc_paint_node(node, paintContext, _flags) {
        const actor = this.get_actor();
        const menuOpacity = this._settings.applications.MENU_OPACITY;
        if (!actor || menuOpacity >= 255 || actor.is_in_clone_paint() || !this._isEligibleBubble(actor)) {
            node.add_child(new Clutter.ActorNode(actor, -1));
            return;
        }

        const fb = get_view_framebuffer(paintContext);
        const { radius, brightness } = getBlurParams(this._settings);

        if (fb) {
            const corners = framebufferCorners(actor, fb);
            const geom = geometryFromCorners(corners, fb);
            if (!geom || geom.copyWidth <= 0 || geom.copyHeight <= 0) {
                node.add_child(new Clutter.ActorNode(actor, -1));
                return;
            }

            const context = fb.get_context();
            const scale = geom.width / actor.width;
            const themeScale = St.ThemeContext.get_for_stage(actor.get_stage()).scale_factor;
            const { passes, blend } = getKawaseConfiguration(radius * themeScale * scale);

            if (!this._ensureTargets(context, geom.width, geom.height, actor.width, actor.height, passes)) {
                node.add_child(new Clutter.ActorNode(actor, -1));
                return;
            }

            if (geom.copyWidth < geom.width || geom.copyHeight < geom.height)
                this._captureTarget.framebuffer.clear4f(Cogl.BufferBit.COLOR, 0, 0, 0, 0);

            blitFramebuffer(
                fb,
                this._captureTarget.framebuffer,
                geom.clippedSourceX,
                geom.clippedSourceY,
                geom.destinationX,
                geom.destinationY,
                geom.copyWidth,
                geom.copyHeight
            );

            this._updateSampling(passes, blend);

            // Render the bubble subsurface once into `_maskTarget` at full opacity so the final
            // shader has both its alpha mask and crisp pixels without relying on private Mutter APIs.
            this._maskTarget.framebuffer.clear4f(Cogl.BufferBit.COLOR, 0, 0, 0, 0);
            const maskLayer = Clutter.LayerNode.new_to_framebuffer(
                this._maskTarget.framebuffer,
                this._maskTarget.layerPipeline
            );
            maskLayer.set_name('BmsSubsurfaceBlur mask');
            maskLayer.add_child(new Clutter.ActorNode(actor, 255));
            node.add_child(maskLayer);

            const bounds = { x: 0, y: 0, width: actor.width, height: actor.height };
            for (let level = 1; level <= passes; level++) {
                if (passes === 1 && blend === 0)
                    break;
                addPassNode(
                    node,
                    this._downTargets[level],
                    this._downPipelines[level],
                    bounds,
                    `BmsSubsurfaceBlur down ${level}`
                );
            }
            for (let level = passes - 1; level >= 1; level--) {
                addPassNode(
                    node,
                    this._upTargets[level],
                    this._upPipelines[level],
                    bounds,
                    `BmsSubsurfaceBlur up ${level}`
                );
            }
            this._blurValid = true;
        } else if (!this._blurValid || !this._outputPipeline) {
            node.add_child(new Clutter.ActorNode(actor, -1));
            return;
        }

        setFloat(this._outputPipeline, 'brightness', brightness);
        setFloat(this._outputPipeline, 'menu_opacity', menuOpacity / 255);
        setPaintOpacity(this._outputPipeline, actor.opacity / 255);

        const outputNode = new Clutter.PipelineNode(this._outputPipeline);
        outputNode.set_name('BmsSubsurfaceBlur output');
        addRectangle(outputNode, 0, 0, actor.width, actor.height);
        node.add_child(outputNode);
    }

    vfunc_set_actor(actor) {
        if (!actor)
            this._releaseTargets();
        super.vfunc_set_actor(actor);
    }
});

/// Tracks floating Wayland subsurface bubbles (e.g. Chromium/Electron Omnibox dropdown, Site Info,
/// Extensions, Profile, Downloads, Tab Search) inside blurred Wayland windows and attaches
/// `SubsurfaceBlurEffect` directly to each non-root subsurface actor without mutating Mutter's
/// surface container hierarchy.
export class SubsurfacePopups {
    constructor(settings, rules, window_opacity) {
        this.settings = settings;
        this.rules = rules;
        this.window_opacity = window_opacity;
        this.connections = new Connections();
        this.trackedWindows = new Set();
        this.watchedContainers = new Set();
        this.blurredSubsurfaces = new Set();
    }

    track_window(meta_window) {
        if (!meta_window || this.trackedWindows.has(meta_window))
            return;
        if (meta_window.get_client_type() !== Meta.WindowClientType.WAYLAND)
            return;
        if (!this.rules.matches(meta_window))
            return;

        const window_actor = meta_window.get_compositor_private();
        if (!window_actor || !this.window_opacity?._is_chromium(window_actor))
            return;

        this.trackedWindows.add(meta_window);
        if (this.settings.DEBUG)
            console.log(`[Blur my Shell > subsurfaces] tracking ${meta_window.get_wm_class()}`);

        this.connections.connect(meta_window, 'unmanaging', () => this.untrack_window(meta_window));
        this.connections.connect(window_actor, 'child-added', (_, child) => {
            this._inspect_window_child(window_actor, child);
        });
        this.connections.connect(window_actor, 'child-removed', (_, child) => {
            this._unwatch_container(child);
            this._detach_subsurface(child);
        });

        window_actor.get_children().forEach(child => this._inspect_window_child(window_actor, child));
    }

    _inspect_window_child(window_actor, child) {
        const typeName = child?.constructor?.$gtype?.name ?? '';
        if (!typeName.startsWith('MetaSurface'))
            return;
        this._watch_container(window_actor, child);
    }

    _watch_container(window_actor, container) {
        if (!container || this.watchedContainers.has(container))
            return;
        this.watchedContainers.add(container);

        this.connections.connect(container, 'child-added', (_, sub) => {
            this._watch_container(window_actor, sub);
            this._maybe_attach_subsurface(window_actor, container, sub);
        });
        this.connections.connect(container, 'child-removed', (_, sub) => {
            this._unwatch_container(sub);
            this._detach_subsurface(sub);
        });
        this.connections.connect(container, 'destroy', () => {
            this._unwatch_container(container);
        });

        container.get_children().forEach(sub => {
            this._watch_container(window_actor, sub);
            this._maybe_attach_subsurface(window_actor, container, sub);
        });
    }

    _unwatch_container(container) {
        if (!container || !this.watchedContainers.has(container))
            return;
        this.watchedContainers.delete(container);
        this.connections.disconnect_all_for(container);
        container.get_children?.().forEach(sub => {
            this._unwatch_container(sub);
            this._detach_subsurface(sub);
        });
    }

    _maybe_attach_subsurface(window_actor, container, child) {
        const typeName = child?.constructor?.$gtype?.name ?? '';
        if (!typeName.startsWith('MetaSurfaceActor'))
            return;
        if (child === container.get_first_child())
            return;
        if (this.blurredSubsurfaces.has(child))
            return;

        if (this.settings.DEBUG)
            console.log(`[Blur my Shell > subsurfaces] attaching to ${typeName} (${child.width}x${child.height})`);

        child.add_effect_with_name(
            SUBSURFACE_BLUR_NAME,
            new SubsurfaceBlurEffect(this.settings, window_actor, container)
        );
        this.blurredSubsurfaces.add(child);
        this.connections.connect(child, 'destroy', () => {
            this.blurredSubsurfaces.delete(child);
            this.connections.disconnect_all_for(child);
        });
    }

    _detach_subsurface(child) {
        if (!child || !this.blurredSubsurfaces.has(child))
            return;
        this.blurredSubsurfaces.delete(child);
        this.connections.disconnect_all_for(child);
        if (!child.is_destroyed?.()) {
            const effect = child.get_effect(SUBSURFACE_BLUR_NAME);
            if (effect)
                child.remove_effect(effect);
            child.queue_redraw();
        }
    }

    untrack_window(meta_window) {
        if (!this.trackedWindows.has(meta_window))
            return;
        this.trackedWindows.delete(meta_window);
        this.connections.disconnect_all_for(meta_window);

        const window_actor = meta_window.get_compositor_private();
        if (window_actor) {
            this.connections.disconnect_all_for(window_actor);
            window_actor.get_children().forEach(child => {
                this._unwatch_container(child);
                this._detach_subsurface(child);
            });
        }
    }

    redraw_all() {
        this.blurredSubsurfaces.forEach(sub => {
            if (!sub.is_destroyed?.())
                sub.queue_redraw();
        });
    }

    disable() {
        [...this.blurredSubsurfaces].forEach(sub => this._detach_subsurface(sub));
        [...this.watchedContainers].forEach(container => this._unwatch_container(container));
        [...this.trackedWindows].forEach(win => this.untrack_window(win));
        this.connections.disconnect_all();
    }
}
