import type { Gob } from '../assets';

export type AtlasRect = {
    x: number;
    y: number;
    width: number;
    height: number;
    u0: number;
    v0: number;
    u1: number;
    v1: number;
};

export type PackedGobAtlas = {
    width: number;
    height: number;
    pixels: Uint8Array;
    rects: Map<string, AtlasRect>;
    pixelSlotU: number;
    pixelSlotV: number;
};

type PackInput = {
    key: string;
    width: number;
    height: number;
    data: Uint8ClampedArray;
};

function nextPowerOfTwo(value: number): number {
    let p = 512;
    while (p < value) {
        p *= 2;
    }
    return p;
}

/**
 * Packs all GOB sprite banks into a single R8 texture atlas with 1px padding + border extrusion.
 * Dynamically grows in powers of two (512 -> 1024 -> 2048...) to accommodate large community packs
 * such as soutpark.dat (153,559 px^2 with a 243x68 sprite).
 */
export function packGobAtlas(gobs: Gob[], maxTextureSize = 4096): PackedGobAtlas {
    const items: PackInput[] = [];

    for (const gob of gobs) {
        for (let i = 0; i < gob.num_images; i++) {
            const w = gob.width[i] ?? 0;
            const h = gob.height[i] ?? 0;
            const data = gob.data[i];
            if (w <= 0 || h <= 0 || !data) continue;
            items.push({
                key: `${gob.name}_${i}`,
                width: w,
                height: h,
                data,
            });
        }
    }

    // Sort descending by height for tighter shelf packing
    items.sort((a, b) => b.height - a.height || b.width - a.width);

    const maxItemDim = items.reduce((m, it) => Math.max(m, it.width + 2, it.height + 2), 16);
    let size = nextPowerOfTwo(Math.max(512, maxItemDim));

    while (size <= maxTextureSize) {
        const placed = tryShelfPack(items, size);
        if (placed) {
            return placed;
        }
        size *= 2;
    }

    throw new Error(`Unable to pack GOB atlas within maxTextureSize=${maxTextureSize}`);
}

function tryShelfPack(items: PackInput[], size: number): PackedGobAtlas | null {
    const pixels = new Uint8Array(size * size);
    const rects = new Map<string, AtlasRect>();

    // Reserve top-left 3x3 block for solid pixel-index samples (used for flies/1x1 pixels)
    // Actual pixel color is passed via instance attribute when drawing 1x1 pixels.
    let cursorX = 4;
    let cursorY = 1;
    let rowHeight = 4;

    for (const item of items) {
        const paddedW = item.width + 2;
        const paddedH = item.height + 2;

        if (cursorX + paddedW > size) {
            cursorX = 1;
            cursorY += rowHeight + 1;
            rowHeight = 0;
        }

        if (cursorY + paddedH > size) {
            return null;
        }

        const x = cursorX;
        const y = cursorY;

        // Copy sprite pixels into R8 atlas
        for (let sy = 0; sy < item.height; sy++) {
            const srcRow = sy * item.width;
            const dstRow = (y + sy) * size + x;
            for (let sx = 0; sx < item.width; sx++) {
                pixels[dstRow + sx] = item.data[srcRow + sx] ?? 0;
            }
            // Extrude left and right 1px border
            if (x > 0) pixels[dstRow - 1] = item.data[srcRow] ?? 0;
            if (x + item.width < size) pixels[dstRow + item.width] = item.data[srcRow + item.width - 1] ?? 0;
        }

        // Extrude top and bottom 1px border
        if (y > 0) {
            for (let sx = 0; sx < item.width; sx++) {
                pixels[(y - 1) * size + x + sx] = item.data[sx] ?? 0;
            }
        }
        if (y + item.height < size) {
            const lastRow = (item.height - 1) * item.width;
            for (let sx = 0; sx < item.width; sx++) {
                pixels[(y + item.height) * size + x + sx] = item.data[lastRow + sx] ?? 0;
            }
        }

        rects.set(item.key, {
            x,
            y,
            width: item.width,
            height: item.height,
            u0: x / size,
            v0: y / size,
            u1: (x + item.width) / size,
            v1: (y + item.height) / size,
        });

        cursorX += paddedW;
        if (paddedH > rowHeight) {
            rowHeight = paddedH;
        }
    }

    return {
        width: size,
        height: size,
        pixels,
        rects,
        pixelSlotU: 1.5 / size,
        pixelSlotV: 1.5 / size,
    };
}
