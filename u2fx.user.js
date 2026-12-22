// ==UserScript==
// @name         U2FX - NFSU2 Revived shader patcher
// @namespace    dangerdook.u2fx
// @version      0.26
// @description  Label-matched WGSL patches for car paint, glass, rain-on-glass and wet roads. Also dumps shaders.
// @match        https://nfsu2.xyz/*
// @run-at       document-start
// @noframes
// @grant        none
// @inject-into  page
// ==/UserScript==

(() => {
  'use strict';
  if (!('gpu' in navigator) || typeof GPUDevice === 'undefined') {
    console.warn('[u2fx] WebGPU not present in this context');
    return;
  }

  // =========================================================================
  // TUNE: edit these numbers, then reload. Stock values are in the comments.
  // =========================================================================
  /*TUNE_BEGIN*/
  const TUNE = {
    // --- Car paint (ps_274_vis) ---
    paintReflLod: 0.0,            // stock 0.18  cube mip for clearcoat reflection; lower = sharper mirror
    clearcoatGain: 1.35,          // stock 1.0   multiplies clearcoat Fresnel strength

    // --- Car glass (ps_274_vis, material 5) ---
    glassTint: [0.88, 0.94, 1.0], // stock [1,1,1]  colour of the see-through part (cool smoke)
    glassDark: [0.32, 0.70],      // stock [0.46, 0.88]  night/day transmission; lower = darker tint
    glassF0: [0.09, 0.15],        // stock [0.06, 0.11]  night/day face-on reflectivity
    glassFresnel: 0.90,           // stock 0.85  extra reflectivity at grazing angles
    glassReflGain: [0.82, 0.96],  // stock [0.58, 0.76]  night/day reflection brightness

    // --- Rain drops on windows (winter glass) ---
    dropLens: 1.8,                // stock 1.0   how strongly each drop refracts the scene behind it

    // --- Wet road reflections (vis ssr trace) ---
    puddleThresh: [0.62, 0.38],   // stock [0.74, 0.46]  light/heavy rain; lower = more puddles
    ssrSteps: [32, 48],           // stock [22, 32]  normal/high-quality ray steps (GPU cost!)

    // --- Reflection cubemap pre-blur (vis cube ibl mrt6) ---
    cubeBlur: 0.6,                // stock 1.0   blur kernel width; lower = crisper rough reflections

    // --- Screen-space reflections on cars (car-ssr patch) ---
    // These are LIVE: change with __u2fx.ssrSet({ strength: 0.5 }) - no reload needed.
    ssr: {
      enabled: 1,        // 0/1
      strength: 3,     // SSR confidence boost; 1 = normal, ~2 fills in faded hits; above ~2 changes nothing (full replace)
      gain: 0.85,         // brightness of SSR colour vs cubemap - tune if SSR looks too hot/dim
      startOffset: 0.33, // m; ray starts this far off the paint (avoids self-hits)
      maxDist: 80,     // m; longest reflection ray
      steps: 48,         // ray steps (max 48); more = fewer misses, more GPU
      thickness: 0.35,   // m; how "thick" scene depth is assumed (higher = fewer gaps, more smearing)
      maxCamDist: 60,  // m; cars further than this from the camera skip SSR
      lod: 1.9,          // HDR pyramid mip to sample; higher = blurrier reflection
      cap: 3,          // clamp on reflected HDR brightness (stops fireflies)
      cubeGain: 0.59,
      jitter: 0,       // per-pixel ray start noise (0..1); 0 = clean but can band, 1 = grainy     // stock 1.0  port's clearcoat cubemap lobe (outside garage); works with enabled: 0
      stockRefl: 0.08,    // stock 1.0  ORIGINAL 2004 cubemap reflection baked into the paint - the dominant one
      reflGain: 4.55,     // stock 1.0  brightness of the whole car reflection (SSR + cubemap)
      // Scatter: bright lights in the reflection get a soft halo (clearcoat glow)
      scatter: 1.4,      // halo strength on SSR reflections (0 = off)
      scatterLod: 3.3,   // how much blurrier the halo is than the reflection (mip levels)
      scatterThresh: 0.55,// brightness a light needs before it scatters
      cubeScatter: 0.75,  // halo strength on cubemap reflections (0 = off)
      // Body-locked reflection warp (moves with the car)
      wave: 0.012,        // panel waviness strength (0 = off); ~0.01 subtle, 0.05 wobbly
      waveFreq: 1.95,     // waves per metre
      peel: 0.0025,       // orange-peel strength (0 = off)
      peelFreq: 107,    // bumps per metre; when too fine to see, it turns into blur instead
      peelBlur: 0,
      peelFade: 4,     // how far peel stays visible before fading to blur (higher = farther, may shimmer)     // how much unresolved orange peel blurs reflections (mip levels per unit peel)
      shineWarp: 1.2,
      // Taillights with depth
      lampFx: 2,         // overall strength of the reshaped taillight glow (0 = stock lamps)
      tailLevel: 0.15,   // running/parking light brightness (stock 1)
      brakeLevel: 0.65,   // brake light brightness (stock 1)
      lampDepth: 0.044,  // m; how far the emitters sit behind the lens
      lampCell: 0.15,   // m; emitter spacing (small = LED grid, ~0.08 = bulb hotspots)
      lampStructure: 1,// how visible the individual emitters are (0 = even glow)
      lampAim: 4.3,      // how tightly the glow is aimed straight back (higher = dimmer at an angle)
      lampHeat: 1.5,     // how much on-axis cores shift toward orange-white
      // Incandescent bulbs (lampMode 1). Positions are car-local metres on ONE side; mirrored to the other.
      // Use debug: 12 to see each bulb's outline (coloured by number) over the lights while placing them.
      lampMode: 1,       // 0 = emitter grid, 1 = placed bulbs
      bulbCount: 2,      // bulbs per side (1-10)
      bulbScope: 0,      // 0 = bulbs on your car only (other cars use the grid), 1 = all cars
      bulbGlow: 1.65,     // size of the soft glow around each filament
      grooves: 1,        // grooved lens over the bulbs: 0 off, 1 vertical (shimmer moving left/right), 2 horizontal
      groovePeriod: 0.0065, // m; groove width
      grooveStrength: 1.35, // how far each groove bends the view (bulb stretch)
      grooveProfile: 1,  // 0 cylindrical flutes (smooth waves), 1 prism facets (stepped copies)
      // Lamp lens reflections (all lamps)
      lensRefl: 1.45,     // strength of real reflections on lamp lenses (0 = port's stock sheen only)
      lensF0: 0.08,      // face-on reflectivity of the plastic (grazing angles go to 1)
      lensHL: 0.9,       // streetlamp / headlight highlights on lenses
      lensBlur: 0.55,     // reflection blur on lenses (mip)
      bulb0y: 0.61, bulb0z: 0.545, bulb0r: 0.039, bulb0i: 1.7,
      bulb1y: 0.49, bulb1z: 0.545, bulb1r: 0.036, bulb1i: 2,
      bulb2y: 0.54, bulb2z: 0.6, bulb2r: 0.035, bulb2i: 1,
      bulb3y: 0.48, bulb3z: 0.6, bulb3r: 0.035, bulb3i: 1,
      bulb4y: 0.42, bulb4z: 0.6, bulb4r: 0.035, bulb4i: 1,
      bulb5y: 0.36, bulb5z: 0.6, bulb5r: 0.035, bulb5i: 1,
      bulb6y: 0.3, bulb6z: 0.6, bulb6r: 0.035, bulb6i: 1,
      bulb7y: 0.24, bulb7z: 0.6, bulb7r: 0.035, bulb7i: 1,
      bulb8y: 0.18, bulb8z: 0.6, bulb8r: 0.035, bulb8i: 1,
      bulb9y: 0.12, bulb9z: 0.6, bulb9r: 0.035, bulb9i: 1,
      // Position-aware cubemap
      parallax: 1,     // 0 = infinitely distant cubemap (stock), 1 = fully corrected
      proxyRadius: 25,   // m; rough distance to the surroundings (buildings, walls)
      groundDrop: 0.5,   // m; ground height below the capture point
      proxyCenter: 0,    // 0 = cubemap captured at your car, 1 = at the camera
      // Reflection history (temporal)
      history: 1,        // 0/1
      histMemory: 0.35,  // seconds a reflection lingers after SSR loses it
      histBlend: 0.3,    // how much each new frame counts (lower = smoother but more lag)
      histTol: 0.03,     // m; how close a body point must be to count as "the same spot" last frame    // ripple Custom Shine glow brightness with the wave/peel noise (0 = smooth)
      // Tinted base-coat layer under the clearcoat
      under: 0.1,        // strength (0 = off)
      underShift: 0.01,   // how far the under-reflection bends toward the surface normal (0..1)
      underLod: 1.3,     // blurriness (mip level)
      underDist: 29.5,   // m; how far away the soft screen sample looks
      // Dust & grime
      dirt: 0.5,         // full dirt amount (0 = off, 1 = filthy)
      dirtBuild: 20,     // minutes to build up to full; 0 = instantly. __u2fx.wash() resets
      dirtHeight: 0.35,  // m in car-local Z where dirt fades out; tune with debug: 4
      dirtScale: 2.5,    // splotch size (higher = smaller splotches)
      dirtRear: 0.8,     // extra dirt toward the back
      // Rain beads (the port's own effect)
      dropGain: 0,     // brightness (stock 1)
      dropDist: 5,     // visible-distance multiplier (stock 1 = fades out by ~9 m)
      dropWetMin: 0,   // >0 keeps some beads even when dry (0..1)
      flakeGain: 2.15,
      flakeDist: 5,    // stretches the port's flake fade (stock: gone by 7.2 m); higher = sparkle farther   // metallic flake sparkle (port's own; reflGain made them very bright). 0 = off
      // Ground bounce + horizon occlusion
      bounce: 1,       // fill light from the ground below (underglow, lit asphalt); 0 = off
      bounceLod: 3.1,    // blurriness of the ground sample (mip); low values shimmer as the camera moves
      bounceReach: 0.35,  // m added to the 0.6 m sampling ring around each panel
      horizon: 0.6,     // how much downward reflections are replaced by the ground (0 = stock sky-ish)
      // Highlights from real lights
      highlights: 1.65,   // strength (0 = off)
      hlShine: 750,      // sharpness on full-gloss paint (higher = tighter pinpoint)
      hlLamps: 1,        // streetlamps on/off
      hlBeams: 1,        // other cars' headlight beams on/off
      debug: 0,          // 0 off | 1 SSR | 2 magenta | 3 depth | 4 dirt | 5 under x4 | 6 under source | 7 highlights | 8 bounce | 9 history | 10 parallax | 11 lamp structure | 12 bulb outlines
    },
  };
  /*TUNE_END*/

  // WGSL needs float literals to look like floats.
  const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));

  // Injected into ps_274_vis. Group 3 is bound by the JS hooks below.
  // Uses LAST frame's HDR pyramid + linear depth (the car is drawn before this
  // frame's are built), reprojected with the port's own prevVpRel matrix.
  const CAR_SSR_WGSL = /* wgsl */ `
// ---- u2fx car SSR ----
struct U2fxLight { pr: vec4f, ck: vec4f }
struct U2fxBeam  { m: mat4x4f, col: vec4f, org: vec4f }   // car headlight cones
struct U2fxLamp  { pr: vec4f, cd: vec4f }                 // streetlamps: pos + radius, colour
struct U2fxCar   { posW: vec4f, fwdL: vec4f, lamps: vec4f }
struct U2fxVis {           // prefix of the port's VisU uniform (byte offsets match)
  res: vec4f, halfRes: vec4f, qtrRes: vec4f,
  counts: vec4u,           // 48: x = flags
  env0: vec4f,             // 64: wetness, rain, cover, day
  env1: vec4f,             // 80: sunset, clock, nos_blur, speed
  misc: vec4f,             // 96: frameIdx, hizMips, isHdr, invAspect
  padHdr: vec4f,           // 112: postStride, hasNativeZ, dt, consoleGamma
  pad: array<vec4f, 16>,   // 128..384
  prevVpRel: mat4x4f,      // 384: camera-relative world -> previous-frame clip
  cam: vec4f,              // 448
  sunDir: vec4f, fogCol: vec4f,
  carPos: vec4f,           // 496: player car xyz, radius
  carFwd: vec4f,
  tone: vec4f,             // 528: w = camera cut
  coverBox: vec4f,         // 544
  coverMeta: vec4u,        // 560
  lights: array<U2fxLight, 24>, // 576
  beams: array<U2fxBeam, 8>,    // 1344  (count = counts.z)
  lamps: array<U2fxLamp, 16>,   // 2112  (count = counts.w)
  cars: array<U2fxCar, 12>,     // 2624
  cubeX: vec4f,           // 3200: cubemap +X world axis, w = valid
  cubeY: vec4f,           // 3216
  cubeZ: vec4f,           // 3232
  tint: vec4f,            // 3248
}
// a: enabled, strength, gain, startOffset   b: maxDist, steps, thickness, maxCamDist
// c: lod, cap, cubeGain, jitter                  d: debug mode, stockRefl, reflGain, -
// e: scatter, scatterLod, scatterThresh, cubeScatter   f: peel, peelFreq, wave, waveFreq
// g: under, underShift, underLod, underDist            h: dirtNow, dirtHeight, dirtScale, dirtRear
// i: dropGain, dropDist, dropWetMin, flakeGain
// j: bounce, bounceLod, bounceReach, horizon          k: highlights, hlShine, hlLamps, hlBeams
// l: shineWarp, peelBlur, peelFade, flakeDist                  m: history on, memory (s), blend, match tolerance (m)
// n: parallax strength, proxy radius (m), ground drop (m), proxy centre (0 car, 1 camera)
// o: lampFx, tailLevel, brakeLevel, lampDepth (m)      p: cell size (m), structure, collimation, core heat
// q: lamp mode (0 grid, 1 bulbs), bulb count, scope (0 my car, 1 all), glow   bulbs[i]: y (m, mirrored), z (m), radius (m), brightness
// r: lens grooves (0 off, 1 vertical, 2 horizontal), groove period (m), groove strength, profile (0 cylindrical, 1 prism)
// s: lens reflection strength, lens F0, lens highlight strength, lens blur
struct U2fxP { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h: vec4f, i: vec4f, j: vec4f, k: vec4f, l: vec4f, m: vec4f, n: vec4f, o: vec4f, p: vec4f, q: vec4f, r: vec4f, s: vec4f, bulbs: array<vec4f, 10> }
@group(3) @binding(0) var<uniform> U2V: U2fxVis;
@group(3) @binding(1) var u2fxSmp: sampler;
@group(3) @binding(2) var u2fxHiz: texture_2d<f32>;
@group(3) @binding(3) var u2fxPyr: texture_2d<f32>;
@group(3) @binding(4) var<uniform> U2P: U2fxP;
// Reflection history (ping-pong, swapped every frame by the script)
@group(3) @binding(5) var u2fxHistInC: texture_2d<f32>;                        // last frame: rgb = reflection, a = confidence
@group(3) @binding(6) var u2fxHistInP: texture_2d<f32>;                        // last frame: xyz = car-local point, w = distance
@group(3) @binding(7) var u2fxHistOutC: texture_storage_2d<rgba16float, write>;
@group(3) @binding(8) var u2fxHistOutP: texture_storage_2d<rgba32float, write>;
var<private> U2FX_DBG: vec4f;  // debug colour from the SSR path (a > 0 = set)
var<private> U2FX_FRAG: vec2f;     // this fragment's pixel (set in the car shader's main)
var<private> U2FX_HAS_FRAG: bool;
var<private> U2FX_LPOS: vec3f;     // car-local position of this fragment
var<private> U2FX_LFW: f32;

fn u2fx_prev_clip(p: vec3f) -> vec4f { return U2V.prevVpRel * vec4f(p, 1.0); }
fn u2fx_uv(c: vec4f) -> vec2f {
  let ndc = c.xy / c.w;
  return vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
}
fn u2fx_in_garage() -> bool { return (u32(max(psc(24u).x, 0.0) + 0.25) & 4u) != 0u; }

// Removes part of the ORIGINAL 2004 cubemap reflection (the dominant one) from the stock lighting.
// gb = stock result, noenv = same maths with the cubemap sample zeroed.
fn u2fx_stock(lit_in: vec3f, gb: vec3f, noenv: vec3f, shine: vec3f, lpos: vec3f, lfw: f32) -> vec3f {
  var lit = lit_in;
  // Custom Shine glow (per-vertex highlight colour): ripple its brightness with the same body-locked noise as the reflections
  let S = U2P.l.x;
  let F = U2P.f;
  if (S > 0.0 && (F.z > 0.0 || F.x > 0.0)) {
    var nz = 0.0;
    if (F.z > 0.0) {
      let fw = 1.0 - smoothstep(0.2, 0.5, lfw * F.w);
      nz += u2fx_vnoise3(lpos * F.w + vec3f(3.1, 7.7, 1.3)).x * min(F.z * 25.0, 1.5) * fw;
    }
    if (F.x > 0.0) {
      let fd = u2fx_peel_fades(lfw, F.y);
      nz += u2fx_peel(lpos, F.y, fd.x, fd.y).x * min(F.x * 100.0, 1.5) * 0.6;
    }
    lit += max(shine, vec3f(0.0)) * clamp(nz * S, -0.9, 2.0);
  }
  if (u2fx_in_garage()) { return lit; }
  let keep = clamp(U2P.d.y, 0.0, 1.0);
  return lit - max(gb - noenv, vec3f(0.0)) * (1.0 - keep);
}

// Debug 3: does last frame's captured depth agree with this car's own distance? (stand still to test)
// green = match, red = stored depth further than the car, blue = nearer, dark red = no depth captured
fn u2fx_depth_dbg(rel: vec3f) -> vec3f {
  let hd = textureDimensions(u2fxHiz, 0);
  if (hd.x < 2u) { return vec3f(0.6, 0.0, 0.0); }
  let c = u2fx_prev_clip(rel);
  if (c.w <= 0.05) { return vec3f(0.3, 0.3, 0.3); }
  let uv = u2fx_uv(c);
  let sz = textureLoad(u2fxHiz, clamp(vec2i(uv * vec2f(hd)), vec2i(0), vec2i(hd) - vec2i(1)), 0).x;
  let d = sz - c.w;
  let m = 1.0 - smoothstep(0.3, 1.2, abs(d));
  return vec3f(saturate(d * 0.5), m, saturate(-d * 0.5)) * 1.3;
}

// Debug overrides applied to the final car colour.
fn u2fx_hue(h: f32) -> vec3f { return saturate(abs(fract(vec3f(h) + vec3f(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0); }
// Bulb outlines (colour = bulb number, same colours as the tuner) drawn over the car as it normally looks
fn u2fx_bulb_overlay(lit: vec3f, lp: vec3f) -> vec3f {
  var col = lit;
  let nb = clamp(i32(U2P.q.y + 0.5), 0, 10);
  for (var b = 0; b < 10; b++) {
    if (b >= nb) { break; }
    let Bb = U2P.bulbs[b];
    let d = length(vec2f(abs(lp.y), lp.z) - Bb.xy);
    let r = max(Bb.z, 0.003);
    if (abs(d - r) < 0.0025) { col = u2fx_hue(f32(b) / 10.0) * 1.6; }
    if (d < 0.0035) { col = vec3f(1.6); }
  }
  return col;
}

fn u2fx_debug(lit: vec3f) -> vec3f {
  let m = U2P.d.x;
  if (m > 11.5) { return select(lit, u2fx_bulb_overlay(lit, U2FX_LPOS), dot(U2FX_LPOS, U2FX_LPOS) > 0.0); }   // 12: bulb outlines
  if (m > 1.5 && m < 2.5) { return lit * vec3f(1.0, 0.15, 1.0) + vec3f(0.6, 0.0, 0.6); }   // 2: whole car magenta
  if (m > 3.5) { return select(vec3f(0.0), U2FX_DBG.rgb, U2FX_DBG.a > 1.5); }   // 4-6: paint-only views
  if (m > 0.5) {                                                                  // 1 / 3: colours from the SSR path
    if (U2FX_DBG.a > 0.0) { return U2FX_DBG.rgb; }
    return vec3f(0.0, 0.0, 1.2);                                                  // blue: PBR reflection path never reached
  }
  return lit;
}

fn u2fx_hash3(p: vec3f) -> vec3f {
  var q = fract(p * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + vec3f(33.33));
  return fract((q.xxy + q.yxx) * q.zyx);
}
// Smooth 3D value noise, vec3 output in [-1, 1]
fn u2fx_vnoise3(p: vec3f) -> vec3f {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(u2fx_hash3(i), u2fx_hash3(i + vec3f(1.0, 0.0, 0.0)), u.x),
              mix(u2fx_hash3(i + vec3f(0.0, 1.0, 0.0)), u2fx_hash3(i + vec3f(1.0, 1.0, 0.0)), u.x), u.y);
  let b = mix(mix(u2fx_hash3(i + vec3f(0.0, 0.0, 1.0)), u2fx_hash3(i + vec3f(1.0, 0.0, 1.0)), u.x),
              mix(u2fx_hash3(i + vec3f(0.0, 1.0, 1.0)), u2fx_hash3(i + vec3f(1.0, 1.0, 1.0)), u.x), u.y);
  return mix(a, b, u.z) * 2.0 - vec3f(1.0);
}
// 3D gradient noise with analytic derivatives: x = height (~-1..1), yzw = slope.
// Quintic blend hides the lattice that value noise shows.
fn u2fx_grad(p: vec3f) -> vec3f { return normalize(u2fx_hash3(p) * 2.0 - vec3f(1.0) + vec3f(1e-4)); }
fn u2fx_gnoised(x: vec3f) -> vec4f {
  let i = floor(x);
  let f = fract(x);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  let ga = u2fx_grad(i);
  let gb = u2fx_grad(i + vec3f(1.0, 0.0, 0.0));
  let gc = u2fx_grad(i + vec3f(0.0, 1.0, 0.0));
  let gd = u2fx_grad(i + vec3f(1.0, 1.0, 0.0));
  let ge = u2fx_grad(i + vec3f(0.0, 0.0, 1.0));
  let gf = u2fx_grad(i + vec3f(1.0, 0.0, 1.0));
  let gg = u2fx_grad(i + vec3f(0.0, 1.0, 1.0));
  let gh = u2fx_grad(i + vec3f(1.0, 1.0, 1.0));
  let va = dot(ga, f);
  let vb = dot(gb, f - vec3f(1.0, 0.0, 0.0));
  let vc = dot(gc, f - vec3f(0.0, 1.0, 0.0));
  let vd = dot(gd, f - vec3f(1.0, 1.0, 0.0));
  let ve = dot(ge, f - vec3f(0.0, 0.0, 1.0));
  let vf = dot(gf, f - vec3f(1.0, 0.0, 1.0));
  let vg = dot(gg, f - vec3f(0.0, 1.0, 1.0));
  let vh = dot(gh, f - vec3f(1.0, 1.0, 1.0));
  let k0 = va - vb - vc + vd;
  let k1 = va - vc - ve + vg;
  let k2 = va - vb - ve + vf;
  let k3 = -va + vb + vc - vd + ve - vf - vg + vh;
  let v = va + u.x * (vb - va) + u.y * (vc - va) + u.z * (ve - va)
        + u.x * u.y * k0 + u.y * u.z * k1 + u.z * u.x * k2 + u.x * u.y * u.z * k3;
  let g = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.z * (ge - ga)
        + u.x * u.y * (ga - gb - gc + gd) + u.y * u.z * (ga - gc - ge + gg) + u.z * u.x * (ga - gb - ge + gf)
        + u.x * u.y * u.z * (-ga + gb + gc - gd + ge - gf - gg + gh)
        + du * (vec3f(vb - va, vc - va, ve - va)
                + u.yzx * vec3f(k0, k1, k2)
                + u.zxy * vec3f(k2, k0, k1)
                + u.yzx * u.zxy * k3);
  return vec4f(v * 1.8, g);
}
// Two octaves of bumps for orange peel: returns (height, slope)
// w1/w2 = how visible each octave is (each fades separately with distance)
fn u2fx_peel(lpos: vec3f, freq: f32, w1: f32, w2: f32) -> vec4f {
  var o = vec4f(0.0);
  if (w1 > 0.0) {
    let a = u2fx_gnoised(lpos * freq + vec3f(17.3, 5.1, 11.9));
    o += vec4f(a.x * 0.7, a.yzw * 0.7) * w1;
  }
  if (w2 > 0.0) {
    let b = u2fx_gnoised(lpos * (freq * 2.17) + vec3f(4.7, 13.3, 8.1));
    o += vec4f(b.x * 0.3, b.yzw * (0.3 * 2.17 * 0.6)) * w2;
  }
  return o;
}
// Per-octave visibility: 1 when bumps cover several pixels, 0 when sub-pixel. peelFade pushes it farther away.
fn u2fx_peel_fades(lfw: f32, freq: f32) -> vec2f {
  let k = max(U2P.l.z, 0.05);
  let x = lfw * freq / k;
  return vec2f(1.0 - smoothstep(0.08, 0.45, x), 1.0 - smoothstep(0.08, 0.45, x * 2.17));
}

// Body-locked reflection warp: large panel waviness + fine orange peel (blurs instead when it would alias)
var<private> U2FX_BLUR: f32;     // extra mip blur from orange peel too fine to resolve (set in u2fx_warp)
fn u2fx_warp(lpos: vec3f, lfw: f32) -> vec3f {
  let F = U2P.f;
  var w = vec3f(0.0);
  U2FX_BLUR = 0.0;
  if (F.z > 0.0) {
    let fade = 1.0 - smoothstep(0.2, 0.5, lfw * F.w);
    w += u2fx_vnoise3(lpos * F.w + vec3f(3.1, 7.7, 1.3)) * (F.z * fade);
  }
  if (F.x > 0.0) {
    let fd = u2fx_peel_fades(lfw, F.y);
    if (fd.x + fd.y > 0.0) { w -= u2fx_peel(lpos, F.y, fd.x, fd.y).yzw * (F.x * 0.8); }   // bend by the bump slope
    // Bumps smaller than a pixel still scatter light: turn the unresolved part into blur
    U2FX_BLUR = (1.0 - 0.6 * fd.x - 0.4 * fd.y) * F.x * max(U2P.l.y, 0.0);
  }
  return w;
}
// Extra light added by "scatter": the part of a blurrier copy that is above the brightness threshold.
fn u2fx_scatter_pyr(uv: vec2f, lod: f32) -> vec3f {
  let E = U2P.e;
  if (E.x <= 0.0) { return vec3f(0.0); }
  let top = f32(textureNumLevels(u2fxPyr)) - 1.0;
  let w1 = textureSampleLevel(u2fxPyr, u2fxSmp, uv, min(lod + E.y, top)).rgb;
  let w2 = textureSampleLevel(u2fxPyr, u2fxSmp, uv, min(lod + E.y + 1.5, top)).rgb;
  let wide = w1 * 0.6 + w2 * 0.4;
  return max(wide - vec3f(E.z), vec3f(0.0)) * E.x;
}

// Tinted base-coat layer seen through the clearcoat: soft, paint-coloured, bent toward the normal, strongest face-on.
fn u2fx_under(rel: vec3f, rw: vec3f, n: vec3f, r_dir: vec3f, tint: vec3f, gloss: f32, f5: f32, in_garage: bool) -> vec3f {
  let G = U2P.g;
  if (G.x <= 0.0 || gloss <= 0.0) { return vec3f(0.0); }
  let ctop = f32(textureNumLevels(tex0)) - 1.0;
  let cube_u = textureSampleLevel(tex0, smp0, r_dir, min(G.z + 1.0, ctop)).rgb;
  var col = cube_u;
  var src = 0.0;   // 0 = cubemap, 1 = screen
  let pd = textureDimensions(u2fxPyr, 0);
  if (!in_garage && pd.x >= 2u && U2P.a.x > -0.5) {
    let ru = normalize(mix(rw, n, G.y));
    let c = u2fx_prev_clip(rel + ru * G.w);
    if (c.w > 0.1) {
      let uv = u2fx_uv(c);
      let ef = smoothstep(0.0, 0.1, uv.x) * smoothstep(1.0, 0.9, uv.x) * smoothstep(0.0, 0.1, uv.y) * smoothstep(1.0, 0.9, uv.y);
      if (ef > 0.0) {
        let top = f32(textureNumLevels(u2fxPyr)) - 1.0;
        let sc = textureSampleLevel(u2fxPyr, u2fxSmp, clamp(uv, vec2f(0.0), vec2f(1.0)), min(G.z, top)).rgb * U2P.a.z;
        col = mix(col, min(sc, vec3f(U2P.c.y)), ef);
        src = ef;
      }
    }
  }
  let tl = max(max(tint.r, tint.g), tint.b);
  let hue = tint / max(tl, 0.05);                    // paint hue at full brightness
  let outc = col * hue * (G.x * gloss * (1.0 - 0.85 * f5));
  let m = U2P.d.x;
  if (m > 4.5 && m < 5.5) { U2FX_DBG = vec4f(outc * 4.0, 2.0); }                         // 5: under-layer x4
  if (m > 5.5) { U2FX_DBG = vec4f(mix(vec3f(0.1, 0.2, 1.2), vec3f(0.1, 1.2, 0.2), src), 2.0); } // 6: blue = cubemap, green = screen
  return outc;
}

// Dust & grime: low panels + rear, splotchy, scene-lit, washed off by rain. Covers reflections.
fn u2fx_dirt(col: vec3f, c_cap: vec3f, alb: vec3f, lpos: vec3f, n: vec3f, wet: f32) -> vec3f {
  let H = U2P.h;
  if (H.x <= 0.0 || u2fx_in_garage()) { return col; }
  let low = 1.0 - smoothstep(H.y - 0.35, H.y + 0.25, lpos.z);
  let rear = 1.0 + H.w * saturate(-lpos.x * 0.5);
  let side = 0.6 + 0.4 * (1.0 - abs(n.z));
  let blot = u2fx_vnoise3(lpos * H.z).x * 0.5 + 0.5;
  let grain = u2fx_vnoise3(lpos * H.z * 7.0 + vec3f(9.1, 2.7, 5.3)).y * 0.5 + 0.5;
  var d = saturate(low * rear * side * (0.55 + 0.75 * blot) - 0.15 + 0.25 * grain);
  d = saturate(d * H.x + H.x * 0.12 * blot);        // plus a light film over the whole car
  d *= 1.0 - 0.85 * smoothstep(0.15, 0.7, wet);      // rain washes it off
  if (U2P.d.x > 3.5 && U2P.d.x < 4.5) { U2FX_DBG = vec4f(vec3f(d), 2.0); }
  let light = min(c_cap / max(alb, vec3f(0.04)), vec3f(4.0));
  let dl = dot(light, vec3f(0.299, 0.587, 0.114));
  return mix(col, vec3f(0.30, 0.27, 0.22) * dl, d);
}

var<private> U2FX_BELOW: vec4f;  // blurred ground next to this pixel (rgb, weight); set in u2fx_refl

// Blurred colour of the ground around this surface point, from last frame's screen.
// Averages a ring of 8 samples so it doesn't flip on/off as the camera moves; samples hidden
// behind something well in front of them (usually this car's own body) are thrown out.
// w = how much to trust it (0 = nothing usable).
fn u2fx_below(rel: vec3f, n: vec3f) -> vec4f {
  let J = U2P.j;
  let pd = textureDimensions(u2fxPyr, 0);
  let hd = textureDimensions(u2fxHiz, 0);
  if (pd.x < 2u || hd.x < 2u || U2P.a.x < -0.5) { return vec4f(0.0); }
  let hmax = vec2i(hd) - vec2i(1);
  let top = f32(textureNumLevels(u2fxPyr)) - 1.0;
  let lod = min(J.y, top);
  let R = 0.6 + max(J.z, 0.0);
  let nl = length(n.xy);
  let nd = select(vec2f(0.0), n.xy / max(nl, 1e-4), nl > 0.05);
  var acc = vec3f(0.0);
  var wsum = 0.0;
  var hits = 0.0;
  for (var k = 0; k < 8; k++) {
    let a = f32(k) * 0.78539816;
    let d = vec2f(cos(a), sin(a));
    let c = u2fx_prev_clip(rel + vec3f(d * R, -0.25));
    if (c.w <= 0.1) { continue; }
    let uv = u2fx_uv(c);
    if (any(uv < vec2f(0.01)) || any(uv > vec2f(0.99))) { continue; }
    let sz = textureLoad(u2fxHiz, clamp(vec2i(uv * vec2f(hd)), vec2i(0), hmax), 0).x;
    if (sz < c.w - (0.8 + 0.03 * c.w)) { continue; }            // blocked by the car body (or anything well in front)
    let wd = select(1.0, 0.35 + 0.65 * saturate(dot(d, nd)), nl > 0.05);  // favour ground on the side the panel faces
    acc += textureSampleLevel(u2fxPyr, u2fxSmp, uv, lod).rgb * wd;
    wsum += wd;
    hits += 1.0;
  }
  if (wsum <= 0.0) { return vec4f(0.0); }
  return vec4f(min(acc / wsum * U2P.a.z, vec3f(U2P.c.y)), smoothstep(0.0, 2.0, hits));
}

// Ground bounce: paint picks up the colour of what's beneath it (underglow, lit asphalt)
fn u2fx_bounce(n: vec3f, alb: vec3f, in_garage: bool) -> vec3f {
  let J = U2P.j;
  if (J.x <= 0.0 || in_garage) { return vec3f(0.0); }
  let w = saturate(0.55 - n.z * 0.9) * U2FX_BELOW.w;
  let outc = alb * U2FX_BELOW.rgb * (J.x * w);
  if (U2P.d.x > 7.5) { U2FX_DBG = vec4f(outc * 3.0, 2.0); }     // 8: bounce only
  return outc;
}

// Clearcoat highlight from one light direction (normalised Blinn-Phong with Schlick Fresnel)
fn u2fx_spec(n: vec3f, v: vec3f, l: vec3f, shine: f32) -> f32 {
  let ndl = dot(n, l);
  if (ndl <= 0.0) { return 0.0; }
  let h = normalize(l + v);
  let ndh = max(dot(n, h), 0.0);
  let ldh = max(dot(l, h), 0.0);
  let om = 1.0 - ldh;
  let F = 0.04 + 0.96 * om * om * om * om * om;
  return pow(ndh, shine) * ((shine + 8.0) * 0.0398) * F * ndl;
}

// Sharp highlights from the port's streetlamp list and car headlight beams
fn u2fx_highlights(rel: vec3f, n: vec3f, gloss: f32) -> vec3f {
  let K = U2P.k;
  if (K.x <= 0.0 || U2P.a.x < -0.5 || gloss <= 0.0 || u2fx_in_garage()) { return vec3f(0.0); }
  let wpos = rel + U2V.cam.xyz;
  let dist = length(rel);
  if (dist < 0.05) { return vec3f(0.0); }
  let v = -rel / dist;
  let shine = mix(40.0, max(K.y, 40.0), saturate(gloss));
  var acc = vec3f(0.0);
  if (K.z > 0.5) {
    let nl = min(U2V.counts.w, 16u);
    for (var i = 0u; i < nl; i++) {
      let L = U2V.lamps[i];
      let to_l = L.pr.xyz - wpos;
      let d2 = dot(to_l, to_l);
      let r = clamp(L.pr.w * 0.72, 10.0, 32.0);
      if (d2 >= r * r || d2 < 0.04) { continue; }
      let d = sqrt(d2);
      let att = (1.0 - smoothstep(r * 0.35, r, d)) / (1.0 + d2 * 0.015);
      acc += L.cd.rgb * (u2fx_spec(n, v, to_l / d, shine) * att);
    }
  }
  if (K.w > 0.5) {
    let nb = min(U2V.counts.z, 8u);
    for (var i = 0u; i < nb; i++) {
      let B = U2V.beams[i];
      let q = B.m * vec4f(wpos, 1.0);
      if (q.w <= 0.35 || q.w >= 55.0) { continue; }
      let u = q.xy / q.w;
      if (abs(u.x) > 1.05 || abs(u.y) > 1.05) { continue; }
      let to_l = B.org.xyz - wpos;
      let dl = length(to_l);
      if (dl < 0.3) { continue; }
      let cone = 1.0 - smoothstep(0.45, 1.0, length(u));
      let att = cone / (1.0 + (q.w / 11.0) * (q.w / 11.0)) * (1.0 - smoothstep(32.0, 55.0, q.w));
      acc += B.col.rgb * (u2fx_spec(n, v, to_l / dl, shine) * att);
    }
  }
  let outc = acc * (K.x * gloss);
  if (U2P.d.x > 6.5 && U2P.d.x < 7.5) { U2FX_DBG = vec4f(outc * 2.0, 2.0); }   // 7: highlights only
  return outc;
}

var<private> U2FX_PC: f32;   // parallax status for debug 10: 1 applied, 2 no basis, 3 basis mismatch, 0 off
fn u2fx_cube_dir(w: vec3f) -> vec3f { return vec3f(dot(w, U2V.cubeX.xyz), dot(w, U2V.cubeY.xyz), dot(w, U2V.cubeZ.xyz)); }
// Trace the reflection ray against a proxy of the surroundings (sphere + ground plane around the
// cubemap's capture point) and return the cubemap direction toward where it lands.
fn u2fx_parallax(rel: vec3f, rw: vec3f, r_dir: vec3f, rw_ref: vec3f, in_garage: bool) -> vec4f {
  let N = U2P.n;
  U2FX_PC = 0.0;
  if (N.x <= 0.0 || in_garage || U2P.a.x < -0.5) { return vec4f(0.0); }
  if (U2V.cubeX.w < 0.5) { U2FX_PC = 2.0; return vec4f(0.0); }
  // Only trust the basis if it reproduces this shader's own cubemap direction
  let chk = u2fx_cube_dir(rw_ref);
  if (dot(chk, r_dir) < 0.95 * length(chk)) { U2FX_PC = 3.0; return vec4f(0.0); }
  var c_rel = vec3f(0.0);                                                // capture point, camera-relative
  if (N.w < 0.5 && U2V.carPos.w > 0.0) { c_rel = U2V.carPos.xyz - U2V.cam.xyz; }
  let p = rel - c_rel;
  var t = 1e9;
  if (rw.z < -1e-3) { t = (-max(N.z, 0.0) - p.z) / rw.z; }                // ground plane below the capture point
  let R = max(N.y, 1.0);
  let b = dot(p, rw);
  let disc = b * b - (dot(p, p) - R * R);
  if (disc > 0.0) { t = min(t, -b + sqrt(disc)); }                       // sphere of radius R
  if (!(t > 0.0) || t > 1e8) { return vec4f(0.0); }
  let dw = normalize(mix(rw, normalize(p + rw * t), saturate(N.x)));
  U2FX_PC = 1.0;
  return vec4f(normalize(u2fx_cube_dir(dw)), 1.0);
}

// ---- Taillights with depth ----
var<private> U2FX_VLOC: vec4f;   // view direction in car-local space (w = valid)
var<private> U2FX_NLOC: vec3f;   // surface normal in car-local space (toward viewer)
// Car rotation from screen derivatives: d(world) = R * d(local) for a rigid car, so R maps the
// local tangent frame onto the world one; the view direction is then taken into local space.
// Must be called in uniform control flow (uses derivatives).
fn u2fx_local_view(rel: vec3f, lp: vec3f) {
  let dWx = dpdx(rel);
  let dWy = dpdy(rel);
  let dLx = dpdx(lp);
  let dLy = dpdy(lp);
  let cl0 = cross(dLx, dLy);
  let s = 1.0 / max(length(cl0), 1e-20);
  let cl = cl0 * s;
  let cw = cross(dWx, dWy) * s;
  let det = dot(dLx, cross(dLy, cl));
  U2FX_VLOC = vec4f(0.0);
  if (abs(det) < 1e-16 || length(rel) < 0.01) { return; }
  let r0 = cross(dLy, cl) / det;
  let r1 = cross(cl, dLx) / det;
  let r2 = cross(dLx, dLy) / det;
  let vw = -normalize(rel);
  let vl = r0 * dot(dWx, vw) + r1 * dot(dWy, vw) + r2 * dot(cw, vw);
  let ll = length(vl);
  if (!(ll > 1e-6)) { return; }
  U2FX_VLOC = vec4f(vl / ll, 1.0);
  U2FX_NLOC = cl * select(-1.0, 1.0, dot(cl, vl) >= 0.0);
}

// Wraps the port's lamp shading for taillights: splits its glow into running vs brake parts, then
// re-shapes them as emitters set back behind the lens (parallax), aimed rearward (collimation),
// hidden by the housing at grazing angles, with hot on-axis cores.
fn u2fx_lamp(rel: vec3f, u0: vec4f, n: vec3f, rw: vec3f, c: vec3f, tex: vec3f, m: vec4f, ndv: f32, f5: f32, lpos: vec3f, lfw: f32, day_k: f32, in_garage: bool, sb: vec3f) -> vec3f {
  U2FX_LPOS = lpos;
  // Clear plastic lens: real reflections (same SSR/cubemap/history path as the paint) + light highlights
  var lens = vec3f(0.0);
  let S = U2P.s;
  if (S.x > 0.0 || S.z > 0.0) {
    let r_len = length(u0.xyz);
    let r_dir = select(vec3f(0.0, 0.0, 1.0), u0.xyz / max(r_len, 1e-4), r_len > 1e-4);
    let F = S.y + (1.0 - S.y) * f5;
    if (S.x > 0.0) { lens += u2fx_refl(rel, rw, r_dir, n, lpos, lfw, in_garage, select(max(S.w, 0.0), 0.55, in_garage)) * (F * S.x); }
    if (S.z > 0.0) { lens += u2fx_highlights(rel, n, 1.0) * S.z; }
  }
  let full = vis_car_lamp(c, tex, m, ndv, f5, lpos, day_k, in_garage, sb) + lens;
  let O = U2P.o;
  let Q = U2P.p;
  let is_tail = m.z < 6.5 || (m.z > 13.5 && m.z < 14.5);
  if (O.x <= 0.0 || !is_tail || U2FX_VLOC.w < 0.5) { return full; }
  let rev_leg = m.z < 6.5 && m.w >= 1.5;
  var m_nb = m;
  m_nb.w = select(0.0, 2.0, rev_leg);          // brake off (keeps the reverse-light flag)
  var m_off = m_nb;
  m_off.y = 0.0;                               // running light off too
  let no_brake = vis_car_lamp(c, tex, m_nb, ndv, f5, lpos, day_k, in_garage, sb);
  let unlit = vis_car_lamp(c, tex, m_off, ndv, f5, lpos, day_k, in_garage, sb);
  let tail_em = max(no_brake - unlit, vec3f(0.0));
  let brake_em = max(full - no_brake, vec3f(0.0));

  let vl = U2FX_VLOC.xyz;
  let nl = U2FX_NLOC;
  let B4 = U2P.q;
  let own = U2V.carPos.w > 0.0 && length(rel + U2V.cam.xyz - U2V.carPos.xyz) < U2V.carPos.w * 1.25;
  let bulb_mode = B4.x > 0.5 && (B4.z > 0.5 || own);
  // Grooved lens (bulbs only): each flute on the back of the lens bends the line of sight by its slope,
  // so the bulbs behind stretch into stripes that slide as the camera moves.
  var vr = vl;
  var shimmer = 1.0;
  let G = U2P.r;
  if (bulb_mode && G.x > 0.5 && G.z > 0.0) {
    let gdir = select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), G.x < 1.5);   // vertical grooves vary across (y)
    let per = max(G.y, 0.0005);
    let u = dot(lpos, gdir) / per;
    let fade = 1.0 - smoothstep(0.2, 0.55, lfw / per);                          // sub-pixel grooves: fade out
    var slope = cos(6.2831853 * u);                                             // cylindrical flutes
    if (G.w > 0.5) { slope = (fract(u) - 0.5) * 2.0; }                          // prism facets (sawtooth)
    let t = gdir - nl * dot(gdir, nl);
    let tl = length(t);
    if (tl > 1e-4 && fade > 0.0) {
      let tn = t / tl;
      vr = normalize(vl + tn * (slope * G.z * fade));
      shimmer = 1.0 + 0.3 * fade * slope * dot(vl, tn) * min(G.z, 2.0);         // view-dependent caustic brightening
    }
  }
  let cosv = max(dot(vr, nl), 0.12);
  let inner = lpos - vr * (max(O.w, 0.0) / cosv);       // where this pixel sees the emitter plane
  var core = 0.0;
  var pat = 1.0;
  if (bulb_mode) {
    // Incandescent bulbs at user-placed positions, mirrored left/right
    let pb = vec2f(abs(inner.y), inner.z);
    let nb = clamp(i32(B4.y + 0.5), 0, 10);
    var fil = 0.0;
    var glow = 0.0;
    var ring = 0.0;
    for (var b = 0; b < 10; b++) {
      if (b >= nb) { break; }
      let Bb = U2P.bulbs[b];
      let d = length(pb - Bb.xy) / max(Bb.z, 0.003);
      fil += exp(-d * d * 30.0) * Bb.w;                         // filament: tiny and hot
      glow += exp(-d * d * 2.5) * Bb.w;                         // glass envelope / diffusion
      ring += exp(-(d - 1.45) * (d - 1.45) * 16.0) * Bb.w;      // lit rim of the reflector bowl
    }
    core = saturate(fil);
    pat = mix(1.0, 0.12 + 2.2 * fil + 0.9 * glow * max(B4.w, 0.0) + 0.3 * ring, saturate(Q.y)) * max(shimmer, 0.2);
  } else {
    let cs = max(Q.x, 0.004);
    let f = fract(inner.yz / cs) - vec2f(0.5);
    let d = length(f);
    core = 1.0 - smoothstep(0.12, 0.34, d);
    let halo = 1.0 - smoothstep(0.0, 0.5, d);
    pat = mix(1.0, 0.25 + 1.6 * core + 0.35 * halo, saturate(Q.y));
  }
  let axis = normalize(mix(nl, vec3f(-1.0, 0.0, 0.0), 0.65));   // lamps aim mostly straight back
  let ax = saturate(dot(vl, axis));
  let colm = mix(0.35, 1.0, pow(ax, max(Q.z, 0.1)));
  let hot = pow(ax, 6.0) * core;
  let wall = smoothstep(0.08, 0.35, ndv);
  let shape = O.x * pat * colm * wall;
  var em = tail_em * (O.y * shape) + brake_em * (O.z * shape * (1.0 + 0.8 * hot));
  let lum = dot(em, vec3f(0.299, 0.587, 0.114));
  em = em * vec3f(1.0, mix(0.55, 1.0, ax), mix(0.55, 1.0, ax));                       // off-axis: deeper red
  em = mix(em, vec3f(lum * 2.2, lum * 1.1, lum * 0.7), saturate(hot * Q.w));           // on-axis cores run hot
  if (U2P.d.x > 10.5) { U2FX_DBG = vec4f(vec3f(pat * colm * wall) * vec3f(1.0, 0.6, 0.3), 2.0); }   // 11: lamp structure
  return unlit + em + lens;
}

// Entry point called in place of the port's clearcoat cubemap sample.
fn u2fx_refl(rel: vec3f, rw: vec3f, r_dir: vec3f, n: vec3f, lpos: vec3f, lfw: f32, in_garage: bool, lod: f32) -> vec3f {
  U2FX_BELOW = select(u2fx_below(rel, n), vec4f(0.0), in_garage);
  U2FX_LPOS = lpos;
  U2FX_LFW = lfw;
  let warp = u2fx_warp(lpos, lfw);
  let rw2 = normalize(rw + warp);
  var rd2 = normalize(r_dir + warp);
  let pc = u2fx_parallax(rel, rw2, r_dir, rw, in_garage);
  if (pc.w > 0.5) { rd2 = pc.xyz; }
  if (U2P.d.x > 9.5) {   // 10: parallax status
    var pcol = vec3f(0.3);                                          // off / garage
    if (U2FX_PC > 2.5) { pcol = vec3f(1.5, 0.0, 0.0); }             // red: basis doesn't match this cubemap
    else if (U2FX_PC > 1.5) { pcol = vec3f(1.2, 1.2, 0.0); }        // yellow: port gave no basis
    else if (U2FX_PC > 0.5) { pcol = vec3f(0.0, 1.2, 0.0); }        // green: corrected
    U2FX_DBG = vec4f(pcol, 2.0);
  }
  let lodb = lod + U2FX_BLUR;
  var cube = textureSampleLevel(tex0, smp0, rd2, lodb).rgb;
  let E = U2P.e;
  if (E.w > 0.0) {
    let top = f32(textureNumLevels(tex0)) - 1.0;
    let wide = textureSampleLevel(tex0, smp0, rd2, min(lodb + E.y, top)).rgb;
    cube += max(wide - vec3f(E.z * 0.5), vec3f(0.0)) * E.w;   // cubemap is dimmer than the HDR scene, so half threshold
  }
  return u2fx_ssr_mix(rel, rw2, in_garage, cube, n);
}

// Temporal reflection history. Pixels are matched between frames by the car-local point they show
// (3x3 search), so it works for the chase-cam car, camera rotation and other cars without motion vectors.
// Returns (reflection rgb, confidence). Writes this frame's result for next frame.
fn u2fx_history(rel: vec3f, col_in: vec3f, conf_in: f32) -> vec4f {
  let M = U2P.m;
  let od = textureDimensions(u2fxHistOutC);
  let px = vec2i(U2FX_FRAG);
  let can_write = U2FX_HAS_FRAG && od.x >= 2u && all(px >= vec2i(0)) && all(px < vec2i(od));
  var col = col_in;
  var conf = conf_in;
  var state = select(1.0, 0.0, conf_in > 0.001);   // 0 miss/no history, 1 hit/no history, 2 hit+history, 3 history fill
  let dist = length(rel);
  if (M.x > 0.5 && can_write) {
    let idim = vec2i(textureDimensions(u2fxHistInP));
    if (idim.x == i32(od.x) && idim.y == i32(od.y)) {
      let tol = M.w + U2FX_LFW * 2.0;
      var best = 1e9;
      var bp = vec2i(-1);
      for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
          let q = clamp(px + vec2i(dx, dy), vec2i(0), idim - vec2i(1));
          let P = textureLoad(u2fxHistInP, q, 0);
          if (P.w <= 0.0) { continue; }
          let e = length(P.xyz - U2FX_LPOS);
          if (e < tol && abs(P.w - dist) < 0.05 * dist + 0.05 && e < best) { best = e; bp = q; }
        }
      }
      if (bp.x >= 0) {
        let H = textureLoad(u2fxHistInC, bp, 0);
        let hconf = H.a * exp(-clamp(U2V.padHdr.z, 0.002, 0.1) / max(M.y, 0.01));
        if (conf_in > 0.001) {
          // Follow faster when the reflection really changed, smooth when it's just noise
          let diff = length(col_in - H.rgb) / (length(col_in) + length(H.rgb) + 0.05);
          let a = clamp(M.z + diff * 0.8, M.z, 1.0);
          col = mix(H.rgb, col_in, a);
          conf = max(conf_in, mix(hconf, conf_in, a));
          state = 2.0;
        } else if (hconf > 0.01) {
          col = H.rgb;
          conf = hconf;
          state = 3.0;
        }
      }
    }
  }
  if (can_write) {
    textureStore(u2fxHistOutC, px, vec4f(min(col, vec3f(64.0)), saturate(conf)));
    textureStore(u2fxHistOutP, px, vec4f(U2FX_LPOS, dist));
  }
  if (U2P.d.x > 8.5) {   // 9: grey = miss, green = hit (no history yet), cyan = hit smoothed by history, orange = miss filled by history
    var dc = vec3f(0.15);
    if (state > 2.5) { dc = vec3f(1.6, 0.6, 0.0); } else if (state > 1.5) { dc = vec3f(0.0, 1.2, 1.2); } else if (state > 0.5) { dc = vec3f(0.0, 1.2, 0.0); }
    U2FX_DBG = vec4f(dc, 2.0);
  }
  return vec4f(col, conf);
}

// rel = camera-relative surface position, rdir = world reflection dir, cube_in = port's cubemap reflection
fn u2fx_ssr_mix(rel: vec3f, rdir: vec3f, in_garage: bool, cube_in: vec3f, n: vec3f) -> vec3f {
  var cube = select(cube_in * max(U2P.c.z, 0.0), cube_in, in_garage);
  // Horizon occlusion: downward reflections that miss SSR see the ground, not the sky
  let occl = smoothstep(0.08, -0.35, rdir.z) * max(U2P.j.w, 0.0) * select(1.0, 0.0, in_garage);
  if (occl > 0.0) {
    let ground = mix(vec3f(0.010, 0.012, 0.016), U2FX_BELOW.rgb * 0.7, saturate(U2FX_BELOW.w));
    cube = mix(cube, ground, saturate(occl));
  }
  let r = u2fx_ssr_core(rel, rdir, in_garage, cube);
  if (U2P.d.x > 2.5 && U2P.d.x < 3.5) { U2FX_DBG = vec4f(u2fx_depth_dbg(rel), 1.0); return r.rgb; }
  // r.w: -1 skipped by rule, -2 no depth/colour resources, 0 miss, >0 hit confidence
  if (r.w < -1.75)      { U2FX_DBG = vec4f(1.5, 0.0, 0.0, 1.0); }                // red: no captured depth/colour (placeholder bound)
  else if (r.w < -1.45) { U2FX_DBG = vec4f(0.5, 0.5, 0.5, 1.0); }                // grey: car too far from camera
  else if (r.w < -1.35) { U2FX_DBG = vec4f(0.0, 1.2, 0.0, 1.0); }                // green: camera cut this frame
  else if (r.w < -1.25) { U2FX_DBG = vec4f(1.5, 0.6, 0.0, 1.0); }                // orange: garage / studio
  else if (r.w < -1.15) { U2FX_DBG = vec4f(1.2, 1.2, 0.0, 1.0); }                // yellow: port says "not in world"
  else if (r.w < -0.5)  { U2FX_DBG = vec4f(1.2, 1.2, 1.2, 1.0); }                // white: SSR switched off (enabled: 0)
  else if (r.w <= 0.0) { U2FX_DBG = vec4f(0.0, 1.0, 1.0, 1.0); }                 // cyan
  else                 { U2FX_DBG = vec4f(mix(vec3f(0.0, 1.0, 1.0), vec3f(2.0, 0.0, 2.0), saturate(r.w * 4.0)), 1.0); } // magenta
  var col = r.rgb;
  var conf = max(r.w, 0.0);
  if (r.w >= 0.0) {                 // SSR actually ran this frame: combine with history
    let h = u2fx_history(rel, col, conf);
    col = h.rgb;
    conf = h.w;
  }
  let mixed = mix(cube, col, saturate(conf));
  return select(mixed * max(U2P.d.z, 0.0), mixed, in_garage);  // reflGain
}

fn u2fx_ssr_core(rel: vec3f, rdir: vec3f, in_garage: bool, cube: vec3f) -> vec4f {
  let A = U2P.a; let B = U2P.b; let C = U2P.c;
  if (A.x < -0.5) { return vec4f(cube, -2.0); }               // placeholder bind group
  if (A.x < 0.5) { return vec4f(cube, -1.1); }
  if (in_garage) { return vec4f(cube, -1.3); }
  let fl = U2V.counts.x;
  if ((fl & 512u) == 0u) { return vec4f(cube, -1.2); }
  if ((fl & 3072u) != 0u) { return vec4f(cube, -1.3); }
  if (U2V.tone.w > 0.5) { return vec4f(cube, -1.4); }
  let dist = length(rel);
  if (dist < 0.05 || dist > B.w) { return vec4f(cube, -1.5); }
  let hdim_u = textureDimensions(u2fxHiz, 0);
  if (hdim_u.x < 2u) { return vec4f(cube, -2.0); }
  let hdim = vec2f(hdim_u);
  let hmax = vec2i(hdim_u) - vec2i(1);

  let steps = clamp(i32(B.y), 4, 48);
  let max_d = B.x;
  let jit = mix(0.5, fract(sin(dot(rel, vec3f(12.9898, 78.233, 37.719))) * 43758.5453), saturate(C.w));  // 0 = no per-pixel noise
  let car = U2V.carPos;

  var prev_t = A.w;
  var hit = false;
  var hit_t = 0.0;
  for (var s = 0; s < 48; s++) {
    if (s >= steps) { break; }
    let k = (f32(s) + jit) / f32(steps);
    let t = A.w + k * k * max_d;            // quadratic spacing: dense near the paint
    let p = rel + rdir * t;
    if (car.w > 0.0) {                       // skip the player car (stale in last frame's depth)
      let dc = p + U2V.cam.xyz - car.xyz;
      if (dot(dc, dc) < car.w * car.w) { prev_t = t; continue; }
    }
    let c = u2fx_prev_clip(p);
    if (c.w <= 0.05) { break; }
    let uv = u2fx_uv(c);
    if (any(uv < vec2f(0.002)) || any(uv > vec2f(0.998))) { break; }
    let sz = textureLoad(u2fxHiz, clamp(vec2i(uv * hdim), vec2i(0), hmax), 0).x;
    let dz = c.w - sz;
    if (dz > 0.0 && sz < 460.0) {
      if (dz < B.z + sz * 0.03 + (t - prev_t) * 0.5) { hit = true; hit_t = t; }
      break;
    }
    prev_t = t;
  }
  if (!hit) { return vec4f(cube, 0.0); }

  var lo = prev_t; var hi = hit_t;
  for (var b = 0; b < 4; b++) {
    let mid = 0.5 * (lo + hi);
    let c = u2fx_prev_clip(rel + rdir * mid);
    let uv = u2fx_uv(c);
    let sz = textureLoad(u2fxHiz, clamp(vec2i(uv * hdim), vec2i(0), hmax), 0).x;
    if (c.w > sz) { hi = mid; } else { lo = mid; }
  }
  let huv = u2fx_uv(u2fx_prev_clip(rel + rdir * hi));

  let edge = smoothstep(0.0, 0.08, huv.x) * smoothstep(1.0, 0.92, huv.x) * smoothstep(0.0, 0.08, huv.y) * smoothstep(1.0, 0.92, huv.y);
  let far_f = 1.0 - smoothstep(0.7, 1.0, (hi - A.w) / max(max_d, 0.01));
  let toward = dot(rdir, -rel / dist);
  let face_f = 1.0 - smoothstep(0.25, 0.75, toward);
  let conf = saturate(saturate(edge * far_f * face_f) * A.y);  // strength >1 = confidence boost, never extrapolates

  let slod = C.x + U2FX_BLUR;
  let raw = (textureSampleLevel(u2fxPyr, u2fxSmp, huv, slod).rgb + u2fx_scatter_pyr(huv, slod)) * A.z;
  let ok = all(raw == raw) && all(raw >= vec3f(0.0));
  let col = min(select(cube, raw, ok), vec3f(C.y));
  return vec4f(col, max(conf, 1e-4));   // raw SSR colour + confidence; blended with history/cubemap by the caller
}
// ---- end u2fx car SSR ----
`;

  // =========================================================================
  // PATCHES: each edit's `find` must occur exactly once in the shader, or the
  // whole patch is skipped (so an upstream shader change can't half-apply it).
  // =========================================================================
  /*PATCHES_BEGIN*/
  const PATCHES = [
    {
      id: 'paint-sharp',
      label: 'ps_274_vis',
      desc: 'Sharper clearcoat cubemap reflection on car paint',
      edits: [[
        'let ibl_coat = textureSampleLevel(tex0, smp0, r_dir, select(0.18, 0.55, in_garage)).rgb;',
        `let ibl_coat = textureSampleLevel(tex0, smp0, r_dir, select(${f(TUNE.paintReflLod)}, 0.55, in_garage)).rgb;`,
      ]],
    },
    {
      id: 'paint-coat',
      label: 'ps_274_vis',
      desc: 'Stronger clearcoat reflection',
      edits: [[
        'let coat_f = (0.052 + 0.83 * f5 + 0.028 * om2) * gloss_a;',
        `let coat_f = (0.052 + 0.83 * f5 + 0.028 * om2) * gloss_a * ${f(TUNE.clearcoatGain)};`,
      ]],
    },
    {
      id: 'glass',
      label: 'ps_274_vis',
      desc: 'Tinted, more reflective car windows',
      edits: [
        [
          'let fg = select(mix(0.06, 0.11, day_k) + 0.85 * f5, 0.04 + 0.55 * f5, in_garage);',
          `let fg = select(mix(${f(TUNE.glassF0[0])}, ${f(TUNE.glassF0[1])}, day_k) + ${f(TUNE.glassFresnel)} * f5, 0.04 + 0.55 * f5, in_garage);`,
        ],
        [
          'let deep = vis_car_sdr_cap(c) * mix(select(mix(0.46, 0.88, day_k), 0.48, in_garage), 0.96, fg);',
          `let deep = vis_car_sdr_cap(c) * vec3f(${TUNE.glassTint.map(f).join(', ')}) * mix(select(mix(${f(TUNE.glassDark[0])}, ${f(TUNE.glassDark[1])}, day_k), 0.48, in_garage), 0.96, fg);`,
        ],
        [
          'let g_refl = glass_env * (fg * select(mix(0.58, 0.76, day_k), 0.48, in_garage)',
          `let g_refl = glass_env * (fg * select(mix(${f(TUNE.glassReflGain[0])}, ${f(TUNE.glassReflGain[1])}, day_k), 0.48, in_garage)`,
        ],
      ],
    },
    {
      id: 'drop-lens',
      label: 'winter glass',
      desc: 'Stronger refraction through rain drops on windows',
      edits: [[
        '* vec2f(0.048, 0.068), vec2f(0.004), vec2f(0.996));',
        `* vec2f(${f(0.048 * TUNE.dropLens)}, ${f(0.068 * TUNE.dropLens)}), vec2f(0.004), vec2f(0.996));`,
      ]],
    },
    {
      id: 'puddles',
      label: 'vis ssr trace',
      desc: 'More standing puddles on wet roads',
      edits: [[
        'let p_lo = mix(mix(0.74, 0.46, smoothstep(0.10, 1.0, wet)), 0.30, storm_wet);',
        `let p_lo = mix(mix(${f(TUNE.puddleThresh[0])}, ${f(TUNE.puddleThresh[1])}, smoothstep(0.10, 1.0, wet)), 0.30, storm_wet);`,
      ]],
    },
    {
      id: 'ssr-steps',
      label: 'vis ssr trace',
      desc: 'More SSR ray steps (cleaner reflections, costs GPU)',
      edits: [[
        'let max_steps = select(22, 32, (fl & VIS_F_HIGH_Q) != 0u);',
        `let max_steps = select(${TUNE.ssrSteps[0] | 0}, ${TUNE.ssrSteps[1] | 0}, (fl & VIS_F_HIGH_Q) != 0u);`,
      ]],
    },
    {
      // Core: must stay AFTER paint-sharp (it wraps whatever ibl_coat line is there).
      // The car-* patches below need this one; they're skipped automatically if it doesn't apply.
      id: 'car-ssr',
      label: 'ps_274_vis',
      desc: 'Core: SSR + cubemap controls on car paint/glass/chrome',
      edits: [
        [
          '@group(2) @binding(1) var sunSmp: sampler_comparison;',
          '@group(2) @binding(1) var sunSmp: sampler_comparison;\n' + CAR_SSR_WGSL,
        ],
        [
          /let ibl_coat = textureSampleLevel\(tex0, smp0, r_dir, (select\([^;]*\))\)\.rgb;/,
          (_m, lodExpr) => `let ibl_coat = u2fx_refl(u2, rw, r_dir, n, lpos, lfw, in_garage, ${lodExpr});`,
        ],
      ],
    },
    {
      id: 'car-history',
      requires: 'car-ssr',
      label: 'ps_274_vis',
      desc: 'Reflection history (needs the fragment position)',
      edits: [[
        /\n(\s*)PIDX = i\.pidx;\n/,
        (m, ind) => `${m}${ind}U2FX_FRAG = i.pos.xy;\n${ind}U2FX_HAS_FRAG = true;\n`,
      ]],
    },
    {
      id: 'car-stock',
      requires: 'car-ssr',
      label: 'ps_274_vis',
      desc: 'stockRefl control + Custom Shine ripple (shineWarp)',
      edits: [
        [ // stock-maths result without the cubemap term, captured before the glint branch touches v1
          /\n(\s*)let gb = r0;\n/,
          (_m, ind) => `\n${ind}let gb = r0;\n${ind}let u2fx_shine = v1.rgb * (r1.w * 2.0);\n${ind}let u2fx_noenv = u2fx_shine + r1.rgb;\n`,
        ],
        [
          /\n(\s*)var lit_c = day_tone_max\(gb\.rgb\) \+ r0\.rgb - gb\.rgb;\n/,
          (m, ind) => `${m}${ind}lit_c = u2fx_stock(lit_c, gb.rgb, u2fx_noenv, u2fx_shine, i.uv5.xyz, length(fwidth(i.uv5.xyz)));\n`,
        ],
        [ // the port also subtracts a little stock haze; scale that with stockRefl so they don't double up
          /let sub_k = (select\(0\.11, 0\.18, in_garage\)[^;]*);/,
          (_m, expr) => `let sub_k = ${expr} * select(clamp(U2P.d.y, 0.0, 1.0), 1.0, in_garage);`,
        ],
      ],
    },
    {
      id: 'car-layers',
      requires: 'car-ssr',
      label: 'ps_274_vis',
      desc: 'Under-layer, ground bounce and light highlights on paint',
      edits: [[
        /\n(\s*)out_c \+= coat_spec;\n/,
        (m, ind) => `${m}${ind}out_c += u2fx_under(u2, rw, n, r_dir, t1.rgb, gloss_a, f5, in_garage);\n${ind}out_c += u2fx_bounce(n, t1.rgb, in_garage);\n${ind}out_c += u2fx_highlights(u2, n, gloss_a);\n`,
      ]],
    },
    {
      id: 'car-glass-hl',
      requires: 'car-ssr',
      label: 'ps_274_vis',
      desc: 'Light highlights on car glass',
      edits: [[ // matches however the port extends the glass return (e.g. + g_wash)
        /return vis_car_out_cap\((deep \+ g_refl[^,;]*), in_garage\);/,
        (_m, expr) => `return vis_car_out_cap(${expr} + u2fx_highlights(u2, n, 1.0), in_garage);`,
      ]],
    },
    {
      id: 'car-dirt-rain',
      requires: 'car-ssr',
      label: 'ps_274_vis',
      desc: 'Dust & grime, and rain bead brightness/distance',
      edits: [
        [
          /\n(\s*)out_c \+= vis_car_rain_streaks\(lpos, n, v, coat_env, day_k, wet, /,
          (_m, ind) => `\n${ind}out_c = u2fx_dirt(out_c, c_cap, t1.rgb, lpos, n, wet);\n${ind}out_c += vis_car_rain_streaks(lpos, n, v, coat_env * max(U2P.i.x, 0.0), day_k, max(wet, U2P.i.z), `,
        ],
        [
          '(1.0 - smoothstep(3.4, 9.2, dist))',
          '(1.0 - smoothstep(3.4 * max(U2P.i.y, 0.1), 9.2 * max(U2P.i.y, 0.1), dist))',
        ],
      ],
    },
    {
      id: 'car-flakes',
      requires: 'car-ssr',
      label: 'ps_274_vis',
      desc: 'flakeGain / flakeDist: metallic flake sparkle control',
      edits: [
        [
          'out_c += flk_tint * (fdot * flake_aa * drive_e',
          'out_c += flk_tint * (max(U2P.i.w, 0.0) * fdot * flake_aa * drive_e',
        ],
        [ // flakes fade by pixel size and by 2.6-7.2 m camera distance; flakeDist stretches both
          /let flake_aa = \(1\.0 - smoothstep\(0\.0005, 0\.0022, lfw\)\) \* \(1\.0 - smoothstep\(2\.6, 7\.2, dist\)\)/,
          () => 'let flake_aa = (1.0 - smoothstep(0.0005 * max(U2P.l.w, 0.1), 0.0022 * max(U2P.l.w, 0.1), lfw)) * (1.0 - smoothstep(2.6 * max(U2P.l.w, 0.1), 7.2 * max(U2P.l.w, 0.1), dist))',
        ],
      ],
    },
    {
      id: 'car-lamps',
      requires: 'car-ssr',
      label: 'ps_274_vis',
      desc: 'Taillights with depth: inset emitters, angle-dependent glow, separate parking/brake levels',
      edits: [
        [
          /\n(\s*)let vis_lfw = length\(fwidth\(i\.uv5\.xyz\)\);\n/,
          (m, ind) => `${m}${ind}u2fx_local_view(i.uv2.xyz, i.uv5.xyz);\n`,
        ],
        [
          'return vis_car_lamp(c, t1.rgb, m, ndv, f5, lpos, day_k, in_garage, studio_sharp);',
          'return u2fx_lamp(u2, u0, n, rw, c, t1.rgb, m, ndv, f5, lpos, lfw, day_k, in_garage, studio_sharp);',
        ],
      ],
    },
    {
      id: 'car-debug',
      requires: 'car-ssr',
      label: 'ps_274_vis',
      desc: 'Debug views (debug: 1-8)',
      edits: [[
        /\n(\s*)lit_c = vis_car_brake\(lit_c, t1\.rgb, i\.uv1\.xy\);\n/,
        (m, ind) => `${m}${ind}lit_c = u2fx_debug(lit_c);\n`,
      ]],
    },
    {
      id: 'cube-blur',
      label: 'vis cube ibl mrt6',
      desc: 'Narrower cubemap pre-blur (crisper glossy reflections)',
      edits: [
        ['let tk = basis[1] * P.y;', `let tk = basis[1] * (P.y * ${f(TUNE.cubeBlur)});`],
        ['let bk = basis[2] * P.y;', `let bk = basis[2] * (P.y * ${f(TUNE.cubeBlur)});`],
      ],
    },
  ];
  /*PATCHES_END*/

  // ---- patch engine ---------------------------------------------------------
  // `find` may be a string or a RegExp; `repl` may be a string or a function (as in String.replace).
  const countOf = (hay, needle) => needle instanceof RegExp
    ? (hay.match(new RegExp(needle.source, needle.flags.replace('g', '') + 'g')) || []).length
    : hay.split(needle).length - 1;
  function applyPatches(label, code, disabled) {
    const results = [];
    for (const p of PATCHES) {
      if (p.label !== label) continue;
      if (disabled.has(p.id)) { results.push({ id: p.id, status: 'off' }); continue; }
      if (p.requires && !results.some((r) => r.id === p.requires && r.status === 'applied')) {
        results.push({ id: p.id, status: `skipped (needs ${p.requires})` });
        continue;
      }
      const bad = p.edits.filter(([find]) => countOf(code, find) !== 1);
      if (bad.length) {
        results.push({ id: p.id, status: 'MISMATCH (shader changed upstream?)' });
        continue;
      }
      for (const [find, repl] of p.edits) code = code.replace(find, typeof repl === 'function' ? repl : () => repl);
      results.push({ id: p.id, status: 'applied' });
    }
    return { code, results };
  }

  // Expose for offline testing (node), then stop if not in a browser page.
  const GM_VERSION = '0.26';
  if (typeof window === 'undefined') { globalThis.__u2fxTest = { PATCHES, TUNE, applyPatches }; return; }

  // ---- saved live settings (survive reloads) ----
  const SSR_DEFAULTS = JSON.parse(JSON.stringify(TUNE.ssr));
  const SSR_SAVE_KEY = 'u2fx.ssr';
  function ssrClean(o) {           // only known keys, finite numbers
    const out = {};
    for (const [k, v] of Object.entries(o ?? {})) {
      if (k in SSR_DEFAULTS && typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    }
    return out;
  }
  try { Object.assign(TUNE.ssr, ssrClean(JSON.parse(localStorage.getItem(SSR_SAVE_KEY) || '{}'))); } catch { /* ignore */ }

  // ---- state & console API --------------------------------------------------
  const fnv1a = (s) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16).padStart(8, '0');
  };
  const ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k) ?? d); } catch { return JSON.parse(d); } };
  const OFF_KEY = 'u2fx.off';
  const OVERRIDE_KEY = 'u2fx.overrides';

  const fx = (window.__u2fx = {
    shaders: new Map(),
    envTextures: [],
    patchLog: [],
    disabled: new Set(ls(OFF_KEY, '[]')),
    overrides: ls(OVERRIDE_KEY, '{}'),
    PATCHES, TUNE,

    status() { console.table(this.patchLog); },
    list() {
      console.table(PATCHES.map((p) => ({ id: p.id, shader: p.label, on: !this.disabled.has(p.id), desc: p.desc })));
    },
    toggle(id) {
      this.disabled.has(id) ? this.disabled.delete(id) : this.disabled.add(id);
      localStorage.setItem(OFF_KEY, JSON.stringify([...this.disabled]));
      console.log(`[u2fx] ${id} is now ${this.disabled.has(id) ? 'OFF' : 'ON'} - reload to apply`);
    },
    allOff() { PATCHES.forEach((p) => this.disabled.add(p.id)); localStorage.setItem(OFF_KEY, JSON.stringify([...this.disabled])); console.log('[u2fx] all patches off - reload'); },
    allOn() { this.disabled.clear(); localStorage.removeItem(OFF_KEY); console.log('[u2fx] all patches on - reload'); },

    candidates() {
      return [...this.shaders.entries()].filter(([, s]) => s.tags.length)
        .map(([hash, s]) => ({ hash, tags: s.tags.join(','), label: s.label }));
    },
    table() {
      console.table([...this.shaders].map(([h, s]) => ({ hash: h, label: s.label, tags: s.tags.join(','), lines: s.code.split('\n').length })));
    },
    show(hash) { console.log(this.shaders.get(hash)?.code ?? '(no such hash)'); },
    save(hash) {
      const s = this.shaders.get(hash); if (!s) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([s.code]));
      a.download = `${hash}-${String(s.label).replace(/\W+/g, '_')}.wgsl`;
      a.click();
    },
    setOverride(hash, wgsl) { this.overrides[hash] = wgsl; localStorage.setItem(OVERRIDE_KEY, JSON.stringify(this.overrides)); console.log(`[u2fx] override saved for ${hash}; reload`); },
    clearOverride(hash) { delete this.overrides[hash]; localStorage.setItem(OVERRIDE_KEY, JSON.stringify(this.overrides)); },
    download() {
      const out = { shaders: Object.fromEntries(this.shaders), envTextures: this.envTextures };
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }));
      a.download = `u2fx-dump-${Date.now()}.json`;
      a.click();
    },
  });

  const tagShader = (code) => {
    const t = [];
    if (/texture_cube/.test(code)) t.push('cube');
    if (/texture_2d_array/.test(code)) t.push('2d_array');
    if (/reflect\s*\(/.test(code)) t.push('reflect()');
    if (/textureSampleCompare|texture_depth/.test(code)) t.push('depth');
    return t;
  };

  // ---- car SSR plumbing state ------------------------------------------------
  const VISU_BYTES = 3264; // size of the VisU uniform we read (through the cubemap basis)
  const SSR = {
    dev: null,
    carModules: new WeakSet(),
    layoutBGLs: new WeakMap(),  // GPUPipelineLayout -> [GPUBindGroupLayout]
    modInfo: new WeakMap(),     // GPUShaderModule -> { label, binds: [{ g, b, kind }] }
    layoutTags: new WeakMap(),  // GPUBindGroupLayout -> { label, binds: Map(binding -> kind) }
    parts: { U: null, hiz: null, pyr: null }, // latest captured { v, src, frame, n }
    declared: {},               // shader label -> kinds it declares (for ssrStatus)
    frame: 0,
    carPipes: new WeakMap(),    // GPURenderPipeline -> 'auto' | 'explicit'
    ver: 0,                     // bumps whenever a captured part changes
    cache: new WeakMap(), EXPL: {},
    bgl: null, sampler: null, params: null, paramsOff: null, dummy: null,
    log: { carPipelines: 0, captured: 0, realBinds: 0, dummyBinds: 0, error: null },
  };

  // Dirt builds up over time (the script can't read speed); rain washes it visually in the shader.
  let dirtStart = performance.now();
  function ssrDirtNow(t) {
    if (!(t.dirtBuild > 0)) return t.dirt;
    return t.dirt * Math.min(1, (performance.now() - dirtStart) / (t.dirtBuild * 60000));
  }
  function ssrParamData(t) {
    return new Float32Array([
      t.enabled, t.strength, t.gain, t.startOffset,
      t.maxDist, t.steps, t.thickness, t.maxCamDist,
      t.lod, t.cap, t.cubeGain, t.jitter,
      t.debug, t.stockRefl, t.reflGain, 0,
      t.scatter, t.scatterLod, t.scatterThresh, t.cubeScatter,
      t.peel, t.peelFreq, t.wave, t.waveFreq,
      t.under, t.underShift, t.underLod, t.underDist,
      ssrDirtNow(t), t.dirtHeight, t.dirtScale, t.dirtRear,
      t.dropGain, t.dropDist, t.dropWetMin, t.flakeGain,
      t.bounce, t.bounceLod, t.bounceReach, t.horizon,
      t.highlights, t.hlShine, t.hlLamps, t.hlBeams,
      t.shineWarp, t.peelBlur, t.peelFade, t.flakeDist,
      t.history, t.histMemory, t.histBlend, t.histTol,
      t.parallax, t.proxyRadius, t.groundDrop, t.proxyCenter,
      t.lampFx, t.tailLevel, t.brakeLevel, t.lampDepth,
      t.lampCell, t.lampStructure, t.lampAim, t.lampHeat,
      t.lampMode, t.bulbCount, t.bulbScope, t.bulbGlow,
      t.grooves, t.groovePeriod, t.grooveStrength, t.grooveProfile,
      t.lensRefl, t.lensF0, t.lensHL, t.lensBlur,
      ...Array.from({ length: 10 }, (_, i) => [t[`bulb${i}y`], t[`bulb${i}z`], t[`bulb${i}r`], t[`bulb${i}i`]]).flat(),
    ]);
  }
  function ssrInit(dev) {
    if (SSR.dev) return;
    SSR.dev = dev;
    // Fail-safe: if our resources ever cause GPU errors, back off before the game gives up on the device.
    try {
      dev.addEventListener('uncapturederror', (ev) => {
        const msg = String(ev?.error?.message ?? '');
        if (!/u2fx/.test(msg)) return;
        SSR.fault++;
        SSR.log.error = msg.split('\n')[0];
        if (!SSR.histOff) { SSR.histOff = true; console.error('[u2fx] GPU error from u2fx - reflection history disabled for this session:', msg); }
        if (SSR.fault > 20 && !SSR.allOff) { SSR.allOff = true; console.error('[u2fx] repeated GPU errors - car SSR switched to cubemap for this session'); }
      });
    } catch { /* ignore */ }
    const U = GPUBufferUsage, T = GPUTextureUsage, F = GPUShaderStage.FRAGMENT;
    SSR.bgl = dev.createBindGroupLayout({
      label: 'u2fx car ssr bgl',
      entries: [
        { binding: 0, visibility: F, buffer: { type: 'uniform' } },
        { binding: 1, visibility: F, sampler: { type: 'filtering' } },
        { binding: 2, visibility: F, texture: { sampleType: 'unfilterable-float' } },
        { binding: 3, visibility: F, texture: { sampleType: 'float' } },
        { binding: 4, visibility: F, buffer: { type: 'uniform' } },
        { binding: 5, visibility: F, texture: { sampleType: 'unfilterable-float' } },
        { binding: 6, visibility: F, texture: { sampleType: 'unfilterable-float' } },
        { binding: 7, visibility: F, storageTexture: { access: 'write-only', format: 'rgba16float' } },
        { binding: 8, visibility: F, storageTexture: { access: 'write-only', format: 'rgba32float' } },
      ],
    });
    SSR.sampler = dev.createSampler({ label: 'u2fx ssr smp', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    SSR.params = dev.createBuffer({ label: 'u2fx ssr params', size: 464, usage: U.UNIFORM | U.COPY_DST });
    SSR.paramsOff = dev.createBuffer({ label: 'u2fx ssr params off', size: 464, usage: U.UNIFORM | U.COPY_DST });
    dev.queue.writeBuffer(SSR.params, 0, ssrParamData(TUNE.ssr));
    dev.queue.writeBuffer(SSR.paramsOff, 0, ssrParamData({ ...TUNE.ssr, enabled: -1 }));
    // Dummy resources so car pipelines always have a valid group 3 (garage, menus, before SSR exists).
    const tex = () => dev.createTexture({ size: [1, 1], format: 'rgba16float', usage: T.TEXTURE_BINDING }).createView();
    SSR.dummy = { buf: dev.createBuffer({ size: VISU_BYTES, usage: U.UNIFORM }), off: 0, hiz: tex(), pyr: tex() };
    const st = (format) => dev.createTexture({ size: [1, 1], format, usage: T.TEXTURE_BINDING | T.STORAGE_BINDING }).createView();
    SSR.dummyHist = { inC: st('rgba16float'), inP: st('rgba32float'), outC: st('rgba16float'), outP: st('rgba32float') };
  }

  // ---- reflection history textures (ping-pong at the car pass's render size) ----
  SSR.hist = null;      // { w, h, C: [view, view], P: [view, view], tex: [...] }
  SSR.histVer = 0;
  SSR.parity = 0;       // read index this frame; write index = 1 - parity
  // The car is also drawn into smaller passes (e.g. reflection cubemap faces). History only follows the
  // largest pass seen recently, and old textures are destroyed some frames later (never while in flight).
  SSR.sizes = new Map();      // "WxH" -> { w, h, frame }
  SSR.grave = [];             // [{ tex, frame }]
  SSR.histFrame = -1e9;
  SSR.fault = 0;              // u2fx GPU errors seen
  SSR.histOff = false;        // set by the fail-safe
  function ssrNoteSize(w, h) {
    SSR.sizes.set(`${w}x${h}`, { w, h, frame: SSR.frame });
    let best = null;
    for (const [k, v] of SSR.sizes) {
      if (SSR.frame - v.frame > 60) { SSR.sizes.delete(k); continue; }
      if (!best || v.w * v.h > best.w * best.h) best = v;
    }
    if (!best) return;
    const cur = SSR.hist;
    // (Re)create when missing, or when the main size has changed for 30+ frames since the last change
    if (!cur || ((cur.w !== best.w || cur.h !== best.h) && SSR.frame - SSR.histFrame > 30)) ssrEnsureHist(best.w, best.h);
  }
  function ssrEnsureHist(w, h) {
    if (!SSR.dev || !(w > 1 && h > 1)) return;
    if (SSR.hist && SSR.hist.w === w && SSR.hist.h === h) return;
    if (SSR.hist) for (const t of SSR.hist.tex) SSR.grave.push({ tex: t, frame: SSR.frame });
    SSR.histFrame = SSR.frame;
    const T = GPUTextureUsage;
    const usage = T.TEXTURE_BINDING | T.STORAGE_BINDING | T.RENDER_ATTACHMENT;
    const mk = (format, i) => SSR.dev.createTexture({ label: `u2fx hist ${format} ${i}`, size: [w, h], format, usage });
    const tex = [mk('rgba16float', 0), mk('rgba16float', 1), mk('rgba32float', 0), mk('rgba32float', 1)];
    SSR.hist = { w, h, tex, C: [tex[0].createView(), tex[1].createView()], P: [tex[2].createView(), tex[3].createView()] };
    SSR.histVer++;
    ssrClearHist(0); ssrClearHist(1);
  }
  function ssrClearHist(i) {
    if (!SSR.hist) return;
    const enc = SSR.dev.createCommandEncoder({ label: 'u2fx hist clear' });
    const z = { r: 0, g: 0, b: 0, a: 0 };
    enc.beginRenderPass({ colorAttachments: [
      { view: SSR.hist.C[i], loadOp: 'clear', storeOp: 'store', clearValue: z },
      { view: SSR.hist.P[i], loadOp: 'clear', storeOp: 'store', clearValue: z },
    ] }).end();
    SSR.dev.queue.submit([enc.finish()]);
  }
  function ssrHistViews(par) {
    if (!SSR.hist) return SSR.dummyHist;
    return { inC: SSR.hist.C[par], inP: SSR.hist.P[par], outC: SSR.hist.C[1 - par], outP: SSR.hist.P[1 - par] };
  }

  function ssrMakeBG(layout, r, paramsBuf, h) {
    return origCreateBindGroup.call(SSR.dev, {
      label: 'u2fx car ssr bg',
      layout,
      entries: [
        { binding: 0, resource: { buffer: r.buf, offset: r.off, size: VISU_BYTES } },
        { binding: 1, resource: SSR.sampler },
        { binding: 2, resource: r.hiz },
        { binding: 3, resource: r.pyr },
        { binding: 4, resource: { buffer: paramsBuf } },
        { binding: 5, resource: h.inC },
        { binding: 6, resource: h.inP },
        { binding: 7, resource: h.outC },
        { binding: 8, resource: h.outP },
      ],
    });
  }

  // Returns the bind group to put in slot 3 for this car pipeline.
  // The first real bind group per layout is validated asynchronously; until it
  // passes we bind the dummy (SSR off), and if it fails we stay on the dummy.
  function ssrBindGroup(pipe, kind, useHist) {
    const key = kind === 'explicit' ? SSR.EXPL : pipe;
    let c = SSR.cache.get(key);
    if (!c) {
      const layout = kind === 'explicit' ? SSR.bgl : pipe.getBindGroupLayout(3);
      c = { layout, dummyBG: ssrMakeBG(layout, SSR.dummy, SSR.paramsOff, SSR.dummyHist), realBG: null, realVer: '', trust: undefined, testing: false, failVer: '' };
      SSR.cache.set(key, c);
    }
    const R = ssrCurrentRes();
    const ver = `${SSR.ver}:${SSR.histVer}`;
    if (!R || c.failVer === ver || SSR.allOff) { SSR.log.dummyBinds++; return c.dummyBG; }
    const makeBoth = () => [
      ssrMakeBG(c.layout, R, SSR.params, ssrHistViews(0)),
      ssrMakeBG(c.layout, R, SSR.params, ssrHistViews(1)),
      ssrMakeBG(c.layout, R, SSR.params, SSR.dummyHist),      // passes that aren't the main view
    ];
    if (c.realVer !== ver) {
      if (c.trust === undefined) {
        if (c.testing) { SSR.log.dummyBinds++; return c.dummyBG; }
        c.testing = true;
        SSR.dev.pushErrorScope('validation');
        c.realBG = makeBoth();
        c.realVer = ver;
        const testedVer = ver;
        SSR.dev.popErrorScope().then((err) => {
          c.testing = false;
          if (err) {
            c.failVer = testedVer; c.realVer = '';   // retried automatically if a different input gets captured
            SSR.log.error = err.message;
            console.error('[u2fx] car SSR bind group rejected (will retry on new inputs):', err.message);
          } else { c.trust = true; console.log('[u2fx] car SSR live'); }
        });
        SSR.log.dummyBinds++;
        return c.dummyBG;
      }
      c.realBG = makeBoth();
      c.realVer = ver;
    }
    if (c.trust) { SSR.log.realBinds++; return c.realBG[useHist ? SSR.parity : 2]; }
    SSR.log.dummyBinds++;
    return c.dummyBG;
  }

  // ---- hook: pipeline layouts / pipelines / bind groups ----------------------
  const origCreatePipelineLayout = GPUDevice.prototype.createPipelineLayout;
  GPUDevice.prototype.createPipelineLayout = function (desc) {
    const pl = origCreatePipelineLayout.call(this, desc);
    try { SSR.layoutBGLs.set(pl, [...(desc?.bindGroupLayouts ?? [])]); } catch { /* ignore */ }
    return pl;
  };

  // Find the port's shared inputs in any shader by name: the VisU uniform, hizTex (linear depth), hdrPyrTex (HDR colour).
  // Depth can show up as hizTex (road SSR) or a linear-Z texture (AO etc.), or as the output of the linZ pass.
  const DEPTH_NAME = /^(hiz|lin_?z)/i;
  function ssrScanModule(code, label) {
    const out = [];
    let m;
    const reU = /@group\((\d+)\)\s*@binding\((\d+)\)\s*var<uniform>\s+\w+\s*:\s*VisU\s*;/g;
    while ((m = reU.exec(code))) out.push({ g: +m[1], b: +m[2], kind: 'U' });
    const reT = /@group\((\d+)\)\s*@binding\((\d+)\)\s*var\s+(\w+)\s*:\s*texture_2d<f32>/g;
    while ((m = reT.exec(code))) {
      if (m[3] === 'hdrPyrTex') out.push({ g: +m[1], b: +m[2], kind: 'pyr' });
      else if (DEPTH_NAME.test(m[3])) out.push({ g: +m[1], b: +m[2], kind: 'hiz' });
    }
    if (/linZ/i.test(label ?? '')) {
      const reS = /@group\((\d+)\)\s*@binding\((\d+)\)\s*var\s+(\w+)\s*:\s*texture_storage_2d<r32float,\s*write>/g;
      while ((m = reS.exec(code))) out.push({ g: +m[1], b: +m[2], kind: 'hiz' });
    }
    return out;
  }
  function ssrCurrentRes() {
    const P = SSR.parts;
    if (!P.U || !P.hiz || !P.pyr) return null;
    return { buf: P.U.v.buf, off: P.U.v.off, hiz: P.hiz.v, pyr: P.pyr.v };
  }
  function ssrSetPart(kind, v, src) {
    const cur = SSR.parts[kind];
    const same = cur && (kind === 'U' ? cur.v.buf === v.buf && cur.v.off === v.off : cur.v === v);
    if (!same) { SSR.ver++; SSR.log.captured++; }
    SSR.parts[kind] = { v: same ? cur.v : v, src, frame: SSR.frame, n: (cur?.n ?? 0) + 1 };
  }

  function ssrPrepPipeline(dev, desc) {
    const fm = desc?.fragment?.module;
    if (fm && SSR.carModules.has(fm)) {
      ssrInit(dev);
      if (desc.layout === 'auto') return { desc, kind: 'auto' };
      const bgls = SSR.layoutBGLs.get(desc.layout);
      if (!bgls || bgls.length > 3) {
        console.error('[u2fx] unexpected car pipeline layout; car SSR will break this pipeline - disable car-ssr');
        return { desc, kind: null };
      }
      const padded = [...bgls];
      while (padded.length < 3) padded.push(dev.createBindGroupLayout({ entries: [] }));
      padded.push(SSR.bgl);
      const layout = origCreatePipelineLayout.call(dev, { label: 'u2fx car+ssr layout', bindGroupLayouts: padded });
      return { desc: { ...desc, layout }, kind: 'explicit' };
    }
    // Any other pipeline whose shaders declare VisU / hizTex / hdrPyrTex is a capture source.
    const groups = new Map();
    let label = desc?.label ?? null;
    for (const mod of [desc?.vertex?.module, desc?.fragment?.module, desc?.compute?.module]) {
      const info = mod && SSR.modInfo.get(mod);
      if (!info) continue;
      label = label ?? info.label;
      for (const { g, b, kind } of info.binds) {
        if (!groups.has(g)) groups.set(g, new Map());
        groups.get(g).set(b, kind);
      }
    }
    if (groups.size) return { desc, kind: 'tap', layout: desc.layout, groups, label: label ?? '?' };
    return { desc, kind: null };
  }
  function ssrTagLayout(l, label, binds) {
    const prev = SSR.layoutTags.get(l);
    SSR.layoutTags.set(l, { label: prev?.label ?? label, binds: new Map([...(prev?.binds ?? []), ...binds]) });
  }
  function ssrPostPipeline(pipe, info) {
    if (info.kind === 'auto' || info.kind === 'explicit') { SSR.carPipes.set(pipe, info.kind); SSR.log.carPipelines++; }
    if (info.kind === 'tap') {
      if (info.layout === 'auto') {
        // Auto layouts hand out fresh objects per call, so tag what the game asks for.
        const orig = pipe.getBindGroupLayout.bind(pipe);
        pipe.getBindGroupLayout = (i) => {
          const l = orig(i);
          if (info.groups.has(i)) ssrTagLayout(l, info.label, info.groups.get(i));
          return l;
        };
      } else {
        const bgls = SSR.layoutBGLs.get(info.layout) ?? [];
        for (const [g, binds] of info.groups) if (bgls[g]) ssrTagLayout(bgls[g], info.label, binds);
      }
    }
    return pipe;
  }

  const origCreateRenderPipeline = GPUDevice.prototype.createRenderPipeline;
  GPUDevice.prototype.createRenderPipeline = function (desc) {
    const info = ssrPrepPipeline(this, desc);
    return ssrPostPipeline(origCreateRenderPipeline.call(this, info.desc), info);
  };
  const origCreateRenderPipelineAsync = GPUDevice.prototype.createRenderPipelineAsync;
  GPUDevice.prototype.createRenderPipelineAsync = function (desc) {
    const info = ssrPrepPipeline(this, desc);
    return origCreateRenderPipelineAsync.call(this, info.desc).then((p) => ssrPostPipeline(p, info));
  };
  const origCreateComputePipeline = GPUDevice.prototype.createComputePipeline;
  GPUDevice.prototype.createComputePipeline = function (desc) {
    const info = ssrPrepPipeline(this, desc);
    return ssrPostPipeline(origCreateComputePipeline.call(this, info.desc), info);
  };
  const origCreateComputePipelineAsync = GPUDevice.prototype.createComputePipelineAsync;
  GPUDevice.prototype.createComputePipelineAsync = function (desc) {
    const info = ssrPrepPipeline(this, desc);
    return origCreateComputePipelineAsync.call(this, info.desc).then((p) => ssrPostPipeline(p, info));
  };

  const origCreateBindGroup = GPUDevice.prototype.createBindGroup;
  GPUDevice.prototype.createBindGroup = function (desc) {
    const bg = origCreateBindGroup.call(this, desc);
    try {
      const tag = desc?.layout && SSR.layoutTags.get(desc.layout);
      if (tag) {
        for (const e of desc.entries) {
          const kind = tag.binds.get(e.binding);
          if (!kind) continue;
          const r = e.resource;
          if (kind === 'U') {
            const buf = r?.buffer ?? r;
            const off = r?.offset ?? 0;
            if (buf && typeof buf.size === 'number' && buf.size >= off + VISU_BYTES) ssrSetPart('U', { buf, off }, tag.label);
          } else if (r) {
            ssrSetPart(kind, r, tag.label);
          }
        }
      }
    } catch (err) { console.error('[u2fx] bind group capture error', err); }
    return bg;
  };

  // Frame counter so ssrStatus can show how fresh each captured part is.
  if (typeof requestAnimationFrame === 'function') {
    const tick = () => {
      SSR.frame++;
      if (SSR.grave.length) {             // destroy retired history textures once nothing can still use them
        SSR.grave = SSR.grave.filter((g) => {
          if (SSR.frame - g.frame < 10) return true;
          try { g.tex.destroy(); } catch { /* ignore */ }
          return false;
        });
      }
      if (SSR.hist) {                     // swap history: last frame's output becomes this frame's input
        SSR.parity = 1 - SSR.parity;
        try { ssrClearHist(1 - SSR.parity); } catch { /* ignore */ }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // ---- track render-pass sizes so history matches the car pass's resolution ----
  const viewSize = new WeakMap();   // GPUTextureView -> [w, h]
  const passSize = new WeakMap();   // GPURenderPassEncoder -> [w, h]
  const origCreateView = GPUTexture.prototype.createView;
  GPUTexture.prototype.createView = function (d) {
    const v = origCreateView.call(this, d);
    try {
      const lvl = d?.baseMipLevel ?? 0;
      viewSize.set(v, [Math.max(1, this.width >> lvl), Math.max(1, this.height >> lvl)]);
    } catch { /* ignore */ }
    return v;
  };
  const origBeginRenderPass = GPUCommandEncoder.prototype.beginRenderPass;
  GPUCommandEncoder.prototype.beginRenderPass = function (desc) {
    const pass = origBeginRenderPass.call(this, desc);
    try {
      const v = desc?.colorAttachments?.[0]?.view;
      const sz = v && (viewSize.get(v) ?? (typeof v.width === 'number' ? [v.width, v.height] : null));
      if (sz) passSize.set(pass, sz);
    } catch { /* ignore */ }
    return pass;
  };

  // ---- hook: bind group 3 whenever a car pipeline is set ----------------------
  for (const Enc of [globalThis.GPURenderPassEncoder, globalThis.GPURenderBundleEncoder]) {
    if (!Enc) continue;
    const origSetPipeline = Enc.prototype.setPipeline;
    Enc.prototype.setPipeline = function (pipe) {
      origSetPipeline.call(this, pipe);
      const kind = SSR.carPipes.get(pipe);
      if (kind) {
        let useHist = false;
        try {
          const sz = passSize.get(this);
          if (sz) {
            ssrNoteSize(sz[0], sz[1]);
            useHist = !SSR.histOff && !!SSR.hist && sz[0] === SSR.hist.w && sz[1] === SSR.hist.h;
          }
        } catch (err) { console.error('[u2fx] history setup failed', err); }
        try { this.setBindGroup(3, ssrBindGroup(pipe, kind, useHist)); }
        catch (err) { console.error('[u2fx] setBindGroup(3) failed', err); }
      }
    };
  }

  // Live tuning
  function ssrPush() {
    if (SSR.dev) {
      SSR.dev.queue.writeBuffer(SSR.params, 0, ssrParamData(TUNE.ssr));
      SSR.dev.queue.writeBuffer(SSR.paramsOff, 0, ssrParamData({ ...TUNE.ssr, enabled: -1 }));
    }
  }
  function ssrSave() {
    const diff = {};
    for (const k of Object.keys(SSR_DEFAULTS)) if (TUNE.ssr[k] !== SSR_DEFAULTS[k]) diff[k] = TUNE.ssr[k];
    try { localStorage.setItem(SSR_SAVE_KEY, JSON.stringify(diff)); } catch { /* ignore */ }
  }
  // ---- per-car lamp profiles: lamp/bulb/groove/lens settings follow the car you drive ----
  const LAMP_KEY = /^(lamp|tailLevel|brakeLevel|bulb(?!Scope)|groove|lens)/;
  const PROFILE_KEY = 'u2fx.lampProfiles';
  let profiles = {};
  try { profiles = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}'); } catch { profiles = {}; }
  const car = { model: null, name: null, isNew: false };
  const lampKeys = () => Object.keys(SSR_DEFAULTS).filter((k) => LAMP_KEY.test(k));
  function profileSave() {
    if (!car.model) return;
    const pr = { _name: car.name };
    for (const k of lampKeys()) pr[k] = TUNE.ssr[k];
    profiles[car.model] = pr;
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profiles)); } catch { /* ignore */ }
  }
  function carChanged(model, name) {
    if (model == null || model === '') return false;
    model = String(model);
    if (model === car.model) { if (name) car.name = name; return false; }
    car.model = model;
    car.name = name || model;
    const pr = profiles[model];
    if (pr) {
      Object.assign(TUNE.ssr, ssrClean(pr));
      car.isNew = false;
      console.log(`[u2fx] lamp profile loaded for ${car.name}`);
    } else {
      car.isNew = true;                       // start from the current settings, saved under this car from now on
      profileSave();
      console.log(`[u2fx] new lamp profile for ${car.name} (copied from current settings)`);
    }
    ssrPush();
    ssrSave();
    return true;
  }
  fx.lampProfiles = () => console.table(Object.fromEntries(Object.entries(profiles).map(([k, v]) => [k, { car: v._name, bulbs: v.bulbCount, mode: v.lampMode }])));
  fx.lampProfileDelete = (model) => { delete profiles[String(model)]; localStorage.setItem(PROFILE_KEY, JSON.stringify(profiles)); };
  fx.car = car;

  fx.ssrSet = (o, quiet) => {
    const clean = ssrClean(o);
    Object.assign(TUNE.ssr, clean);
    ssrPush();
    ssrSave();
    if (Object.keys(clean).some((k) => LAMP_KEY.test(k))) { profileSave(); car.isNew = false; }
    if (!quiet) console.log('[u2fx] ssr', { ...TUNE.ssr });
  };
  fx.ssrReset = () => { Object.assign(TUNE.ssr, SSR_DEFAULTS); ssrPush(); ssrSave(); profileSave(); console.log('[u2fx] settings reset to script defaults (current car profile too)'); };
  fx.ssrExport = () => {
    const txt = '    ssr: ' + JSON.stringify(TUNE.ssr, null, 6).replace(/"(\w+)":/g, '$1:').replace(/\n}/, ',\n    },');
    console.log('[u2fx] paste this over the ssr: { ... } block in the script to make these the defaults:\n' + txt);
    return txt;
  };

  // ---- bridge for the in-game tuner widget (dock widget posts messages to this page) ----
  window.addEventListener('message', (ev) => {
    const m = ev.data;
    if (!m || typeof m !== 'object' || typeof m.__u2fx !== 'string') return;
    const reply = (msg) => { try { ev.source?.postMessage({ __u2fx: 'state', ...msg }, '*'); } catch { /* ignore */ } };
    const state = () => reply({
      version: GM_VERSION,
      ssr: { ...TUNE.ssr },
      defaults: SSR_DEFAULTS,
      patches: PATCHES.map((p) => ({ id: p.id, desc: p.desc, on: !fx.disabled.has(p.id) })),
      live: !!ssrCurrentRes(),
      car: car.model ? { model: car.model, name: car.name, isNew: car.isNew, profiles: Object.keys(profiles).length } : null,
    });
    switch (m.__u2fx) {
      case 'hello': state(); break;
      case 'car': if (carChanged(m.model, typeof m.name === 'string' ? m.name : null) && ev.source) state(); break;
      case 'set': fx.ssrSet(m.values, true); break;
      case 'wash': fx.wash(); break;
      case 'reset': fx.ssrReset(); state(); break;
      case 'export': fx.ssrExport(); break;
      case 'toggle': if (PATCHES.some((p) => p.id === m.id)) fx.toggle(m.id); state(); break;
      case 'reload': location.reload(); break;
      default: break;
    }
  });
  fx.wash = () => { dirtStart = performance.now(); ssrPush(); console.log('[u2fx] car washed'); };
  setInterval(() => {   // keep the dirt level ticking up
    if (SSR.dev && TUNE.ssr.dirtBuild > 0) {
      SSR.dev.queue.writeBuffer(SSR.params, 0, ssrParamData(TUNE.ssr));
      SSR.dev.queue.writeBuffer(SSR.paramsOff, 0, ssrParamData({ ...TUNE.ssr, enabled: -1 }));
    }
  }, 5000);
  fx.ssrStatus = () => {
    console.table({ ...SSR.log, haveAllInputs: !!ssrCurrentRes(), resourceVersion: SSR.ver, history: SSR.hist ? `${SSR.hist.w}x${SSR.hist.h}` : 'not created', historyOff: SSR.histOff, gpuErrors: SSR.fault, passSizes: [...SSR.sizes.keys()].join(' ') });
    const P = SSR.parts;
    console.table(Object.fromEntries(['U', 'hiz', 'pyr'].map((k) => [k, P[k]
      ? { from: P[k].src, boundFramesAgo: SSR.frame - P[k].frame, captures: P[k].n }
      : { from: '(never captured)', boundFramesAgo: '-', captures: 0 }])));
    console.table(SSR.declared);
  };

  // ---- hook: shader modules -------------------------------------------------
  const origCreateShaderModule = GPUDevice.prototype.createShaderModule;
  const carLabel = (label, code) =>
    (typeof label === 'string' && /^ps_\d+_vis(_centroid)?$/.test(label) && code.includes('ibl_coat')) ? 'ps_274_vis' : label;
  GPUDevice.prototype.createShaderModule = function (desc) {
    let newDesc = desc;
    let tag = null;
    try {
      const code = desc?.code ?? '';
      const rawLabel = desc?.label ?? null;
      // The car shader's number and MSAA "_centroid" suffix can change between game builds.
      const label = carLabel(rawLabel, code);
      const hash = fnv1a(code);
      if (!fx.shaders.has(hash)) fx.shaders.set(hash, { code, label, count: 0, tags: tagShader(code) });
      fx.shaders.get(hash).count++;

      if (fx.overrides[hash]) {
        newDesc = { ...desc, code: fx.overrides[hash] };
        tag = `override ${hash}`;
      } else if (label) {
        const { code: patched, results } = applyPatches(label, code, fx.disabled);
        for (const r of results) fx.patchLog.push({ shader: label, ...r });
        if (patched !== code) {
          newDesc = { ...desc, code: patched };
          tag = `${label}: ${results.filter((r) => r.status === 'applied').map((r) => r.id).join(', ')}`;
        }
        for (const r of results) if (r.status.startsWith('MISMATCH')) console.warn(`[u2fx] ${r.id} on "${label}": ${r.status}`);
      }
    } catch (e) {
      console.error('[u2fx] shader hook error', e);
      newDesc = desc;
    }

    const mod = origCreateShaderModule.call(this, newDesc);
    // Remember which modules the car-SSR plumbing must follow.
    try {
      const binds = ssrScanModule(desc?.code ?? '', desc?.label);
      if (binds.length && carLabel(desc?.label, desc?.code ?? '') !== 'ps_274_vis') {
        SSR.modInfo.set(mod, { label: desc?.label ?? '?', binds });
        SSR.declared[desc?.label ?? '?'] = [...new Set(binds.map((x) => x.kind))].join(',');
      }
    } catch { /* ignore */ }
    if (carLabel(desc?.label, desc?.code ?? '') === 'ps_274_vis' && newDesc !== desc && newDesc.code.includes('@group(3) @binding(0) var<uniform> U2V')) SSR.carModules.add(mod);
    if (tag) {
      console.log(`[u2fx] patched ${tag}`);
      // If our edit broke compilation, say so loudly; the game will likely lose that material.
      mod.getCompilationInfo?.().then((info) => {
        for (const m of info.messages) if (m.type === 'error') console.error(`[u2fx] COMPILE ERROR (${tag}) line ${m.lineNum}: ${m.message}`);
      });
    }
    return mod;
  };

  // ---- hook: textures (spot cube / env maps) ---------------------------------
  const origCreateTexture = GPUDevice.prototype.createTexture;
  GPUDevice.prototype.createTexture = function (desc) {
    const tex = origCreateTexture.call(this, desc);
    try {
      const s = desc.size;
      const [w, h, layers] = Array.isArray(s) ? [s[0], s[1] ?? 1, s[2] ?? 1] : [s.width, s.height ?? 1, s.depthOrArrayLayers ?? 1];
      if (layers === 6) fx.envTextures.push({ w, h, format: desc.format, mips: desc.mipLevelCount ?? 1, label: desc.label ?? null });
    } catch { /* ignore */ }
    return tex;
  };

  console.log('[u2fx] v0.26 hooks installed. __u2fx.list() / .status() / .toggle(id) / .ssrSet({...}) / .ssrStatus()');
})();
