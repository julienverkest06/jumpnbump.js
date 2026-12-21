import { beforeAll, describe, expect, test } from 'bun:test';
import { PALETTE_256_SIZE } from '../../src/constants';
import { PalettedRenderer } from '../../src/sdl/paletted-renderer';

class MockImageData {
    data: Uint8ClampedArray;
    width: number;
    height: number;
    constructor(dataOrWidth: Uint8ClampedArray | number, widthOrHeight: number, height?: number) {
        if (typeof dataOrWidth === 'number') {
            this.width = dataOrWidth;
            this.height = widthOrHeight;
            this.data = new Uint8ClampedArray(this.width * this.height * 4);
        } else {
            this.data = dataOrWidth;
            this.width = widthOrHeight;
            this.height = height ?? dataOrWidth.length / (widthOrHeight * 4);
        }
    }
}

beforeAll(() => {
    if (typeof globalThis.ImageData === 'undefined') {
        Object.defineProperty(globalThis, 'ImageData', {
            value: MockImageData,
            configurable: true,
            writable: true,
        });
    }
});

describe('PalettedRenderer (src/sdl/paletted-renderer.ts)', () => {
    test('renders palette-indexed background, transparent sprite and foreground mask in order', () => {
        const renderer = new PalettedRenderer(4, 4);
        const palette = new Uint8ClampedArray(PALETTE_256_SIZE);
        // Color 1 = Red (background)
        palette[1 * 3] = 200;
        palette[1 * 3 + 1] = 10;
        palette[1 * 3 + 2] = 20;
        // Color 2 = Green (sprite)
        palette[2 * 3] = 30;
        palette[2 * 3 + 1] = 220;
        palette[2 * 3 + 2] = 40;
        // Color 3 = Blue (foreground grass in background)
        palette[3 * 3] = 10;
        palette[3 * 3 + 1] = 50;
        palette[3 * 3 + 2] = 240;

        renderer.setPalette(palette);

        // Background: all index 1 except pixel (1, 1) which is index 3 (grass)
        const bg = new Uint8ClampedArray(16).fill(1);
        bg[1 * 4 + 1] = 3;
        renderer.registerBackground(bg);

        // Mask: pixel (1, 1) is masked (> 0) so foreground grass covers sprites there
        const mask = new Uint8ClampedArray(16).fill(0);
        mask[1 * 4 + 1] = 1;
        renderer.registerMask(mask);

        // 2x2 sprite at (0, 0): (0,0)=0 transparent, (1,0)=2 green, (0,1)=2 green, (1,1)=2 green (covered by mask!)
        renderer.putObject(0, 0, {
            key: 'test_sprite',
            width: 2,
            height: 2,
            data: Uint8ClampedArray.from([0, 2, 2, 2]),
            alphaColor: 0,
        });

        const frame = renderer.render();
        const pixelAt = (x: number, y: number) => {
            const idx = (y * 4 + x) * 4;
            return [frame.data[idx], frame.data[idx + 1], frame.data[idx + 2], frame.data[idx + 3]];
        };

        // (0,0): sprite pixel 0 is transparent -> background color 1 (red)
        expect(pixelAt(0, 0)).toEqual([200, 10, 20, 255]);
        // (1,0): sprite color 2 (green)
        expect(pixelAt(1, 0)).toEqual([30, 220, 40, 255]);
        // (0,1): sprite color 2 (green)
        expect(pixelAt(0, 1)).toEqual([30, 220, 40, 255]);
        // (1,1): masked by foreground -> background color 3 (blue) over sprite
        expect(pixelAt(1, 1)).toEqual([10, 50, 240, 255]);
    });
});
