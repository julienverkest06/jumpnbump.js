import type { Gob } from '../assets';
import { PALETTE_256_SIZE, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import { packGobAtlas, type PackedGobAtlas } from './gob-atlas';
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

type SpriteProgram = {
    program: WebGLProgram;
    uAtlas: WebGLUniformLocation | null;
    uPalette: WebGLUniformLocation | null;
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
    uShakeOffset: WebGLUniformLocation | null;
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

/**
 * Native WebGL2 (GLSL ES 3.00) renderer for Jump 'n Bump JS.
 *
 * Pipeline:
 * - Pass 1 (400x256 RGBA8 FBO):
 *   1. Background (RG8.r -> LUT 256x1 RGBA8) + optional animated water shader on BAN.WATER (px < 352, game scene only)
 *   2. Masked sprites batch (gl.drawArraysInstanced) + optional soft drop shadows
 *   3. Foreground occlusion mask (RG8.g > 0 -> LUT + translucent water shimmer)
 *   4. Unmasked overlay sprites batch (put_text / HUD above mask)
 * - Pass 2 (HiDPI screen framebuffer):
 *   Modern HD edge-aware upscaling / Retro Pixel-Perfect / CRT Retro + subtle bloom & vignette + screen-shake.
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
    private bgMaskRG = new Uint8Array(SCREEN_WIDTH * SCREEN_HEIGHT * 2);
    private banMapR = new Uint8Array(22 * 17);
    private gobsShadow: Gob[] = [];
    private atlas: PackedGobAtlas | null = null;
    private sceneMode: SceneMode = 'menu';
    private visualOptions: VisualOptions = { ...DEFAULT_VISUAL_OPTIONS };
    private shakeIntensity = 0;

    // GPU handles
    private bgMaskProgram: BgMaskProgram | null = null;
    private spriteProgram: SpriteProgram | null = null;
    private postProgram: PostProgram | null = null;
    private paletteTex: WebGLTexture | null = null;
    private bgMaskTex: WebGLTexture | null = null;
    private atlasTex: WebGLTexture | null = null;
    private banMapTex: WebGLTexture | null = null;
    private sceneFbo: WebGLFramebuffer | null = null;
    private sceneFboTex: WebGLTexture | null = null;
    private emptyVao: WebGLVertexArrayObject | null = null;
    private spriteVao: WebGLVertexArrayObject | null = null;
    private quadVbo: WebGLBuffer | null = null;
    private instanceVbo: WebGLBuffer | null = null;

    // CPU instance buffers (masked + unmasked overlay)
    private maskedData = new Float32Array(MAX_INSTANCES * INSTANCE_STRIDE_FLOATS);
    private maskedCount = 0;
    private overlayData = new Float32Array(MAX_INSTANCES * INSTANCE_STRIDE_FLOATS);
    private overlayCount = 0;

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

        const spProg = linkProgram(gl, SPRITE_INSTANCED_VERTEX_SHADER, SPRITE_INSTANCED_FRAGMENT_SHADER);
        this.spriteProgram = {
            program: spProg,
            uAtlas: gl.getUniformLocation(spProg, 'u_atlas'),
            uPalette: gl.getUniformLocation(spProg, 'u_palette'),
            uShadowOffset: gl.getUniformLocation(spProg, 'u_shadowOffset'),
            uShadowPass: gl.getUniformLocation(spProg, 'u_shadowPass'),
        };

        const postProg = linkProgram(gl, POSTPROCESS_VERTEX_SHADER, POSTPROCESS_FRAGMENT_SHADER);
        this.postProgram = {
            program: postProg,
            uScene: gl.getUniformLocation(postProg, 'u_scene'),
            uSourceSize: gl.getUniformLocation(postProg, 'u_sourceSize'),
            uOutputSize: gl.getUniformLocation(postProg, 'u_outputSize'),
            uProfile: gl.getUniformLocation(postProg, 'u_profile'),
            uBloomEnabled: gl.getUniformLocation(postProg, 'u_bloomEnabled'),
            uShakeOffset: gl.getUniformLocation(postProg, 'u_shakeOffset'),
        };

        // Create textures (strictly NEAREST on all indexed textures!)
        this.paletteTex = this.createTexture(gl, gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.paletteRGBA);

        this.bgMaskTex = this.createTexture(gl, gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, this.width, this.height, 0, gl.RG, gl.UNSIGNED_BYTE, this.bgMaskRG);

        this.banMapTex = this.createTexture(gl, gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 22, 17, 0, gl.RED, gl.UNSIGNED_BYTE, this.banMapR);

        this.atlasTex = this.createTexture(gl, gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));

        // Pass 1 FBO (400x256 resolved RGBA8, LINEAR allowed for Pass 2 RGB filtering!)
        this.sceneFboTex = this.createTexture(gl, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.width, this.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

        this.sceneFbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.sceneFboTex, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);

        // Fullscreen triangle empty VAO
        this.emptyVao = gl.createVertexArray();

        // Instanced sprite quad VAO
        this.spriteVao = gl.createVertexArray();
        gl.bindVertexArray(this.spriteVao);

        this.quadVbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
        // Triangle strip unit quad: (0,0), (1,0), (0,1), (1,1)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

        this.instanceVbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVbo);
        gl.bufferData(gl.ARRAY_BUFFER, MAX_INSTANCES * INSTANCE_STRIDE_FLOATS * 4, gl.DYNAMIC_DRAW);

        const strideBytes = INSTANCE_STRIDE_FLOATS * 4;
        // location 1: dstRect (vec4)
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 4, gl.FLOAT, false, strideBytes, 0);
        gl.vertexAttribDivisor(1, 1);
        // location 2: srcUV (vec4)
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 4, gl.FLOAT, false, strideBytes, 16);
        gl.vertexAttribDivisor(2, 1);
        // location 3: flags (vec2)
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

    setPalette(palette8Bit: Uint8ClampedArray): void {
        const len = Math.min(palette8Bit.length, PALETTE_256_SIZE);
        this.palette.set(palette8Bit.subarray(0, len));

        for (let i = 0; i < 256; i++) {
            this.paletteRGBA[i * 4] = this.palette[i * 3] ?? 0;
            this.paletteRGBA[i * 4 + 1] = this.palette[i * 3 + 1] ?? 0;
            this.paletteRGBA[i * 4 + 2] = this.palette[i * 3 + 2] ?? 0;
            this.paletteRGBA[i * 4 + 3] = 255;
        }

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
    }

    drawSprite(x: number, y: number, sprite: SpritePayload): void {
        const rect = this.atlas?.rects.get(sprite.key);
        if (!rect) return;

        const isOverlay = sprite.useMask === false;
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

    private drawInstanceBatch(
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

    endFrame(): void {
        const gl = this.gl;
        if (!gl || this.contextLost || !this.bgMaskProgram || !this.postProgram || !this.canvas) {
            return;
        }

        const nowSeconds = ((typeof performance !== 'undefined' ? performance.now() : 0) - this.startTime) * 0.001;
        const sceneModeInt = this.sceneMode === 'game' ? 1 : this.sceneMode === 'scores' ? 2 : 0;

        // ==================== PASS 1: Logical 400x256 FBO ====================
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
        gl.viewport(0, 0, this.width, this.height);
        gl.disable(gl.BLEND);

        // 1.1 Background + optional water shader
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

        // 1.2 Masked sprites (rabbits, leftovers, objects, scores, flies)
        const drawShadows = this.visualOptions.shadowsAndBloom && this.sceneMode !== 'scores';
        this.drawInstanceBatch(gl, this.maskedData, this.maskedCount, drawShadows);

        // 1.3 Foreground mask (mask.pcx / menumask.pcx)
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(this.bgMaskProgram.program);
        gl.bindVertexArray(this.emptyVao);
        gl.uniform1i(this.bgMaskProgram.uIsMaskPass, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.BLEND);

        // 1.4 Unmasked overlay sprites (put_text / HUD) above foreground mask
        this.drawInstanceBatch(gl, this.overlayData, this.overlayCount, false);

        // ==================== PASS 2: HiDPI Upscaling & Post-Processing ====================
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        const outW = Math.max(this.width, this.canvas.width);
        const outH = Math.max(this.height, this.canvas.height);
        gl.viewport(0, 0, outW, outH);

        gl.useProgram(this.postProgram.program);
        gl.bindVertexArray(this.emptyVao);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.sceneFboTex);
        gl.uniform1i(this.postProgram.uScene, 0);
        gl.uniform2f(this.postProgram.uSourceSize, this.width, this.height);
        gl.uniform2f(this.postProgram.uOutputSize, outW, outH);

        const profileInt =
            this.visualOptions.profile === 'modern-hd' ? 0 : this.visualOptions.profile === 'retro-pixel' ? 1 : 2;
        gl.uniform1i(this.postProgram.uProfile, profileInt);
        gl.uniform1i(this.postProgram.uBloomEnabled, this.visualOptions.shadowsAndBloom ? 1 : 0);

        // Damped screen-shake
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
    }

    resize(cssWidth: number, cssHeight: number, dpr: number): void {
        if (!this.canvas) return;
        // Guard against 0x0 during initial .game-canvas-loading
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
        if (gl) {
            if (this.paletteTex) gl.deleteTexture(this.paletteTex);
            if (this.bgMaskTex) gl.deleteTexture(this.bgMaskTex);
            if (this.atlasTex) gl.deleteTexture(this.atlasTex);
            if (this.banMapTex) gl.deleteTexture(this.banMapTex);
            if (this.sceneFboTex) gl.deleteTexture(this.sceneFboTex);
            if (this.sceneFbo) gl.deleteFramebuffer(this.sceneFbo);
            if (this.quadVbo) gl.deleteBuffer(this.quadVbo);
            if (this.instanceVbo) gl.deleteBuffer(this.instanceVbo);
            if (this.emptyVao) gl.deleteVertexArray(this.emptyVao);
            if (this.spriteVao) gl.deleteVertexArray(this.spriteVao);
            if (this.bgMaskProgram) gl.deleteProgram(this.bgMaskProgram.program);
            if (this.spriteProgram) gl.deleteProgram(this.spriteProgram.program);
            if (this.postProgram) gl.deleteProgram(this.postProgram.program);
        }

        this.paletteTex = null;
        this.bgMaskTex = null;
        this.atlasTex = null;
        this.banMapTex = null;
        this.sceneFboTex = null;
        this.sceneFbo = null;
        this.quadVbo = null;
        this.instanceVbo = null;
        this.emptyVao = null;
        this.spriteVao = null;
        this.bgMaskProgram = null;
        this.spriteProgram = null;
        this.postProgram = null;
        this.gl = null;
        this.canvas = null;
    }
}

/**
 * Attempts WebGL2 first; falls back automatically to optimized Canvas 2D if unavailable.
 * Never requests a 2D context before trying WebGL2 (HTMLCanvasElement locks to its first context).
 */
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
