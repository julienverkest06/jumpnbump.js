import type { Gob } from '../assets';
import type { HdGraphicPack } from './hd-pack';

export type VisualProfile = 'modern-hd' | 'retro-pixel' | 'crt';

export type SceneMode = 'menu' | 'game' | 'scores';

export type VisualOptions = {
    profile: VisualProfile;
    hdPack: boolean;
    waterShader: boolean;
    shadowsAndBloom: boolean;
    screenShake: boolean;
    highRefreshInterpolation: boolean;
};

export const DEFAULT_VISUAL_OPTIONS: VisualOptions = {
    profile: 'modern-hd',
    hdPack: true,
    waterShader: true,
    shadowsAndBloom: true,
    screenShake: true,
    highRefreshInterpolation: true,
};

export type SpritePayload = {
    key: string;
    gobName?: string;
    imageIndex?: number;
    data: Uint8ClampedArray;
    width: number;
    height: number;
    alphaColor?: number;
    useMask?: boolean;
    opaqueZero?: boolean;
};

/**
 * Converts a 6-bit VGA color channel (0..63) to full 8-bit (0..255).
 * Maps 63 -> 255 instead of 252.
 */
export function vga6To8(value: number): number {
    const v = value & 0x3f;
    return (v << 2) | (v >> 4);
}

export interface GameRenderer {
    readonly palette: Uint8ClampedArray;
    getBackendName(): 'webgl2' | 'canvas2d';
    init(canvas: HTMLCanvasElement): void;
    setPalette(palette8Bit: Uint8ClampedArray): void;
    registerBackground(pixels: Uint8ClampedArray): void;
    registerMask(pixels: Uint8ClampedArray): void;
    registerGobAtlas(gobs: Gob[]): void;
    setHdPack(pack: HdGraphicPack | null): void;
    hasActiveHdPack(): boolean;
    setCollisionMap(banMap: number[][]): void;
    setSceneMode(mode: SceneMode): void;
    beginFrame(): void;
    drawSprite(x: number, y: number, sprite: SpritePayload): void;
    drawPixel(x: number, y: number, colorIndex: number): void;
    endFrame(): void;
    resize(cssWidth: number, cssHeight: number, dpr: number): void;
    setVisualOptions(options: Partial<VisualOptions>): void;
    getVisualOptions(): VisualOptions;
    triggerScreenShake(intensity: number): void;
    dispose(): void;
}
