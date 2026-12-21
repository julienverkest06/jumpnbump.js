/**
 * GLSL ES 3.00 shaders for Jump 'n Bump WebGL2 native renderer.
 *
 * Invariants:
 * - All indexed textures (u_bgMask RG8, u_atlas R8, u_banMap R8, u_palette RGBA8) use gl.NEAREST.
 * - Palette LUT resolution happens strictly in Pass 1 (400x256 FBO RGBA8).
 * - Upscaling (Modern HD edge-smoothing, Retro Pixel-Perfect, CRT) and bloom/vignette run in Pass 2
 *   on resolved RGB colors so palette indices are never interpolated.
 */

export const FULLSCREEN_VERTEX_SHADER = `#version 300 es
precision highp float;

const vec2 POSITIONS[3] = vec2[3](
    vec2(-1.0, -1.0),
    vec2( 3.0, -1.0),
    vec2(-1.0,  3.0)
);

out vec2 v_uv;

void main() {
    vec2 pos = POSITIONS[gl_VertexID];
    // Flip Y so UV (0,0) maps to top-left pixel (0,0) of Jump 'n Bump 400x256 screen
    v_uv = vec2((pos.x + 1.0) * 0.5, 1.0 - (pos.y + 1.0) * 0.5);
    gl_Position = vec4(pos, 0.0, 1.0);
}
`;

export const SCENE_BG_MASK_FRAGMENT_SHADER = `#version 300 es
precision highp float;

uniform sampler2D u_bgMask;    // 400x256 RG8 (R = bg palette index, G = foreground mask > 0)
uniform sampler2D u_palette;   // 256x1 RGBA8 LUT
uniform sampler2D u_banMap;    // 22x17 R8 collision map (BAN.WATER = 2)
uniform float u_time;
uniform int u_isMaskPass;      // 0 = background pass, 1 = foreground mask pass
uniform int u_waterEnabled;    // 1 when water shader active
uniform int u_sceneMode;       // 0 = menu, 1 = game, 2 = scores

in vec2 v_uv;
out vec4 fragColor;

bool isWaterTile(vec2 pxCoord) {
    if (u_waterEnabled == 0 || u_sceneMode != 1) return false;
    // ban_map covers strictly the 352x256 playable area (22x16 visible 16x16 tiles)
    if (pxCoord.x < 0.0 || pxCoord.x >= 352.0 || pxCoord.y < 0.0 || pxCoord.y >= 256.0) {
        return false;
    }
    ivec2 tile = ivec2(int(pxCoord.x) >> 4, int(pxCoord.y) >> 4);
    float tileVal = texelFetch(u_banMap, tile, 0).r * 255.0;
    return abs(tileVal - 2.0) < 0.5;
}

vec3 lookupPalette(float indexNorm) {
    int idx = clamp(int(floor(indexNorm * 255.0 + 0.5)), 0, 255);
    return texelFetch(u_palette, ivec2(idx, 0), 0).rgb;
}

void main() {
    vec2 logicalSize = vec2(400.0, 256.0);
    vec2 px = v_uv * logicalSize;
    vec2 sampleUv = v_uv;

    bool water = isWaterTile(px);
    if (water) {
        float wave = sin(px.y * 0.35 + u_time * 4.2 + px.x * 0.08) * 0.9;
        float clampedX = clamp(px.x + wave, 0.0, 351.0);
        sampleUv.x = clampedX / 400.0;
    }

    vec2 bgMask = texture(u_bgMask, sampleUv).rg;

    if (u_isMaskPass == 1) {
        if (bgMask.g <= 0.001) {
            discard;
        }
        vec3 color = lookupPalette(bgMask.r);
        if (water) {
            // Subtle animated caustics & surface shimmer on foreground water
            float shimmer = 0.06 * sin(px.x * 0.25 - u_time * 3.5 + cos(px.y * 0.3 + u_time * 2.0));
            color = clamp(color + vec3(shimmer * 0.7, shimmer * 0.9, shimmer), 0.0, 1.0);
            // Slightly translucent mask on water so swimming rabbits remain subtly visible
            fragColor = vec4(color, 0.86);
            return;
        }
        fragColor = vec4(color, 1.0);
        return;
    }

    vec3 color = lookupPalette(bgMask.r);
    if (water) {
        float caustic = 0.05 * sin(px.x * 0.2 + px.y * 0.25 + u_time * 3.0);
        color = clamp(color + vec3(caustic * 0.6, caustic * 0.8, caustic), 0.0, 1.0);
    }
    fragColor = vec4(color, 1.0);
}
`;

export const SPRITE_INSTANCED_VERTEX_SHADER = `#version 300 es
precision highp float;

// Base quad vertex (0..1)
layout(location = 0) in vec2 a_quadPos;
// Per-instance attributes
layout(location = 1) in vec4 a_dstRect; // x, y, w, h in logical 400x256 pixels
layout(location = 2) in vec4 a_srcUV;   // u0, v0, u1, v1 in atlas
layout(location = 3) in vec2 a_flags;   // x: opaqueZero (1 = solid pixel/fly), y: solidColorIndex (0..255)

uniform vec2 u_shadowOffset;

out vec2 v_uv;
out float v_opaqueZero;
out float v_solidColor;

void main() {
    vec2 pixelPos = a_dstRect.xy + u_shadowOffset + a_quadPos * a_dstRect.zw;
    vec2 ndc = vec2(
        (pixelPos.x / 400.0) * 2.0 - 1.0,
        1.0 - (pixelPos.y / 256.0) * 2.0
    );
    v_uv = mix(a_srcUV.xy, a_srcUV.zw, a_quadPos);
    v_opaqueZero = a_flags.x;
    v_solidColor = a_flags.y;
    gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

export const SPRITE_INSTANCED_FRAGMENT_SHADER = `#version 300 es
precision highp float;

uniform sampler2D u_atlas;    // R8 indexed sprite atlas (NEAREST)
uniform sampler2D u_palette;  // 256x1 RGBA8 LUT (NEAREST)
uniform int u_shadowPass;     // 1 = soft drop shadow pass

in vec2 v_uv;
in float v_opaqueZero;
in float v_solidColor;

out vec4 fragColor;

void main() {
    int idx;
    if (v_opaqueZero > 0.5) {
        idx = clamp(int(floor(v_solidColor + 0.5)), 0, 255);
    } else {
        float raw = texture(u_atlas, v_uv).r;
        idx = int(floor(raw * 255.0 + 0.5));
        if (idx == 0) {
            discard;
        }
    }

    if (u_shadowPass == 1) {
        fragColor = vec4(0.02, 0.02, 0.05, 0.30);
        return;
    }

    vec3 rgb = texelFetch(u_palette, ivec2(idx, 0), 0).rgb;
    fragColor = vec4(rgb, 1.0);
}
`;

export const HD_BG_MASK_FRAGMENT_SHADER = `#version 300 es
precision highp float;

uniform sampler2D u_hdTex;     // 1600x1024 32-bit RGBA HD background or foreground mask
uniform sampler2D u_banMap;    // 22x17 R8 collision map (2 = WATER, 3 = ICE, 4 = SPRING)
uniform float u_time;
uniform float u_fadeFactor;    // 0..1 synced with palette fade-in/fade-out
uniform int u_isMaskPass;      // 0 = background pass, 1 = translucent foreground mask pass
uniform int u_waterEnabled;
uniform int u_glassFxEnabled;
uniform int u_bloodMode;       // 1 when bloodisthickerthanwater cheat is active
uniform int u_sceneMode;       // 0 = menu, 1 = game, 2 = scores

in vec2 v_uv;
out vec4 fragColor;

int sampleBanTile(vec2 px) {
    if (u_sceneMode != 1 || px.x < 0.0 || px.x >= 352.0 || px.y < 0.0 || px.y >= 256.0) {
        return 0;
    }
    ivec2 tile = ivec2(int(px.x) >> 4, int(px.y) >> 4);
    return int(floor(texelFetch(u_banMap, tile, 0).r * 255.0 + 0.5));
}

void main() {
    vec2 px = v_uv * vec2(400.0, 256.0);
    int tile = sampleBanTile(px);
    vec2 uv = v_uv;

    // Liquid glass water refraction on BAN.WATER tiles (playfield x < 352 only)
    if (tile == 2 && u_waterEnabled == 1) {
        float waveX = sin(px.y * 0.42 + u_time * 4.0 + px.x * 0.09) * 0.0022;
        float waveY = cos(px.x * 0.30 - u_time * 3.1 + px.y * 0.12) * 0.0014;
        uv.x = clamp(uv.x + waveX, 0.0, 351.0 / 400.0);
        uv.y = clamp(uv.y + waveY, 0.0, 1.0);
    }

    vec4 tex = texture(u_hdTex, uv);
    if (u_isMaskPass == 1 && tex.a <= 0.01) {
        discard;
    }

    vec3 col = tex.rgb;

    // Water liquid glass caustics & bloodisthickerthanwater crimson liquid tint
    if (tile == 2 && u_waterEnabled == 1) {
        float caustic = 0.07 * sin(px.x * 0.28 - u_time * 3.6 + cos(px.y * 0.34 + u_time * 2.2));
        if (u_bloodMode == 1) {
            float luma = dot(col, vec3(0.299, 0.587, 0.114));
            col = mix(col, vec3(min(1.0, luma * 1.45 + 0.18), luma * 0.12, luma * 0.14), 0.78);
            col += vec3(caustic * 1.1, caustic * 0.25, caustic * 0.25);
        } else {
            col += vec3(caustic * 0.55, caustic * 0.90, caustic * 1.15);
        }
    }

    // Real-time frosted crystal Fresnel & sweeping specular sheen on BAN.ICE cubes
    if (tile == 3 && u_glassFxEnabled == 1 && u_isMaskPass == 0) {
        vec2 local = fract(px / 16.0);
        float edgeDist = min(min(local.x, 1.0 - local.x), min(local.y, 1.0 - local.y));
        float fresnel = smoothstep(0.18, 0.0, edgeDist);
        float glintPhase = fract(u_time * 0.22 + (px.x + px.y) * 0.003);
        float diag = abs((local.x + local.y) * 0.5 - glintPhase * 2.4 + 0.6);
        float glint = smoothstep(0.14, 0.0, diag) * 0.22;
        col += vec3(0.75, 0.93, 1.0) * (fresnel * 0.24 + glint);
    }

    // Real-time glassmorphism sheen on the 4 right-side HUD score cards (x >= 352)
    if (u_sceneMode == 1 && px.x >= 352.0 && u_glassFxEnabled == 1 && u_isMaskPass == 0) {
        vec2 cardUv = vec2((px.x - 352.0) / 48.0, fract(px.y / 64.0));
        float cardEdge = min(min(cardUv.x, 1.0 - cardUv.x), min(cardUv.y, 1.0 - cardUv.y));
        float rim = smoothstep(0.08, 0.0, cardEdge) * 0.14;
        float topSheen = smoothstep(0.28, 0.0, cardUv.y) * 0.06;
        float sweep = smoothstep(0.16, 0.0, abs(cardUv.x + cardUv.y * 0.6 - fract(u_time * 0.11) * 3.0 + 0.8)) * 0.10;
        col += vec3(0.88, 0.96, 1.0) * (rim + topSheen + sweep);
    }

    col = clamp(col, 0.0, 1.0) * u_fadeFactor;
    fragColor = vec4(col, tex.a);
}
`;

export const HD_SPRITE_INSTANCED_FRAGMENT_SHADER = `#version 300 es
precision highp float;

uniform sampler2D u_hdAtlas;   // 32-bit RGBA HD sprite sheet
uniform float u_fadeFactor;
uniform int u_shadowPass;

in vec2 v_uv;
in float v_opaqueZero;
in float v_solidColor;

out vec4 fragColor;

void main() {
    vec4 tex = texture(u_hdAtlas, v_uv);
    if (tex.a <= 0.02) {
        discard;
    }
    if (u_shadowPass == 1) {
        fragColor = vec4(0.02, 0.04, 0.08, tex.a * 0.34);
        return;
    }
    fragColor = vec4(tex.rgb * u_fadeFactor, tex.a);
}
`;

export const POSTPROCESS_VERTEX_SHADER = `#version 300 es
precision highp float;

const vec2 POSITIONS[3] = vec2[3](
    vec2(-1.0, -1.0),
    vec2( 3.0, -1.0),
    vec2(-1.0,  3.0)
);

out vec2 v_uv;

void main() {
    vec2 pos = POSITIONS[gl_VertexID];
    // FBO texture origin (0,0) is bottom-left in OpenGL
    v_uv = (pos + 1.0) * 0.5;
    gl_Position = vec4(pos, 0.0, 1.0);
}
`;

/**
 * Pass 2 Post-Processing & Upscaling Shader (runs on resolved RGBA8 FBO).
 *
 * Profiles (u_profile):
 * - 0 = Modern HD: Edge-aware pixel-art smoothing (xBR/ScaleFX-inspired diagonal interpolation)
 *       + crisp subpixel sharpness + optional subtle bloom & warm contrast/vignette.
 * - 1 = Retro Pixel-Perfect: Sharp anti-shimmer pixel upscaling faithful to 1998 MS-DOS.
 * - 2 = CRT Retro: Subtle curvature, scanlines, RGB phosphor aperture grille & halation.
 */
export const POSTPROCESS_FRAGMENT_SHADER = `#version 300 es
precision highp float;

uniform sampler2D u_scene;      // 400x256 (classic) or 1600x1024 (HD Pack) resolved RGBA8 FBO
uniform vec2 u_sourceSize;      // (400.0, 256.0) or (1600.0, 1024.0)
uniform vec2 u_outputSize;      // HiDPI canvas pixel size
uniform int u_profile;          // 0 = modern-hd, 1 = retro-pixel, 2 = crt
uniform int u_bloomEnabled;     // 1 = subtle bloom + vignette
uniform int u_isHdScene;        // 1 when FBO is already native 4x HD Liquid Glass
uniform vec2 u_shakeOffset;     // normalized UV shake offset

in vec2 v_uv;
out vec4 fragColor;

float colorDiff(vec3 a, vec3 b) {
    vec3 d = abs(a - b);
    // Weighted perceptual distance (YCbCr-like)
    return dot(d, vec3(0.299, 0.587, 0.114)) + max(max(d.r, d.g), d.b) * 0.5;
}

vec3 sampleTexel(vec2 texelCoord) {
    vec2 clamped = clamp(texelCoord, vec2(0.0), u_sourceSize - vec2(1.0));
    return texelFetch(u_scene, ivec2(clamped), 0).rgb;
}

// Sharp-bilinear anti-shimmer filter for crisp retro pixels at any non-integer HiDPI scale
vec3 sampleSharpBilinear(vec2 uv) {
    vec2 texel = uv * u_sourceSize;
    vec2 fl = floor(texel);
    vec2 f = fract(texel);
    vec2 scale = max(u_outputSize / u_sourceSize, vec2(1.0));
    vec2 region = clamp((f - 0.5) * scale + 0.5, 0.0, 1.0);
    vec2 sampleUv = (fl + region) / u_sourceSize;
    return texture(u_scene, sampleUv).rgb;
}

// Edge-directed HD pixel-art upscaler (smooths stair-stepped diagonals while keeping crisp edges & text)
vec3 sampleModernHD(vec2 uv) {
    vec2 pos = uv * u_sourceSize - vec2(0.5);
    vec2 base = floor(pos);
    vec2 f = fract(pos);

    vec3 c00 = sampleTexel(base);
    vec3 c10 = sampleTexel(base + vec2(1.0, 0.0));
    vec3 c01 = sampleTexel(base + vec2(0.0, 1.0));
    vec3 c11 = sampleTexel(base + vec2(1.0, 1.0));

    float dMain = colorDiff(c00, c11);
    float dAnti = colorDiff(c10, c01);

    // Sharpen subpixel blend weights to preserve crisp pixel art silhouettes
    vec2 s = smoothstep(0.15, 0.85, f);

    // Diagonal edge-aware interpolation
    if (dMain + 0.06 < dAnti) {
        // Strong diagonal along (0,0)-(1,1)
        vec3 diag = mix(c00, c11, (s.x + s.y) * 0.5);
        float w = 1.0 - abs(s.x - s.y);
        vec3 bi = mix(mix(c00, c10, s.x), mix(c01, c11, s.x), s.y);
        return mix(bi, diag, w * 0.72);
    } else if (dAnti + 0.06 < dMain) {
        // Strong diagonal along (1,0)-(0,1)
        vec3 diag = mix(c10, c01, ((1.0 - s.x) + s.y) * 0.5);
        float w = 1.0 - abs((1.0 - s.x) - s.y);
        vec3 bi = mix(mix(c00, c10, s.x), mix(c01, c11, s.x), s.y);
        return mix(bi, diag, w * 0.72);
    }

    // Smooth non-diagonal transitions with anti-ringing sharpness
    vec2 crisp = smoothstep(0.28, 0.72, f);
    return mix(mix(c00, c10, crisp.x), mix(c01, c11, crisp.x), crisp.y);
}

vec3 computeSubtleBloom(vec2 uv) {
    vec2 px = 1.5 / u_sourceSize;
    vec3 sum = vec3(0.0);
    sum += texture(u_scene, uv + vec2(-px.x, -px.y)).rgb;
    sum += texture(u_scene, uv + vec2( px.x, -px.y)).rgb;
    sum += texture(u_scene, uv + vec2(-px.x,  px.y)).rgb;
    sum += texture(u_scene, uv + vec2( px.x,  px.y)).rgb;
    sum *= 0.25;
    float luma = dot(sum, vec3(0.299, 0.587, 0.114));
    float knee = smoothstep(0.58, 0.96, luma);
    return sum * knee * 0.20;
}

vec2 applyCrtCurvature(vec2 uv) {
    vec2 centered = uv * 2.0 - 1.0;
    vec2 offset = centered.yx / 5.5;
    centered = centered + centered * offset * offset;
    return centered * 0.5 + 0.5;
}

void main() {
    vec2 uv = v_uv + u_shakeOffset;

    if (u_profile == 2) {
        // CRT Retro Profile
        vec2 crtUv = applyCrtCurvature(uv);
        if (crtUv.x < 0.0 || crtUv.x > 1.0 || crtUv.y < 0.0 || crtUv.y > 1.0) {
            fragColor = vec4(0.0, 0.0, 0.0, 1.0);
            return;
        }
        // Mild chromatic aberration / phosphor convergence
        float ca = 0.0009;
        vec3 col;
        col.r = sampleSharpBilinear(crtUv + vec2(ca, 0.0)).r;
        col.g = sampleSharpBilinear(crtUv).g;
        col.b = sampleSharpBilinear(crtUv - vec2(ca, 0.0)).b;

        // Soft scanlines locked to 256 logical rows
        float scan = 0.88 + 0.12 * sin(crtUv.y * u_sourceSize.y * 6.2831853);
        // Subtle RGB aperture grille
        float grille = 0.95 + 0.05 * sin(gl_FragCoord.x * 2.0943951);
        col *= scan * grille;

        if (u_bloomEnabled == 1) {
            col += computeSubtleBloom(crtUv) * 1.15;
        }

        // CRT edge vignette
        vec2 edge = crtUv * (1.0 - crtUv);
        float vig = clamp(pow(edge.x * edge.y * 18.0, 0.22), 0.0, 1.0);
        col *= mix(0.75, 1.04, vig);

        fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        return;
    }

    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        fragColor = vec4(0.0, 0.0, 0.0, 1.0);
        return;
    }

    vec3 color = (u_isHdScene == 1)
        ? texture(u_scene, uv).rgb
        : ((u_profile == 0) ? sampleModernHD(uv) : sampleSharpBilinear(uv));

    if (u_bloomEnabled == 1 && u_profile == 0) {
        color += computeSubtleBloom(uv);
        // Subtle modern color pop & gentle corner vignette
        vec2 edge = uv * (1.0 - uv);
        float vig = clamp(pow(edge.x * edge.y * 22.0, 0.14), 0.0, 1.0);
        color *= mix(0.88, 1.02, vig);
    }

    fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;
