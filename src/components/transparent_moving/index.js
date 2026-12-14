/*
 * Transparent Window Moving (baked into Blur my Shell Plus)
 * Based on https://github.com/Noobsai/transparent-window-moving (v22)
 * License: GPL-3.0-or-later
 */
'use strict';

import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';

import { TRANSPARENT_MOVING_SCHEMA } from './schema.js';

const MOVING_OPS = new Set([
    Meta.GrabOp.MOVING,
    Meta.GrabOp.KEYBOARD_MOVING,
    Meta.GrabOp.MOVING_UNCONSTRAINED,
]);

const RESIZING_OPS = new Set([
    Meta.GrabOp.RESIZING_NW,
    Meta.GrabOp.RESIZING_N,
    Meta.GrabOp.RESIZING_NE,
    Meta.GrabOp.RESIZING_E,
    Meta.GrabOp.RESIZING_SW,
    Meta.GrabOp.RESIZING_S,
    Meta.GrabOp.RESIZING_SE,
    Meta.GrabOp.RESIZING_W,
    Meta.GrabOp.KEYBOARD_RESIZING_UNKNOWN,
    Meta.GrabOp.KEYBOARD_RESIZING_NW,
    Meta.GrabOp.KEYBOARD_RESIZING_N,
    Meta.GrabOp.KEYBOARD_RESIZING_NE,
    Meta.GrabOp.KEYBOARD_RESIZING_E,
    Meta.GrabOp.KEYBOARD_RESIZING_SW,
    Meta.GrabOp.KEYBOARD_RESIZING_S,
    Meta.GrabOp.KEYBOARD_RESIZING_SE,
    Meta.GrabOp.KEYBOARD_RESIZING_W,
]);

export class TransparentMovingComponent {
    constructor(extension) {
        this._extension = extension;
        this.enabled = false;
        this._settings = null;
        this._enabledId = 0;
        this._grabBeginId = 0;
        this._grabEndId = 0;
        this._moveChangedId = 0;
        this._resizeChangedId = 0;
        this._allowedOps = new Set();
        this._savedOpacity = new WeakMap();
    }

    enable() {
        if (!this._settings) {
            this._settings = this._extension.getSettings(TRANSPARENT_MOVING_SCHEMA);
            this._enabledId = this._settings.connect('changed::enabled', () => this._syncEnabled());
        }
        this._syncEnabled();
    }

    _syncEnabled() {
        const shouldEnable = this._settings.get_boolean('enabled');
        if (shouldEnable && !this.enabled)
            this._enableEffects();
        else if (!shouldEnable && this.enabled)
            this._disableEffects();
    }

    _initGrabOperations() {
        this._allowedOps = new Set();
        if (this._settings.get_boolean('transparent-on-moving'))
            MOVING_OPS.forEach(op => this._allowedOps.add(op));
        if (this._settings.get_boolean('transparent-on-resizing'))
            RESIZING_OPS.forEach(op => this._allowedOps.add(op));
    }

    _findMetaSurfaceActors(actor) {
        if (!actor)
            return [];
        if (actor.constructor?.name?.includes('MetaSurfaceActor'))
            return [actor];
        const surfaces = [];
        for (const child of actor.get_children())
            surfaces.push(...this._findMetaSurfaceActors(child));
        return surfaces;
    }

    _getWindowSurfaces(metaWindow) {
        const windowActor = metaWindow.get_compositor_private();
        if (!windowActor)
            return [];
        const surfaces = this._findMetaSurfaceActors(windowActor);
        return surfaces.length > 0 ? surfaces : [windowActor];
    }

    _setOpacity(surfaces, targetOpacity, onComplete = null) {
        const transitionTime = this._settings.get_double('transition-time');
        if (transitionTime < 0.001) {
            surfaces.forEach(s => { s.opacity = targetOpacity; });
            onComplete?.();
            return;
        }
        let remaining = surfaces.length;
        surfaces.forEach(s => {
            s.ease({
                duration: transitionTime * 1000,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                opacity: targetOpacity,
                onComplete: () => {
                    remaining--;
                    if (remaining <= 0)
                        onComplete?.();
                },
            });
        });
    }

    _onGrabBegin(_display, metaWindow, grabOp) {
        if (!metaWindow || !this._allowedOps.has(grabOp))
            return;
        const surfaces = this._getWindowSurfaces(metaWindow);
        if (surfaces.length === 0)
            return;
        if (!this._savedOpacity.has(metaWindow))
            this._savedOpacity.set(metaWindow, surfaces[0].opacity);
        this._setOpacity(surfaces, this._settings.get_int('window-opacity'));
    }

    _onGrabEnd(_display, metaWindow, grabOp) {
        if (!metaWindow || !this._allowedOps.has(grabOp) || !this._savedOpacity.has(metaWindow))
            return;
        const surfaces = this._getWindowSurfaces(metaWindow);
        const original = this._savedOpacity.get(metaWindow);
        this._setOpacity(surfaces, original, () => this._savedOpacity.delete(metaWindow));
    }

    _enableEffects() {
        if (this.enabled)
            return;
        this.enabled = true;
        this._savedOpacity = new WeakMap();
        this._initGrabOperations();
        this._grabBeginId = global.display.connect('grab-op-begin', this._onGrabBegin.bind(this));
        this._grabEndId = global.display.connect('grab-op-end', this._onGrabEnd.bind(this));
        this._moveChangedId = this._settings.connect('changed::transparent-on-moving', () => this._initGrabOperations());
        this._resizeChangedId = this._settings.connect('changed::transparent-on-resizing', () => this._initGrabOperations());
    }

    disable() {
        if (this._enabledId && this._settings)
            this._settings.disconnect(this._enabledId);
        this._enabledId = 0;
        this._disableEffects();
        this._settings = null;
    }

    _disableEffects() {
        if (!this.enabled)
            return;
        this.enabled = false;
        if (this._grabBeginId)
            global.display.disconnect(this._grabBeginId);
        if (this._grabEndId)
            global.display.disconnect(this._grabEndId);
        if (this._moveChangedId && this._settings)
            this._settings.disconnect(this._moveChangedId);
        if (this._resizeChangedId && this._settings)
            this._settings.disconnect(this._resizeChangedId);
        this._grabBeginId = 0;
        this._grabEndId = 0;
        this._moveChangedId = 0;
        this._resizeChangedId = 0;
        this._allowedOps = new Set();
        this._savedOpacity = new WeakMap();
    }
}
