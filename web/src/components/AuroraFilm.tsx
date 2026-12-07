"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import * as THREE from "three";

export type AuroraHandle = { setReveal: (v: number) => void };

const frag = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uReveal;
uniform vec2 uRes;
varying vec2 vUv;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float a = hash(i), b = hash(i + vec2(1, 0)), c = hash(i + vec2(0, 1)), d = hash(i + vec2(1, 1));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}

vec3 scene(vec2 uv, float t) {
  float asp = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * asp, uv.y);
  float cam = t * 0.045; // slow dolly to the right

  // sky
  vec3 col = mix(vec3(0.012, 0.016, 0.04), vec3(0.05, 0.03, 0.1), pow(uv.y, 1.5));

  // stars
  vec2 sg = floor(p * 140.0 + vec2(cam * 30.0, 0.0));
  float s = hash(sg);
  col += vec3(0.9, 0.9, 1.0) * step(0.9965, s) * (0.5 + 0.5 * sin(t * 3.0 + s * 50.0)) * smoothstep(0.35, 0.9, uv.y);

  // aurora curtains
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float x = p.x * (0.9 + fi * 0.35) + cam * (1.0 + fi * 0.3) + fi * 3.1;
    float band = 0.62 + fi * 0.07 + 0.09 * sin(x * 1.6 + t * 0.21 + fi) + 0.12 * (fbm(vec2(x * 0.8, t * 0.07 + fi)) - 0.5);
    float d = uv.y - band;
    float curtain = exp(-max(d, 0.0) * (5.5 - fi)) * smoothstep(-0.015, 0.03, d);
    float rays = 0.45 + 0.55 * fbm(vec2(x * 9.0, t * 0.35 + fi * 7.0));
    vec3 green = vec3(0.15, 1.0, 0.62);
    vec3 teal = vec3(0.1, 0.65, 0.95);
    vec3 pink = vec3(0.95, 0.3, 0.75);
    vec3 c = mix(mix(green, teal, fi * 0.5), pink, smoothstep(0.02, 0.32, d));
    col += c * curtain * rays * (0.55 - fi * 0.12);
  }

  // mountain ridges, far → near
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float spd = cam * (0.4 + fi * 0.55);
    float x = p.x * (1.2 + fi * 0.5) + spd + fi * 11.0;
    float h = 0.18 + 0.2 * (1.0 - fi / 4.0) + fbm(vec2(x, fi * 3.0)) * (0.32 - fi * 0.04) - fi * 0.075;
    float ridge = 1.0 - smoothstep(h - 0.002, h + 0.002, uv.y);
    float depth = fi / 3.0;
    vec3 rock = mix(vec3(0.07, 0.09, 0.16), vec3(0.01, 0.012, 0.02), depth);
    // snow lit by aurora on the ridge tops
    float snow = smoothstep(h - 0.07 - fbm(vec2(x * 6.0, 1.0)) * 0.05, h, uv.y);
    vec3 lit = mix(rock, vec3(0.45, 0.75, 0.72) * (0.9 - depth * 0.6), snow * (0.75 - depth * 0.45));
    // haze
    lit = mix(lit, vec3(0.06, 0.12, 0.16), (1.0 - depth) * 0.35);
    col = mix(col, lit, ridge);
  }

  // falling snow
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 q = p * (18.0 + fi * 14.0) + vec2(cam * 40.0 + sin(t * 0.5 + fi) * 2.0, t * (1.2 + fi * 0.8));
    vec2 g = floor(q);
    vec2 f = fract(q) - 0.5;
    float r = hash(g + fi * 17.0);
    float flake = step(0.86, r) * (1.0 - smoothstep(0.0, 0.08, length(f + vec2(r - 0.5, fract(r * 9.0) - 0.5) * 0.6)));
    col += flake * (0.35 + fi * 0.25);
  }
  return col;
}

void main() {
  vec2 uv = vUv;
  float t = uTime;
  vec3 col = scene(uv, t);

  // diffusion "denoise": blend noise → image, coarse to fine
  float r = clamp(uReveal, 0.0, 1.0);
  if (r < 0.999) {
    float cells = mix(12.0, 900.0, r * r);
    vec2 cs = cells * vec2(uRes.x / uRes.y, 1.0);
    vec2 cuv = (floor(uv * cs) + 0.5) / cs;
    vec3 coarse = scene(cuv, t);
    vec3 n = vec3(hash(uv * 800.0 + fract(t * 7.0)), hash(uv * 700.0 + fract(t * 5.0) + 3.0), hash(uv * 600.0 + fract(t * 3.0) + 7.0));
    vec3 noisy = mix(n * vec3(0.9, 0.6, 0.5), coarse, smoothstep(0.05, 0.75, r));
    col = mix(noisy, col, smoothstep(0.55, 1.0, r));
  }

  // grade
  vec2 v = uv - 0.5;
  col *= 1.0 - dot(v, v) * 1.1;
  col += (hash(uv * 999.0 + t) - 0.5) * 0.035;
  col = pow(col, vec3(0.92));
  gl_FragColor = vec4(col, 1.0);
}
`;

const AuroraFilm = forwardRef<AuroraHandle, { className?: string }>(function AuroraFilm({ className = "" }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const reveal = useRef({ value: 0 });

  useImperativeHandle(ref, () => ({
    setReveal: (v: number) => {
      reveal.current.value = v;
    },
  }));

  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    el.appendChild(renderer.domElement);
    Object.assign(renderer.domElement.style, { width: "100%", height: "100%", display: "block" });

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const uniforms = {
      uTime: { value: 4 },
      uReveal: reveal.current,
      uRes: { value: new THREE.Vector2(16, 9) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: frag,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    scene.add(quad);

    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h, false);
      uniforms.uRes.value.set(w, h);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    let visible = false;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(el);

    let raf = 0;
    let last = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!visible) return;
      uniforms.uTime.value += dt;
      renderer.render(scene, camera);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      mat.dispose();
      quad.geometry.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={host} className={className} />;
});

export default AuroraFilm;
