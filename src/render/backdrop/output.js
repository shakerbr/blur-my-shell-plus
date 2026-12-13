import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import { addTextureRectangle, setPaintOpacity } from '../paint_nodes.js';
import { get_snippet } from '../shader/snippet_cache.js';

const DEFORM_SNIPPET_KEY = 'bms_wobbly_backdrop_deform';

function getDeformSnippet() {
    return get_snippet(DEFORM_SNIPPET_KEY, () => {
        const snippet = Cogl.Snippet.new(
            Cogl.SnippetHook.TEXTURE_LOOKUP,
            `
            uniform vec4 bms_def_x0;
            uniform vec4 bms_def_x1;
            uniform vec4 bms_def_x2;
            uniform vec4 bms_def_x3;
            uniform vec4 bms_def_y0;
            uniform vec4 bms_def_y1;
            uniform vec4 bms_def_y2;
            uniform vec4 bms_def_y3;
            uniform vec4 bms_def_actor;
            uniform vec4 bms_def_map;
            uniform vec4 bms_def_clamp;
            `,
            null
        );
        snippet.set_replace(`
            vec2 bms_win_uv = clamp(bms_def_actor.xy + cogl_tex_coord.st * bms_def_actor.zw, 0.0, 1.0);
            float bms_ux = 1.0 - bms_win_uv.x;
            float bms_tx = bms_win_uv.x;
            vec4 bms_wx = vec4(bms_ux * bms_ux * bms_ux, 3.0 * bms_tx * bms_ux * bms_ux, 3.0 * bms_tx * bms_tx * bms_ux, bms_tx * bms_tx * bms_tx);
            float bms_uy = 1.0 - bms_win_uv.y;
            float bms_ty = bms_win_uv.y;
            vec4 bms_wy = vec4(bms_uy * bms_uy * bms_uy, 3.0 * bms_ty * bms_uy * bms_uy, 3.0 * bms_ty * bms_ty * bms_uy, bms_ty * bms_ty * bms_ty);
            float bms_px = dot(bms_wy, vec4(dot(bms_wx, bms_def_x0), dot(bms_wx, bms_def_x1), dot(bms_wx, bms_def_x2), dot(bms_wx, bms_def_x3)));
            float bms_py = dot(bms_wy, vec4(dot(bms_wx, bms_def_y0), dot(bms_wx, bms_def_y1), dot(bms_wx, bms_def_y2), dot(bms_wx, bms_def_y3)));
            vec2 bms_sample_uv = clamp(vec2(bms_px, bms_py) * bms_def_map.xy + bms_def_map.zw, bms_def_clamp.xy, bms_def_clamp.zw);
            cogl_texel = texture2D(cogl_sampler, bms_sample_uv);
        `);
        return snippet;
    });
}

function getDeformPipeline(target) {
    if (!target.deformPipeline) {
        const pipeline = Cogl.Pipeline.new(target.context);
        pipeline.set_layer_texture(0, target.texture);
        pipeline.set_layer_filters(0, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
        pipeline.set_layer_wrap_mode(0, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);
        pipeline.add_layer_snippet(0, getDeformSnippet());
        target.deformPipeline = pipeline;
        target.deformLocs = {
            x0: pipeline.get_uniform_location('bms_def_x0'),
            x1: pipeline.get_uniform_location('bms_def_x1'),
            x2: pipeline.get_uniform_location('bms_def_x2'),
            x3: pipeline.get_uniform_location('bms_def_x3'),
            y0: pipeline.get_uniform_location('bms_def_y0'),
            y1: pipeline.get_uniform_location('bms_def_y1'),
            y2: pipeline.get_uniform_location('bms_def_y2'),
            y3: pipeline.get_uniform_location('bms_def_y3'),
            actor: pipeline.get_uniform_location('bms_def_actor'),
            map: pipeline.get_uniform_location('bms_def_map'),
            clamp: pipeline.get_uniform_location('bms_def_clamp'),
        };
    }
    return target.deformPipeline;
}

/// Draws the captured backdrop in place of its actor. This is an effect rather than a content or an
/// actor painting itself: those are handed a root node holding the framebuffer being painted, which
/// GJS keeps alive until the next garbage collection, along with every framebuffer a screencast
/// paints the stage into.
export const BackdropOutputEffect = GObject.registerClass({
    GTypeName: 'BmsBackdropOutputEffect',
}, class BackdropOutputEffect extends Clutter.Effect {
    _init(capture) {
        super._init();
        this.capture = capture;
    }

    vfunc_paint_node(node, _paintContext, _flags) {
        const actor = this.get_actor();
        const opacity = actor.get_paint_opacity() / 255;
        const current = this.capture.target;
        if (!current)
            return;

        // clones and paints outside a stage view, like screencasts, only show their own capture
        const targets = current.inClone || current === this.capture.targets.get(null)
            ? [current]
            : [...this.capture.targets.entries()].filter(([view]) => view).map(([, target]) => target);

        // Each view only captures its intersection with the actor. Compose those intersections
        // before filtering, so offscreen paints can reuse a complete backdrop without wrapping
        // the temporary screenshot or screencast framebuffer in JS.
        for (const target of targets) {
            const geometry = target.geometry;
            if (!geometry || geometry.copyWidth <= 0 || geometry.copyHeight <= 0)
                continue;

            const { destinationX: x, destinationY: y, copyWidth: width, copyHeight: height } = geometry;
            if (target.deformation && geometry.expand > 0) {
                const cp = target.deformation.controlPoints?.();
                if (cp) {
                    const pipeline = getDeformPipeline(target);
                    setPaintOpacity(pipeline, opacity);
                    this.upload_bezier_uniforms(pipeline, target.deformLocs, actor, target, cp);
                    const deformNode = new Clutter.PipelineNode(pipeline);
                    addTextureRectangle(deformNode, 0, 0, actor.width, actor.height, 0, 0, 1, 1);
                    node.add_child(deformNode);
                    continue;
                }
                setPaintOpacity(target.pipeline, opacity);
                const textureNode = new Clutter.PipelineNode(target.pipeline);
                this.add_deformed_backdrop(textureNode, actor, target);
                node.add_child(textureNode);
                continue;
            }
            setPaintOpacity(target.pipeline, opacity);
            const textureNode = new Clutter.PipelineNode(target.pipeline);
            addTextureRectangle(textureNode,
                actor.width * x / target.usedWidth,
                actor.height * y / target.usedHeight,
                actor.width * (x + width) / target.usedWidth,
                actor.height * (y + height) / target.usedHeight,
                x / target.width, y / target.height,
                (x + width) / target.width, (y + height) / target.height);
            node.add_child(textureNode);
        }
    }

    upload_bezier_uniforms(pipeline, locs, actor, target, cp) {
        const { geometry, deformation } = target;
        const { expand, destinationX, destinationY, copyWidth, copyHeight } = geometry;
        const [offset_x, offset_y] = deformation.offset;
        const { xs, ys, windowWidth, windowHeight } = cp;

        pipeline.set_uniform_float(locs.x0, 4, 1, xs.slice(0, 4));
        pipeline.set_uniform_float(locs.x1, 4, 1, xs.slice(4, 8));
        pipeline.set_uniform_float(locs.x2, 4, 1, xs.slice(8, 12));
        pipeline.set_uniform_float(locs.x3, 4, 1, xs.slice(12, 16));
        pipeline.set_uniform_float(locs.y0, 4, 1, ys.slice(0, 4));
        pipeline.set_uniform_float(locs.y1, 4, 1, ys.slice(4, 8));
        pipeline.set_uniform_float(locs.y2, 4, 1, ys.slice(8, 12));
        pipeline.set_uniform_float(locs.y3, 4, 1, ys.slice(12, 16));

        const kx = geometry.width / (actor.width + 2 * expand);
        const ky = geometry.height / (actor.height + 2 * expand);
        pipeline.set_uniform_float(locs.actor, 4, 1, [
            offset_x / windowWidth,
            offset_y / windowHeight,
            actor.width / windowWidth,
            actor.height / windowHeight,
        ]);
        pipeline.set_uniform_float(locs.map, 4, 1, [
            kx / target.width,
            ky / target.height,
            (expand - offset_x) * kx / target.width,
            (expand - offset_y) * ky / target.height,
        ]);
        pipeline.set_uniform_float(locs.clamp, 4, 1, [
            destinationX / target.width,
            destinationY / target.height,
            Math.max(destinationX, destinationX + copyWidth - 0.5) / target.width,
            Math.max(destinationY, destinationY + copyHeight - 0.5) / target.height,
        ]);
    }

    /// The actor is drawn flat, then bent by a window effect. We evaluate the deformation once on
    /// a (tiles_x+1) x (tiles_y+1) corner grid and average each shared edge so adjacent tiles share
    /// identical UVs (seamless even at low blur sigma) with minimal per-frame draw calls.
    add_deformed_backdrop(textureNode, actor, target) {
        const { geometry, deformation } = target;
        const { expand, destinationX, destinationY, copyWidth, copyHeight } = geometry;
        const [offset_x, offset_y] = deformation.offset;

        const width = actor.width;
        const height = actor.height;
        const kx = geometry.width / (width + 2 * expand);
        const ky = geometry.height / (height + 2 * expand);

        const tiles_x = Math.min(10, Math.max(4, Math.ceil(width / 96)));
        const tiles_y = Math.min(10, Math.max(4, Math.ceil(height / 96)));

        const min_x = destinationX;
        const max_x = destinationX + copyWidth;
        const min_y = destinationY;
        const max_y = destinationY + copyHeight;
        const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

        // Sample displacement once per grid vertex.
        const grid = new Array(tiles_y + 1);
        for (let j = 0; j <= tiles_y; j++) {
            const y = height * j / tiles_y;
            const row = new Array(tiles_x + 1);
            for (let i = 0; i <= tiles_x; i++) {
                const x = width * i / tiles_x;
                const [drawn_x, drawn_y] = deformation.map(offset_x + x, offset_y + y);
                row[i] = [
                    clamp((drawn_x - offset_x + expand) * kx, min_x, max_x) / target.width,
                    clamp((drawn_y - offset_y + expand) * ky, min_y, max_y) / target.height,
                ];
            }
            grid[j] = row;
        }

        for (let j = 0; j < tiles_y; j++) {
            const y1 = height * j / tiles_y;
            const y2 = height * (j + 1) / tiles_y;
            const row0 = grid[j];
            const row1 = grid[j + 1];
            for (let i = 0; i < tiles_x; i++) {
                const x1 = width * i / tiles_x;
                const x2 = width * (i + 1) / tiles_x;

                const u1 = (row0[i][0] + row1[i][0]) * 0.5;
                const u2 = (row0[i + 1][0] + row1[i + 1][0]) * 0.5;
                const v1 = (row0[i][1] + row0[i + 1][1]) * 0.5;
                const v2 = (row1[i][1] + row1[i + 1][1]) * 0.5;

                addTextureRectangle(textureNode, x1, y1, x2, y2, u1, v1, u2, v2);
            }
        }
    }
});
