import type { Gob, GobName } from '../assets';
import { PALETTE_256_SIZE, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import { packGobAtlas, type PackedGobAtlas } from './gob-atlas';
import type { HdGraphicPack } from './hd-pack';
import { PalettedRenderer } from './paletted-renderer';
import {
    DEFAULT_VISUAL_OPTIONS,
    type GameRenderer,
    type SceneMode,
    type SpritePayload,
    type VisualOptions,
} from './renderer-interface';
import {
    FULLSCREEN_VERTEX_SHADER,
    HD_BG_MASK_FRAGMENT_SHADER,
    HD_SPRITE_INSTANCED_FRAGMENT_SHADER,
    POSTPROCESS_FRAGMENT_SHADER,
    POSTPROCESS_VERTEX_SHADER,
    SCENE_BG_MASK_FRAGMENT_SHADER,
    SPRITE_INSTANCED_FRAGMENT_SHADER,
    SPRITE_INSTANCED_VERTEX_SHADER,
} from './webgl-shaders';

const MAX_INSTANCES = 1024;
// 10 floats per instance: dstRect (4) + srcUV (4) + flags (2)
const INSTANCE_STRIDE_FLOATS = 10;

type BgMaskProgram = {
    program: WebGLProgram;
    uBgMask: WebGLUniformLocation | null;
    uPalette: WebGLUniformLocation | null;
    uBanMap: WebGLUniformLocation | null;
    uTime: WebGLUniformLocation | null;
    uIsMaskPass: WebGLUniformLocation | null;
    uWaterEnabled: WebGLUniformLocation | null;
    uSceneMode: WebGLUniformLocation | null;
};

type HdBgMaskProgram = {
    program: WebGLProgram;
    uHdTex: WebGLUniformLocation | null;
    uBanMap: WebGLUniformLocation | null;
    uTime: WebGLUniformLocation | null;
    uFadeFactor: WebGLUniformLocation | null;
    uIsMaskPass: WebGLUniformLocation | null;
    uWaterEnabled: WebGLUniformLocation | null;
    uGlassFxEnabled: WebGLUniformLocation | null;
    uBloodMode: WebGLUniformLocation | null;
    uSceneMode: WebGLUniformLocation | null;
};

type SpriteProgram = {
    program: WebGLProgram;
    uAtlas: WebGLUniformLocation | null;
    uPalette: WebGLUniformLocation | null;
    uShadowOffset: WebGLUniformLocation | null;
    uShadowPass: WebGLUniformLocation | null;
};

type HdSpriteProgram = {
    program: WebGLProgram;
    uHdAtlas: WebGLUniformLocation | null;
    uFadeFactor: WebGLUniformLocation | null;
    uShadowOffset: WebGLUniformLocation | null;
    uShadowPass: WebGLUniformLocation | null;
};

type PostProgram = {
    program: WebGLProgram;
    uScene: WebGLUniformLocation | null;
    uSourceSize: WebGLUniformLocation | null;
    uOutputSize: WebGLUniformLocation | null;
    uProfile: WebGLUniformLocation | null;
    uBloomEnabled: WebGLUniformLocation | null;
    uIsHdScene: WebGLUniformLocation | null;
    uShakeOffset: WebGLUniformLocation | null;
};

type HdSpriteBatch = {
    gobName: GobName;
    data: Float32Array;
    count: number;
};

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
    const shader = gl.createShader(type);
    if (!shader) {
        throw new Error('Failed to create WebGL2 shader');
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(shader) ?? 'unknown shader error';
        gl.deleteShader(shader);
        throw new Error(`WebGL2 shader compile failed: ${log}`);
    }
    return shader;
}

function linkProgram(gl: WebGL2RenderingContext, vertexSrc: string, fragmentSrc: string): WebGLProgram {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vertexSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSrc);
    const program = gl.createProgram();
    if (!program) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        throw new Error('Failed to create WebGL2 program');
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const log = gl.getProgramInfoLog(program) ?? 'unknown link error';
        gl.deleteProgram(program);
        throw new Error(`WebGL2 program link failed: ${log}`);
    }
    return program;
}

function computePaletteBrightness(palette8Bit: Uint8ClampedArray): number {
    let sum = 0;
    // Sample main scene palette range (0..239) to ignore menu font pulse (240..255)
    for (let i = 0; i < 240 * 3; i++) {
        sum += palette8Bit[i] ?? 0;
    }
    return sum / (240 * 3);
}

function computeFontBrightness(palette8Bit: Uint8ClampedArray): number {
    let sum = 0;
    for (let i = 240 * 3; i < 256 * 3; i++) {
        sum += palette8Bit[i] ?? 0;
    }
    return sum / (16 * 3);
}

/**
 * Native WebGL2 (GLSL ES 3.00) renderer for Jump 'n Bump JS.
 *
 * Supports both:
 * 1. Classic 256-color paletted pipeline (400x256 FBO) for all 256 community .dat levels.
 * 2. Optional 32-bit RGBA 4x HD Liquid Glass Pack (1600x1024 FBO) for the default level,
 *    with seamless hybrid fallback per asset bank, Fresnel ice/HUD glass shaders, liquid water refraction,
 *    synchronized palette fade-in/out and bloodisthickerthanwater support.
 */
export class WebGLRenderer implements GameRenderer {
    readonly width: number;
    readonly height: number;
    readonly palette: Uint8ClampedArray = new Uint8ClampedArray(PALETTE_256_SIZE);

    private canvas: HTMLCanvasElement | null = null;
    private gl: WebGL2RenderingContext | null = null;
    private contextLost = false;
    private startTime = typeof performance !== 'undefined' ? performance.now() : 0;

    // CPU shadow copies for instant recovery on webglcontextrestored
    private paletteRGBA = new Uint8Array(256 * 4);
    private peakPaletteBrightness = 0;
    private fadeFactor = 1;
    private fontFadeFactor = 1;
    private bloodMode = false;
    private bgMaskRG = new Uint8Array(SCREEN_WIDTH * SCREEN_HEIGHT * 2);
    private banMapR = new Uint8Array(22 * 17);
    private gobsShadow: Gob[] = [];
    private atlas: PackedGobAtlas | null = null;
    private hdPack: HdGraphicPack | null = null;
    private sceneMode: SceneMode = 'menu';
    private visualOptions: VisualOptions = { ...DEFAULT_VISUAL_OPTIONS };
    private shakeIntensity = 0;

    // GPU handles — classic + shared
    private bgMaskProgram: BgMaskProgram | null = null;
    private hdBgMaskProgram: HdBgMaskProgram | null = null;
    private spriteProgram: SpriteProgram | null = null;
    private hdSpriteProgram: HdSpriteProgram | null = null;
    private postProgram: PostProgram | null = null;
    private paletteTex: WebGLTexture | null = null;
    private bgMaskTex: WebGLTexture | null = null;
    private atlasTex: WebGLTexture | null = null;
    private banMapTex: WebGLTexture | null = null;
    private sceneFbo: WebGLFramebuffer | null = null;
    private sceneFboTex: WebGLTexture | null = null;
    private hdSceneFbo: WebGLFramebuffer | null = null;
    private hdSceneFboTex: WebGLTexture | null = null;
    private hdFboWidth = SCREEN_WIDTH * 4;
    private hdFboHeight = SCREEN_HEIGHT * 4;
    private emptyVao: WebGLVertexArrayObject | null = null;
    private spriteVao: WebGLVertexArrayObject | null = null;
    private quadVbo: WebGLBuffer | null = null;
    private instanceVbo: WebGLBuffer | null = null;

    // GPU handles — HD pack textures
    private hdLevelBgTex: WebGLTexture | null = null;
    private hdLevelMaskTex: WebGLTexture | null = null;
    private hdMenuBgTex: WebGLTexture | null = null;
    private hdMenuMaskTex: WebGLTexture | null = null;
    private hdSpriteTexMap = new Map<GobName, WebGLTexture>();

    // CPU instance buffers (classic indexed + HD per-bank)
    private maskedData = new Float32Array(MAX_INSTANCES * INSTANCE_STRIDE_FLOATS);
    private maskedCount = 0;
    private overlayData = new Float32Array(MAX_INSTANCES * INSTANCE_STRIDE_FLOATS);
    private overlayCount = 0;
    private hdMaskedBatches = new Map<GobName, HdSpriteBatch>();
    private hdOverlayBatches = new Map<GobName, HdSpriteBatch>();

    // Resize & context loss listeners
    private resizeObserver: ResizeObserver | null = null;
    private handleContextLostBound = (event: Event) => {
        event.preventDefault();
        this.contextLost = true;
    };
    private handleContextRestoredBound = () => {
        this.contextLost = false;
        if (this.gl) {
            this.initGpuResources(this.gl);
            this.uploadAllShadowState(this.gl);
        }
    };

    constructor(width = SCREEN_WIDTH, height = SCREEN_HEIGHT) {
        this.width = width;
        this.height = height;
        this.bgMaskRG = new Uint8Array(width * height * 2);
        for (let i = 0; i < 256; i++) {
            this.paletteRGBA[i * 4 + 3] = 255;
        }
    }

    getBackendName(): 'webgl2' {
        return 'webgl2';
    }

    hasActiveHdPack(): boolean {
        return Boolean(this.visualOptions.hdPack && this.hdPack);
    }

    init(canvas: HTMLCanvasElement, existingContext?: WebGL2RenderingContext | null): void {
        const gl =
            existingContext ??
            canvas.getContext('webgl2', {
                alpha: false,
                antialias: false,
                depth: false,
                stencil: false,
                preserveDrawingBuffer: false,
            });
        if (!gl) {
            throw new Error('WebGL2 context unavailable');
        }

        this.canvas = canvas;
        this.gl = gl;
        this.contextLost = false;

        canvas.addEventListener('webglcontextlost', this.handleContextLostBound);
        canvas.addEventListener('webglcontextrestored', this.handleContextRestoredBound);

        this.initGpuResources(gl);
        this.uploadAllShadowState(gl);

        // Initial sizing — guard against 0x0 during .game-canvas-loading
        const rect = canvas.getBoundingClientRect?.();
        const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
        this.resize(rect?.width ?? this.width, rect?.height ?? this.height, dpr);

        if (typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver((entries) => {
                const entry = entries[0];
                if (!entry) return;
                const { width, height } = entry.contentRect;
                const currentDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
                this.resize(width, height, currentDpr);
            });
            this.resizeObserver.observe(canvas);
        }
    }

    private initGpuResources(gl: WebGL2RenderingContext): void {
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

        // Compile shader programs
        const bgProg = linkProgram(gl, FULLSCREEN_VERTEX_SHADER, SCENE_BG_MASK_FRAGMENT_SHADER);
        this.bgMaskProgram = {
            program: bgProg,
            uBgMask: gl.getUniformLocation(bgProg, 'u_bgMask'),
            uPalette: gl.getUniformLocation(bgProg, 'u_palette'),
            uBanMap: gl.getUniformLocation(bgProg, 'u_banMap'),
            uTime: gl.getUniformLocation(bgProg, 'u_time'),
            uIsMaskPass: gl.getUniformLocation(bgProg, 'u_isMaskPass'),
            uWaterEnabled: gl.getUniformLocation(bgProg, 'u_waterEnabled'),
            uSceneMode: gl.getUniformLocation(bgProg, 'u_sceneMode'),
        };

        const hdBgProg = linkProgram(gl, FULLSCREEN_VERTEX_SHADER, HD_BG_MASK_FRAGMENT_SHADER);
        this.hdBgMaskProgram = {
            program: hdBgProg,
            uHdTex: gl.getUniformLocation(hdBgProg, 'u_hdTex'),
            uBanMap: gl.getUniformLocation(hdBgProg, 'u_banMap'),
            uTime: gl.getUniformLocation(hdBgProg, 'u_time'),
            uFadeFactor: gl.getUniformLocation(hdBgProg, 'u_fadeFactor'),
            uIsMaskPass: gl.getUniformLocation(hdBgProg, 'u_isMaskPass'),
            uWaterEnabled: gl.getUniformLocation(hdBgProg, 'u_waterEnabled'),
            uGlassFxEnabled: gl.getUniformLocation(hdBgProg, 'u_glassFxEnabled'),
            uBloodMode: gl.getUniformLocation(hdBgProg, 'u_bloodMode'),
            uSceneMode: gl.getUniformLocation(hdBgProg, 'u_sceneMode'),
        };

        const spProg = linkProgram(gl, SPRITE_INSTANCED_VERTEX_SHADER, SPRITE_INSTANCED_FRAGMENT_SHADER);
        this.spriteProgram = {
            program: spProg,
            uAtlas: gl.getUniformLocation(spProg, 'u_atlas'),
            uPalette: gl.getUniformLocation(spProg, 'u_palette'),
            uShadowOffset: gl.getUniformLocation(spProg, 'u_shadowOffset'),
            uShadowPass: gl.getUniformLocation(spProg, 'u_shadowPass'),
        };

        const hdSpProg = linkProgram(gl, SPRITE_INSTANCED_VERTEX_SHADER, HD_SPRITE_INSTANCED_FRAGMENT_SHADER);
        this.hdSpriteProgram = {
            program: hdSpProg,
            uHdAtlas: gl.getUniformLocation(hdSpProg, 'u_hdAtlas'),
            uFadeFactor: gl.getUniformLocation(hdSpProg, 'u_fadeFactor'),
            uShadowOffset: gl.getUniformLocation(hdSpProg, 'u_shadowOffset'),
            uShadowPass: gl.getUniformLocation(hdSpProg, 'u_shadowPass'),
        };

        const postProg = linkProgram(gl, POSTPROCESS_VERTEX_SHADER, POSTPROCESS_FRAGMENT_SHADER);
        this.postProgram = {
            program: postProg,
            uScene: gl.getUniformLocation(postProg, 'u_scene'),
            uSourceSize: gl.getUniformLocation(postProg, 'u_sourceSize'),
            uOutputSize: gl.getUniformLocation(postProg, 'u_outputSize'),
            uProfile: gl.getUniformLocation(postProg, 'u_profile'),
            uBloomEnabled: gl.getUniformLocation(postProg, 'u_bloomEnabled'),
            uIsHdScene: gl.getUniformLocation(postProg, 'u_isHdScene'),
            uShakeOffset: gl.getUniformLocation(postProg, 'u_shakeOffset'),
        };

        // Classic indexed textures (strictly NEAREST!)
        this.paletteTex = this.createTexture(gl, gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.paletteRGBA);

        this.bgMaskTex = this.createTexture(gl, gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, this.width, this.height, 0, gl.RG, gl.UNSIGNED_BYTE, this.bgMaskRG);

        this.banMapTex = this.createTexture(gl, gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 22, 17, 0, gl.RED, gl.UNSIGNED_BYTE, this.banMapR);

        this.atlasTex = this.createTexture(gl, gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));

        // Pass 1 classic FBO (400x256 RGBA8)
        this.sceneFboTex = this.createTexture(gl, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.width, this.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        this.sceneFbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.sceneFboTex, 0);

        // Pass 1 HD FBO (1600x1024 RGBA8)
        this.hdSceneFboTex = this.createTexture(gl, gl.LINEAR);
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA8,
            this.hdFboWidth,
            this.hdFboHeight,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            null
        );
        this.hdSceneFbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.hdSceneFbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.hdSceneFboTex, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);

        // Fullscreen triangle empty VAO
        this.emptyVao = gl.createVertexArray();

        // Instanced sprite quad VAO
        this.spriteVao = gl.createVertexArray();
        gl.bindVertexArray(this.spriteVao);

        this.quadVbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

        this.instanceVbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVbo);
        gl.bufferData(gl.ARRAY_BUFFER, MAX_INSTANCES * INSTANCE_STRIDE_FLOATS * 4, gl.DYNAMIC_DRAW);

        const strideBytes = INSTANCE_STRIDE_FLOATS * 4;
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 4, gl.FLOAT, false, strideBytes, 0);
        gl.vertexAttribDivisor(1, 1);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 4, gl.FLOAT, false, strideBytes, 16);
        gl.vertexAttribDivisor(2, 1);
        gl.enableVertexAttribArray(3);
        gl.vertexAttribPointer(3, 2, gl.FLOAT, false, strideBytes, 32);
        gl.vertexAttribDivisor(3, 1);

        gl.bindVertexArray(null);
    }

    private createTexture(gl: WebGL2RenderingContext, filter: number): WebGLTexture {
        const tex = gl.createTexture();
        if (!tex) {
            throw new Error('Failed to create WebGL2 texture');
        }
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return tex;
    }

    private uploadImageTexture(gl: WebGL2RenderingContext, image: HTMLImageElement): WebGLTexture {
        const tex = this.createTexture(gl, gl.LINEAR);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
        return tex;
    }

    private deleteHdTextures(gl: WebGL2RenderingContext | null): void {
        if (gl) {
            if (this.hdLevelBgTex) gl.deleteTexture(this.hdLevelBgTex);
            if (this.hdLevelMaskTex) gl.deleteTexture(this.hdLevelMaskTex);
            if (this.hdMenuBgTex) gl.deleteTexture(this.hdMenuBgTex);
            if (this.hdMenuMaskTex) gl.deleteTexture(this.hdMenuMaskTex);
            for (const tex of this.hdSpriteTexMap.values()) {
                gl.deleteTexture(tex);
            }
        }
        this.hdLevelBgTex = null;
        this.hdLevelMaskTex = null;
        this.hdMenuBgTex = null;
        this.hdMenuMaskTex = null;
        this.hdSpriteTexMap.clear();
    }

    private uploadHdPackTextures(gl: WebGL2RenderingContext): void {
        this.deleteHdTextures(gl);
        const pack = this.hdPack;
        if (!pack) return;

        if (pack.levelBg) this.hdLevelBgTex = this.uploadImageTexture(gl, pack.levelBg);
        if (pack.levelMask) this.hdLevelMaskTex = this.uploadImageTexture(gl, pack.levelMask);
        if (pack.menuBg) this.hdMenuBgTex = this.uploadImageTexture(gl, pack.menuBg);
        if (pack.menuMask) this.hdMenuMaskTex = this.uploadImageTexture(gl, pack.menuMask);

        for (const [gobName, sheet] of Object.entries(pack.sprites) as [
            GobName,
            NonNullable<HdGraphicPack['sprites'][GobName]>,
        ][]) {
            this.hdSpriteTexMap.set(gobName, this.uploadImageTexture(gl, sheet.image));
        }
    }

    private uploadAllShadowState(gl: WebGL2RenderingContext): void {
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

        if (this.paletteTex) {
            gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.paletteRGBA);
        }
        if (this.bgMaskTex) {
            gl.bindTexture(gl.TEXTURE_2D, this.bgMaskTex);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.width, this.height, gl.RG, gl.UNSIGNED_BYTE, this.bgMaskRG);
        }
        if (this.banMapTex) {
            gl.bindTexture(gl.TEXTURE_2D, this.banMapTex);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 22, 17, gl.RED, gl.UNSIGNED_BYTE, this.banMapR);
        }
        if (this.gobsShadow.length > 0) {
            this.uploadGobAtlas(gl, this.gobsShadow);
        }
        if (this.hdPack) {
            this.uploadHdPackTextures(gl);
        }
    }

    private uploadGobAtlas(gl: WebGL2RenderingContext, gobs: Gob[]): void {
        const maxTexSize = (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) || 4096;
        const packed = packGobAtlas(gobs, maxTexSize);
        this.atlas = packed;

        if (!this.atlasTex) return;
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, packed.width, packed.height, 0, gl.RED, gl.UNSIGNED_BYTE, packed.pixels);
    }

    setHdPack(pack: HdGraphicPack | null): void {
        this.hdPack = pack;
        if (this.gl && !this.contextLost) {
            this.uploadHdPackTextures(this.gl);
        }
    }

    setPalette(palette8Bit: Uint8ClampedArray): void {
        const len = Math.min(palette8Bit.length, PALETTE_256_SIZE);
        this.palette.set(palette8Bit.subarray(0, len));

        for (let i = 0; i < 256; i++) {
            this.paletteRGBA[i * 4] = this.palette[i * 3] ?? 0;
            this.paletteRGBA[i * 4 + 1] = this.palette[i * 3 + 1] ?? 0;
            this.paletteRGBA[i * 4 + 2] = this.palette[i * 3 + 2] ?? 0;
            this.paletteRGBA[i * 4 + 3] = 255;
        }

        // Sync HD Liquid Glass fade factor with classic palette fades
        const brightness = computePaletteBrightness(this.palette);
        if (brightness > this.peakPaletteBrightness) {
            this.peakPaletteBrightness = brightness;
        }
        this.fadeFactor =
            this.peakPaletteBrightness > 1 ? Math.min(1, Math.max(0, brightness / this.peakPaletteBrightness)) : 1;

        // Sync HD menu font pulsing fade (palette entries 240..255)
        const fontBrightness = computeFontBrightness(this.palette);
        this.fontFadeFactor = Math.min(1, Math.max(0, fontBrightness / 112));

        // Detect bloodisthickerthanwater cheat from palette index 144 (crimson vs white/aqua)
        const r144 = this.palette[144 * 3] ?? 0;
        const g144 = this.palette[144 * 3 + 1] ?? 0;
        const b144 = this.palette[144 * 3 + 2] ?? 0;
        this.bloodMode = r144 > 180 && g144 < 150 && b144 < 150;

        if (this.gl && !this.contextLost && this.paletteTex) {
            this.gl.pixelStorei(this.gl.UNPACK_ALIGNMENT, 1);
            this.gl.bindTexture(this.gl.TEXTURE_2D, this.paletteTex);
            this.gl.texSubImage2D(
                this.gl.TEXTURE_2D,
                0,
                0,
                0,
                256,
                1,
                this.gl.RGBA,
                this.gl.UNSIGNED_BYTE,
                this.paletteRGBA
            );
        }
    }

    registerBackground(pixels: Uint8ClampedArray): void {
        this.peakPaletteBrightness = computePaletteBrightness(this.palette);
        const total = Math.min(pixels.length, this.width * this.height);
        for (let i = 0; i < total; i++) {
            this.bgMaskRG[i * 2] = pixels[i];
        }
        this.uploadBgMask();
    }

    registerMask(pixels: Uint8ClampedArray): void {
        const total = Math.min(pixels.length, this.width * this.height);
        for (let i = 0; i < total; i++) {
            this.bgMaskRG[i * 2 + 1] = pixels[i] > 0 ? 255 : 0;
        }
        this.uploadBgMask();
    }

    private uploadBgMask(): void {
        if (!this.gl || this.contextLost || !this.bgMaskTex) return;
        this.gl.pixelStorei(this.gl.UNPACK_ALIGNMENT, 1);
        this.gl.bindTexture(this.gl.TEXTURE_2D, this.bgMaskTex);
        this.gl.texSubImage2D(
            this.gl.TEXTURE_2D,
            0,
            0,
            0,
            this.width,
            this.height,
            this.gl.RG,
            this.gl.UNSIGNED_BYTE,
            this.bgMaskRG
        );
    }

    registerGobAtlas(gobs: Gob[]): void {
        this.gobsShadow = gobs;
        if (this.gl && !this.contextLost) {
            this.uploadGobAtlas(this.gl, gobs);
        }
    }

    setCollisionMap(banMap: number[][]): void {
        this.banMapR.fill(0);
        for (let row = 0; row < Math.min(17, banMap.length); row++) {
            const line = banMap[row];
            if (!line) continue;
            for (let col = 0; col < Math.min(22, line.length); col++) {
                this.banMapR[row * 22 + col] = line[col] ?? 0;
            }
        }

        if (this.gl && !this.contextLost && this.banMapTex) {
            this.gl.pixelStorei(this.gl.UNPACK_ALIGNMENT, 1);
            this.gl.bindTexture(this.gl.TEXTURE_2D, this.banMapTex);
            this.gl.texSubImage2D(
                this.gl.TEXTURE_2D,
                0,
                0,
                0,
                22,
                17,
                this.gl.RED,
                this.gl.UNSIGNED_BYTE,
                this.banMapR
            );
        }
    }

    setSceneMode(mode: SceneMode): void {
        this.sceneMode = mode;
    }

    beginFrame(): void {
        this.maskedCount = 0;
        this.overlayCount = 0;
        for (const batch of this.hdMaskedBatches.values()) batch.count = 0;
        for (const batch of this.hdOverlayBatches.values()) batch.count = 0;
    }

    private pushHdSprite(
        map: Map<GobName, HdSpriteBatch>,
        gobName: GobName,
        x: number,
        y: number,
        w: number,
        h: number,
        u0: number,
        v0: number,
        u1: number,
        v1: number
    ) {
        let batch = map.get(gobName);
        if (!batch) {
            batch = { gobName, data: new Float32Array(MAX_INSTANCES * INSTANCE_STRIDE_FLOATS), count: 0 };
            map.set(gobName, batch);
        }
        if (batch.count >= MAX_INSTANCES) return;
        const base = batch.count * INSTANCE_STRIDE_FLOATS;
        batch.data[base] = Math.trunc(x);
        batch.data[base + 1] = Math.trunc(y);
        batch.data[base + 2] = w;
        batch.data[base + 3] = h;
        batch.data[base + 4] = u0;
        batch.data[base + 5] = v0;
        batch.data[base + 6] = u1;
        batch.data[base + 7] = v1;
        batch.data[base + 8] = 0;
        batch.data[base + 9] = 0;
        batch.count++;
    }

    drawSprite(x: number, y: number, sprite: SpritePayload): void {
        const isOverlay = sprite.useMask === false;

        // Route to HD RGBA sprite sheet if available for this GOB bank
        if (this.hasActiveHdPack() && sprite.gobName && sprite.imageIndex !== undefined) {
            const gobName = sprite.gobName as GobName;
            const hdSheet = this.hdPack?.sprites[gobName];
            if (hdSheet && this.hdSpriteTexMap.has(gobName)) {
                const col = sprite.imageIndex % hdSheet.cols;
                const row = Math.floor(sprite.imageIndex / hdSheet.cols);
                const texW = hdSheet.image.naturalWidth || hdSheet.image.width || 1;
                const texH = hdSheet.image.naturalHeight || hdSheet.image.height || 1;
                const pad = hdSheet.padding ?? 0;
                const drawPxW = Math.min(hdSheet.cellWidth, sprite.width * hdSheet.scale + pad * 2);
                const drawPxH = Math.min(hdSheet.cellHeight, sprite.height * hdSheet.scale + pad * 2);
                const px0 = col * hdSheet.cellWidth;
                const py0 = row * hdSheet.cellHeight;
                const u0 = px0 / texW;
                const v0 = py0 / texH;
                const u1 = (px0 + drawPxW) / texW;
                const v1 = (py0 + drawPxH) / texH;
                const padLogical = pad / hdSheet.scale;
                const targetMap = isOverlay ? this.hdOverlayBatches : this.hdMaskedBatches;
                this.pushHdSprite(
                    targetMap,
                    gobName,
                    x - padLogical,
                    y - padLogical,
                    sprite.width + padLogical * 2,
                    sprite.height + padLogical * 2,
                    u0,
                    v0,
                    u1,
                    v1
                );
                return;
            }
        }

        const rect = this.atlas?.rects.get(sprite.key);
        if (!rect) return;

        const buffer = isOverlay ? this.overlayData : this.maskedData;
        const count = isOverlay ? this.overlayCount : this.maskedCount;
        if (count >= MAX_INSTANCES) return;

        const base = count * INSTANCE_STRIDE_FLOATS;
        buffer[base] = Math.trunc(x);
        buffer[base + 1] = Math.trunc(y);
        buffer[base + 2] = sprite.width;
        buffer[base + 3] = sprite.height;
        buffer[base + 4] = rect.u0;
        buffer[base + 5] = rect.v0;
        buffer[base + 6] = rect.u1;
        buffer[base + 7] = rect.v1;
        buffer[base + 8] = sprite.opaqueZero ? 1 : 0;
        buffer[base + 9] = 0;

        if (isOverlay) {
            this.overlayCount++;
        } else {
            this.maskedCount++;
        }
    }

    drawPixel(x: number, y: number, colorIndex: number): void {
        if (this.maskedCount >= MAX_INSTANCES) return;
        const u = this.atlas?.pixelSlotU ?? 0.5;
        const v = this.atlas?.pixelSlotV ?? 0.5;
        const base = this.maskedCount * INSTANCE_STRIDE_FLOATS;
        this.maskedData[base] = Math.trunc(x);
        this.maskedData[base + 1] = Math.trunc(y);
        this.maskedData[base + 2] = 1;
        this.maskedData[base + 3] = 1;
        this.maskedData[base + 4] = u;
        this.maskedData[base + 5] = v;
        this.maskedData[base + 6] = u;
        this.maskedData[base + 7] = v;
        this.maskedData[base + 8] = 1; // opaqueZero = true (flies are solid black index 0!)
        this.maskedData[base + 9] = colorIndex;
        this.maskedCount++;
    }

    private drawClassicBatch(
        gl: WebGL2RenderingContext,
        data: Float32Array,
        count: number,
        withShadows: boolean
    ): void {
        if (count === 0 || !this.spriteProgram || !this.spriteVao || !this.instanceVbo) return;

        gl.useProgram(this.spriteProgram.program);
        gl.bindVertexArray(this.spriteVao);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
        gl.uniform1i(this.spriteProgram.uAtlas, 0);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
        gl.uniform1i(this.spriteProgram.uPalette, 1);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, count * INSTANCE_STRIDE_FLOATS));

        if (withShadows) {
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            gl.uniform2f(this.spriteProgram.uShadowOffset, 1.5, 2.0);
            gl.uniform1i(this.spriteProgram.uShadowPass, 1);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
            gl.disable(gl.BLEND);
        }

        gl.uniform2f(this.spriteProgram.uShadowOffset, 0.0, 0.0);
        gl.uniform1i(this.spriteProgram.uShadowPass, 0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        gl.bindVertexArray(null);
    }

    private drawHdBatches(
        gl: WebGL2RenderingContext,
        batches: Map<GobName, HdSpriteBatch>,
        withShadows: boolean
    ): void {
        if (!this.hdSpriteProgram || !this.spriteVao || !this.instanceVbo) return;

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(this.hdSpriteProgram.program);
        gl.bindVertexArray(this.spriteVao);
        gl.uniform1f(this.hdSpriteProgram.uFadeFactor, this.fadeFactor);

        for (const batch of batches.values()) {
            if (batch.count === 0) continue;
            const tex = this.hdSpriteTexMap.get(batch.gobName);
            if (!tex) continue;

            const batchFade =
                batch.gobName === 'font' && this.sceneMode === 'menu'
                    ? Math.min(this.fadeFactor, this.fontFadeFactor)
                    : this.fadeFactor;
            gl.uniform1f(this.hdSpriteProgram.uFadeFactor, batchFade);

            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.uniform1i(this.hdSpriteProgram.uHdAtlas, 0);

            gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVbo);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.data.subarray(0, batch.count * INSTANCE_STRIDE_FLOATS));

            if (withShadows) {
                gl.uniform2f(this.hdSpriteProgram.uShadowOffset, 1.5, 2.0);
                gl.uniform1i(this.hdSpriteProgram.uShadowPass, 1);
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, batch.count);
            }

            gl.uniform2f(this.hdSpriteProgram.uShadowOffset, 0.0, 0.0);
            gl.uniform1i(this.hdSpriteProgram.uShadowPass, 0);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, batch.count);
        }

        gl.bindVertexArray(null);
        gl.disable(gl.BLEND);
    }

    endFrame(): void {
        const gl = this.gl;
        if (!gl || this.contextLost || !this.bgMaskProgram || !this.postProgram || !this.canvas) {
            return;
        }

        const nowSeconds = ((typeof performance !== 'undefined' ? performance.now() : 0) - this.startTime) * 0.001;
        const sceneModeInt = this.sceneMode === 'game' ? 1 : this.sceneMode === 'scores' ? 2 : 0;

        // Determine if current scene uses 4x HD Liquid Glass FBO
        const activeHdBgTex =
            this.hasActiveHdPack() && this.sceneMode === 'game'
                ? this.hdLevelBgTex
                : this.hasActiveHdPack() && this.sceneMode === 'menu'
                  ? this.hdMenuBgTex
                  : null;
        const activeHdMaskTex =
            this.hasActiveHdPack() && this.sceneMode === 'game'
                ? this.hdLevelMaskTex
                : this.hasActiveHdPack() && this.sceneMode === 'menu'
                  ? this.hdMenuMaskTex
                  : null;

        const hasAnyHdSprites = this.hasActiveHdPack() && this.hdSpriteTexMap.size > 0;
        const useHdFbo = Boolean(activeHdBgTex || hasAnyHdSprites);

        const targetFbo = useHdFbo ? this.hdSceneFbo : this.sceneFbo;
        const targetFboTex = useHdFbo ? this.hdSceneFboTex : this.sceneFboTex;
        const fboW = useHdFbo ? this.hdFboWidth : this.width;
        const fboH = useHdFbo ? this.hdFboHeight : this.height;

        // ==================== PASS 1: Scene FBO (400x256 or 1600x1024 HD) ====================
        gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
        gl.viewport(0, 0, fboW, fboH);
        gl.disable(gl.BLEND);

        // 1.1 Background pass (HD Liquid Glass or classic paletted)
        if (activeHdBgTex && this.hdBgMaskProgram) {
            gl.useProgram(this.hdBgMaskProgram.program);
            gl.bindVertexArray(this.emptyVao);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, activeHdBgTex);
            gl.uniform1i(this.hdBgMaskProgram.uHdTex, 0);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, this.banMapTex);
            gl.uniform1i(this.hdBgMaskProgram.uBanMap, 1);
            gl.uniform1f(this.hdBgMaskProgram.uTime, nowSeconds);
            gl.uniform1f(this.hdBgMaskProgram.uFadeFactor, this.fadeFactor);
            gl.uniform1i(this.hdBgMaskProgram.uIsMaskPass, 0);
            gl.uniform1i(this.hdBgMaskProgram.uWaterEnabled, this.visualOptions.waterShader ? 1 : 0);
            gl.uniform1i(this.hdBgMaskProgram.uGlassFxEnabled, this.visualOptions.shadowsAndBloom ? 1 : 0);
            gl.uniform1i(this.hdBgMaskProgram.uBloodMode, this.bloodMode ? 1 : 0);
            gl.uniform1i(this.hdBgMaskProgram.uSceneMode, sceneModeInt);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        } else {
            gl.useProgram(this.bgMaskProgram.program);
            gl.bindVertexArray(this.emptyVao);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, this.bgMaskTex);
            gl.uniform1i(this.bgMaskProgram.uBgMask, 0);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
            gl.uniform1i(this.bgMaskProgram.uPalette, 1);
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, this.banMapTex);
            gl.uniform1i(this.bgMaskProgram.uBanMap, 2);
            gl.uniform1f(this.bgMaskProgram.uTime, nowSeconds);
            gl.uniform1i(this.bgMaskProgram.uWaterEnabled, this.visualOptions.waterShader ? 1 : 0);
            gl.uniform1i(this.bgMaskProgram.uSceneMode, sceneModeInt);
            gl.uniform1i(this.bgMaskProgram.uIsMaskPass, 0);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        // 1.2 Masked sprites (classic + HD batches)
        const drawShadows = this.visualOptions.shadowsAndBloom && this.sceneMode !== 'scores';
        this.drawClassicBatch(gl, this.maskedData, this.maskedCount, drawShadows);
        this.drawHdBatches(gl, this.hdMaskedBatches, drawShadows);

        // 1.3 Foreground occlusion mask (HD RGBA translucent glass mask or classic RG8 mask)
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        if (activeHdMaskTex && this.hdBgMaskProgram) {
            gl.useProgram(this.hdBgMaskProgram.program);
            gl.bindVertexArray(this.emptyVao);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, activeHdMaskTex);
            gl.uniform1i(this.hdBgMaskProgram.uHdTex, 0);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, this.banMapTex);
            gl.uniform1i(this.hdBgMaskProgram.uBanMap, 1);
            gl.uniform1f(this.hdBgMaskProgram.uTime, nowSeconds);
            gl.uniform1f(this.hdBgMaskProgram.uFadeFactor, this.fadeFactor);
            gl.uniform1i(this.hdBgMaskProgram.uIsMaskPass, 1);
            gl.uniform1i(this.hdBgMaskProgram.uWaterEnabled, this.visualOptions.waterShader ? 1 : 0);
            gl.uniform1i(this.hdBgMaskProgram.uGlassFxEnabled, this.visualOptions.shadowsAndBloom ? 1 : 0);
            gl.uniform1i(this.hdBgMaskProgram.uBloodMode, this.bloodMode ? 1 : 0);
            gl.uniform1i(this.hdBgMaskProgram.uSceneMode, sceneModeInt);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        } else if (!activeHdBgTex) {
            gl.useProgram(this.bgMaskProgram.program);
            gl.bindVertexArray(this.emptyVao);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, this.bgMaskTex);
            gl.uniform1i(this.bgMaskProgram.uBgMask, 0);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
            gl.uniform1i(this.bgMaskProgram.uPalette, 1);
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, this.banMapTex);
            gl.uniform1i(this.bgMaskProgram.uBanMap, 2);
            gl.uniform1f(this.bgMaskProgram.uTime, nowSeconds);
            gl.uniform1i(this.bgMaskProgram.uWaterEnabled, this.visualOptions.waterShader ? 1 : 0);
            gl.uniform1i(this.bgMaskProgram.uSceneMode, sceneModeInt);
            gl.uniform1i(this.bgMaskProgram.uIsMaskPass, 1);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        gl.disable(gl.BLEND);

        // 1.4 Unmasked overlay sprites (put_text / HUD) above foreground mask
        this.drawClassicBatch(gl, this.overlayData, this.overlayCount, false);
        this.drawHdBatches(gl, this.hdOverlayBatches, false);

        // ==================== PASS 2: HiDPI Output & Post-Processing ====================
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        const outW = Math.max(this.width, this.canvas.width);
        const outH = Math.max(this.height, this.canvas.height);
        gl.viewport(0, 0, outW, outH);

        gl.useProgram(this.postProgram.program);
        gl.bindVertexArray(this.emptyVao);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, targetFboTex);
        gl.uniform1i(this.postProgram.uScene, 0);
        gl.uniform2f(this.postProgram.uSourceSize, fboW, fboH);
        gl.uniform2f(this.postProgram.uOutputSize, outW, outH);

        const profileInt =
            this.visualOptions.profile === 'modern-hd' ? 0 : this.visualOptions.profile === 'retro-pixel' ? 1 : 2;
        gl.uniform1i(this.postProgram.uProfile, profileInt);
        gl.uniform1i(this.postProgram.uBloomEnabled, this.visualOptions.shadowsAndBloom ? 1 : 0);
        gl.uniform1i(this.postProgram.uIsHdScene, useHdFbo ? 1 : 0);

        let shakeX = 0;
        let shakeY = 0;
        if (this.shakeIntensity > 0.05 && this.visualOptions.screenShake) {
            shakeX = ((Math.random() - 0.5) * 2 * this.shakeIntensity) / this.width;
            shakeY = ((Math.random() - 0.5) * 2 * this.shakeIntensity) / this.height;
            this.shakeIntensity *= 0.82;
        } else {
            this.shakeIntensity = 0;
        }
        gl.uniform2f(this.postProgram.uShakeOffset, shakeX, shakeY);

        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(null);

        this.maskedCount = 0;
        this.overlayCount = 0;
        for (const batch of this.hdMaskedBatches.values()) batch.count = 0;
        for (const batch of this.hdOverlayBatches.values()) batch.count = 0;
    }

    resize(cssWidth: number, cssHeight: number, dpr: number): void {
        if (!this.canvas) return;
        if (cssWidth <= 0 || cssHeight <= 0) {
            if (this.canvas.width === 0 || this.canvas.height === 0) {
                this.canvas.width = this.width;
                this.canvas.height = this.height;
            }
            return;
        }
        const safeDpr = Math.min(Math.max(dpr || 1, 1), 3);
        const targetW = Math.max(this.width, Math.round(cssWidth * safeDpr));
        const targetH = Math.max(this.height, Math.round(cssHeight * safeDpr));
        if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
            this.canvas.width = targetW;
            this.canvas.height = targetH;
        }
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
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;

        if (this.canvas) {
            this.canvas.removeEventListener('webglcontextlost', this.handleContextLostBound);
            this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestoredBound);
        }

        const gl = this.gl;
        this.deleteHdTextures(gl);
        if (gl) {
            if (this.paletteTex) gl.deleteTexture(this.paletteTex);
            if (this.bgMaskTex) gl.deleteTexture(this.bgMaskTex);
            if (this.atlasTex) gl.deleteTexture(this.atlasTex);
            if (this.banMapTex) gl.deleteTexture(this.banMapTex);
            if (this.sceneFboTex) gl.deleteTexture(this.sceneFboTex);
            if (this.sceneFbo) gl.deleteFramebuffer(this.sceneFbo);
            if (this.hdSceneFboTex) gl.deleteTexture(this.hdSceneFboTex);
            if (this.hdSceneFbo) gl.deleteFramebuffer(this.hdSceneFbo);
            if (this.quadVbo) gl.deleteBuffer(this.quadVbo);
            if (this.instanceVbo) gl.deleteBuffer(this.instanceVbo);
            if (this.emptyVao) gl.deleteVertexArray(this.emptyVao);
            if (this.spriteVao) gl.deleteVertexArray(this.spriteVao);
            if (this.bgMaskProgram) gl.deleteProgram(this.bgMaskProgram.program);
            if (this.hdBgMaskProgram) gl.deleteProgram(this.hdBgMaskProgram.program);
            if (this.spriteProgram) gl.deleteProgram(this.spriteProgram.program);
            if (this.hdSpriteProgram) gl.deleteProgram(this.hdSpriteProgram.program);
            if (this.postProgram) gl.deleteProgram(this.postProgram.program);
        }

        this.paletteTex = null;
        this.bgMaskTex = null;
        this.atlasTex = null;
        this.banMapTex = null;
        this.sceneFboTex = null;
        this.sceneFbo = null;
        this.hdSceneFboTex = null;
        this.hdSceneFbo = null;
        this.quadVbo = null;
        this.instanceVbo = null;
        this.emptyVao = null;
        this.spriteVao = null;
        this.bgMaskProgram = null;
        this.hdBgMaskProgram = null;
        this.spriteProgram = null;
        this.hdSpriteProgram = null;
        this.postProgram = null;
        this.gl = null;
        this.canvas = null;
    }
}

export function createGameRenderer(canvas: HTMLCanvasElement, options: VisualOptions): GameRenderer {
    let gl: WebGL2RenderingContext | null = null;
    try {
        gl = canvas.getContext('webgl2', {
            alpha: false,
            antialias: false,
            depth: false,
            stencil: false,
            preserveDrawingBuffer: false,
        });
    } catch {
        gl = null;
    }

    if (gl) {
        try {
            const webgl = new WebGLRenderer(SCREEN_WIDTH, SCREEN_HEIGHT);
            webgl.setVisualOptions(options);
            webgl.init(canvas, gl);
            return webgl;
        } catch (error) {
            console.warn('WebGL2 initialization failed, falling back to Canvas 2D:', error);
        }
    }

    const fallback = new PalettedRenderer(SCREEN_WIDTH, SCREEN_HEIGHT);
    fallback.setVisualOptions(options);
    fallback.init(canvas);
    return fallback;
}
