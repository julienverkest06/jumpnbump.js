import type { Gob } from '../assets';
import type { HdGraphicPack } from './hd-pack';
import {
    DEFAULT_VISUAL_OPTIONS,
    type GameRenderer,
    type SceneMode,
    type SpritePayload,
    type VisualOptions,
} from './renderer-interface';

export type Sprite = SpritePayload;

type DrawObject = {
    x: number;
    y: number;
    sprite: SpritePayload;
};

/**
 * Optimized Canvas 2D renderer (used as automatic fallback when WebGL2 is unavailable
 * and in headless/unit tests).
 *
 * Improvements over the legacy implementation:
 * - Zero PalettedCache memory leaks during palette fades (direct LUT Uint32Array lookup).
 * - Exact `width * height` indexed background/mask buffers (instead of `width * height * 3`).
 * - Respects `useMask` (4 layers: background -> masked sprites -> foreground mask -> overlay text).
 * - Reuses a single ImageData + Uint32Array backing buffer with zero per-frame allocations.
 */
export class PalettedRenderer implements GameRenderer {
    readonly width: number;
    readonly height: number;
    palette: Uint8ClampedArray;
    private paletteRGBA32: Uint32Array;
    private backgroundData: Uint8ClampedArray;
    private maskData: Uint8ClampedArray;
    private maskedObjects: DrawObject[] = [];
    private overlayObjects: DrawObject[] = [];
    private frameBuffer: Uint8ClampedArray<ArrayBuffer>;
    private frameBuffer32: Uint32Array;
    private cachedImageData: ImageData | null = null;
    private ctx2d: CanvasRenderingContext2D | null = null;
    private visualOptions: VisualOptions = { ...DEFAULT_VISUAL_OPTIONS };
    private shakeIntensity = 0;

    constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
        this.palette = new Uint8ClampedArray(256 * 3);
        this.paletteRGBA32 = new Uint32Array(256);
        this.backgroundData = new Uint8ClampedArray(width * height);
        this.maskData = new Uint8ClampedArray(width * height);
        this.frameBuffer = new Uint8ClampedArray(width * height * 4);
        this.frameBuffer32 = new Uint32Array(this.frameBuffer.buffer);
        this.rebuildPaletteLUT();
    }

    getBackendName(): 'canvas2d' {
        return 'canvas2d';
    }

    init(canvas: HTMLCanvasElement): void {
        canvas.width = this.width;
        canvas.height = this.height;
        const context = canvas.getContext('2d');
        if (!context) {
            throw new Error('Failed to acquire 2D rendering context');
        }
        this.ctx2d = context;
        this.cachedImageData = null;
    }

    private rebuildPaletteLUT(): void {
        for (let i = 0; i < 256; i++) {
            const r = this.palette[i * 3] ?? 0;
            const g = this.palette[i * 3 + 1] ?? 0;
            const b = this.palette[i * 3 + 2] ?? 0;
            // Little-endian ABGR layout matching Uint8ClampedArray [R, G, B, 255]
            this.paletteRGBA32[i] = (0xff << 24) | (b << 16) | (g << 8) | r;
        }
    }

    setPalette(palette: Uint8ClampedArray): void {
        const len = Math.min(palette.length, 256 * 3);
        this.palette.set(palette.subarray(0, len));
        this.rebuildPaletteLUT();
    }

    registerBackground(background: Uint8ClampedArray): void {
        const len = Math.min(background.length, this.width * this.height);
        this.backgroundData.fill(0);
        this.backgroundData.set(background.subarray(0, len));
    }

    registerMask(mask: Uint8ClampedArray): void {
        const len = Math.min(mask.length, this.width * this.height);
        this.maskData.fill(0);
        this.maskData.set(mask.subarray(0, len));
    }

    registerGobAtlas(_gobs: Gob[]): void {
        // Canvas 2D reads directly from sprite payloads
    }

    setHdPack(_pack: HdGraphicPack | null): void {
        // HD 32-bit Liquid Glass packs are rendered by WebGLRenderer
    }

    hasActiveHdPack(): boolean {
        return false;
    }

    setCollisionMap(_banMap: number[][]): void {
        // Water shader is WebGL2-only
    }

    setSceneMode(_mode: SceneMode): void {
        // Scene-scoped GPU shaders are WebGL2-only
    }

    beginFrame(): void {
        this.maskedObjects.length = 0;
        this.overlayObjects.length = 0;
    }

    putObject(x: number, y: number, sprite: SpritePayload): void {
        this.drawSprite(x, y, sprite);
    }

    drawSprite(x: number, y: number, sprite: SpritePayload): void {
        const cmd: DrawObject = { x: Math.trunc(x), y: Math.trunc(y), sprite };
        if (sprite.useMask === false) {
            this.overlayObjects.push(cmd);
        } else {
            this.maskedObjects.push(cmd);
        }
    }

    drawPixel(x: number, y: number, colorIndex: number): void {
        this.maskedObjects.push({
            x: Math.trunc(x),
            y: Math.trunc(y),
            sprite: {
                key: `pixel_${colorIndex}`,
                data: Uint8ClampedArray.from([colorIndex]),
                width: 1,
                height: 1,
                opaqueZero: true,
                useMask: true,
            },
        });
    }

    private blitSprite({ x, y, sprite }: DrawObject): void {
        const { data, width: sw, height: sh, alphaColor, opaqueZero } = sprite;
        const skipColor = opaqueZero ? -1 : (alphaColor ?? -1);
        const startY = Math.max(0, -y);
        const endY = Math.min(sh, this.height - y);
        const startX = Math.max(0, -x);
        const endX = Math.min(sw, this.width - x);

        for (let sy = startY; sy < endY; sy++) {
            const dstRow = (y + sy) * this.width + x;
            const srcRow = sy * sw;
            for (let sx = startX; sx < endX; sx++) {
                const idx = data[srcRow + sx];
                if (idx === skipColor) continue;
                this.frameBuffer32[dstRow + sx] = this.paletteRGBA32[idx];
            }
        }
    }

    render(): ImageData {
        const total = this.width * this.height;
        const lut = this.paletteRGBA32;
        const bg = this.backgroundData;
        const mask = this.maskData;
        const dst = this.frameBuffer32;

        // 1. Background pass
        for (let i = 0; i < total; i++) {
            dst[i] = lut[bg[i]];
        }

        // 2. Masked sprites pass (leftovers, rabbits, objects, scores, flies)
        for (let i = 0; i < this.maskedObjects.length; i++) {
            this.blitSprite(this.maskedObjects[i]);
        }

        // 3. Foreground occlusion mask pass (mask.pcx / menumask.pcx)
        for (let i = 0; i < total; i++) {
            if (mask[i] > 0) {
                dst[i] = lut[bg[i]];
            }
        }

        // 4. Unmasked overlay pass (put_text / HUD)
        for (let i = 0; i < this.overlayObjects.length; i++) {
            this.blitSprite(this.overlayObjects[i]);
        }

        this.maskedObjects.length = 0;
        this.overlayObjects.length = 0;

        if (!this.cachedImageData) {
            this.cachedImageData = new ImageData(this.frameBuffer, this.width, this.height);
        }
        return this.cachedImageData;
    }

    endFrame(): void {
        if (!this.ctx2d) return;
        const img = this.render();
        if (this.shakeIntensity > 0.05 && this.visualOptions.screenShake) {
            const dx = Math.round((Math.random() - 0.5) * 2 * this.shakeIntensity);
            const dy = Math.round((Math.random() - 0.5) * 2 * this.shakeIntensity);
            this.ctx2d.putImageData(img, dx, dy);
            this.shakeIntensity *= 0.82;
        } else {
            this.shakeIntensity = 0;
            this.ctx2d.putImageData(img, 0, 0);
        }
    }

    resize(_cssWidth: number, _cssHeight: number, _dpr: number): void {
        // Canvas 2D keeps native 400x256 backing store
    }

    setVisualOptions(options: Partial<VisualOptions>): void {
        this.visualOptions = { ...this.visualOptions, ...options };
    }

    getVisualOptions(): VisualOptions {
        return { ...this.visualOptions };
    }

    triggerScreenShake(intensity: number): void {
        if (this.visualOptions.screenShake) {
            this.shakeIntensity = Math.min(6, Math.max(this.shakeIntensity, intensity));
        }
    }

    dispose(): void {
        this.maskedObjects.length = 0;
        this.overlayObjects.length = 0;
        this.ctx2d = null;
        this.cachedImageData = null;
    }
}
