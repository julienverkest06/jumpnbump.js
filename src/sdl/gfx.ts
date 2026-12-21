import { assert } from '../c';
import { get_gob, type Gob } from '../assets';
import { PALETTE_256_SIZE, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import type { HdGraphicPack } from './hd-pack';
import { PalettedRenderer } from './paletted-renderer';
import { createGameRenderer } from './webgl-renderer';
import {
    DEFAULT_VISUAL_OPTIONS,
    type GameRenderer,
    type SceneMode,
    type VisualOptions,
    vga6To8,
} from './renderer-interface';

let drawing_enable = 0;

const font_text_chars = '!"\'(),-./0123456789:;@ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz~äâÄÂöÖ';

type RendererFactory = (canvas: HTMLCanvasElement, options: VisualOptions) => GameRenderer;

let renderer: GameRenderer = new PalettedRenderer(SCREEN_WIDTH, SCREEN_HEIGHT);
let currentVisualOptions: VisualOptions = { ...DEFAULT_VISUAL_OPTIONS };
let currentHdPack: HdGraphicPack | null = null;
let rendererFactory: RendererFactory | null = null;

export function set_renderer_factory(factory: RendererFactory | null) {
    rendererFactory = factory;
}

export function get_active_renderer(): GameRenderer {
    return renderer;
}

export function gfx_set_visual_options(options: Partial<VisualOptions>) {
    currentVisualOptions = { ...currentVisualOptions, ...options };
    renderer.setVisualOptions(currentVisualOptions);
}

export function gfx_get_visual_options(): VisualOptions {
    return { ...currentVisualOptions };
}

export function gfx_set_scene_mode(mode: SceneMode) {
    renderer.setSceneMode(mode);
}

export function gfx_set_collision_map(banMap: number[][]) {
    renderer.setCollisionMap(banMap);
}

export function gfx_register_gob_atlas(gobs: Gob[]) {
    renderer.registerGobAtlas(gobs);
}

export function gfx_trigger_screen_shake(intensity: number) {
    renderer.triggerScreenShake(intensity);
}

export function gfx_set_hd_pack(pack: HdGraphicPack | null) {
    currentHdPack = pack;
    renderer.setHdPack(pack);
}

export function gfx_get_hd_pack(): HdGraphicPack | null {
    return currentHdPack;
}

export function gfx_init(canvas: HTMLCanvasElement) {
    renderer.dispose();
    if (rendererFactory) {
        renderer = rendererFactory(canvas, currentVisualOptions);
    } else {
        renderer = createGameRenderer(canvas, currentVisualOptions);
    }
    renderer.setHdPack(currentHdPack);
}

export function gfx_dispose() {
    renderer.dispose();
}

export function pob_width(image: number, gob: Gob) {
    return gob.width[image];
}

export function pob_height(image: number, gob: Gob) {
    return gob.height[image];
}

export function pob_hs_x(image: number, gob: Gob) {
    return gob.hs_x[image];
}

export function pob_hs_y(image: number, gob: Gob) {
    return gob.hs_y[image];
}

export function get_pixel(_page: number, _x: number, _y: number): number {
    return 0;
}

export function set_pixel(_page: number, x: number, y: number, color: number) {
    renderer.drawPixel(x, y, color);
}

export function put_pob(
    _page: number,
    x: number,
    y: number,
    image: number,
    gob: Gob,
    use_mask: number,
    _mask_pic: Uint8ClampedArray | null
) {
    assert(gob);
    assert(image >= 0);
    assert(image < gob.num_images);

    const sprite = {
        key: `${gob.name}_${image}`,
        gobName: gob.name,
        imageIndex: image,
        data: gob.data[image],
        height: gob.height[image],
        width: gob.width[image],
        alphaColor: 0,
        useMask: use_mask === 1,
    };

    const hs_x = gob.hs_x[image];
    const hs_y = gob.hs_y[image];
    renderer.drawSprite(x - hs_x, y - hs_y, sprite);
}

export function register_background(pixels: Uint8ClampedArray, pal6Bit: Uint8ClampedArray) {
    // Convert 6-bit VGA palette from PCX to 8-bit before passing to renderer
    const pal8Bit = new Uint8ClampedArray(PALETTE_256_SIZE);
    const len = Math.min(pal6Bit.length, PALETTE_256_SIZE);
    for (let i = 0; i < len; i++) {
        pal8Bit[i] = vga6To8(pal6Bit[i]);
    }
    renderer.setPalette(pal8Bit);
    renderer.registerBackground(pixels);
}

export function register_mask(pixels: Uint8ClampedArray, _pal: Uint8ClampedArray | null) {
    renderer.registerMask(pixels);
}

export function setpalette(index: number, count: number, palette: Uint8ClampedArray) {
    const newPal = Uint8ClampedArray.from(renderer.palette);
    for (let i = 0; i < count; i++) {
        const dest = (i + index) * 3;
        if (dest + 2 >= PALETTE_256_SIZE) break;
        newPal[dest] = vga6To8(palette[i * 3] ?? 0);
        newPal[dest + 1] = vga6To8(palette[i * 3 + 1] ?? 0);
        newPal[dest + 2] = vga6To8(palette[i * 3 + 2] ?? 0);
    }
    renderer.setPalette(newPal);
}

export function fillpalette(red: number, green: number, blue: number) {
    const newPal = new Uint8ClampedArray(PALETTE_256_SIZE);
    const r = vga6To8(red);
    const g = vga6To8(green);
    const b = vga6To8(blue);
    for (let i = 0; i < newPal.length; i += 3) {
        newPal[i] = r;
        newPal[i + 1] = g;
        newPal[i + 2] = b;
    }
    renderer.setPalette(newPal);
}

export function draw_begin() {
    drawing_enable = 1;
    renderer.beginFrame();
}

export function draw_end() {
    renderer.endFrame();
    drawing_enable = 0;
}

export function put_text(page: number, x: number, y: number, text: string, align: number) {
    assert(drawing_enable == 1);
    const font_gobs = get_gob('font');

    let width = 0;
    let cur_x = 0;
    const letter_array = [...text];

    for (const letter of letter_array) {
        if (letter === ' ') {
            width += 5;
            continue;
        }

        const image = font_text_chars.indexOf(letter);
        if (image === -1) {
            continue;
        }

        width += pob_width(image, font_gobs) + 1;
    }

    switch (align) {
        case 0:
            cur_x = x;
            break;
        case 1:
            cur_x = x - width;
            break;
        case 2:
            cur_x = Math.floor(x - width / 2);
            break;
        default:
            cur_x = 0;
            break;
    }

    for (const letter of letter_array) {
        if (letter === ' ') {
            cur_x += 5;
            continue;
        }

        const image = font_text_chars.indexOf(letter);
        if (image === -1) {
            continue;
        }

        put_pob(page, cur_x, y, image, font_gobs, 2, null);
        cur_x += pob_width(image, font_gobs) + 1;
    }
}

export function toggle_fullscreen() {
    if (document.fullscreenElement) {
        document.exitFullscreen();
    } else {
        document.body.requestFullscreen();
    }
}
