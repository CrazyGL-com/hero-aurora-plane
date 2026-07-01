import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from 'react';
import CrazyGLWrapper, { useContent, useHeroAnimationFrame, createDeterministicRandom, useHeroReady, } from '@crazygl/core';
import metadata from './metadata.json';
import './style.css';
/* ─────────────────────────────────────────────────────────────────────────
   Aurora Plane — WebGL Aurora Veil

   Horizontal aurora bands modulated by FBM-warped vertical position.
   - Three bands at different y centers and color stops, drifting
     horizontally at different rates.
   - Each band is height-modulated by smooth noise so it ribbons.
   - Distant starfield underneath.
   - Top-down vertical gradient for sky depth.
   - Pointer drives a slight 3D tilt of the ribbon plane.
   ───────────────────────────────────────────────────────────────────────── */
const VERT = `#version 300 es
in vec2 a_position;
void main() { gl_Position = vec4(a_position, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float;
out vec4 outColor;

uniform vec2  u_resolution;
uniform float u_time;
uniform vec2  u_pointer;
uniform vec3  u_color1;
uniform vec3  u_color2;
uniform vec3  u_color3;
uniform vec3  u_bg;
uniform float u_intensity;
uniform float u_speed;
uniform float u_starSeed;

float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float noise2(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	float a = hash21(i);
	float b = hash21(i + vec2(1.0, 0.0));
	float c = hash21(i + vec2(0.0, 1.0));
	float d = hash21(i + vec2(1.0, 1.0));
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}

float fbm2(vec2 p) {
	float v = 0.0; float a = 0.5;
	for (int i = 0; i < 5; i++) { v += a * noise2(p); p *= 2.05; a *= 0.5; }
	return v;
}

// One aurora ribbon, returns intensity + color at the given uv.
float ribbon(vec2 uv, float yCenter, float yWidth, float t, float warpAmt, float xSpeed, float seed) {
	vec2 q = uv * vec2(0.6, 1.4);
	q.x += t * xSpeed;
	float warp = fbm2(q + seed);
	// Vertical centerline that wobbles with low-frequency noise.
	float center = yCenter + (warp - 0.5) * warpAmt;
	float dist = abs(uv.y - center);
	// Width modulated by another noise sample.
	float widthMod = 0.6 + 0.4 * fbm2(q * 1.4 + seed * 1.7);
	float w = yWidth * widthMod;
	// Soft falloff with vertical position; stronger at edges of ribbon.
	float intensity = exp(-pow(dist / max(w, 0.001), 2.0));
	return intensity;
}

float starfield(vec2 uv, float seed) {
	vec2 grid = floor(uv * 80.0);
	float r = hash21(grid + seed);
	if (r > 0.985) {
		vec2 cellUV = fract(uv * 80.0);
		float d = length(cellUV - vec2(0.5));
		return smoothstep(0.06, 0.0, d) * (0.4 + r);
	}
	return 0.0;
}

void main() {
	vec2 res = u_resolution;
	vec2 uv = gl_FragCoord.xy / res;
	float aspect = res.x / res.y;

	vec2 pointer = u_pointer - 0.5;

	// Sky gradient — denser at top.
	vec3 col = u_bg;
	col += u_color2 * 0.04 * smoothstep(0.0, 1.0, uv.y);
	col += u_color1 * 0.06 * smoothstep(1.0, 0.4, uv.y);

	// Stars (twinkle a bit with time).
	float twinkle = 0.5 + 0.5 * sin(u_time * 2.0 + uv.x * 50.0 + uv.y * 30.0);
	float stars = starfield(uv, u_starSeed) * (0.7 + 0.3 * twinkle);
	col += vec3(0.9, 0.92, 1.0) * stars * 0.6;

	// 3D tilt: shift ribbon y based on x position + pointer.
	float tilt = pointer.x * 0.08;
	vec2 ruv = vec2((uv.x - 0.5) * aspect, uv.y);
	ruv.y += ruv.x * tilt;
	ruv.y -= pointer.y * 0.04;

	float t = u_time * u_speed;

	// Three ribbons at different vertical centers + color stops.
	float r1 = ribbon(ruv, 0.55, 0.10, t, 0.16, 0.06, 1.7);
	float r2 = ribbon(ruv, 0.42, 0.07, t, 0.12, -0.04, 3.1);
	float r3 = ribbon(ruv, 0.66, 0.06, t, 0.10, 0.09, 5.7);

	col += u_color1 * r1 * u_intensity * 0.85;
	col += u_color2 * r2 * u_intensity * 0.75;
	col += u_color3 * r3 * u_intensity * 0.6;

	// Bright cores — narrower band where intensity peaks.
	col += vec3(1.0) * pow(r1, 4.0) * 0.25;
	col += vec3(1.0) * pow(r2, 4.0) * 0.18;

	// Top vignette + bottom darkening.
	col *= 1.0 - smoothstep(0.85, 1.0, uv.y) * 0.45;
	col *= 1.0 - smoothstep(0.0, 0.18, uv.y) * 0.35;

	// Soft horizontal band behind content for legibility.
	float contentBand = smoothstep(0.55, 0.0, abs(uv.y - 0.45 + 0.05)) *
	                    smoothstep(1.0, 0.2, abs(uv.x - 0.5));
	col = mix(col, col * 0.78, contentBand * 0.4);

	// Filmic grain.
	float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + u_time * 0.3) * 43758.5453);
	col += (g - 0.5) * 0.018;

	outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;
function parseHex(hex) {
    const h = hex.replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const n = parseInt(full, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const err = gl.getShaderInfoLog(s);
        gl.deleteShader(s);
        throw new Error(err || 'compile failed');
    }
    return s;
}
function AuroraPlaneHero(props) {
    const { size, input, seed, reducedMotion, color1 = '#3be0c8', color2 = '#a67bff', color3 = '#ff6fb7', backgroundColor = '#06061a', intensity = 1, speed = 0.45, } = props;
    const content = useContent(props);
    useHeroReady(props);
    const canvasRef = React.useRef(null);
    const glRef = React.useRef(null);
    const programRef = React.useRef(null);
    const uRef = React.useRef({});
    const starSeed = React.useMemo(() => {
        const rng = createDeterministicRandom(seed);
        return rng.range(0, 100);
    }, [seed]);
    React.useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas)
            return;
        const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
        if (!gl)
            return;
        glRef.current = gl;
        try {
            const program = gl.createProgram();
            gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
            gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
            gl.linkProgram(program);
            if (!gl.getProgramParameter(program, gl.LINK_STATUS))
                throw new Error('link');
            programRef.current = program;
            const buf = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
            const loc = gl.getAttribLocation(program, 'a_position');
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
            for (const name of [
                'u_resolution', 'u_time', 'u_pointer',
                'u_color1', 'u_color2', 'u_color3', 'u_bg',
                'u_intensity', 'u_speed', 'u_starSeed',
            ]) {
                uRef.current[name] = gl.getUniformLocation(program, name);
            }
            gl.useProgram(program);
        }
        catch {
            /* noop */
        }
    }, []);
    React.useEffect(() => {
        const canvas = canvasRef.current;
        const gl = glRef.current;
        if (!canvas || !gl)
            return;
        const dpr = Math.min(size.dpr, 2);
        const w = Math.max(1, Math.floor(size.width * dpr));
        const h = Math.max(1, Math.floor(size.height * dpr));
        if (canvas.width !== w)
            canvas.width = w;
        if (canvas.height !== h)
            canvas.height = h;
        gl.viewport(0, 0, w, h);
    }, [size.width, size.height, size.dpr]);
    useHeroAnimationFrame(props.rootRef, ({ elapsed }) => {
        const gl = glRef.current;
        const canvas = canvasRef.current;
        if (!gl || !canvas)
            return;
        const u = uRef.current;
        const [r1, g1, b1] = parseHex(color1);
        const [r2, g2, b2] = parseHex(color2);
        const [r3, g3, b3] = parseHex(color3);
        const [br, bg, bb] = parseHex(backgroundColor);
        const t = reducedMotion ? 0 : elapsed;
        gl.uniform2f(u.u_resolution, canvas.width, canvas.height);
        gl.uniform1f(u.u_time, t);
        gl.uniform2f(u.u_pointer, input.x, 1 - input.y);
        gl.uniform3f(u.u_color1, r1, g1, b1);
        gl.uniform3f(u.u_color2, r2, g2, b2);
        gl.uniform3f(u.u_color3, r3, g3, b3);
        gl.uniform3f(u.u_bg, br, bg, bb);
        gl.uniform1f(u.u_intensity, intensity);
        gl.uniform1f(u.u_speed, speed);
        gl.uniform1f(u.u_starSeed, starSeed);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
    return (_jsxs(_Fragment, { children: [_jsx("crazygl-stage", { style: { background: backgroundColor }, children: _jsx("canvas", { ref: canvasRef, className: "crazygl-aurora-plane-canvas", "aria-hidden": "true" }) }), _jsx("crazygl-content", { children: content.node })] }));
}
export default function AuroraPlane(props) {
    return _jsx(CrazyGLWrapper, { hero: AuroraPlaneHero, metadata: metadata, ...props });
}
export { metadata };
