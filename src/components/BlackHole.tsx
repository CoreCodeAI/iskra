"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

/*
 * Gargantua-style black hole, ray-traced per pixel.
 * Photon paths are integrated with the Schwarzschild "Binet" acceleration
 *   a = -1.5 * h² * p / |p|⁵   (units: Schwarzschild radius = 1)
 * which bends light around the hole, so the far side of the accretion disk
 * is lensed into the arc above and below the shadow, plus a photon ring.
 */
const frag = (steps: number) => /* glsl */ `
precision highp float;
#define STEPS ${steps}
#define RIN 2.6
#define ROUT 10.5

uniform float uTime;
uniform float uExposure;
uniform vec2 uRes;
uniform vec2 uShift;
uniform vec3 uCamPos;
uniform mat3 uCamRot;
uniform float uTanHalf;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float a = hash(i), b = hash(i + vec2(1, 0)), c = hash(i + vec2(0, 1)), d = hash(i + vec2(1, 1));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.07 + 13.1; a *= 0.5; }
  return v;
}

vec4 disk(vec3 q, float r, vec3 dir) {
  float x = (r - RIN) / (ROUT - RIN);
  float phi = atan(q.z, q.x);
  // Keplerian differential rotation → fine spiral striations
  float ang = phi + uTime * 2.2 / pow(r, 1.5);
  vec2 sp = vec2(cos(ang), sin(ang)) * r;
  float n = fbm(sp * 1.15);
  float rings = 0.55 + 0.45 * sin(r * 16.0 + n * 5.0);
  float dens = n * (0.55 + 0.45 * rings);

  float edge = smoothstep(0.0, 0.06, x) * (1.0 - smoothstep(0.45, 1.0, x));
  float I = pow(RIN / r, 2.3);

  vec3 hot = vec3(1.0, 0.8, 0.5);
  vec3 warm = vec3(1.0, 0.36, 0.04);
  vec3 deep = vec3(0.45, 0.06, 0.01);
  vec3 c = mix(deep, warm, smoothstep(0.0, 0.55, 1.0 - x));
  c = mix(c, hot, pow(1.0 - x, 7.0));

  // mild relativistic beaming: side moving toward camera is brighter
  vec3 tang = normalize(vec3(-q.z, 0.0, q.x));
  float beam = 1.0 + 0.45 * dot(tang, -dir);

  float a = clamp(edge * (0.35 + 1.4 * dens) * (0.45 + I), 0.0, 1.0);
  return vec4(c * I * (0.4 + 1.6 * dens) * beam * 2.2, a);
}

vec3 sky(vec3 d) {
  vec2 sc = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0)));
  vec3 col = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float s = 140.0 + float(k) * 170.0;
    vec2 g = floor(sc * s);
    float h = hash(g + float(k) * 31.7);
    vec2 f = fract(sc * s) - 0.5;
    float star = step(0.994, h) * (1.0 - smoothstep(0.0, 0.32, length(f)));
    float tw = 0.6 + 0.4 * sin(uTime * (1.5 + h * 4.0) + h * 80.0);
    col += star * tw * mix(vec3(1.0, 0.85, 0.7), vec3(0.75, 0.85, 1.0), h) * (0.9 - float(k) * 0.4);
  }
  // faint violet nebula band
  float neb = fbm(sc * 2.2 + 4.0) * (1.0 - smoothstep(0.0, 0.45, abs(sc.y + 0.25 * sin(sc.x))));
  col += vec3(0.022, 0.01, 0.04) * neb * neb * neb * 2.0;
  return col;
}

void main() {
  vec2 ndc = (gl_FragCoord.xy / uRes) * 2.0 - 1.0;
  ndc -= uShift;
  float asp = uRes.x / uRes.y;
  vec3 v = normalize(uCamRot * vec3(ndc.x * asp * uTanHalf, ndc.y * uTanHalf, -1.0));
  vec3 p = uCamPos;
  vec3 hv = cross(p, v);
  float h2 = dot(hv, hv);

  vec3 col = vec3(0.0);
  float alpha = 0.0;
  bool captured = false;

  for (int i = 0; i < STEPS; i++) {
    float r = length(p);
    float dt = clamp(0.085 * r, 0.025, 2.2);
    vec3 prev = p;
    v += -1.5 * h2 * p / pow(r, 5.0) * dt;
    p += v * dt;

    if (prev.y * p.y < 0.0) {
      float t = prev.y / (prev.y - p.y);
      vec3 q = mix(prev, p, t);
      float rq = length(q.xz);
      if (rq > RIN && rq < ROUT) {
        vec4 d = disk(q, rq, normalize(v));
        col += (1.0 - alpha) * d.rgb * d.a;
        alpha += (1.0 - alpha) * d.a;
      }
    }
    if (length(p) < 1.0) { captured = true; break; }
    if (r > 70.0 && dot(p, v) > 0.0) break;
    if (alpha > 0.985) break;
  }

  if (!captured) col += (1.0 - alpha) * sky(normalize(v));

  // filmic exposure, keeps highlights soft instead of blinding
  col = 1.0 - exp(-col * uExposure);
  gl_FragColor = vec4(col, 1.0);
}
`;

export default function BlackHole({ className = "" }: { className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current!;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const small = window.innerWidth < 768;

    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    // ray-marching is per-pixel; render below native res and let bloom soften it
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5) * (small ? 0.6 : 0.75));
    host.appendChild(renderer.domElement);
    Object.assign(renderer.domElement.style, { width: "100%", height: "100%", display: "block" });

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const uniforms = {
      uTime: { value: 0 },
      uExposure: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uShift: { value: new THREE.Vector2(0.38, 0.04) },
      uCamPos: { value: new THREE.Vector3(0, 0, -30) },
      uCamRot: { value: new THREE.Matrix3() },
      uTanHalf: { value: Math.tan(THREE.MathUtils.degToRad(20)) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: "void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: frag(small ? 120 : 180),
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    scene.add(quad);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.6, 0.6);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    // camera rig (orbit around the hole)
    const rig = { el: 0.085, roll: -0.09, baseDist: 26 };
    const intro = { t: reduce ? 1 : 0, exposure: reduce ? 0.95 : 0 };

    const resize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      renderer.setSize(w, h, false);
      composer.setSize(w, h);
      const buf = renderer.getDrawingBufferSize(new THREE.Vector2());
      uniforms.uRes.value.copy(buf);
      bloom.resolution.set(buf.x / 2, buf.y / 2);
      const aspect = w / h;
      if (aspect > 1.15) {
        uniforms.uShift.value.set(0.4, 0.06);
        rig.baseDist = 26;
      } else {
        uniforms.uShift.value.set(0, 0.36);
        rig.baseDist = 26 / Math.max(aspect, 0.45);
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    const target = { x: 0, y: 0 };
    const cur = { x: 0, y: 0 };
    const onMove = (e: PointerEvent) => {
      target.x = (e.clientX / window.innerWidth) * 2 - 1;
      target.y = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener("pointermove", onMove);

    // intro: fall in from deep space while the disk ignites
    if (!reduce) {
      gsap.to(intro, { t: 1, duration: 3.4, ease: "expo.out", delay: 0.1 });
      gsap.to(intro, { exposure: 0.95, duration: 2.6, ease: "power2.out", delay: 0.2 });
    }

    // scroll: tilt above the disk and drift closer
    const scrollState = { p: 0 };
    const st = ScrollTrigger.create({
      trigger: host,
      start: "top top",
      end: "bottom top",
      scrub: true,
      onUpdate: (self) => (scrollState.p = self.progress),
    });

    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(host);

    const fwd = new THREE.Vector3();
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    const worldUp = new THREE.Vector3(0, 1, 0);

    let raf = 0;
    let last = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!visible) return;

      uniforms.uTime.value += reduce ? dt * 0.2 : dt;
      cur.x += (target.x - cur.x) * 0.035;
      cur.y += (target.y - cur.y) * 0.035;

      const el = rig.el + cur.y * 0.05 + scrollState.p * 0.32;
      const az = cur.x * 0.12;
      const d = THREE.MathUtils.lerp(rig.baseDist * 2.2, rig.baseDist, intro.t) * (1 - scrollState.p * 0.25);
      const cam = uniforms.uCamPos.value.set(Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, -Math.cos(az) * Math.cos(el) * d);

      fwd.copy(cam).multiplyScalar(-1).normalize();
      right.crossVectors(fwd, worldUp).normalize();
      up.crossVectors(right, fwd);
      // camera roll for a cinematic dutch angle
      const cr = Math.cos(rig.roll);
      const sr = Math.sin(rig.roll);
      const r2 = right.clone().multiplyScalar(cr).addScaledVector(up, sr);
      const u2 = up.clone().multiplyScalar(cr).addScaledVector(right, -sr);
      uniforms.uCamRot.value.set(r2.x, u2.x, -fwd.x, r2.y, u2.y, -fwd.y, r2.z, u2.z, -fwd.z);
      uniforms.uExposure.value = intro.exposure * (1 - scrollState.p * 0.37);

      composer.render();
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      ro.disconnect();
      io.disconnect();
      st.kill();
      composer.dispose();
      mat.dispose();
      quad.geometry.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={hostRef} className={className} aria-hidden />;
}
