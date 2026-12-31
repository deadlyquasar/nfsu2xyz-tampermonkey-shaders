// ==UserScript==
// @name         U2FX - NFSU2 Revived shader patcher
// @namespace    dangerdook.u2fx
// @version      0.88
// @description  Label-matched WGSL patches for car paint, glass, rain-on-glass, wet roads and car shadows.
// @match        https://nfsu2.xyz/*
// @run-at       document-start
// @noframes
// @grant        none
// @inject-into  page
// ==/UserScript==

(() => {
  'use strict';
  // If the script can't start, the tuner is told why
  const BOOT = { ok: false, why: 'it is still starting' };
  if (typeof window !== 'undefined') {
    window.addEventListener('message', (ev) => {
      if (BOOT.ok || ev.data?.__u2fx !== 'hello') return;
      try { ev.source?.postMessage({ __u2fx: 'dead', text: BOOT.why }, '*'); } catch { /* ignore */ }
    });
  }
  const start = () => {
  if (!('gpu' in navigator) || typeof GPUDevice === 'undefined') {
    BOOT.why = `this page has no WebGPU (${globalThis.isSecureContext === false ? 'not a secure page' : 'gpu' in navigator ? 'GPUDevice is missing' : 'navigator.gpu is missing'}, Chrome ${/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? '?'})`;
    console.warn(`[u2fx] ${BOOT.why}`);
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
      // Whole features on/off (see SWITCHES). Off keeps the settings below as they are
      onReflect: 1, onLight: 1, onBounce: 1, onShadow: 1, onEdges: 1, onTail: 1, onHead: 1, onSmoke: 1, onSmokeLight: 1, onDrops: 1, onDirt: 1, onSpeakers: 1,
      enabled: 1,        // 0/1
      strength: 2.75,     // SSR confidence boost; 1 = normal, ~2 fills in faded hits; above ~2 changes nothing (full replace)
      gain: 1.15,         // brightness of SSR colour vs cubemap - tune if SSR looks too hot/dim
      startOffset: 0.07, // m; ray starts this far off the paint (avoids self-hits)
      maxDist: 80,     // m; longest reflection ray
      steps: 48,         // ray steps (max 48); more = fewer misses, more GPU
      thickness: 1.25,   // m; how "thick" scene depth is assumed (higher = fewer gaps, more smearing)
      maxCamDist: 105,  // m; cars further than this from the camera skip SSR
      lod: 0.85,          // HDR pyramid mip to sample; higher = blurrier reflection
      cap: 7,          // clamp on reflected HDR brightness (stops fireflies)
      cubeGain: 2,    // stock 1.0  port's clearcoat cubemap lobe (outside garage); works with enabled: 0
      jitter: 0,       // per-pixel ray start noise (0..1); 0 = clean but can band, 1 = grainy
      stockRefl: 0.16,    // stock 1.0  ORIGINAL 2004 cubemap reflection baked into the paint - the dominant one
      reflGain: 2.65,     // stock 1.0  brightness of the whole car reflection (SSR + cubemap)
      // Scatter: bright lights in the reflection get a soft halo (clearcoat glow)
      scatter: 0.2,      // halo strength on SSR reflections (0 = off)
      scatterLod: 3.3,   // how much blurrier the halo is than the reflection (mip levels)
      scatterThresh: 0.55,// brightness a light needs before it scatters
      cubeScatter: 0,  // halo strength on cubemap reflections (0 = off)
      // Body-locked reflection warp (moves with the car)
      wave: 0.019,        // panel waviness strength (0 = off); ~0.01 subtle, 0.05 wobbly
      waveFreq: 1.95,     // waves per metre
      peel: 0.0025,       // orange-peel strength (0 = off)
      peelFreq: 107,    // bumps per metre; when too fine to see, it turns into blur instead
      peelBlur: 0,       // how much unresolved orange peel blurs reflections (mip levels per unit peel)
      peelFade: 4,     // how far peel stays visible before fading to blur (higher = farther, may shimmer)
      shineWarp: 1.2,    // ripple Custom Shine glow brightness with the wave/peel noise (0 = smooth)
      // Taillights with depth
      lampFx: 2,         // overall strength of the reshaped taillight glow (0 = stock lamps)
      tailLevel: 0.7,   // running/parking light brightness (stock 1)
      brakeLevel: 2.4,   // brake light brightness (stock 1)
      lensTex: 0.5,      // brightness of the taillight texture itself, without the glow, on top of following the surroundings like the paint (0 = black)
      lampDepth: 0.031,  // m; how far the emitters sit behind the lens
      lampCell: 0.15,   // m; emitter spacing (small = LED grid, ~0.08 = bulb hotspots)
      lampStructure: 1,// how visible the individual emitters are (0 = even glow)
      lampAim: 5.8,      // how tightly the glow is aimed straight back (higher = dimmer at an angle)
      lampHeat: 1.5,     // how much on-axis cores shift toward orange-white
      // Incandescent bulbs (lampMode 1). Positions are car-local metres on ONE side; mirrored to the other.
      // Use debug: 12 to see each bulb's outline (coloured by number) over the lights while placing them.
      lampMode: 1,       // 0 = emitter grid, 1 = placed bulbs
      bulbCount: 2,      // bulbs per side (1-10)
      bulbScope: 0,      // 0 = bulbs on your car only (other cars use the grid), 1 = all cars
      bulbGlow: 1.65,     // size of the soft glow around each filament
      grooves: 1,        // grooved lens over the bulbs: 0 off, 1 vertical (shimmer moving left/right), 2 horizontal
      groovePeriod: 0.03, // m; groove width
      grooveStrength: 0.51, // how far each groove bends the view (bulb stretch)
      grooveProfile: 0,  // 0 cylindrical flutes (smooth waves), 1 prism facets (stepped copies)
      // Lamp lens reflections (all lamps)
      lensRefl: 0.1,     // strength of real reflections on lamp lenses (0 = port's stock sheen only)
      lensF0: 0.05,      // face-on reflectivity of the plastic (grazing angles go to 1)
      lensHL: 1,       // streetlamp / headlight highlights on lenses
      lensBlur: 0.1,     // reflection blur on lenses (mip)
      // Headlights: the housing and the clear cover over it
      headTex: 0.7,      // brightness of the headlight's texture, on top of following the surroundings like the paint
      headGlow: 1.25,     // light in the reflector around the bulb while the headlights are on (the bulb itself stays)
      headRefl: 0.1,       // reflections and lamp highlights on the headlight lens
      headDepth: 0,  // m; how far the texture sits behind the lens
      headPattern: 0,    // pressed glass: 0 clear, 1 vertical ribs, 2 square blocks
      headSize: 0.014,   // m; width of a rib or block
      headBend: 0.85,     // how far the glass bends what is behind it
      headFilm: 0.45,     // rainbow shimmer of a thin film, in the reflections only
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
      // Paint light from the surroundings (the game lights cars almost the same everywhere)
      sceneLight: 1,     // 0 = the game's own paint brightness, 1 = follows how bright the surroundings are
      sceneRef: 0.48,     // surroundings this bright leave the paint as the game lights it; darker ones dim it
      sceneRoad: 0.8,   // how much of that comes from the road under the car (its material changes, so it's a rough guide)
      sceneEase: 0.4,    // seconds the paint takes to follow a change in the surroundings
      roadEase: 0.25,       // same for the road (four times slower when it gets brighter)
      sceneMin: 0,    // never dimmer than this share of the game's own brightness
      lampLight: 0.95,    // streetlamps and other cars' headlights falling on the paint
      lampTint: 1,       // how much blue, green, red, purple and yellow lamps colour the paint (0 = barely)
      otherCars: 1,      // 1 = cars around you get their own brightness and tint, 0 = they share yours
      otherEase: 0.9,    // seconds their light takes to follow a change
      // Car shadows
      lampShadows: 0.83, // how dark cars' shadows from streetlamps get
      headShadows: 0.84, // same for shadows from headlights
      lampHold: 3,       // seconds a lamp keeps casting shadows after the game drops it (5 x longer while it's close by and only out of view)
      lampReach: 2.4,    // how far away a lamp still casts a shadow, 1 = as before v0.54
      smokeHide: 1,      // smoke hides ambient occlusion and shadows of what's behind it; 0 = as the game does it
      smokeThick: 0.9,     // tire smoke as soft 3D clouds with light and car shadows inside: how thick; 0 = the game's flat cards
      smokeWisps: 1,  // how ragged and wispy the clouds are; 0 = smooth
      smokeGray: 0.45,   // how gray the tire smoke is: 0 = as bright as before, 1 = dark gray
      rainMist: 0.45,       // spray that cars throw up on a wet road, more the faster they go; 0 = none
      sprayFade: 0.65,    // s; how long that spray hangs in the air
      sprayWhite: 0.9,     // how bright and white spray is where it's thick; thin spray stays a darker gray
      smokeFade: 4.1,      // s; how long smoke hangs in the air after the game has dropped it
      smokeSpread: 1.25,    // how fast it widens and thins
      smokeRise: 0.25,      // how fast it rises
      smokePush: 1.25,      // how much moving cars drag it along
      smokeJet: 0.95,          // burnout: how hard the spinning wheels blow the smoke out behind the car; 0 = it wells up around it
      nosFade: 0.35,        // s; how long nitrous hangs in the air
      nosThick: 0.5,        // how thick it is; 1 = every puff as thick as the game's
      smokeTrail: 2.7,        // drifts: one even trail from the smoking wheels, how thick; 0 = the game's separate puffs
      smokeCloud: 1.55,      // burnout: the thin cloud that slowly builds up around the car
      smokeLight: 1.15,     // neon, tail lights, headlights and lamps light up the smoke near them; 0 = off
      lampFade: 1.5,     // seconds those shadows then take to fade out
      shadowFill: 0.05,  // light that comes from everywhere and softens those shadows
      glowLight: 4.6,      // light on your car's paint from glowing signs, windows and lamps around it
      selfShade: 0.91,    // how strongly cars shade themselves, e.g. under a spoiler
      selfAway: 0.6,     // how strongly panels that face away from the lamp go into shade, compared with a shadow
      paintFix: 1,       // bodies the game labels "no paint" although their texture is glossy: 0 leave flat, 1 treat car bodies as gloss paint, 2 everything glossy
      speakers: 30,      // how far the speakers in your trunk move with the music (mm), 0 = off
      edgeWidth: 7,      // rounding of hard creases and panel ends on cars (mm), 0 = off
      edgeShine: 2,    // strength of the highlight on those rounded edges
      edgeFade: 14,      // how quickly it fades as an edge turns away from the camera
      edgeSoft: 0.8,     // how much the two sides of a crease blend into each other
      glowWorld: 1.7,    // the port's own glow of nearby bright things onto the scene, times this
      // Position-aware cubemap
      parallax: 1,     // 0 = infinitely distant cubemap (stock), 1 = fully corrected
      proxyRadius: 14.5,   // m; rough distance to the surroundings (buildings, walls)
      groundDrop: 2,  // m; road height below the car's centre, for this effect only
      proxyCenter: 0,    // 0 = cubemap captured at your car, 1 = at the camera
      // Reflection history (temporal)
      history: 1,        // 0/1
      histMemory: 1.1,  // seconds a reflection lingers after SSR loses it (standing still; up to 6x shorter in motion)
      histBlend: 0.3,    // how much each new frame counts (lower = smoother but more lag)
      histTol: 0.055,     // m; how close a body point must be to count as "the same spot" last frame
      // Tinted base-coat layer under the clearcoat
      under: 1.1,        // strength (0 = off)
      underDepth: 0.11,  // m; how deep the base-coat mirror sits below the paint (exaggerated; 0 = lines up with the clearcoat)
      underLod: 0.7,     // blurriness (mip level)
      // Dust & grime
      dirt: 1,         // full dirt amount (0 = off, 1 = filthy)
      dirtBuild: 48,     // minutes to build up to full; 0 = instantly. __u2fx.wash() resets
      dirtHeight: 0.4,   // m in car-local Z where dirt fades out; tune with debug: 4
      dirtScale: 10,    // splotch size (higher = smaller splotches)
      dirtRear: 2.15,     // extra dirt toward the back
      dirtHaze: 1,       // how much the dust blurs and dims reflections
      dirtShade: 0.3,    // 0 = black soot, 1 = light brown dust
      dirtRain: 0.9,     // dirt left in the rain, apart from the tracks running drops wipe into it (0 = rain washes everything off)
      dirtWash: 4,       // minutes of rain until the car is clean (0 = never). Dry again, the dust comes back over dirtBuild, 1 minute at least
      mud: 1,            // mud splashes behind the wheels
      mudSize: 1,        // size of the splashes
      // Rain on the car
      dropGain: 0.9,       // wet film shine: the port's overall extra reflection in rain (stock 1). Not the droplets.
      dropsMode: 1,      // 1 = individual animated droplets, 0 = the port's own beads
      dropsSize: 0.65,      // droplet size multiplier
      dropsDensity: 2,   // how many droplets
      dropsLens: 0.75,      // dark rim / bright crescent strength (the "round lens" look)
      dropsRefl: 0.4,      // reflections and light sparkle on the droplets
      dropsRun: 2,       // how many running drops (down the sides and glass, rearward at speed)
      dropsRunSpeed: 1.55,  // speed of the running drops
      dropsWind: 1,      // how strongly driving speed bends running drops toward the tail (0 = always straight down)
      dropsFar: 0,     // how much droplets may grow with camera distance to stay visible (0 = true size)
      dropsDist: 3.8,    // how strongly droplets smaller than a pixel still show (1 = physically right, higher = visible farther)
      dropsDry: 0,       // 0..1 droplets even without rain (parked in the dry, garage)
      dropsGlass: 1,     // droplet strength on the outside of the windows
      flakeGain: 1.75,   // metallic flake sparkle (port's own; reflGain made them very bright). 0 = off
      flakeDist: 5,    // stretches the port's flake fade (stock: gone by 7.2 m); higher = sparkle farther
      // Ground bounce + horizon occlusion
      bounce: 1.3,       // fill light from the ground below (underglow, lit asphalt); 0 = off
      bounceSoft: 0.3,     // how blurry the road's light is
      bounceWide: 0.55,     // how far from the car the road still counts, 1 = up to about 1.3 m
      neonBounce: 0.35,     // light of the neon under a car, thrown back up by the road; 0 = off
      horizon: 0.22,     // how much downward reflections are replaced by the ground (0 = stock sky-ish)
      // Highlights from real lights
      highlights: 2.5,   // strength (0 = off)
      hlShine: 750,      // sharpness on full-gloss paint (higher = tighter pinpoint)
      hlLamps: 1,        // streetlamps on/off
      hlBeams: 1,        // other cars' headlight beams on/off
      debug: 0,          // 0 off | 1 SSR | 2 magenta | 3 depth | 4 dirt | 5 under x4 | 6 under source | 7 highlights | 8 bounce | 9 history | 10 cubemap direction check | 11 lamp structure | 12 bulb outlines | 13 droplets | 14 speed | 15 cubemap only | 16 cubemap see-through | 17 light on the paint | 18 only screen-space reflections | 19 only shadows
    },
  };
  /*TUNE_END*/
  // What a feature that's switched off looks like to the rest of the script: values with which its work is really skipped, not just hidden
  const SWITCHES = {
    onReflect: { enabled: 0, under: 0, history: 0 },
    onLight: { sceneLight: 0, lampLight: 0, glowLight: 0, otherCars: 0, highlights: 0 },
    onBounce: { bounce: 0, neonBounce: 0, horizon: 0 },      // all three, or the road is still looked up
    onShadow: { lampShadows: 0, headShadows: 0, selfShade: 0 },
    onEdges: { edgeWidth: 0 },
    onTail: { lampFx: 0, lensRefl: 0, lensHL: 0 },
    onHead: { headTex: -1, headRefl: 0 },                    // -1: the game's own headlights
    onSmoke: { smokeThick: 0, rainMist: 0 },
    onSmokeLight: { smokeLight: 0, smokeHide: 0 },
    onDrops: { dropsMode: 0 },
    onDirt: { dirt: 0, mud: 0 },
    onSpeakers: { speakers: 0 },
  };
  const switched = (t) => {
    const off = Object.keys(SWITCHES).filter((k) => t[k] < 0.5);
    return off.length ? Object.assign({ ...t }, ...off.map((k) => SWITCHES[k])) : t;
  };

  // WGSL needs float literals to look like floats.
  const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));

  // Injected into ps_274_vis. Group 3 is bound by the JS hooks below.
  // Uses LAST frame's HDR pyramid + linear depth (the car is drawn before this
  // frame's are built), reprojected with the port's own prevVpRel matrix.
  // The road under a car, measured by CAR_LIGHT_WGSL from last frame's picture. at(i) = one of 69 rows: 16 cars x 4, 3 of the
  // light readings, then your own car. Result: the road's up direction and how high p is above it (up = 0: not measured yet)
  const roadWgsl = (at, frame) => /* wgsl */ `
fn u2fx_road(p: vec3f) -> vec4f {
  var best = 6.0;
  var out = vec4f(0.0);
  for (var i = 0u; i < 17u; i++) {
    let own = i == 16u;
    let c = ${at('select(i * 4u, 67u, own)')};
    if (c.w < 0.5 || (${frame} + 65537.0 - c.w) % 65536.0 > 60.0) { continue; }
    let v = p - c.xyz;
    let d = length(v);
    if (d >= best) { continue; }
    let u = ${at('select(i * 4u + 3u, 68u, own)')};
    if (u.w <= 0.0) { continue; }
    best = d;
    out = vec4f(u.xyz, dot(u.xyz, v) + u.w);
  }
  return out;
}
`;
  // Last frame's camera, seen from this frame's: the point its matrix sends to nowhere
  const PREV_EYE = /* wgsl */ `
fn u2fx_prev_eye() -> vec3f {
  let M = U2V.prevVpRel;
  let x = vec3f(M[0].x, M[1].x, M[2].x);
  let y = vec3f(M[0].y, M[1].y, M[2].y);
  let w = vec3f(M[0].w, M[1].w, M[2].w);
  let det = dot(x, cross(y, w));
  return -(M[3].x * cross(y, w) + M[3].y * cross(w, x) + M[3].w * cross(x, y)) / select(det, 1e-6, abs(det) < 1e-6);
}
`;
  // Speakers found in your trunk (SPK below). lv: how far the big and the small ones are pushed out right now (m)
  const SPK_WGSL = /* wgsl */ `struct U2fxSpk { lv: vec4f, pad: array<vec4f, 15>, n: vec4u, s: array<vec4f, 48>, why: array<vec4u, 128>, dbg: array<vec4u, 32>, uv: array<vec4f, 32>, folk: vec4u, who: array<vec4u, 128> }      // folk.x: has anyone been seen. who: people, by the fingerprints of their models, four per drawer (the last 6 bits say which). From 64 on: ones a car has too, never people. s: middle + radius, direction + 1 for a small one, where the car's front is. why: per part, for test view 29`;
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
  view: mat4x4f,           // 128: world -> view (x right, y up, z depth)
  pad: array<vec4f, 12>,   // 192..384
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
// c: lod, cap, cubeGain, jitter                  d: debug mode, stockRefl, reflGain, otherCars
// e: scatter, scatterLod, scatterThresh, cubeScatter   f: peel, peelFreq, wave, waveFreq
// g: under, underDepth (m), underLod, cubemap capture on             h: dirtNow, dirtHeight, dirtScale, dirtRear
// i: dropGain (wet film), dropsWind, otherEase, flakeGain
// j: bounce, bounceSoft, bounceWide, horizon          k: highlights, hlShine, hlLamps, hlBeams
// l: shineWarp, peelBlur, peelFade, flakeDist                  m: history on, memory (s), blend, match tolerance (m)
// n: parallax strength, proxy radius (m), ground drop (m), proxy centre (0 car, 1 camera)
// o: lampFx, tailLevel, brakeLevel, lampDepth (m)      p: cell size (m), structure, collimation, core heat
// q: lamp mode (0 grid, 1 bulbs), bulb count, scope (0 my car, 1 all), glow   bulbs[i]: y (m, mirrored), z (m), radius (m), brightness
// r: lens grooves (0 off, 1 vertical, 2 horizontal), groove period (m), groove strength, profile (0 cylindrical, 1 prism)
// s: lens reflection strength, lens F0, lens highlight strength, lens blur
// t: dropsMode, size, density, lens     u: refl, run amount, run speed, far growth     w: dry amount, glass amount, time (s), visible distance
// x: sceneLight, sceneRef, lampLight, sceneMin
// glow: light from glowing signs, windows and lamps in the cubemap, same order as amb, times glowLight (glow[0].w = headShadows, glow[1].w = paintFix, glow[2].w = lensTex)
// amb: light arriving from cubemap +X, -X, +Y, -Y, +Z, -Z, averaged and steadied by the script (amb[0].w = 1 once known, amb[1].w = share of the road, amb[2].w = lampTint, amb[3..5].w = hue of a coloured pool of light x its strength)
// y: neonBounce, dirtHaze, mud, mudSize     z: dirtShade, dirtRain, washed per second of rain, dusty again per dry second
struct U2fxP { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h: vec4f, i: vec4f, j: vec4f, k: vec4f, l: vec4f, m: vec4f, n: vec4f, o: vec4f, p: vec4f, q: vec4f, r: vec4f, s: vec4f, bulbs: array<vec4f, 10>, t: vec4f, u: vec4f, w: vec4f, x: vec4f, amb: array<vec4f, 6>, glow: array<vec4f, 6>, y: vec4f, z: vec4f, hd: vec4f, he: vec4f }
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
// Samples from your car's paint (normal, view ray, direction to the car, cubemap direction), only for the check shown in the tuner
@group(3) @binding(9) var<storage, read_write> u2fxProbe: array<vec4f, 12325>;   // 1024 samples, one cubemap capture (u2fx_capture), light readings (u2fx_light_probe), light at other cars (CAR_LIGHT_WGSL)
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
// Paint keeps its shine in the texture's alpha (about a half). Interior, tyres and road signs are simply opaque there, all 1.
// Vinyls are 1 as well, so ask the smallest copy of the texture, the average of all of it
fn u2fx_painted(a: f32) -> bool {
  return a < 0.94 || textureSampleLevel(tex1, smp1, vec2f(0.5), f32(textureNumLevels(tex1) - 1u)).a < 0.97;
}
// Kind of surface for vis_car_pbr. Some painted bodies arrive as 0 (no paint) with a glossy texture; real matte paint has next to no gloss there
var<private> U2FX_FIXED: bool = false;   // this surface was turned into paint here
var<private> U2FX_TIRE: bool = false;    // a tire of your car that arrived without the game's own rubber label (9)
// Some cars arrive with all their labels in order. Then "no paint" is true (interior, trim) and nothing may be turned into paint.
// u2fxProbe[12322].w = when your own car's body was last seen with its paint label
// u2fxProbe[12321].y = when its fenders or bumpers were last seen glossy but labelled "no paint". That outweighs the other: add-on parts can
// carry a paint label on a car whose body has none
fn u2fx_own_spot(rel: vec3f) -> vec2f {                                    // metres along and beside your car's middle, far away if it isn't yours
  if (U2V.carPos.w <= 0.0) { return vec2f(99.0); }
  let q = rel - (U2V.carPos.xyz - U2V.cam.xyz);
  let fw = normalize(vec3f(U2V.carFwd.xy, 0.0) + vec3f(1e-6, 0.0, 0.0));
  return select(vec2f(99.0), vec2f(abs(dot(q, fw)), abs(q.x * fw.y - q.y * fw.x)), abs(q.z) < 1.8);
}
fn u2fx_note_label(kind: f32, gloss: f32, rel: vec3f) {
  let px = vec2u(max(U2FX_FRAG, vec2f(0.0)));
  if (kind > 3.5 || gloss <= 0.18 || !U2FX_HAS_FRAG || px.x % 4u != 0u || px.y % 4u != 0u) { return; }
  let p = u2fx_own_spot(rel);
  // Speaker cones carry a paint label of their own even when the body has none, so nothing in the trunk counts
  if (p.y < 0.6 && dot(rel - (U2V.carPos.xyz - U2V.cam.xyz), U2V.carFwd.xyz) < -0.6) { return; }
  if (p.x < max(U2V.carFwd.w, 1.9) && p.y < 1.0) { u2fxProbe[12322u].w = U2P.w.z; }
}
fn u2fx_labels_fine() -> bool {
  let seen = u2fxProbe[12322u].w;
  let bare = u2fxProbe[12321u].y;
  if (bare > 0.0 && U2P.w.z >= bare && U2P.w.z - bare < 10.0) { return false; }
  return seen > 0.0 && U2P.w.z >= seen && U2P.w.z - seen < 10.0;
}
fn u2fx_note_bare(gloss: f32, rel: vec3f, lpos: vec3f) {
  let px = vec2u(max(U2FX_FRAG, vec2f(0.0)));
  if (gloss <= 0.18 || gloss >= 0.94 || !U2FX_HAS_FRAG || px.x % 4u != 0u || px.y % 4u != 0u) { return; }
  if (length(lpos.xz) < 0.42 && abs(lpos.y) < 0.25) { return; }                  // a wheel
  let p = u2fx_own_spot(rel);
  if (p.x < max(U2V.carFwd.w, 1.9) && p.y < 1.0 && (p.y > 0.72 || p.x > 1.7)) { u2fxProbe[12321u].y = U2P.w.z; }
}
// The inside of your car: dashboard, seats, trim. The game has no label for it, only "no paint". So it goes by the place, and by the texture:
// opaque all over, while paint keeps its shine in the alpha. No drops, dirt, wet shine or edge highlights there, but the light of the surroundings
var<private> U2FX_INSIDE: bool = false;
${SPK_WGSL}
@group(3) @binding(11) var<uniform> U2SP: U2fxSpk;
var<private> U2FX_SPK: f32 = 1.0;                                              // from our vertex shader: 2 on a cone
// Skaters: the game draws people as painted bodywork. They get its plain look instead: no reflections, shine, drops or dirt
fn u2fx_person() -> bool { return U2FX_SPK > 2.5; }
fn u2fx_is_inside(gloss: f32, rel: vec3f, lpos: vec3f) -> bool {
  let m = psc(24u);
  let p = u2fx_own_spot(rel);
  if (m.z >= 0.5 || (u32(max(m.x, 0.0) + 0.25) & 16u) != 0u || p.x > 1.5 || p.y > 0.85) { return false; }
  if (p.x > 0.7 && p.y > 0.45 && length(lpos.xz) < 0.42 && abs(lpos.y) < 0.25) { return false; }    // a wheel, measured from its own middle
  let eye = u2fx_own_spot(vec3f(0.0));
  if (eye.x < 1.2 && eye.y < 0.7 && length(rel) < 0.95) { return true; }    // driver's view: gauges have see-through textures
  return u2fx_labels_fine() || !u2fx_painted(gloss);
}
fn u2fx_fin(gloss: f32, rel: vec3f, lpos: vec3f) -> f32 {
  let m = psc(24u);
  if (u2fx_person()) { U2FX_INSIDE = true; return 0.0; }
  let speaker = U2FX_SPK > 1.99;
  if (m.z < 0.5) { u2fx_note_bare(gloss, rel, lpos); }
  U2FX_INSIDE = speaker || u2fx_is_inside(gloss, rel, lpos);
  if (speaker || (U2FX_INSIDE && U2P.glow[1].w < 1.5)) { return m.z; }
  if (m.z >= 0.5) { u2fx_note_label(m.z, gloss, rel); }
  if (m.z >= 0.5 || gloss <= 0.18) { return m.z; }
  var body = (u32(max(m.x, 0.0) + 0.25) & 16u) != 0u;                 // the game's own mark for painted bodywork
  // Your own car can lack that mark too, and road signs look the same to the shader, so go by the car's outline
  if (U2V.carPos.w > 0.0) {
    let p = u2fx_own_spot(rel);
    let along = p.x;
    let side = p.y;
    if (along < max(U2V.carFwd.w, 1.9) + 0.35 && side < 1.25) {
      if (U2P.glow[1].w < 1.5 && u2fx_labels_fine()) { return m.z; }
      let paint = u2fx_painted(gloss);
      body = body || paint;
      // Wheels are measured from their own middle; the interior near the car's middle is too, hence the distance to it
      U2FX_TIRE = !paint && U2P.glow[1].w > 0.5 && along > 0.7 && side > 0.45 && length(lpos.xz) < 0.42 && abs(lpos.y) < 0.25;
      if (U2FX_TIRE) { return m.z; }
    }
  }
  let fix = U2P.glow[1].w;
  U2FX_FIXED = fix > 1.5 || (fix > 0.5 && body);
  return select(m.z, 1.0, U2FX_FIXED);
}
// The game's own look for rubber (its surface 9), dry part
fn u2fx_rubber(c: vec3f, rel: vec3f, u4: vec4f, gn: vec3f) -> vec3f {
  let v = -normalize(rel);
  let n = vis_car_norm(u4, v, gn);
  let om = 1.0 - clamp(dot(n, v), 0.02, 1.0);
  let arch = mix(0.66, 1.0, smoothstep(0.38, -0.28, n.z));
  return (min(c, vec3f(0.32)) * 0.70 + vec3f(0.042, 0.046, 0.055) * (om * om * om * om * om * 0.38)) * arch;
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
      if (fw > 0.0) { nz += u2fx_wave_at(lpos).x * min(F.z * 25.0, 1.5) * fw; }
    }
    if (F.x > 0.0) {
      let fd = u2fx_peel_fades(lfw, F.y);
      nz += u2fx_peel_at(lpos, fd).x * min(F.x * 100.0, 1.5) * 0.6;
    }
    lit += max(shine, vec3f(0.0)) * clamp(nz * S, -0.9, 2.0);
  }
  if (u2fx_in_garage()) { return lit; }
  let keep = select(clamp(U2P.d.y, 0.0, 1.0), 0.0, u2fx_person());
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

// The game numbers its parts anew in every picture, so the search and its test view tell them apart by their surface's settings
fn u2fx_part_key() -> u32 { let q = bitcast<vec4u>(psc(24u)); var h = (q.x * 73856093u) ^ (q.y * 19349663u) ^ (q.z * 83492791u) ^ (q.w * 2654435761u); h = (h ^ (h >> 15u)) * 2246822519u; return (h ^ (h >> 13u)) & 4095u; }
// Test views for the speakers, from this part's own coordinates. 25 = parts drawn separately, 26 = triangles, 27 = place on the texture, 28 = lines every 5 cm
var<private> U2FX_DX: vec3f;
var<private> U2FX_DY: vec3f;
fn u2fx_part_view(lit: vec3f, at: vec3f, uv: vec2f) -> vec3f {
  let k = u32(U2P.d.x + 0.5);
  if (k == 29u) {                                                               // 29: speakers found, moving slowly. Others: how far the search got with this part
    let shade = 0.35 + 0.65 * abs(normalize(cross(U2FX_DX, U2FX_DY) + vec3f(1e-20)).z);
    if (u2fx_person()) { return vec3f(0.0, 0.9, 0.2) * shade; }                 // green: a person
    if (U2FX_SPK > 1.99) { return vec3f(1.0, 0.0, 0.7) * shade; }
    let key = u2fx_part_key();
    let w = (U2SP.why[key >> 5u] >> vec4u(key & 31u)) & vec4u(1u);
    if (U2FX_SPK > 0.99) { return vec3f(0.6) * shade; }                         // white: our vertex shader isn't used here
    if (U2FX_SPK < 0.6) { return vec3f(0.0, 0.1, 0.8) * shade; }                // blue: doesn't count as your car
    if (psc(24u).z < 0.5 || psc(24u).z > 3.5) { return vec3f(0.0, 0.5, 0.5) * shade; }      // teal: surface kind doesn't fit
    if (w.x == 0u) { return vec3f(0.12) * shade; }                              // grey: too big, or not looked at
    if (w.z == 0u) { return vec3f(0.5, 0.0, 0.8) * shade; }                     // purple: looked at, but turned down there
    if (w.w == 0u) { return vec3f(0.7, 0.6, 0.0) * shade; }                     // yellow: no fan in it
    return vec3f(0.9, 0.2, 0.0) * shade;                                        // orange: has a fan, but wrong shape or size
  }
  if (k < 25u || k > 28u) { return lit; }
  let c = cross(U2FX_DX, U2FX_DY);
  let n = c / max(length(c), 1e-12);
  if (k == 25u) { return (0.15 + 0.85 * fract(vec3f(f32(PIDX % 1024u)) * vec3f(0.618034, 0.754878, 0.569840))) * (0.6 + 0.4 * abs(n.x)); }
  if (k == 26u) { return n * 0.5 + 0.5; }
  if (k == 27u) { let q = fract(uv); return vec3f(q, select(0.0, 1.0, fract(length(q - 0.5) * 10.0) < 0.15)); }
  let w = abs(U2FX_DX) + abs(U2FX_DY);
  return vec3f(0.08) + step(abs(fract(at * 20.0 + 0.5) - 0.5) / 20.0, w);
}
fn u2fx_view(k: f32) -> bool { return abs(U2P.d.x - k) < 0.5; }
fn u2fx_debug(lit: vec3f) -> vec3f {
  let m = u32(U2P.d.x + 0.5);
  switch (m) {
    case 0u, 19u: { return lit; }                                                 // 19: only shadows, drawn by the final picture
    case 1u, 3u: { return select(vec3f(0.0, 0.0, 1.2), U2FX_DBG.rgb, U2FX_DBG.a > 0.0); }   // blue: PBR reflection path never reached
    case 2u: { return lit * vec3f(1.0, 0.15, 1.0) + vec3f(0.6, 0.0, 0.6); }       // whole car magenta
    case 10u, 15u, 16u, 17u: { return U2FX_VIEW; }                                // cubemap checks, light on the paint
    case 12u: { return select(lit, u2fx_bulb_overlay(lit, U2FX_LPOS), dot(U2FX_LPOS, U2FX_LPOS) > 0.0); }
    case 14u: {                                                                   // speed: blue 0, green 50, yellow 100, red 150+ km/h
      let k = u2fx_speed(U2FX_REL) * 3.6;
      let c1 = mix(vec3f(0.0, 0.1, 1.2), vec3f(0.0, 1.0, 0.1), saturate(k / 50.0));
      let c2 = mix(c1, vec3f(1.1, 1.0, 0.0), saturate(k / 50.0 - 1.0));
      return mix(c2, vec3f(1.3, 0.0, 0.0), saturate(k / 50.0 - 2.0));
    }
    default: { return select(vec3f(0.0), U2FX_DBG.rgb, U2FX_DBG.a > 1.5); }       // one effect by itself, black elsewhere
  }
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

// The two noises above at this fragment. The Custom Shine ripple and the reflection warp both need them
var<private> U2FX_NZ: vec4f;     // panel waviness, w = 1 once known
var<private> U2FX_PL: vec4f;     // orange peel
var<private> U2FX_PL_OK: bool;
fn u2fx_wave_at(lpos: vec3f) -> vec3f {
  if (U2FX_NZ.w < 0.5) { U2FX_NZ = vec4f(u2fx_vnoise3(lpos * U2P.f.w + vec3f(3.1, 7.7, 1.3)), 1.0); }
  return U2FX_NZ.xyz;
}
fn u2fx_peel_at(lpos: vec3f, fd: vec2f) -> vec4f {
  if (!U2FX_PL_OK) { U2FX_PL = u2fx_peel(lpos, U2P.f.y, fd.x, fd.y); U2FX_PL_OK = true; }
  return U2FX_PL;
}
// Body-locked reflection warp: large panel waviness + fine orange peel (blurs instead when it would alias)
var<private> U2FX_BLUR: f32;     // extra mip blur from orange peel too fine to resolve (set in u2fx_warp)
fn u2fx_warp(lpos: vec3f, lfw: f32) -> vec3f {
  let F = U2P.f;
  var w = vec3f(0.0);
  U2FX_BLUR = 0.0;
  if (F.z > 0.0) {
    let fade = 1.0 - smoothstep(0.2, 0.5, lfw * F.w);
    if (fade > 0.0) { w += u2fx_wave_at(lpos) * (F.z * fade); }
  }
  if (F.x > 0.0) {
    let fd = u2fx_peel_fades(lfw, F.y);
    if (fd.x + fd.y > 0.0) { w -= u2fx_peel_at(lpos, fd).yzw * (F.x * 0.8); }   // bend by the bump slope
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

// Tinted base coat under the clearcoat: a second mirror lying G.y metres below the paint, tinted with its colour.
// Light bends into the lacquer, bounces off that lower mirror and leaves a little further along the panel, heading the
// same way as the clearcoat reflection. At depth 0 both reflections line up exactly; with depth, near things separate
// from the top reflection more than far ones, like a real double reflection.
fn u2fx_under(rel: vec3f, rw: vec3f, n: vec3f, r_dir: vec3f, tint: vec3f, gloss: f32, f5: f32, in_garage: bool) -> vec3f {
  let G = U2P.g;
  if (G.x <= 0.0 || gloss <= 0.0) { return vec3f(0.0); }
  let ru = select(U2FX_RW, rw, in_garage);
  let along = ru - n * dot(ru, n);                                        // sin(angle), pointing along the panel
  let off = along * (2.0 * max(G.y, 0.0) / sqrt(max(2.25 - dot(along, along), 0.1)));   // 2 * depth * tan(refracted angle), n = 1.5
  let pu = rel + off;
  var cd = r_dir;
  if (U2FX_FIT > 0.0) {
    var dw = u2fx_look(rel, ru);                                          // same as the clearcoat
    if (G.y > 0.0) { dw = normalize(dw + (u2fx_proxy(pu, ru) - u2fx_proxy(rel, ru)) * U2FX_FIT); }
    cd = u2fx_to_cube(dw);
  }
  let ctop = f32(textureNumLevels(tex0)) - 1.0;
  var col = textureSampleLevel(tex0, smp0, cd, min(G.z + 0.2, ctop)).rgb;
  U2FX_SLOD = max(G.z, 0.0);
  let r = u2fx_ssr_core(pu, ru, in_garage, col, 0.5);                     // blurry and faint: half the steps look the same
  U2FX_SLOD = -1.0;
  let src = saturate(r.w);                                                // 0 = cubemap, 1 = screen
  col = mix(col, r.rgb, src);
  let tl = max(max(tint.r, tint.g), tint.b);
  let hue = tint / max(tl, 0.05);                    // paint hue at full brightness
  let outc = col * hue * (G.x * gloss * (1.0 - 0.85 * f5));
  if (u2fx_view(5.0)) { U2FX_DBG = vec4f(outc * 4.0, 2.0); }                         // 5: under-layer x4
  if (u2fx_view(6.0)) { U2FX_DBG = vec4f(mix(vec3f(0.1, 0.2, 1.2), vec3f(0.1, 1.2, 0.2), src), 2.0); } // 6: blue = cubemap, green = screen
  return outc;
}

// Dust and mud. Worked out before the reflection (u2fx_heavy), because dust is mostly something that happens to the reflection: it blurs
// and dims it. Everything here fades out before it gets smaller than a pixel, otherwise it turns into speckles
var<private> U2FX_FILM: f32;     // how thick the dust is, 0-1
var<private> U2FX_TONE: f32;     // patches of lighter and darker dust
var<private> U2FX_MUD: f32;      // how much of the pixel mud covers
// Splashes flung away from 'o' (where the tyre meets the road), long in the direction they flew. p, o in metres on the panel
fn u2fx_splats(p: vec2f, o: vec2f, cell: f32, seed: f32, dens: f32, J: vec4f) -> f32 {
  let grid = 1.0 - smoothstep(0.45, 1.0, sqrt(max(dot(J.xy, J.xy), dot(J.zw, J.zw))) / cell);
  let q = p / cell;
  let id0 = floor(q - vec2f(0.5));
  var m = dens * 0.1 * (1.0 - grid);                                          // too far away to tell them apart: what they cover on average
  if (grid <= 0.0) { return m; }
  for (var c = 0; c < 4; c++) {
    let id = id0 + vec2f(f32(c & 1), f32(c >> 1u));
    let h = u2fx_hash3(vec3f(id, seed));
    if (h.x >= dens) { continue; }
    let at = (id + vec2f(h.z, fract(h.x * 57.31 + h.y * 13.7))) * cell;
    let dir = normalize(at - o + vec2f(1e-4));
    let side = vec2f(-dir.y, dir.x);
    let long = 1.0 + 1.6 * fract(h.z * 31.7);
    let d = p - at;
    let e = vec2f(dot(d, dir) / long, dot(d, side));
    let a = atan2(e.y, e.x);
    let R = cell * mix(0.09, 0.33, h.y * h.y) * smoothstep(0.0, 0.1, dens - h.x) * (1.0 + 0.22 * sin(3.0 * a + h.z * 40.0) + 0.12 * sin(7.0 * a + h.y * 60.0));
    m = max(m, u2fx_cover(e, R, vec4f(dot(J.xy, dir) / long, dot(J.xy, side), dot(J.zw, dir) / long, dot(J.zw, side))).y * grid);
  }
  return m;
}
// Height on the car, in the body's own measure. Mirrors and spoilers are separate parts measured from their own middle, so
// their own height says 'low'. Where the car's position puts them clearly higher, that counts
fn u2fx_car_height(rel: vec3f, own: f32) -> f32 {
  if (!U2FX_FRAME_OK) { return own; }
  let up = u2fx_to_world(vec3f(0.0, 0.0, 1.0));
  let at = rel + U2V.cam.xyz;
  var best = 12.0;
  var h = own;
  if (U2V.carPos.w > 0.0) {
    let v = at - U2V.carPos.xyz;
    if (dot(v, v) < best) { best = dot(v, v); h = dot(v, up); }
  }
  for (var i = 0u; i < min(U2V.coverMeta.z, 12u); i++) {
    let v = at - U2V.cars[i].posW.xyz;
    if (U2V.cars[i].fwdL.w >= 0.5 && dot(v, v) < best) { best = dot(v, v); h = dot(v, up); }
  }
  return mix(own, h, smoothstep(0.2, 0.32, h - own));
}
// How far the rain has washed the cars, 0-1. Kept on the graphics card, because only the shader knows how wet it is. A few pixels keep it up to date;
// they all work out the same step from the same clock, so it doesn't matter which one writes last
fn u2fx_washed(wet: f32) -> f32 {
  let W = u2fxProbe[12322u];
  let was = W.y;
  let px = vec2u(max(U2FX_FRAG, vec2f(0.0)));
  if (U2FX_HAS_FRAG && px.x % 8u == 0u && px.y % 8u == 0u && !u2fx_in_garage()) {
    let dt = U2P.w.z - W.z;                                                   // progress and time are always read and written together, or a step could count twice
    if (dt < 0.0 || dt > 2.0) { u2fxProbe[12322u] = vec4f(W.x, was, U2P.w.z, W.w); }              // first time, clock started over, or away from the world for a while
    else if (dt > 0.2) {
      let rain = smoothstep(0.12, 0.6, wet);
      let now = select(saturate(was + dt * rain * U2P.z.z), saturate(was - dt * U2P.z.w), wet < 0.05 || U2P.z.z <= 0.0);
      u2fxProbe[12322u] = vec4f(W.x, now, U2P.w.z, W.w);
    }
  }
  return saturate(was);
}
fn u2fx_find_dirt(rel: vec3f, lpos: vec3f, n: vec3f, lfw: f32, wet: f32) {
  let H = U2P.h;
  U2FX_FILM = 0.0;
  U2FX_MUD = 0.0;
  if (H.x <= 0.0) { return; }
  let tail = saturate((-lpos.x - 0.6) / 1.4);
  let up = lpos.z + 0.45;                                                      // above the road
  // Dust: soft clouds, drawn out along the car by the wind
  let f1 = H.z * 0.22;
  let f2 = H.z * 0.8;
  let stretch = vec3f(0.45, 1.0, 1.0);
  let a1 = 1.0 - smoothstep(0.15, 0.5, lfw * f1);
  let a2 = 1.0 - smoothstep(0.15, 0.5, lfw * f2);
  var c = 0.0;
  if (a1 > 0.0) { c += u2fx_vnoise3(lpos * stretch * f1 + vec3f(2.2, 8.4, 5.6)).x * 0.6 * a1; }
  if (a2 > 0.0) { c += u2fx_vnoise3(lpos * stretch * f2 + vec3f(9.1, 2.7, 5.3)).y * 0.25 * a2; }
  // Nearly solid at the sills, thinning out evenly to the shoulders, with a thin even coat above
  let runs = 1.0 - smoothstep(0.15, 0.5, lfw * 14.0);
  var r = 0.0;
  if (runs > 0.0) { r = u2fx_vnoise3(lpos * vec3f(14.0, 14.0, 1.6) + vec3f(1.7, 3.3, 6.1)).x * runs * (1.0 - abs(n.z)); }
  let line = H.y + 0.06 * H.w * tail + 0.16 * c + 0.025 * r;
  let high = u2fx_car_height(rel, lpos.z);
  let low = 1.0 - smoothstep(line - 0.42, line + 0.4, high);
  let film = max(low * (0.93 + 0.16 * c + 0.03 * r), 0.24 + 0.08 * c + 0.05 * H.w * tail);
  U2FX_TONE = 1.0 + 0.3 * c + 0.05 * r;
  U2FX_FILM = saturate(film) * saturate(H.x);
  // Rain: an uneven wash on the bonnet and roof, and wet dust everywhere else, which is darker. Running drops wipe their tracks later (u2fx_heavy)
  let rain = smoothstep(0.12, 0.6, wet);
  let rinsed = smoothstep(0.6, 0.88, abs(n.z)) * saturate(0.62 + 0.9 * c) * (1.0 - 0.8 * low) * rain;      // ledges low down keep catching dirty water
  let washed = u2fx_washed(wet);
  // The bonnet and roof get clean first, the sills last
  U2FX_FILM *= mix(1.0, saturate(U2P.z.y), rain) * (1.0 - 0.8 * rinsed) * (1.0 - 0.95 * smoothstep(0.35 * low, 0.6 + 0.4 * low, washed));
  U2FX_TONE *= 1.0 - 0.3 * rain;
  // Mud behind the wheels
  if (U2P.y.z <= 0.0 || !U2FX_FRAME_OK || up > 1.0 || high > lpos.z + 0.1) { return; }
  let ln = abs(U2FX_LN);
  let size = max(U2P.y.w, 0.2);
  var p = vec2f(0.0);
  var o = vec2f(0.0);
  var J = vec4f(0.0);
  var much = 0.0;
  if (ln.x > ln.y) {                                                          // the rear bumper, behind both wheels
    if (lpos.x > -1.4) { return; }
    p = vec2f(lpos.y, up);
    o = vec2f(select(-0.72, 0.72, lpos.y > 0.0), -0.05);
    J = vec4f(U2FX_LDX.y, U2FX_LDX.z, U2FX_LDY.y, U2FX_LDY.z);
    let e = (abs(lpos.y) - 0.72) / 0.3;
    much = 0.8 * exp(-e * e) * (1.0 - smoothstep(0.2, 0.62, up));
  } else {
    let back = select(-1.35, 1.35, lpos.x > -1.3) - 0.3 - lpos.x;               // metres behind the tyre
    p = vec2f(back, up);
    o = vec2f(-0.35, -0.05);
    J = vec4f(-U2FX_LDX.x, U2FX_LDX.z, -U2FX_LDY.x, U2FX_LDY.z);
    let top = 0.62 + 0.15 * saturate(back);
    let e = max(back, 0.0) / 0.5;
    much = 1.25 * smoothstep(-0.32, -0.2, back) * exp(-e * e) * (1.0 - smoothstep(0.35 * top, top, up)) * smoothstep(0.2, 0.5, ln.y);
  }
  much *= saturate(H.x) * U2P.y.z * (1.0 - 0.3 * rain) * (1.0 - 0.9 * smoothstep(0.4, 1.0, washed));
  if (much <= 0.004) { return; }
  var m = 0.0;
  var cell = 0.085 * size;
  for (var i = 0; i < 3; i++) {                                               // big, medium, small. A loop, so the function is pasted in only once
    m = max(m, u2fx_splats(p, o, cell, 3.0 + 5.0 * f32(i), min(much * (0.75 + 0.18 * f32(i)), 0.93), J));
    cell *= 0.47;
  }
  // Right behind the tyre it cakes together, with a ragged edge
  let fk = 26.0 / size;
  let ak = 1.0 - smoothstep(0.15, 0.6, lfw * fk);
  let cake = much * 1.5 - 0.95 + 0.42 * ak * u2fx_vnoise3(vec3f(p * fk, 4.0)).x + 0.2 * u2fx_vnoise3(vec3f(p * fk * 0.35, 9.0)).y;
  let soft = clamp(lfw * fk * 0.5, 0.04, 0.4);
  U2FX_MUD = saturate(max(m * (1.0 - rain), smoothstep(-soft, soft, cake)) * (1.0 - 0.85 * rinsed));      // rain takes the loose splashes first
}
// What the dirt itself looks like, over the finished paint: matte, lit like the paint
fn u2fx_dirt(col: vec3f, c_cap: vec3f, alb: vec3f, lpos: vec3f, n: vec3f, wet: f32) -> vec3f {
  if (u2fx_view(4.0)) { U2FX_DBG = vec4f(mix(vec3f(U2FX_FILM), vec3f(1.0, 0.35, 0.0), U2FX_MUD), 2.0); }     // 4: gray = dust, orange = mud
  if (U2FX_FILM + U2FX_MUD <= 0.0) { return col; }
  // How much light falls here, from the paint's strongest colour (the others are close to 0 on strongly coloured paint), and that light's own colour
  let dl = min(max(c_cap.r, max(c_cap.g, c_cap.b)) / max(max(alb.r, max(alb.g, alb.b)), 0.06), 2.5);
  let hue = select(vec3f(1.0), U2FX_LIT.rgb / max(max(U2FX_LIT.r, max(U2FX_LIT.g, U2FX_LIT.b)), 1e-3), U2FX_LIT.w > 0.5);
  let lamp = mix(vec3f(1.0), hue, 0.35) * dl;
  let dusty = mix(col, mix(vec3f(0.05, 0.047, 0.044), vec3f(0.55, 0.43, 0.30), saturate(U2P.z.x)) * lamp * U2FX_TONE, U2FX_FILM);
  return mix(dusty, mix(vec3f(0.025), vec3f(0.17, 0.12, 0.08), saturate(U2P.z.x)) * lamp * (1.0 - 0.4 * wet), 0.94 * U2FX_MUD);
}

var<private> U2FX_BELOW: vec4f;  // blurred ground next to this pixel (rgb, weight); set in u2fx_refl

var<private> U2FX_NEON: vec3f;   // light of the neon under the car arriving at this pixel by way of the road

${roadWgsl((i) => `u2fxProbe[12256u + ${i}]`, 'U2V.misc.x')}${PREV_EYE}
// The road next to this point: its up direction, and how high the point is above it. Until it has been measured, a guess
// from the nearest car
fn u2fx_road_here(rel: vec3f) -> vec4f {
  let r = u2fx_road(rel + U2V.cam.xyz);
  if (r.z > 0.5) { return r; }
  var best = 1e9;
  var z = U2V.carPos.z;
  for (var i = 0u; i < min(U2V.coverMeta.z, 12u); i++) {
    let v = U2V.cars[i].posW.xyz - U2V.cam.xyz - rel;
    let d = dot(v, v);
    if (U2V.cars[i].fwdL.w >= 0.5 && d < best) { best = d; z = U2V.cars[i].posW.z; }
  }
  return vec4f(0.0, 0.0, 1.0, rel.z - (z - U2V.cam.z - 0.45));
}

// Blurred colour of the road this panel looks down on, from last frame's picture. The samples lie on the road itself, fanned
// out in front of the panel, and only count where the picture really shows the road there, not a skirt, bumper or wheel.
// w = how much to trust it (0 = nothing usable).
fn u2fx_below(rel: vec3f, n: vec3f, road: vec4f) -> vec4f {
  let J = U2P.j;
  let pd = textureDimensions(u2fxPyr, 0);
  let hd = textureDimensions(u2fxHiz, 0);
  if (pd.x < 2u || hd.x < 2u || U2P.a.x < -0.5) { return vec4f(0.0); }
  let hmax = vec2i(hd) - vec2i(1);
  let top = f32(textureNumLevels(u2fxPyr)) - 1.0;
  let h = max(road.w, 0.05);
  let eye = u2fx_prev_eye();
  let nl = length(n.xy);
  let nd = select(vec2f(1.0, 0.0), n.xy / max(nl, 1e-4), nl > 1e-3);
  let open = 1.0 - smoothstep(0.1, 0.5, nl);                                   // facing straight down: look all around
  var acc = vec3f(0.0);
  var wsum = 0.0;
  var hits = 0.0;
  for (var k = 0; k < 12; k++) {
    let ring = f32(k / 4);
    let a = (f32(k % 4) - 1.5 + 0.33 * (ring - 1.0)) * mix(0.55, 1.5708, open);
    let r = (0.25 + 0.4 * ring) * J.z + 0.1;
    let d = vec2f(nd.x * cos(a) - nd.y * sin(a), nd.x * sin(a) + nd.y * cos(a));
    let p = vec3f(rel.xy + d * r, rel.z - (road.w + dot(road.xy, d * r)) / road.z);
    let c = u2fx_prev_clip(p);
    if (c.w <= 0.1) { continue; }
    let uv = u2fx_uv(c);
    if (any(uv < vec2f(0.01)) || any(uv > vec2f(0.99))) { continue; }
    let sz = textureLoad(u2fxHiz, clamp(vec2i(uv * vec2f(hd)), vec2i(0), hmax), 0).x;
    let up = dot(road.xyz, p - eye);
    let seen = 1.0 - smoothstep(0.06, 0.15, abs(up * (sz / c.w - 1.0)) - 0.004 * c.w);     // how far what's there is above or below the road
    if (seen <= 0.0) { continue; }
    let lod = clamp(log2(f32(pd.y) * 0.6 * r * J.y * saturate(-up / c.w) / c.w), 0.0, top);
    let w = seen * h / (h * h + r * r + 0.05);
    acc += min(textureSampleLevel(u2fxPyr, u2fxSmp, uv, lod).rgb, vec3f(4.0)) * w;
    wsum += w;
    hits += seen;
  }
  if (wsum <= 1e-4) { return vec4f(0.0); }
  return vec4f(min(acc / wsum * U2P.a.z, vec3f(U2P.c.y)), smoothstep(0.0, 3.0, hits));
}

// The neon lies under the car, so its pool is mostly out of sight. The game lists it as a light (kind 0), so its colour, and any
// pulsing, is known: treat the road around the car as a strip that glows with it, strongest low down and near the middle.
fn u2fx_neon(rel: vec3f, n: vec3f, road: vec4f) -> vec3f {
  let h = max(road.w, 0.04);
  let side = 0.5 * (1.0 - h / sqrt(h * h + 1.0)) * (1.0 - abs(n.z)) * saturate(1.0 - 1.4 * n.z);
  let form = side + max(-n.z, 0.0) * 0.8 / (1.0 + 2.0 * h * h);
  if (form <= 0.002 || h > 2.5) { return vec3f(0.0); }
  var sum = vec3f(0.0);
  var wsum = 0.0;
  var most = 0.0;
  for (var k = 0u; k < min(U2V.counts.y, 24u); k++) {
    let L = U2V.lights[k];
    if (L.ck.w >= 0.5) { continue; }
    let v = rel + U2V.cam.xyz - L.pr.xyz;
    let w = 1.0 - smoothstep(1.3, 3.2, length(v.xy));
    if (w <= 0.0 || abs(v.z) > 2.5) { continue; }
    sum += L.ck.rgb * w * w;
    wsum += w;
    most = max(most, w);
  }
  if (wsum <= 0.0) { return vec3f(0.0); }
  return min(max(sum / wsum, vec3f(0.0)), vec3f(4.0)) * (form * (1.0 - smoothstep(0.25, 0.8, U2V.env0.w)));
}

// Ground bounce: paint picks up the colour of what's beneath it (underglow, lit asphalt)
fn u2fx_bounce(n: vec3f, alb: vec3f, in_garage: bool) -> vec3f {
  let J = U2P.j;
  if (in_garage) { return vec3f(0.0); }
  let w = saturate(0.55 - n.z * 0.9) * U2FX_BELOW.w;
  let outc = alb * U2FX_BELOW.rgb * (max(J.x, 0.0) * w) + (alb * 0.9 + vec3f(0.06)) * U2FX_NEON * (1.3 * U2P.y.x);     // 0.06: the lacquer's own shine
  if (u2fx_view(8.0)) { U2FX_DBG = vec4f(outc * 6.0, 2.0); }     // 8: bounce only, brightened
  return outc;
}

// Direct light on a point from the port's streetlamps and headlight beams. n = 0 counts light from every side. Kept apart
// from the light of the surroundings, so each light can get its own shadow test later.
fn u2fx_lamp_light(wpos: vec3f, n: vec3f, i: u32) -> vec3f {
  let L = U2V.lamps[i];
  let to_l = L.pr.xyz - wpos;
  let d = length(to_l);
  let r = clamp(L.pr.w * 0.72, 10.0, 32.0);
  if (d >= r || d < 0.2) { return vec3f(0.0); }
  let l = to_l / d;
  let att = (1.0 - smoothstep(r * 0.35, r, d)) / (1.0 + d * d * 0.015) * smoothstep(0.0, 0.35, l.z);      // shines down only
  return L.cd.rgb * (att * select(saturate(dot(n, l) * 0.85 + 0.15), 1.0, dot(n, n) < 0.5));
}
// How far a light's colour is from ordinary lamp light (white to deep orange): 0 = ordinary, 1 = clearly blue, green, red...
fn u2fx_coloured(c: vec3f) -> f32 {
  let v = c / max(max(c.r, max(c.g, c.b)), 1e-4) - vec3f(1.0);
  let warm = vec3f(0.0, -0.28, -0.58);
  let deep = vec3f(0.0, -0.12, -0.42);                                     // on to the deep orange most of the game's lamps have
  let a = length(v - warm * saturate(dot(v, warm) / dot(warm, warm)));
  let b = length(v - warm - deep * saturate(dot(v - warm, deep) / dot(deep, deep)));
  return smoothstep(0.12, 0.4, min(a, b)) * saturate(U2P.amb[2].w);
}
// Coloured pool of light the car stands in (the mod shops): rgb = its hue, brightest channel 1, w = how sure the script is
fn u2fx_pool(p: vec3f) -> vec4f {
  let m = max(p.r, max(p.g, p.b));
  return vec4f(p / max(m, 1e-4), saturate(m));
}
// Paint of another colour swallows coloured light (a red lamp on teal paint goes black), while real clearcoat still shows it
fn u2fx_show(paint: vec3f, coloured: f32) -> vec3f {
  return mix(paint, vec3f(dot(paint, vec3f(0.299, 0.587, 0.114))), 0.55 * coloured);
}
fn u2fx_beam_light(wpos: vec3f, n: vec3f, i: u32) -> vec3f {
  let B = U2V.beams[i];
  let q = B.m * vec4f(wpos, 1.0);
  if (q.w <= 0.35 || q.w >= 55.0) { return vec3f(0.0); }
  let cone = 1.0 - smoothstep(0.45, 1.0, length(q.xy / q.w));
  if (cone <= 0.0) { return vec3f(0.0); }
  let l = normalize(B.org.xyz - wpos);
  let att = cone / (1.0 + (q.w / 11.0) * (q.w / 11.0)) * (1.0 - smoothstep(32.0, 55.0, q.w));
  return B.col.rgb * (att * select(saturate(dot(n, l)), 1.0, dot(n, n) < 0.5));
}
// Readings for the script, from a few of your car's pixels: 6 x 64 wide cubemap samples, light totals at the car's centre
// and the light on its upward-facing panels
fn u2fx_light_probe(n: vec3f, game: f32, ours: f32, level: f32) {
  let px = vec2u(max(U2FX_FRAG, vec2f(0.0)));
  if (!U2FX_HAS_FRAG || (px.x + px.y) % 5u != 0u) { return; }
  let h = u2fx_scatter(px);
  let k = h % 384u;
  let lod = max(f32(textureNumLevels(tex0)) - 1.0, 0.0);
  let t = min(2.0 * exp2(lod) / f32(textureDimensions(tex0, 0).x), 0.125);  // one texel, so four taps cover the cell
  let u = (f32(k % 8u) + 0.5) / 4.0 - 1.0;
  let v = (f32((k / 8u) % 8u) + 0.5) / 4.0 - 1.0;
  let f = k / 64u;
  let c = textureSampleLevel(tex0, smp0, u2fx_face(f, u - t, v - t), lod).rgb + textureSampleLevel(tex0, smp0, u2fx_face(f, u + t, v - t), lod).rgb
    + textureSampleLevel(tex0, smp0, u2fx_face(f, u - t, v + t), lod).rgb + textureSampleLevel(tex0, smp0, u2fx_face(f, u + t, v + t), lod).rgb;
  u2fxProbe[11792u + k] = vec4f(c * 0.25, 1.0);
  if (n.z > 0.8 && game > 0.0) { u2fxProbe[12192u + h % 64u] = vec4f(game, ours, level, U2V.misc.x + 1.0); }
  if (h % 16u != 0u) { return; }
  let at = U2V.carPos.xyz;
  var a = vec3f(0.0);
  var b = vec3f(0.0);
  var near = 999.0;
  var near_c = vec3f(0.0);
  var from_l = vec3f(0.0);
  var from_w = 0.0;
  let nl = min(U2V.counts.w, 16u);
  for (var i = 0u; i < nl; i++) {
    let own = u2fx_lamp_light(at, vec3f(0.0), i);
    a += own;
    let much = dot(own, vec3f(0.299, 0.587, 0.114));
    from_l += normalize(U2V.lamps[i].pr.xyz - at + vec3f(0.0, 0.0, 1e-3)) * much * much;       // squared: mostly the strongest one, and no jump when another takes over
    from_w += much * much;
    let dl = length(U2V.lamps[i].pr.xyz - at);
    if (dl < near) { near = dl; near_c = U2V.lamps[i].cd.rgb; }
  }
  let nb = min(U2V.counts.z, 8u);
  for (var i = 0u; i < nb; i++) { b += u2fx_beam_light(at, vec3f(0.0), i); }
  u2fxProbe[12176u] = vec4f(a, f32(nl));
  u2fxProbe[12177u] = vec4f(b, f32(nb));
  u2fxProbe[12179u] = vec4f(near_c, 1.0);
  // Where that lamp light comes from, seen from the car: ahead, left, up. Only the direction leaves the graphics card, no places
  let fw = normalize(U2V.carFwd.xyz + vec3f(1e-5, 0.0, 0.0));
  let lf = normalize(cross(vec3f(0.0, 0.0, 1.0), fw));
  u2fxProbe[12183u] = vec4f(dot(from_l, fw), dot(from_l, lf), dot(from_l, cross(fw, lf)), from_w) / max(from_w, 1e-9);
  u2fxProbe[12178u] = vec4f(near, U2V.env1.w, U2V.env0.w, U2V.misc.x + 1.0);
}
// Light on the road at another car, read from last frame's picture by CAR_LIGHT_WGSL and scaled to match the cubemap.
// Cars without a reading get the typical road light of the last while. false = nothing known yet.
struct U2fxCarLight { road: vec3f, pool: vec3f }
fn u2fx_car_light(wpos: vec3f, res: ptr<function, U2fxCarLight>) -> bool {
  let cal = u2fxProbe[12320u];
  if (U2P.d.w < 0.5 || cal.w <= 0.0) { return false; }
  (*res).road = vec3f(cal.w);
  (*res).pool = vec3f(0.0);
  var best = 5.0;
  for (var i = 0u; i < 16u; i++) {
    let b = 12256u + i * 4u;
    let p = u2fxProbe[b];
    if (p.w < 0.5 || abs(p.z - wpos.z) > 3.0) { continue; }
    let d = length(p.xy - wpos.xy);
    if (d >= best || (U2V.misc.x + 65537.0 - p.w) % 65536.0 > 60.0) { continue; }
    best = d;
    let q = u2fxProbe[b + 1u];
    (*res).road = mix(vec3f(cal.w), q.rgb * cal.x, q.w);
    (*res).pool = u2fxProbe[b + 2u].rgb * (q.w * U2P.amb[2].w);
  }
  return true;
}
// Paint light from the surroundings. The game gives cars nearly the same light everywhere, so in dark spots the paint is far
// brighter than the road under it. Scale it by how bright the road and the side this panel faces are (U2P.amb), then add the
// direct light.
var<private> U2FX_LIT: vec4f;      // times this, w = 1 if there is anything to do
var<private> U2FX_LIT_ADD: vec4f;  // plus this, w = how much coloured light the paint swallows
fn u2fx_relight(lit: vec3f) -> vec3f {
  if (U2FX_LIT.w < 0.5) { return lit; }
  return u2fx_show(lit, U2FX_LIT_ADD.w) * U2FX_LIT.rgb + U2FX_LIT_ADD.rgb;
}
fn u2fx_find_light(lit: vec3f, alb: vec3f, rel: vec3f, u4: vec4f, gn: vec3f) {
  U2FX_LIT = vec4f(0.0);
  let X = U2P.x;
  let m = psc(24u);
  let is_vis = (u32(max(m.x, 0.0) + 0.25) & 1u) != 0u;
  let is_lamp = (m.z > 5.5 && m.z < 7.5) || m.z > 12.5;                    // lamps make their own light
  let is_lens = (m.z > 5.5 && m.z < 7.5) || m.z > 13.5;                    // except the texture of tail and headlights: u2fx_lamp dims it, apart from the glow
  let dist = length(rel);
  if (!is_vis || (is_lamp && !is_lens) || u2fx_in_garage() || U2P.a.x < -0.5 || dist < 0.02 || dist > 180.0) { return; }
  let night = 1.0 - 0.85 * saturate(U2V.env0.w);
  let n = vis_car_norm(u4, -rel / dist, gn);
  let W = vec3f(0.299, 0.587, 0.114);
  let own = U2V.carPos.w > 0.0 && length(rel - (U2V.carPos.xyz - U2V.cam.xyz)) < U2V.carPos.w * 1.25;
  var cl: U2fxCarLight;
  var other = false;
  if (!own) { other = u2fx_car_light(rel + U2V.cam.xyz, &cl); }
  let pool = u2fx_pool(select(vec3f(U2P.amb[3].w, U2P.amb[4].w, U2P.amb[5].w), cl.pool, other));
  let pool_c = pool.rgb / max(dot(pool.rgb, W), 0.5);                      // its colour, without changing the brightness much
  var k = vec3f(1.0);
  var swallow = 0.0;
  if (X.x > 0.0 && U2V.cubeX.w > 0.5 && U2P.amb[0].w > 0.5) {
    let d = u2fx_to_cube(n);
    let q = d * d;
    let side = q.x * U2P.amb[select(0u, 1u, d.x < 0.0)].rgb + q.y * U2P.amb[select(2u, 3u, d.y < 0.0)].rgb + q.z * U2P.amb[select(4u, 5u, d.z < 0.0)].rgb;
    var e = mix(side, U2P.amb[2].rgb, saturate(U2P.amb[1].w));             // +Y is the road
    if (other) {                                                           // sides and sky: their usual share of the road's light
      let cal = u2fxProbe[12320u];
      e = cl.road * mix((q.x + q.z) * cal.y + q.y * select(1.0, cal.z, d.y < 0.0), 1.0, saturate(U2P.amb[1].w));
    }
    let c = u2fx_coloured(e);
    let l = mix(dot(e, W), max(dot(e, W), 0.5 * max(e.r, max(e.g, e.b))), c);    // blue and red look dim by numbers alone
    let tint = mix(mix(vec3f(1.0), e / max(l, 1e-3), mix(0.3, 0.85, c)), pool_c, 0.85 * pool.w);
    let level = clamp(l / max(X.y, 0.01), X.w, 1.5);
    k = mix(vec3f(1.0), tint * level, saturate(X.x) * night);
    swallow = max(c, pool.w) * saturate(X.x) * night;
  }
  var add = vec3f(0.0);
  if (X.z > 0.0) {
    let wpos = rel + U2V.cam.xyz;
    let nl = min(U2V.counts.w, 16u);
    for (var i = 0u; i < nl; i++) { add += u2fx_lamp_light(wpos, n, i); }
    // The game lists the shops' lamps as ordinary orange ones, so take the colour from the pool under them
    add = mix(add, pool_c * dot(add, W), 0.85 * pool.w);
    let nb = min(U2V.counts.z, 8u);
    for (var i = 0u; i < nb; i++) {
      let b = u2fx_beam_light(wpos, n, i);
      if (dot(b, W) > 0.004) { add += b * (1.0 - u2fx_car_shadow(wpos, U2V.beams[i].org.xyz, 0.3) * U2P.glow[0].w); }
    }
    add *= X.z * night;
  }
  if (own && U2V.cubeX.w > 0.5) {
    let d = u2fx_to_cube(n);
    let q = d * d;
    add += (q.x * U2P.glow[select(0u, 1u, d.x < 0.0)].rgb + q.y * U2P.glow[select(2u, 3u, d.y < 0.0)].rgb + q.z * U2P.glow[select(4u, 5u, d.z < 0.0)].rgb) * night;
  }
  U2FX_LIT = vec4f(k, select(1.0, 0.25, is_lens));                         // 0.25: known, but u2fx_relight leaves it alone
  U2FX_LIT_ADD = vec4f(u2fx_show(alb, max(u2fx_coloured(add), pool.w)) * add, swallow);
  if (is_lens) { return; }
  let outc = u2fx_relight(lit);
  let al = dot(alb, W);
  if (own) {
    u2fx_light_probe(n, select(0.0, dot(lit, W) / max(al, 0.01), al > 0.05), dot(outc, W) / max(al, 0.01), dot(k, W));
  }
  if (u2fx_view(17.0)) { U2FX_VIEW = k * 0.5 + add; }                       // 17: mid grey = the game's own brightness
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
  if (u2fx_view(7.0)) { U2FX_DBG = vec4f(outc * 2.0, 2.0); }   // 7: highlights only
  return outc;
}

var<private> U2FX_VIEW: vec3f;   // colour for debug 10 (cubemap direction check) and 15 (cubemap only)
var<private> U2FX_RW: vec3f;     // clearcoat reflection direction including waves and orange peel
var<private> U2FX_SLOD: f32 = -1.0;   // >= 0: blur level for the next SSR trace instead of ssr.lod
// The car's cubemap is fixed to the car: +X looks out of its right side, +Y down and +Z ahead (measured by lining captures of
// it up with the screen). The port publishes the car's right, back and up as cubeX/Y/Z. The game itself reads the picture
// with camera-space directions, so its own reflections are only right with the camera straight behind the car.
fn u2fx_to_view(w: vec3f) -> vec3f { return (U2V.view * vec4f(w, 0.0)).xyz; }
fn u2fx_from_view(v: vec3f) -> vec3f { return (vec4f(v, 0.0) * U2V.view).xyz; }
fn u2fx_to_cube(w: vec3f) -> vec3f { return normalize(vec3f(dot(w, U2V.cubeX.xyz), -dot(w, U2V.cubeZ.xyz), -dot(w, U2V.cubeY.xyz))); }
fn u2fx_from_cube(d: vec3f) -> vec3f { return normalize(U2V.cubeX.xyz * d.x - U2V.cubeZ.xyz * d.y - U2V.cubeY.xyz * d.z); }
var<private> U2FX_REF: vec3f;    // the world direction whose picture the car shader's own cubemap lookup shows
var<private> U2FX_RW0: vec3f;    // true mirror direction without waves or orange peel
var<private> U2FX_FIT: f32;      // 1 = correction available here (not in the garage, or before the port knows the cubemap's axes)
var<private> U2FX_FIT_ANG: f32;  // degrees this fragment's own direction is from the rule above, -1 = not checked
fn u2fx_scatter(px: vec2u) -> u32 {                                        // random number per pixel, different every frame
  var h = (px.x + px.y * 8192u + u32(max(U2V.misc.x, 0.0)) * 7919u) * 747796405u + 2891336453u;
  h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
  return (h >> 22u) ^ h;
}
// Direction through point (u, v) of a cubemap face
fn u2fx_face(f: u32, u: f32, v: f32) -> vec3f {
  switch (f) {
    case 0u: { return vec3f(1.0, -v, -u); }
    case 1u: { return vec3f(-1.0, -v, u); }
    case 2u: { return vec3f(u, 1.0, v); }
    case 3u: { return vec3f(u, -1.0, -v); }
    case 4u: { return vec3f(u, -v, 1.0); }
    default: { return vec3f(-u, -v, -1.0); }
  }
}
// For reports only (off unless one is being made): copies the cubemap's six faces at 32x32, the screen at 64x36 and the view
// direction of each screen texel into our own buffer, so the two pictures can be lined up. Every car pixel fills one slot.
fn u2fx_capture() {
  let px = vec2u(max(U2FX_FRAG, vec2f(0.0)));
  let k = u2fx_scatter(px) % 10768u;
  var o = vec4f(0.0);
  if (k < 6144u) {
    let f = k / 1024u;
    let u = (f32(k % 32u) + 0.5) / 16.0 - 1.0;
    let v = (f32((k / 32u) % 32u) + 0.5) / 16.0 - 1.0;
    let d = u2fx_face(f, u, v);
    let lod = max(log2(f32(textureDimensions(tex0, 0).x) / 32.0), 0.0);
    o = vec4f(textureSampleLevel(tex0, smp0, d, lod).rgb, 1.0);
  } else if (k < 10752u) {
    let i = (k - 6144u) % 2304u;
    let uv = (vec2f(f32(i % 64u), f32(i / 64u)) + 0.5) / vec2f(64.0, 36.0);
    if (k < 8448u) {
      let lod = max(log2(f32(textureDimensions(u2fxPyr, 0).x) / 64.0), 0.0);
      o = vec4f(textureSampleLevel(u2fxPyr, u2fxSmp, uv, lod).rgb, 1.0);
    } else {
      let q = mat4x4f(U2V.pad[8], U2V.pad[9], U2V.pad[10], U2V.pad[11]) * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.5, 1.0);   // clip -> world
      o = vec4f(normalize(u2fx_to_view(q.xyz / q.w)), 1.0);
    }
  } else {
    let i = k - 10752u;                                                    // which way things point, in view space
    if (i == 0u) { o = vec4f(u2fx_to_view(U2V.cubeX.xyz), U2V.cubeX.w + 1.0); }
    if (i == 1u) { o = vec4f(u2fx_to_view(U2V.cubeY.xyz), 1.0); }
    if (i == 2u) { o = vec4f(u2fx_to_view(U2V.cubeZ.xyz), 1.0); }
    if (i > 2u && i < 6u) { o = vec4f(U2V.view[i - 3u].xyz, 1.0); }        // world x, y, z
    if (i == 6u) { o = vec4f(u2fx_to_view(U2V.carFwd.xyz), 1.0); }
    if (i == 7u) { o = vec4f(f32(textureDimensions(tex0, 0).x), f32(textureNumLevels(tex0)), f32(textureDimensions(u2fxPyr, 0).x), 1.0); }
  }
  u2fxProbe[1024u + k] = o;
}
fn u2fx_measure(rel: vec3f, n: vec3f, rw: vec3f, r_dir: vec3f, in_garage: bool) {
  U2FX_FIT = 0.0;
  U2FX_FIT_ANG = -1.0;
  U2FX_REF = rw;
  U2FX_RW0 = rw;
  if (in_garage || U2P.a.x < -0.5) { return; }
  if (U2V.cubeX.w > 0.5) {
    U2FX_FIT = 1.0;
    U2FX_REF = u2fx_from_cube(r_dir);
  }
  if (!u2fx_view(10.0) && U2P.g.w < 0.5) { return; }                       // the rest is for the direction check and reports
  let to_car = U2V.carPos.xyz - U2V.cam.xyz;
  let own = U2V.carPos.w > 0.0 && length(rel - to_car) < U2V.carPos.w * 1.25;
  if (own && U2P.g.w > 0.5) { u2fx_capture(); }
  if (!own) { return; }                                                   // the check below needs the car's position
  let ray = normalize(rel);
  let car = normalize(to_car);
  let px = vec2u(max(U2FX_FRAG, vec2f(0.0)));
  if (U2FX_HAS_FRAG && px.x % 6u == 0u && px.y % 6u == 0u) {
    let slot = ((px.x / 6u + (px.y / 6u) * 37u) % 256u) * 4u;
    let id = f32(px.x + px.y * 4096u + 1u);
    u2fxProbe[slot] = vec4f(u2fx_to_view(n), id);
    u2fxProbe[slot + 1u] = vec4f(u2fx_to_view(ray), id);
    u2fxProbe[slot + 2u] = vec4f(u2fx_to_view(car), id);
    u2fxProbe[slot + 3u] = vec4f(r_dir, id);
  }
  // Mirrored back, the game's direction must lie in the plane through the camera, the car and this point
  let side = cross(ray, car);
  let e = reflect(normalize(u2fx_from_view(r_dir)), n);
  U2FX_FIT_ANG = degrees(asin(clamp(abs(dot(e, side)) / max(length(side), 0.04), 0.0, 1.0)));
}

// Stand-in for the surroundings: flat road plus a round wall of radius proxyRadius, open to the sky, centred on the
// cubemap's capture point. Returns the world direction from the capture point to where the ray from p lands.
fn u2fx_proxy(rel: vec3f, rw: vec3f) -> vec3f {
  let N = U2P.n;
  let car = U2V.carPos.xyz - U2V.cam.xyz;
  let has_car = U2V.carPos.w > 0.0;
  let cam_mode = N.w > 0.5;
  let c = select(vec3f(0.0), car, has_car && !cam_mode);                  // capture point, camera-relative
  let gz = select(c.z, car.z, has_car) - max(N.z, 0.2);                   // road height
  let R = max(N.y, 3.0);
  var p = rel - c;
  p.z = max(p.z, gz - c.z + 0.03);                                        // sills and bumpers never start below the road
  let pl = length(p.xy);
  p = vec3f(p.xy * min(1.0, 0.85 * R / max(pl, 1e-3)), p.z);              // cars far from the capture point stay inside the wall
  var t = 1e4;
  if (rw.z < -1e-4) { t = min(t, (gz - c.z - p.z) / rw.z); }
  let a = dot(rw.xy, rw.xy);
  if (a > 1e-6) {
    let b = dot(p.xy, rw.xy);
    t = min(t, (-b + sqrt(max(b * b - a * (dot(p.xy, p.xy) - R * R), 0.0))) / a);
  }
  return normalize(p + rw * max(t, 0.01));
}
// Where the clearcoat looks along mirror ray rw: the game's own picture at strength 0, otherwise a true mirror, moved from
// "everything far away" toward the road and wall stand-in as strength goes to 1
fn u2fx_look(rel: vec3f, rw: vec3f) -> vec3f {
  let k = saturate(U2P.n.x) * U2FX_FIT;
  if (k <= 0.0) { return normalize(U2FX_REF + rw - U2FX_RW0); }
  return normalize(mix(rw, u2fx_proxy(rel, rw), k));
}
// Cubemap direction for the clearcoat (w = 0: leave the game's own)
fn u2fx_parallax(rel: vec3f, rw: vec3f, r_dir: vec3f) -> vec4f {
  if (U2P.n.x * U2FX_FIT <= 0.0) { return vec4f(0.0); }
  return vec4f(u2fx_to_cube(u2fx_look(rel, rw)), 1.0);
}

// ---- Headlights ----
// hd: headTex, headGlow, headRefl, headDepth (m)      he: headPattern, headSize (m), headBend, headFilm
var<private> U2FX_RELIEF: vec3f;   // tilt of the pressed glass here, car-local, along the lens
fn u2fx_is_head(kind: f32) -> bool { return (kind > 6.5 && kind < 7.5) || kind > 14.5; }   // housing, clear cover
fn u2fx_lens_set() -> vec4f {      // like U2P.s, for the lamp being drawn
  let S = U2P.s;
  if (!u2fx_is_head(psc(24u).z)) { return S; }
  let r = max(U2P.hd.z, 0.0);
  return vec4f(1.45 * r, S.y, 0.9 * r, S.w);
}
fn u2fx_relief(lpos: vec3f, lfw: f32) -> vec3f {
  let H = U2P.he;
  let per = max(H.y, 0.001);
  let fade = 1.0 - smoothstep(0.25, 0.6, lfw / per);                            // narrower than a pixel: leave it out
  if (H.x < 0.5 || H.z <= 0.0 || fade <= 0.0) { return vec3f(0.0); }
  // Ribs are counted outward and back at once, so they follow a headlight round the corner of the car
  let across = vec3f(-0.7, select(-0.7, 0.7, lpos.y >= 0.0), 0.0);
  let a0 = across - U2FX_LN * dot(across, U2FX_LN);
  let a = a0 / max(length(a0), 1e-3);
  let s = fract((abs(lpos.y) - lpos.x) * 0.7 / per) * 2.0 - 1.0;
  if (H.x < 1.5) { return a * (s * fade); }
  let b0 = vec3f(0.0, 0.0, 1.0) - U2FX_LN * U2FX_LN.z;
  let b = b0 / max(length(b0), 1e-3);
  let t = fract(lpos.z / per) * 2.0 - 1.0;
  return (a * (sign(s) * smoothstep(0.35, 0.95, abs(s))) + b * (sign(t) * smoothstep(0.35, 0.95, abs(t)))) * fade;   // flat blocks with rounded edges
}
// The headlight's texture, seen through its lens. Called where the shader reads the texture, in uniform control flow
fn u2fx_head_tex(t: vec4f, uv: vec2f, rel: vec3f, lpos: vec3f, lfw: f32) -> vec4f {
  let dx = dpdx(uv);
  let dy = dpdy(uv);
  U2FX_RELIEF = vec3f(0.0);
  let m = psc(24u);
  if ((u32(max(m.x, 0.0) + 0.25) & 1u) == 0u || !u2fx_is_head(m.z) || !U2FX_FRAME_OK || U2P.hd.x < 0.0 || length(rel) < 0.02) { return t; }
  U2FX_RELIEF = u2fx_relief(lpos, lfw);
  let bend = max(U2P.he.z, 0.0);
  let vl0 = u2fx_to_local(-normalize(rel));
  if (!(length(vl0) > 1e-6)) { return t; }
  let vl = normalize(vl0);
  var d = vl * (-max(U2P.hd.w, 0.0) / max(abs(dot(vl, U2FX_LN)), 0.3)) - U2FX_RELIEF * (bend * 0.8 * U2P.he.y);
  d -= U2FX_LN * dot(d, U2FX_LN);
  let duv = dx * dot(d, U2FX_L2W[0]) + dy * dot(d, U2FX_L2W[1]);                // metres along the lens -> texture
  let k = select(1.0, 1.0 + bend, dot(U2FX_RELIEF, U2FX_RELIEF) > 0.0);
  let b = textureSampleGrad(tex1, smp1, uv + duv, dx * k, dy * k).rgb;
  return vec4f(b * max(1.0 + 0.5 * bend * dot(U2FX_RELIEF, vl), 0.3), t.a);     // ribs turned toward you gather more light
}
// Colours of a thin film of varying thickness, seen at an angle
fn u2fx_film(lpos: vec3f, ndv: f32) -> vec3f {
  let thick = 1.9 + 0.45 * sin(lpos.z * 13.0 + abs(lpos.y) * 5.0 - lpos.x * 3.0) + 0.15 * sin(abs(lpos.y) * 17.0 - lpos.z * 7.0);
  let path = thick * sqrt(max(1.0 - (1.0 - ndv * ndv) / 1.77, 0.0));
  let streak = 0.35 + 0.65 * smoothstep(-0.2, 0.9, sin(lpos.z * 9.0 + lpos.x * 6.0 + ndv * 7.0));   // strong in a few bands only
  return 1.0 + 0.7 * streak * cos(6.2831853 * path * vec3f(1.0, 1.21, 1.46));
}

// ---- Taillights with depth ----
// Wraps the port's lamp shading for taillights: splits its glow into running vs brake parts, then
// re-shapes them as emitters set back behind the lens (parallax), aimed rearward (collimation),
// hidden by the housing at grazing angles, with hot on-axis cores.
fn u2fx_lamp(rel: vec3f, u0: vec4f, n: vec3f, rw: vec3f, c: vec3f, tex: vec3f, m: vec4f, ndv: f32, f5: f32, lpos: vec3f, lfw: f32, day_k: f32, in_garage: bool, sb: vec3f) -> vec3f {
  U2FX_LPOS = lpos;
  // Clear plastic lens: real reflections (same SSR/cubemap/history path as the paint) + light highlights
  var lens = vec3f(0.0);
  let S = u2fx_lens_set();
  let head = u2fx_is_head(m.z) && U2P.hd.x >= 0.0;
  if (S.x > 0.0 || S.z > 0.0) {
    let F = S.y + (1.0 - S.y) * f5;
    if (S.x > 0.0) { lens += U2FX_ENV * (F * S.x); }
    if (S.z > 0.0) { lens += U2FX_HL * S.z; }
    if (head) { lens *= mix(vec3f(1.0), u2fx_film(lpos, ndv), saturate(U2P.he.w)); }
  }
  let O = U2P.o;
  let Q = U2P.p;
  let vl0 = u2fx_to_local(-normalize(rel));      // view direction in car-local space
  let is_tail = m.z < 6.5 || (m.z > 13.5 && m.z < 14.5);
  var split = true;
  if (O.x <= 0.0 || !is_tail || !U2FX_FRAME_OK || length(rel) < 0.01 || !(length(vl0) > 1e-6)) { split = false; }
  let rev_leg = m.z < 6.5 && m.w >= 1.5;
  // The port's lamp as it is, with the brake off, and with everything off. A loop, so the browser prepares one copy, not three
  var lit = array<vec3f, 3>();
  for (var k = 0; k < 3; k++) {
    var mk = m;
    if (k > 0) {
      if (!split && (!head || k > 1)) { break; }
      if (head) { mk.y = 0.0; } else { mk.w = select(0.0, 2.0, rev_leg); }   // headlight off, or brake off (keeps the reverse-light flag)
    }
    if (k > 1) { mk.y = 0.0; }                   // running light off too
    lit[k] = vis_car_lamp(c, tex, mk, ndv, f5, lpos, day_k, in_garage, sb);
  }
  // The texture gets the light the paint gets. Reverse and turn lights come with it out of vis_car_lamp, so only its own share changes
  var under = c;
  if (U2FX_LIT.w > 0.1) { under = min(u2fx_show(c, U2FX_LIT_ADD.w) * U2FX_LIT.rgb + U2FX_LIT_ADD.rgb, c); }   // only ever darker than the game's
  if (head) {
    let share = select(0.88, mix(0.92, 1.0, f5), m.z > 14.5);                    // as the game shows it
    let bulb = smoothstep(0.72, 0.96, max(tex.r, max(tex.g, tex.b)));
    let on = max(lit[0] - lit[1], vec3f(0.0)) * mix(max(U2P.hd.y, 0.0), 1.0, bulb);
    return max(lit[1] + (under * U2P.hd.x - c) * share, vec3f(0.0)) + on + lens;
  }
  let full = lit[0] + lens;
  if (!split) { return full; }
  let no_brake = lit[1];
  let unlit = lit[2];
  let tail_em = max(no_brake - unlit, vec3f(0.0));
  let brake_em = max(full - no_brake, vec3f(0.0));

  let vl = normalize(vl0);
  let nl = U2FX_LN * select(-1.0, 1.0, dot(U2FX_LN, vl) >= 0.0);        // surface normal, toward the viewer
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
  if (u2fx_view(11.0)) { U2FX_DBG = vec4f(vec3f(pat * colm * wall) * vec3f(1.0, 0.6, 0.3), 2.0); }   // 11: lamp structure
  // The game shows at least 92% of the texture
  return max(unlit + (under * max(U2P.glow[2].w, 0.0) - c) * 0.92, vec3f(0.0)) + em + lens;
}

// Entry point called in place of the port's clearcoat cubemap sample.
fn u2fx_refl(rel: vec3f, rw: vec3f, r_dir: vec3f, n: vec3f, lpos: vec3f, lfw: f32, in_garage: bool, lod: f32) -> vec3f {
  U2FX_LPOS = lpos;
  U2FX_LFW = lfw;
  let warp = u2fx_warp(lpos, lfw);
  U2FX_BLUR += 4.5 * U2FX_FILM * max(U2P.y.y, 0.0);                             // dust scatters the reflection
  let rw2 = normalize(rw + warp);
  var rd2 = normalize(r_dir + warp);
  // The ground is only looked up for panels that face down enough to show it (bounce) or mirror it (horizon)
  U2FX_BELOW = vec4f(0.0);
  U2FX_NEON = vec3f(0.0);
  if (!in_garage && (((U2P.j.x > 0.0 || U2P.y.x > 0.0) && n.z < 0.62) || (U2P.j.w > 0.0 && rw2.z < 0.08))) {
    let road = u2fx_road_here(rel);
    U2FX_BELOW = u2fx_below(rel, n, road);
    if (U2P.y.x > 0.0 && n.z < 0.62) { U2FX_NEON = u2fx_neon(rel, n, road); }
  }
  u2fx_measure(rel, n, rw, r_dir, in_garage);
  let pc = u2fx_parallax(rel, rw2, r_dir);
  if (pc.w > 0.5) { rd2 = pc.xyz; }
  U2FX_RW = rw2;
  if (u2fx_view(10.0)) {   // 10: how well the car shader's own cubemap direction follows our rule
    U2FX_VIEW = vec3f(0.25);                                                                // grey: other cars / garage
    let ang = U2FX_FIT_ANG;                                                                 // green 0, yellow 20, red 60+ degrees
    if (ang >= 0.0) { U2FX_VIEW = mix(mix(vec3f(0.0, 1.0, 0.1), vec3f(1.1, 1.0, 0.0), saturate(ang / 20.0)), vec3f(1.3, 0.0, 0.0), saturate((ang - 20.0) / 40.0)); }
  }
  let lodb = lod + U2FX_BLUR;
  var cube = textureSampleLevel(tex0, smp0, rd2, lodb).rgb;
  if (u2fx_view(15.0)) { U2FX_VIEW = cube * 2.0; }   // 15: cubemap reflection only
  if (u2fx_view(16.0)) { U2FX_VIEW = textureSampleLevel(tex0, smp0, u2fx_to_cube(normalize(rel)), 0.0).rgb * 2.0; }   // 16: see-through, the cubemap straight ahead
  let E = U2P.e;
  if (E.w > 0.0) {
    let top = f32(textureNumLevels(tex0)) - 1.0;
    let wide = textureSampleLevel(tex0, smp0, rd2, min(lodb + E.y, top)).rgb;
    cube += max(wide - vec3f(E.z * 0.5), vec3f(0.0)) * E.w;   // cubemap is dimmer than the HDR scene, so half threshold
  }
  return u2fx_ssr_mix(rel, rw2, in_garage, cube, n);
}

// Temporal reflection history. Each pixel finds where its own spot on the car was drawn last frame, so it works for
// the chase-cam car, camera rotation and other cars without motion vectors.
fn u2fx_hist_p(q: vec2f, dim: vec2f) -> vec4f {
  if (any(q < vec2f(0.0)) || any(q >= dim)) { return vec4f(0.0); }
  return textureLoad(u2fxHistInP, vec2i(q), 0);
}
// Last-frame pixel position of this car point (xy), z = 1 if found,
// w = pixels between that and where a parked car's point would have been (how fast the car moves through the world)
fn u2fx_hist_find(rel: vec3f, dim: vec2f) -> vec4f {
  var q = U2FX_FRAG;
  var P = u2fx_hist_p(q, dim);
  var e = select(1e9, length(P.xyz - U2FX_LPOS), P.w > 0.0);
  // Second guess: the car stood still and only the camera moved
  var st = q;
  let c = u2fx_prev_clip(rel);
  if (c.w > 0.05) { st = u2fx_uv(c) * dim; }
  let P2 = u2fx_hist_p(st, dim);
  let e2 = select(1e9, length(P2.xyz - U2FX_LPOS), P2.w > 0.0);
  if (e2 < e) { q = st; P = P2; e = e2; }
  if (e > 1e8) { return vec4f(0.0); }
  // Step toward the matching point, using how car-local position changes per pixel here
  let a = dot(U2FX_LDX, U2FX_LDX);
  let b = dot(U2FX_LDX, U2FX_LDY);
  let d = dot(U2FX_LDY, U2FX_LDY);
  let det = a * d - b * b;
  if (det < 1e-4 * a * d || det <= 0.0) { return vec4f(0.0); }
  for (var k = 0; k < 3; k++) {
    let m = U2FX_LPOS - P.xyz;
    let r = vec2f(dot(U2FX_LDX, m), dot(U2FX_LDY, m));
    let dq = clamp(vec2f(d * r.x - b * r.y, a * r.y - b * r.x) / det, vec2f(-64.0), vec2f(64.0));
    q = floor(q) + vec2f(0.5) + dq;
    P = u2fx_hist_p(q, dim);
    if (P.w <= 0.0) { break; }
    if (dot(dq, dq) < 0.3) { break; }
  }
  return vec4f(q, 1.0, length(q - st));
}
// One history texel as (rgb * confidence, confidence), or w2 = 0 if it shows some other part of the car
fn u2fx_hist_tap(t: vec2f, dim: vec2f, tol: f32) -> array<vec4f, 2> {
  let P = u2fx_hist_p(t, dim);
  if (P.w <= 0.0 || length(P.xyz - U2FX_LPOS) > tol) { return array<vec4f, 2>(vec4f(0.0), vec4f(0.0)); }
  let H = textureLoad(u2fxHistInC, vec2i(t), 0);
  return array<vec4f, 2>(vec4f(H.rgb * H.a, H.a), vec4f(1.0));
}
// Returns (reflection rgb, confidence). Writes this frame's result for next frame.
// Confidence itself rises and falls gradually, and what SSR has lost spreads out a little every frame, so leftovers
// melt away instead of keeping the ragged outline of the last hit. The faster things move, the sooner they go.
fn u2fx_history(rel: vec3f, col_in: vec3f, conf_in: f32) -> vec4f {
  let M = U2P.m;
  let od = textureDimensions(u2fxHistOutC);
  let px = vec2i(U2FX_FRAG);
  let can_write = U2FX_HAS_FRAG && od.x >= 2u && all(px >= vec2i(0)) && all(px < vec2i(od));
  var col = col_in;
  var conf = conf_in;
  var state = select(1.0, 0.0, conf_in > 0.001);   // 0 hit/no history, 1 miss/no history, 2 hit+history, 3 history fill
  let dist = length(rel);
  if (M.x > 0.5 && can_write) {
    let idim = textureDimensions(u2fxHistInP);
    let dim = vec2f(idim);
    if (idim.x == od.x && idim.y == od.y) {
      let F = u2fx_hist_find(rel, dim);
      if (F.z > 0.5) {
        let tol = M.w + U2FX_LFW * 2.0;
        let b0 = floor(F.xy - vec2f(0.5));
        let fr = F.xy - vec2f(0.5) - b0;
        var acc = vec4f(0.0);
        var ws = 0.0;
        for (var k = 0; k < 4; k++) {
          let o = vec2f(f32(k & 1), f32(k >> 1u));
          let w2 = mix(vec2f(1.0) - fr, fr, o);
          let T = u2fx_hist_tap(b0 + o + vec2f(0.5), dim, tol);
          let w = w2.x * w2.y * T[1].x;
          acc += T[0] * w;
          ws += w;
        }
        if (ws > 0.05) {
          let H = acc / ws;
          // Neighbourhood average, a couple of pixels wide
          let r = max(dim.y / 720.0, 1.0);
          var soft = H * 2.0;
          var sw = 2.0;
          for (var k = 0; k < 4; k++) {
            let o = select(vec2f(0.0, r), vec2f(r, 0.0), k < 2) * select(-1.0, 1.0, (k & 1) == 0);
            let T = u2fx_hist_tap(F.xy + o, dim, tol + U2FX_LFW * r * 1.5);
            soft += T[0];
            sw += T[1].x;
          }
          soft /= sw;
          let dt = clamp(U2V.padHdr.z, 0.002, 0.1);
          let mv = max(length(F.xy - U2FX_FRAG), F.w) / (dim.y * dt);               // screen heights per second
          let hrgb = H.rgb / max(H.a, 1e-3);
          if (conf_in > 0.001) {
            // Follow faster when the reflection really changed, smooth when it's just noise
            let diff = length(col_in - hrgb) / (length(col_in) + length(hrgb) + 0.05);
            let a = clamp(max(M.z + diff * 0.8 + mv * 0.1, 1.0 - H.a), M.z, 1.0);
            col = mix(hrgb, col_in, a);
            conf = mix(soft.a, conf_in, clamp(M.z + mv * 0.1, 0.1, 0.7));
            state = 2.0;
          } else {
            conf = soft.a * exp(-dt * (1.0 + min(mv * 3.0, 5.0)) / max(M.y, 0.001));
            conf = select(0.0, conf, conf > 0.004);
            col = soft.rgb / max(soft.a, 1e-3);
            if (conf > 0.0) { state = 3.0; } else { col = col_in; }
          }
        }
      }
    }
  }
  if (can_write) {
    textureStore(u2fxHistOutC, px, vec4f(min(col, vec3f(64.0)), saturate(conf)));
    textureStore(u2fxHistOutP, px, vec4f(U2FX_LPOS, dist));
  }
  if (u2fx_view(9.0)) {   // 9: grey = miss, green = hit (no history yet), cyan = hit smoothed by history, orange = miss filled by history
    var dc = vec3f(0.15);
    if (state > 2.5) { dc = mix(dc, vec3f(1.6, 0.6, 0.0), saturate(conf)); } else if (state > 1.5) { dc = vec3f(0.0, 1.2, 1.2); } else if (state < 0.5) { dc = vec3f(0.0, 1.2, 0.0); }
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
  let r = u2fx_ssr_core(rel, rdir, in_garage, cube, 1.0);
  if (u2fx_view(3.0)) { U2FX_DBG = vec4f(u2fx_depth_dbg(rel), 1.0); return r.rgb; }
  if (u2fx_view(1.0)) {   // r.w: -1 skipped by rule, -2 no depth/colour resources, 0 miss, >0 hit confidence
    var c = mix(vec3f(0.0, 1.0, 1.0), vec3f(2.0, 0.0, 2.0), saturate(r.w * 4.0));  // cyan miss, magenta hit
    if (r.w < -1.75)      { c = vec3f(1.5, 0.0, 0.0); }                // red: no captured depth/colour (placeholder bound)
    else if (r.w < -1.45) { c = vec3f(0.5); }                          // grey: car too far from camera
    else if (r.w < -1.35) { c = vec3f(0.0, 1.2, 0.0); }                // green: camera cut this frame
    else if (r.w < -1.25) { c = vec3f(1.5, 0.6, 0.0); }                // orange: garage / studio
    else if (r.w < -1.15) { c = vec3f(1.2, 1.2, 0.0); }                // yellow: port says "not in world"
    else if (r.w < -0.5)  { c = vec3f(1.2); }                          // white: SSR switched off (enabled: 0)
    U2FX_DBG = vec4f(c, 1.0);
  }
  var col = r.rgb;
  var conf = max(r.w, 0.0);
  if (r.w >= 0.0) {                 // SSR actually ran this frame: combine with history
    let h = u2fx_history(rel, col, conf);
    col = h.rgb;
    conf = h.w;
  }
  if (u2fx_view(18.0)) { U2FX_DBG = vec4f(col * saturate(conf), 2.0); }          // 18: only what came from the screen, black = cubemap
  let mixed = mix(cube, col, saturate(conf));
  return select(mixed * max(U2P.d.z, 0.0), mixed, in_garage);  // reflGain
}

fn u2fx_ssr_core(rel: vec3f, rdir: vec3f, in_garage: bool, cube: vec3f, share: f32) -> vec4f {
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

  let steps = clamp(i32(B.y * share), 4, 48);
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

  let slod = select(C.x + U2FX_BLUR, U2FX_SLOD, U2FX_SLOD >= 0.0);
  let raw = (textureSampleLevel(u2fxPyr, u2fxSmp, huv, slod).rgb + u2fx_scatter_pyr(huv, slod)) * A.z;
  let ok = all(raw == raw) && all(raw >= vec3f(0.0));
  let col = min(select(cube, raw, ok), vec3f(C.y));
  return vec4f(col, max(conf, 1e-4));   // raw SSR colour + confidence; blended with history/cubemap by the caller
}
// ---- Rain droplets on the body ----
// Drops live on the car's own surface: each pixel's car-local point is projected along the panel's main
// axis, and every grid cell there holds at most one drop with its own size, shape and life cycle.
var<private> U2FX_W2L: mat3x3f;   // columns: world tangent frame (dWx, dWy, normal)
var<private> U2FX_L2W: mat3x3f;   // columns: matching reciprocal car-local frame
var<private> U2FX_LN: vec3f;       // car-local face normal, either side
var<private> U2FX_REL: vec3f;      // camera-relative position of this fragment
var<private> U2FX_FRAME_OK: bool;
var<private> U2FX_LDX: vec3f;     // car-local step to the next pixel right / down
var<private> U2FX_LDY: vec3f;
// Car rotation from screen derivatives: d(world) = R * d(local) for a rigid car, so R maps the local tangent frame onto
// the world one. Shared by the droplets, the taillights and the reflection history. Must be called in uniform control flow.
fn u2fx_frame(rel: vec3f, lp: vec3f) {
  let dWx = dpdx(rel);
  let dWy = dpdy(rel);
  let dLx = dpdx(lp);
  let dLy = dpdy(lp);
  let cl0 = cross(dLx, dLy);
  let s = 1.0 / max(length(cl0), 1e-20);
  let cl = cl0 * s;
  let det = dot(dLx, cross(dLy, cl));
  U2FX_REL = rel;
  U2FX_LDX = dLx;
  U2FX_LDY = dLy;
  U2FX_LN = cl;
  U2FX_FRAME_OK = abs(det) > 1e-16;
  if (!U2FX_FRAME_OK) { return; }
  U2FX_W2L = mat3x3f(dWx, dWy, cross(dWx, dWy) * s);
  U2FX_L2W = mat3x3f(cross(dLy, cl) / det, cross(cl, dLx) / det, cl0 / det);
}
fn u2fx_to_local(w: vec3f) -> vec3f { return U2FX_L2W * (w * U2FX_W2L); }
fn u2fx_to_world(l: vec3f) -> vec3f { return U2FX_W2L * (l * U2FX_L2W); }

// Drop layers return xy = direction from the drop's centre (length 0 at the middle, 1 at the rim), z = coverage.
// Coverage follows the pixel's real footprint on the panel (J = car-local steps to the neighbouring pixels, xy and zw),
// so a panel seen at a shallow angle only softens drops in the squashed direction. Drops smaller than a pixel are
// spread over it and dimmed by the area they really cover instead of being cut off.
// Returns (0 centre .. 1 rim, coverage).
fn u2fx_cover(d: vec2f, R: f32, J: vec4f) -> vec2f {
  if (R < 1e-5) { return vec2f(9.0, 0.0); }
  let c = 0.3;
  let R2 = R * R;
  let a = R2 + c * (J.x * J.x + J.z * J.z);
  let b = c * (J.x * J.y + J.z * J.w);
  let e = R2 + c * (J.y * J.y + J.w * J.w);
  let det = max(a * e - b * b, 1e-20);
  let rho = sqrt(max((e * d.x * d.x - 2.0 * b * d.x * d.y + a * d.y * d.y) / det, 0.0));
  let g = d / max(length(d), 1e-7);
  let foot = length(vec2f(dot(g, J.xy), dot(g, J.zw)));                       // pixel size toward the rim
  let aa = clamp(foot / R, 0.05, 0.9);
  let area = pow(R2 / sqrt(det), 1.0 / clamp(U2P.w.w, 0.25, 6.0));
  return vec2f(rho, (1.0 - smoothstep(1.0 - aa, 1.0 + aa * 0.4, rho)) * area);
}
// Same for a thin line: x = distance across it, w = half width
fn u2fx_cover_line(x: f32, w: f32, J: vec4f) -> f32 {
  let f2 = 0.3 * (J.y * J.y + J.w * J.w);
  let we = sqrt(w * w + f2);
  let aa = clamp(sqrt(f2 * 3.3) / max(w, 1e-5), 0.05, 0.9);
  return (1.0 - smoothstep(1.0 - aa, 1.0 + aa * 0.4, abs(x) / max(we, 1e-6))) * pow(w / max(we, 1e-6), 1.0 / clamp(U2P.w.w, 0.25, 6.0));
}
// Resting beads. Each cell's drop lands, sits, dries up, and comes back somewhere else in the cell.
// Drops may sit anywhere in their cell (so the four nearest cells are checked) and every layer's cells are
// turned to a different angle; together that leaves no rows or columns to see.
fn u2fx_beads(p_in: vec2f, cell: f32, seed: f32, dens: f32, t: f32, J_in: vec4f, rmax: f32) -> vec3f {
  // Only give up on a layer once its grid cells shrink to about a pixel
  let grid = 1.0 - smoothstep(0.45, 1.0, sqrt(max(dot(J_in.xy, J_in.xy), dot(J_in.zw, J_in.zw))) / cell);
  if (dens <= 0.0 || grid <= 0.0) { return vec3f(0.0); }
  let ca = cos(seed * 2.4 + 0.5);
  let sa = sin(seed * 2.4 + 0.5);
  let rot = mat2x2f(ca, sa, -sa, ca);
  let J = vec4f(rot * J_in.xy, rot * J_in.zw);
  let q = rot * p_in / cell;
  let id0 = floor(q - vec2f(0.5));
  let shrink = min(1.0, rmax / cell);
  var o = vec3f(0.0);
  for (var c = 0; c < 4; c++) {
    let id = id0 + vec2f(f32(c & 1), f32(c >> 1u));
    let r = u2fx_hash3(vec3f(id, seed));
    let cy = t / mix(9.0, 28.0, r.x) + r.y * 7.0;
    let ci = floor(cy);
    let ph = cy - ci;
    let h = u2fx_hash3(vec3f(id + vec2f(37.0, 91.0), seed + 11.0 + ci));
    if (h.x >= dens) { continue; }
    let d = q - id - vec2f(h.z, fract(h.x * 57.31 + h.y * 13.7));
    let life = smoothstep(0.0, 0.015, ph) * (1.0 - smoothstep(0.85, 1.0, ph));
    let splash = 1.0 + 0.35 * exp(-ph * 90.0);                                // flattens for a moment as it lands
    let rad = mix(0.13, 0.33, h.y * h.y) * life * smoothstep(0.0, 0.12, dens - h.x);
    if (rad <= 0.01) { continue; }
    let a = h.z * 40.0;                                                       // slightly uneven outline
    let e = vec2f(dot(d, vec2f(cos(a), sin(a))), dot(d, vec2f(-sin(a), cos(a))));
    let k = 1.0 + 0.45 * r.z;
    let uneven = length(e * vec2f(k, 1.0 / sqrt(k))) / max(length(e), 1e-5);
    let cv = u2fx_cover(d * uneven * cell, rad * min(splash, 1.2) * cell * shrink, J);
    if (cv.y > o.z) { o = vec3f(d / max(length(d), 1e-5) * min(cv.x, 1.0), cv.y); }
  }
  return vec3f(o.xy * rot, o.z * grid);
}
// Running drops: s = distance along the flow, x = across it. A head slides in stops and starts along a
// wandering path and leaves a thinning wet track with small beads in it.
// Wherever one ran, dust stays wiped off for a while: U2FX_TRACK = how clean
var<private> U2FX_TRACK: f32;
fn u2fx_runner(s: f32, x: f32, W: f32, H: f32, T: f32, seed: f32, amt: f32, t: f32, J: vec4f, size: f32) -> vec3f {
  if (amt <= 0.0) { return vec3f(0.0); }
  let col = floor(x / W);
  let s2 = s / H + u2fx_hash3(vec3f(col, seed, 3.0)).x;                       // neighbouring lanes start at different heights
  let seg = floor(s2);
  let u = s2 - seg;
  let r = u2fx_hash3(vec3f(col, seg, seed));
  let cy = t / (T * mix(0.7, 1.5, r.x)) + r.y * 9.0;
  let ci = floor(cy);
  let ph = cy - ci;
  let h = u2fx_hash3(vec3f(col + 17.0, seg + 5.0, seed + 7.0 + ci));
  let run = saturate(ph / 0.7);
  let head = mix(0.08, 0.92, run - 0.03 * sin(run * 25.1327));
  if (U2FX_FILM > 0.02) {
    let px = length(vec2f(J.y, J.w));
    for (var j = 0; j < 9; j++) {                                             // this run and the eight before it
      let g = u2fx_hash3(vec3f(col + 17.0, seg + 5.0, seed + 7.0 + ci - f32(j)));
      let q = u2fx_hash3(vec3f(seg * 3.0 + ci - f32(j), col * 7.0 + 3.0, seed + 31.0));      // only some drops take the dust along, each its own stretch
      if (g.x >= amt || q.x > 0.24) { continue; }
      let at = 0.5 + (g.z - 0.5) * 0.36 + 0.09 * sin(u * 9.0 + g.y * 6.28) + 0.035 * sin(u * 23.0 + g.z * 6.28);      // same path as the drop
      let w = min(mix(0.0034, 0.0058, g.y) * size, W * 0.24);
      let begin = 0.45 * q.y;
      let end = min(0.97 - 0.35 * q.z, select(1.0, head, j == 0));
      let age = saturate((f32(j) + ph - 2.0) / 7.0);
      let d = abs(x / W - col - at) * W;
      U2FX_TRACK = max(U2FX_TRACK, (1.0 - smoothstep(0.5 * w, w + px, d)) * w / (w + 0.5 * px) * smoothstep(begin, begin + 0.2, u) * (1.0 - smoothstep(end - 0.02, end, u)) * mix(0.4, 1.0, fract(q.x * 53.0)) * (1.0 - age) * smoothstep(0.0, 0.1, amt - g.x));
    }
  }
  if (h.x >= amt) { return vec3f(0.0); }
  let fade = smoothstep(0.0, 0.04, ph) * (1.0 - smoothstep(0.7, 1.0, ph)) * smoothstep(0.0, 0.1, amt - h.x);
  let path = 0.5 + (h.z - 0.5) * 0.36 + 0.09 * sin(u * 9.0 + h.y * 6.28) + 0.035 * sin(u * 23.0 + h.z * 6.28);
  let dx = (x / W - col - path) * W;
  let ds = (u - head) * H;
  let R = min(mix(0.0034, 0.0058, h.y) * size, W * 0.24) * fade;
  if (R < 1e-4) { return vec3f(0.0); }
  let e = vec2f(ds / select(1.15, 2.0, ds < 0.0), dx);
  let cv = u2fx_cover(e, R, J);
  var o = vec3f(e / max(length(e), 1e-6) * min(cv.x, 1.0), cv.y);
  if (ds < 0.0) {
    let back = saturate(-ds / (0.65 * H));
    let tw = R * mix(0.55, 0.12, back);
    let tr = u2fx_cover_line(dx, tw, J) * (1.0 - smoothstep(0.35, 1.0, back)) * 0.8;
    if (tr > o.z) { o = vec3f(0.0, clamp(dx / max(tw, 1e-5), -1.0, 1.0) * 0.7, tr); }
    let step = max(R * 2.6, 0.006);
    let bi = floor(s / step);
    let br = u2fx_hash3(vec3f(col, bi, seed + 23.0 + ci));
    let bR = R * mix(0.18, 0.5, br.x) * (1.0 - 0.7 * back) * u2fx_on(br.y, 0.6);
    let bd = vec2f((s / step - bi - 0.5 - (br.x - 0.5) * 0.5) * step, dx + (br.z - 0.5) * R * 0.9);
    let bc = u2fx_cover(bd, bR, J);
    if (bc.y > o.z) { o = vec3f(bd / max(length(bd), 1e-6) * min(bc.x, 1.0), bc.y); }
  }
  return o;
}
fn u2fx_on(x: f32, k: f32) -> f32 { return select(0.0, 1.0, x < k); }
fn u2fx_top(a: vec3f, b: vec3f) -> vec3f { return select(a, b, b.z > a.z); }

// Driving speed in m/s. Your own car uses the port's per-frame speed; the per-car slot its bead effect reads can stay
// at an old value for a long time (e.g. after stopping), so it is only the fallback for other cars.
fn u2fx_speed(rel: vec3f) -> f32 {
  let now = clamp(abs(U2V.env1.w), 0.0, 120.0);
  let C = U2V.carPos;
  if (C.w <= 0.0 || length(rel + U2V.cam.xyz - C.xyz) < C.w * 1.6 + now * 0.03) { return now; }
  return clamp(select(0.0, psc(39u).x, psc(32u).w <= 0.001), 0.0, 90.0);
}
// Finds the drop on this pixel and what it does to the light. u2fx_drops puts it over the lit surface.
var<private> U2FX_DROP: vec4f;     // look for the debug view, w = how much of a drop is here (0 = none)
var<private> U2FX_DROP_K: f32;     // what is left of the surface's own light
var<private> U2FX_DROP_IN: vec3f;  // light gathered inside it, still to be tinted by what is behind
var<private> U2FX_DROP_ON: vec3f;  // reflections on it
fn u2fx_find_drops(rel: vec3f, v: vec3f, n: vec3f, rw: vec3f, r_dir: vec3f, lpos: vec3f, wet: f32, amount: f32) {
  let P = U2P.t;
  let Q = U2P.u;
  let water = max(smoothstep(0.03, 0.45, wet), saturate(U2P.w.x)) * saturate(amount);
  if (P.x < 0.5 || water <= 0.01 || !U2FX_FRAME_OK) { return; }
  let nl = normalize(u2fx_to_local(n));
  let shelter = smoothstep(-0.55, -0.15, nl.z);                               // undersides stay dry
  if (shelter <= 0.0) { return; }
  let size = clamp(P.y, 0.2, 5.0);
  let px = max(sqrt(length(cross(U2FX_LDX, U2FX_LDY))), 1e-6);              // pixel size on the panel, averaged over directions
  let base = 0.010 * size;
  // Growth: drops may get bigger with distance, up to the allowed amount
  let far = clamp(Q.w, 0.0, 4.0);
  let grow = min(max(log2(px / (base * 0.22)), 0.0), far);
  // Spacing: once the grid gets too fine for the pixels, use wider cells but keep the drops their allowed size
  let pmaj = sqrt(max(dot(U2FX_LDX, U2FX_LDX), dot(U2FX_LDY, U2FX_LDY)));
  let L = clamp(max(grow, log2(max(pmaj, 1e-6) * 3.0 / base)), 0.0, 8.0);
  let rmax = base * exp2(grow + 1.0);
  let k0 = floor(L);
  let fr = L - k0;
  // Same smooth noise as the orange peel, at two sizes: drops gather in some spots and leave others nearly bare
  let clump = u2fx_vnoise3(lpos * 7.0 + vec3f(2.7, 9.1, 5.3)).x * 0.55 + u2fx_vnoise3(lpos * 23.0 + vec3f(8.3, 1.9, 6.7)).y * 0.45;
  let dens = clamp(P.z, 0.0, 3.0) * water * shelter * 0.9 * clamp(1.0 + 1.1 * clump, 0.15, 2.0);
  let run = clamp(Q.y, 0.0, 3.0) * water * shelter;
  let tb = U2P.w.z;
  let tr = tb * max(Q.z, 0.0);
  let spd = u2fx_speed(rel);
  let wind = spd * clamp(U2P.i.y, 0.0, 4.0);
  let air = smoothstep(5.0, 28.0, wind);
  // On the sides gravity and airflow add up: the lean grows with speed squared, 45 degrees at about 50 km/h.
  // Each drop keeps the heading it started with; as the speed changes, drops on the next heading take over.
  let lean = min(atan((wind / 14.0) * (wind / 14.0)) / 0.371, 4.0);
  let rs = size * exp2(grow * 0.7);

  var best = vec3f(0.0);
  var bu = vec3f(1.0, 0.0, 0.0);
  var bv = vec3f(0.0, 1.0, 0.0);
  var w3 = nl * nl;
  w3 = w3 * w3;
  w3 = w3 / max(w3.x + w3.y + w3.z, 1e-6);
  for (var ax = 0; ax < 3; ax++) {
    let pw = smoothstep(0.22, 0.6, w3[ax]);
    if (pw <= 0.0) { continue; }
    var uax = vec3f(1.0, 0.0, 0.0);                    // hood, roof, sloped glass: x (forward), y
    var vax = vec3f(0.0, 1.0, 0.0);
    if (ax == 0) { uax = vec3f(0.0, 0.0, -1.0); }      // nose and tail: down, y
    if (ax == 1) { vax = vec3f(0.0, 0.0, -1.0); }      // sides: x, down
    let side = f32(ax) * 200.0 + select(0.0, 100.0, nl[ax] < 0.0);
    let p = vec2f(dot(lpos, uax), dot(lpos, vax)) + vec2f(20.0);
    let J = vec4f(dot(U2FX_LDX, uax), dot(U2FX_LDX, vax), dot(U2FX_LDY, uax), dot(U2FX_LDY, vax));
    // Loops, not separate calls: every call is a whole copy of the function for the browser to prepare
    var o = vec3f(0.0);
    for (var k = 0; k < 3; k++) {                      // three drop sizes; the outer two fade with distance
      let kk = k0 + f32(k);
      let share = select(select(0.8, 0.8 * fr, k == 2), 1.0 - fr, k == 0);
      o = u2fx_top(o, u2fx_beads(p, base * exp2(kk), side + kk, dens * pw * share, tb, J, rmax));
    }
    if (run > 0.0) {
      let W = 0.042 * max(size, 0.5);
      for (var h = 0; h < 2; h++) {
        var dir = vec2f(1.0, 0.0);                     // along the flow and across it, in panel axes
        var ac = vec2f(0.0, 1.0);
        var how = vec4f(0.30, 6.0, 55.0, 0.6);         // lane length, seconds per run, seed, amount
        if (ax == 0 && h == 1) { break; }
        if (ax == 1) {
          let i = floor(lean) + f32(h);
          let a = i * 0.371;                           // 0, 21, 43, 64 or 85 degrees back from straight down
          let f = i * 0.25;
          dir = vec2f(-sin(a), cos(a));
          ac = vec2f(-dir.y, dir.x);
          how = vec4f(mix(0.30, 0.55, f), mix(6.0, 1.3, sqrt(f)), 53.0 + i * 7.0, 0.65 * select(1.0 - fract(lean), fract(lean), h == 1));
        }
        if (ax == 2 && h == 0) {                       // slopes drain downhill when slow...
          let down = select(-1.0, 1.0, nl.x > 0.0);
          dir = vec2f(down, 0.0);
          how = vec4f(0.34, 7.0, 51.0 + down, 0.75 * smoothstep(0.22, 0.5, abs(nl.x)) * (1.0 - air));
        }
        if (ax == 2 && h == 1) {                       // ...at speed the airflow drives drops toward the tail
          dir = vec2f(-1.0, 0.0);
          ac = vec2f(0.0, -1.0);
          how = vec4f(0.5, 1.5, 57.0, 0.8 * air);
        }
        if (how.w <= 0.0) { continue; }
        let r = u2fx_runner(dot(p, dir), dot(p, ac), W, how.x, how.y, side + how.z, how.w * run * pw, tr,
                            vec4f(dot(J.xy, dir), dot(J.xy, ac), dot(J.zw, dir), dot(J.zw, ac)), rs);
        o = u2fx_top(o, vec3f(dir * r.x + ac * r.y, r.z));
      }
    }
    if (o.z > best.z) { best = o; bu = uax; bv = vax; }
  }
  let m = best.z;
  if (m <= 0.003) { return; }

  // Dome normal
  let gl = bu * best.x + bv * best.y;
  let rim = saturate(length(best.xy));
  let gt = gl - nl * dot(gl, nl);
  let nd = normalize(u2fx_to_world(normalize(nl + gt * 1.15)));
  let ndv = saturate(dot(nd, v));
  let om = 1.0 - ndv;
  let F = 0.03 + 0.97 * om * om * om * om * om;
  let rr = reflect(-v, nd);
  var cd = normalize(r_dir + (rr - rw));
  if (U2FX_FIT > 0.5) { cd = u2fx_to_cube(rr); }
  let tiny = smoothstep(0.12, 0.6, px / (base * 0.3));                        // drops near pixel size: average their glints so they don't flicker
  let env = min(textureSampleLevel(tex0, smp0, cd, 1.0 + 2.5 * tiny).rgb, vec3f(8.0));
  let soft = min(textureSampleLevel(tex0, smp0, r_dir, 3.5).rgb, vec3f(4.0));

  // A drop focuses light: the edge facing the light goes dark, a bright crescent forms on the far side
  let ll = u2fx_to_local(rw);
  let lt = ll - nl * dot(ll, nl);
  let toward = dot(gt, lt / max(length(lt), 1e-3));
  let lens = clamp(P.w, 0.0, 4.0);
  let edge = smoothstep(0.55, 1.0, rim);
  let dark = saturate(lens * (0.18 + 0.43 * edge + 0.40 * saturate(toward) * rim));
  let cres = lens * smoothstep(0.15, 0.85, -toward) * (1.0 - smoothstep(0.86, 1.0, rim));
  U2FX_DROP = vec4f(best.xy * 0.5 + vec2f(0.5), 1.0 - rim, m);
  U2FX_DROP_K = (1.0 - dark) * (1.0 + 1.5 * cres);
  U2FX_DROP_IN = soft * (cres * 1.5);
  U2FX_DROP_ON = env * (F * 1.6 * max(Q.x, 0.0)) + min(u2fx_highlights(rel, nd, 0.35), vec3f(6.0)) * (max(Q.x, 0.0) * (1.0 - 0.7 * tiny));
}
// Puts the drop over an already lit surface colour (paint or window)
fn u2fx_drops(col: vec3f, tint: vec3f, glass: bool) -> vec3f {
  let m = U2FX_DROP.w;
  if (u2fx_view(13.0)) { U2FX_DBG = vec4f(mix(col * 0.08, U2FX_DROP.rgb, m), 3.0); }
  if (m <= 0.0) { return col; }
  let through = select(tint * 0.75 + vec3f(0.08), vec3f(0.32), glass);
  return mix(col, max(col * U2FX_DROP_K + U2FX_DROP_IN * through + U2FX_DROP_ON, vec3f(0.0)), m);
}
// ---- Everything heavy, once per pixel ----
// Browsers paste a whole copy of a function wherever it is called, and the shader took 15 seconds to prepare. So reflection, under-layer, highlights and
// drops are worked out once in the shader's main function (u2fx_once in the car-ssr patch calls this), before the game splits up into paint and chrome
// vinyl, lamps, glass and so on. Those only pick up the results.
var<private> U2FX_ENV: vec3f;      // clearcoat, glass or lens reflection
var<private> U2FX_HL: vec3f;       // streetlamps and headlights mirrored in the surface
var<private> U2FX_UNDER: vec3f;    // the under-layer's reflection
fn u2fx_heavy(rel: vec3f, u0: vec4f, v: vec3f, n: vec3f, rw: vec3f, lpos: vec3f, lfw: f32, wet: f32, tint: vec3f, gloss: f32, f5: f32, fin: f32, is_lamp: bool, is_spec: bool, in_garage: bool, look: bool, lod: f32) {
  let r_len = length(u0.xyz);
  let r_dir = select(vec3f(0.0, 0.0, 1.0), u0.xyz / max(r_len, 1e-4), r_len > 1e-4);
  let S = u2fx_lens_set();
  // Pressed headlight glass breaks up what it mirrors
  var rwb = rw;
  var nb = n;
  if (is_lamp && dot(U2FX_RELIEF, U2FX_RELIEF) > 0.0) {
    let tilt = u2fx_to_world(U2FX_RELIEF) * (0.25 * max(U2P.he.z, 0.0));
    rwb = normalize(rw + 2.0 * tilt);
    nb = normalize(n + tilt);
  }
  U2FX_FILM = 0.0;
  U2FX_MUD = 0.0;
  if (!is_lamp && !in_garage && !U2FX_INSIDE) { u2fx_find_dirt(rel, lpos, n, lfw, wet); }
  let clean = 1.0 - saturate(U2FX_FILM * U2P.y.y);
  if (select(look, S.x > 0.0, is_lamp)) {
    U2FX_ENV = u2fx_refl(rel, rwb, r_dir, n, lpos, lfw, in_garage, select(lod, select(max(S.w, 0.0), 0.55, in_garage), is_lamp));
    U2FX_ENV *= 0.25 + 0.75 * clean;
  }
  let glass = !is_lamp && !is_spec && fin > 4.5;
  let paint = !is_lamp && !is_spec && fin >= 0.5 && fin <= 3.5 && gloss >= 0.05;
  if (paint) { U2FX_UNDER = u2fx_under(rel, rw, n, r_dir, tint, gloss, f5, in_garage) * clean; }
  if (glass || paint || (is_lamp && S.z > 0.0)) { U2FX_HL = u2fx_highlights(rel, nb, select(1.0, gloss, paint) * clean); }
  // Matte paint, but not the wheels, which turn (they are measured from their own middle)
  let matte = !is_lamp && !is_spec && (fin < 0.5 || (fin <= 3.5 && gloss < 0.05)) && wet > 0.02 && !in_garage && !(length(lpos.xz) < 0.42 && abs(lpos.y) < 0.25);
  U2FX_TRACK = 0.0;
  if (glass || paint || matte) { u2fx_find_drops(rel, v, n, rw, r_dir, lpos, wet, select(1.0, U2P.w.y * smoothstep(0.8, 1.2, length(rel)), glass)); }
  U2FX_FILM *= 1.0 - 0.9 * U2FX_TRACK;
  if (u2fx_view(21.0)) { U2FX_DBG = vec4f(select(0.0, 1.0, fin < 0.5), gloss, select(0.0, 1.0, fin >= 0.5 && fin <= 3.5), 2.0); }      // 21: what the game says the surface is. red = no paint, blue = paint; plus green = glossy
  if (u2fx_view(22.0)) { let fl = u32(max(psc(24u).x, 0.0) + 0.25); U2FX_DBG = vec4f(select(0.05, 1.0, (fl & 16u) != 0u), select(0.05, 1.0, (fl & 32u) != 0u), select(0.05, 1.0, psc(24u).z < 0.5), 2.0); }   // 22: the game's marks. red = painted bodywork, green = metal or carbon, blue = labelled "no paint"
  if (u2fx_view(24.0)) { U2FX_DBG = vec4f(select(vec3f(0.05, 0.1, 0.05), vec3f(1.0, 0.0, 0.8), U2FX_INSIDE), 2.0); }   // 24: pink = inside of your car
  if (u2fx_view(23.0)) { let top = f32(textureNumLevels(tex1) - 1u); U2FX_DBG = vec4f(textureSampleLevel(tex1, smp1, vec2f(0.5), top).a, top / 12.0, select(0.0, 1.0, fin >= 0.5 && fin <= 3.5), 2.0); }   // 23: average alpha of the texture, its number of smaller copies, blue = drawn as paint
  U2FX_MUD *= 1.0 - 0.5 * U2FX_TRACK;
}
// ---- end u2fx car SSR ----
`;

  // =========================================================================
  // PATCHES: each edit's `find` must occur exactly once in the shader, or the
  // whole patch is skipped (so an upstream shader change can't half-apply it).
  // =========================================================================
  // Shadows of cars from streetlamps and headlights. Each listed car is two rounded boxes (body and cabin)
  // standing 0.26 m off the road on four tyres; a light is blocked
  // as far as the line to it passes through one, softer the further the shadow falls from the car. V = name of the VisU uniform.
  const carShadowWgsl = (V) => /* wgsl */ `
fn u2fx_sh_box(p: vec3f, b: vec3f, r: f32) -> f32 {
  let q = abs(p) - b + vec3f(r);
  return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}
// Nearest pass of the line o + d * t to a box (negative = through it). The distance has a single dip, so home in on it
fn u2fx_sh_line(o: vec3f, d: vec3f, t0: f32, t1: f32, b: vec3f, r: f32) -> vec2f {
  var a = t0;
  var c = t1;
  var x = c - 0.618034 * (c - a);
  var y = a + 0.618034 * (c - a);
  var fx = u2fx_sh_box(o + d * x, b, r);
  var fy = u2fx_sh_box(o + d * y, b, r);
  for (var i = 0; i < 6; i++) {
    if (fx < fy) { c = y; y = x; fy = fx; x = c - 0.618034 * (c - a); fx = u2fx_sh_box(o + d * x, b, r); }
    else { a = x; x = y; fx = fy; y = a + 0.618034 * (c - a); fy = u2fx_sh_box(o + d * y, b, r); }
  }
  return select(vec2f(fy, y), vec2f(fx, x), fx < fy);
}
// How much of a light at 'to' the cars hide from 'at' (0 = none, 1 = all). size = radius of the light, m.
// The car carrying the light and the car being lit don't count.
fn u2fx_car_shadow(at: vec3f, to: vec3f, size: f32) -> f32 {
  let D = length(to - at);
  if (D < 0.5) { return 0.0; }
  let l = (to - at) / D;
  var clear = 1.0;
  let nc = min(${V}.coverMeta.z, 12u);
  for (var i = 0u; i < nc; i++) {
    let C = ${V}.cars[i];
    if (C.fwdL.w < 0.5) { continue; }
    let rel = C.posW.xyz - at;
    let tc = dot(rel, l);
    if (tc < -2.6 || tc > D + 0.2 || dot(rel, rel) - tc * tc > 7.5) { continue; }
    let fl = length(C.fwdL.xyz);
    if (fl < 1e-4) { continue; }
    let f = C.fwdL.xyz / fl;
    let r = normalize(vec3f(f.y, -f.x, 0.0) + vec3f(1e-5, 0.0, 0.0));
    let u = cross(r, f);
    let hl = clamp(C.fwdL.w, 1.7, 3.2);
    let body = vec3f(hl * 0.97, 0.84, 0.255);
    let cabin = vec3f(hl * 0.5, 0.60, 0.30);
    // Quick reject: the line misses a roomy box around the whole car
    let o0 = vec3f(-dot(rel, f), -dot(rel, r), -dot(rel, u));
    let d = vec3f(dot(l, f), dot(l, r), dot(l, u));
    let inv = 1.0 / select(d, vec3f(1e-5), abs(d) < vec3f(1e-5));
    let room = vec3f(hl + 0.25, 1.1, 1.0);
    let ta = (-room - o0) * inv;
    let tb = (room - o0) * inv;
    let lo = min(ta, tb);
    let hi = max(ta, tb);
    let tn = max(max(lo.x, max(lo.y, lo.z)), 0.0);
    let tf = min(min(hi.x, min(hi.y, hi.z)), D);
    if (tn >= tf) { continue; }
    let o1 = o0 + vec3f(0.0, 0.0, 0.045);                                    // body: just below the car's centre
    let o2 = o1 + vec3f(hl * 0.12, 0.0, -0.445);                             // cabin: further back, on top
    let e = o1 + d * D;
    if (u2fx_sh_box(o1, body, 0.12) < 0.12 || u2fx_sh_box(o2, cabin, 0.18) < 0.12) { continue; }
    if (u2fx_sh_box(e, body, 0.12) < 0.35) { continue; }
    let h1 = u2fx_sh_line(o1, d, tn, tf, body, 0.12);
    let h2 = u2fx_sh_line(o2, d, tn, tf, cabin, 0.18);
    let p1 = clamp(size * h1.y / max(D - h1.y, 0.3), 0.025, 0.35);
    let p2 = clamp(size * h2.y / max(D - h2.y, 0.3), 0.025, 0.35);
    clear *= min(smoothstep(-p1, p1, h1.x), smoothstep(-p2, p2, h2.x));
    // Tyres matter for low lights that shine under the body: how far the line passes beside each one, seen from above
    let flat_l = length(d.xy);
    if (abs(d.z) < 0.35 && flat_l > 0.1) {
      let dir = d.xy / flat_l;
      let half_w = abs(dir.y) * 0.29 + abs(dir.x) * 0.11;
      for (var k = 0u; k < 4u; k++) {
        let wheel = vec2f(select(-0.60, 0.62, k < 2u) * hl, select(-0.74, 0.74, (k & 1u) == 1u)) - o0.xy;
        let along = dot(wheel, dir) / flat_l;
        if (along <= 0.05 || along >= D) { continue; }
        let side = abs(wheel.x * dir.y - wheel.y * dir.x) - half_w;
        let top = o0.z + d.z * along - 0.06;                                  // height above the tyre's top
        let ps = clamp(size * along / max(D - along, 0.3), 0.025, 0.35);
        clear *= max(smoothstep(-ps, ps, side), smoothstep(-0.04, 0.04, top));
      }
    }
    if (clear < 0.01) { return 1.0; }
  }
  return 1.0 - clear;
}
`;
  // Shadow maps: up to 8 (car, light) pairs a frame, each a 512 px depth picture of that car seen from that light, drawn
  // from the car's own mesh (see "car shadow maps" below). The final picture shader has no texture slot left, so it
  // reads the depth from a storage buffer.
  const SM_LAMPS = 24;    // lamps remembered
  const SM_OTHERS = '0.4';
  const SM_BEAMS = 3;     // of the pictures, how many headlights may take
  const VOL_AT = 64;             // words before the picture of the 3D smoke
  const SM_N = 8, SM_PX = 512, SM_COLS = 4, SM_ROWS = 2;
  const SM_STRUCTS = /* wgsl */ `
struct U2fxTile {
  o: vec4f,    // light, camera-relative; w = its radius (m)
  r: vec4f,    // right; w = 1 / tan(half angle)
  u: vec4f,    // up; w = near
  f: vec4f,    // toward the car; w = far
  c: vec4f,    // car centre, camera-relative; w = radius of the picture there
  m: vec4f,    // strength, light (0.. = remembered lamp, SM_LAMPS.. = headlights, + 1), how far it has faded in, -
}
struct U2fxMem {      // a streetlamp, kept for a while after the game drops it (it does so when the lamp leaves the view)
  pr: vec4f,          // world position, radius
  cd: vec4f,          // colour, how present it is: 1 = there, falling to 0 when it's gone
  m: vec4f,           // seconds since the game last listed it, -, -, -
}
struct U2fxTiles {
  h: vec4f,                         // frame, number of tiles, lampReach (setting)
  v0: vec4f, v1: vec4f, v2: vec4f,  // view -> camera-relative world; w's = camera position
  p: vec4f,                         // 1 / proj xx, 1 / proj yy, proj zx, proj zy
  k: vec4f,                         // settings: lampShadows, headShadows, selfShade, shadowFill
  g: vec4f,                         // glowWorld, lampHold, lampFade, debug view
  t: array<U2fxTile, ${SM_N}>,
  l: array<U2fxMem, ${SM_LAMPS}>,
}
`;
  // For the port's final picture: how much of the light already on this surface is left once the cars' shadows are taken out.
  // The road's lamp light is painted into the game, so the lamps' share of it is estimated from how bright and near each one is.
  const sceneShadowWgsl = () => SM_STRUCTS + /* wgsl */ `
@group(2) @binding(0) var<storage, read> U2S: U2fxTiles;
@group(2) @binding(1) var<storage, read> U2D: array<f32>;
struct U2fxSet { k: vec4f, g: vec4f, r: vec4f, e: vec4f }                                // same as k and g in U2fxTiles; r = lampReach, smokeHide, smokeLight, selfAway; e = edgeWidth (mm), edgeShine, edgeSoft, edgeFade
@group(2) @binding(2) var<uniform> U2K: U2fxSet;
@group(2) @binding(3) var<storage, read> U2F: array<u32>;                       // smoke at half size: 0-3 = width, height, row length (0 = no smoke) and that of the light on it, then from 64 brightness and cover, then the light
@group(2) @binding(4) var<storage, read> U2W: array<u32>;                       // 3D smoke at quarter size: 0-2 = width, height, 1 if there is any, then from ${VOL_AT} colour + cover and the depth it was made for
// 3D smoke in front of this pixel: its light, and how much it covers. Only taken from spots with the same thing behind them
fn u2fx_cloud(uv: vec2f, z: f32) -> vec4f {
  if (U2W[2] == 0u) { return vec4f(0.0); }
  let top = vec2f(f32(U2W[0]), f32(U2W[1])) - 1.0;
  let q = clamp(uv * (top + 1.0) - 0.5, vec2f(0.0), top);
  let a = vec2i(floor(q));
  let t = q - floor(q);
  var sum = vec4f(0.0);
  var wsum = 0.0;
  // 4 x 4 smooth filter (cubic B-spline), so the small picture's pixels never show
  let wx = u2fx_spline(t.x);
  let wy = u2fx_spline(t.y);
  for (var y = 0; y < 4; y++) {
    for (var x = 0; x < 4; x++) {
      let c = vec2u(clamp(a + vec2i(x - 1, y - 1), vec2i(0), vec2i(top)));
      let i = ${VOL_AT}u + (c.y * U2W[0] + c.x) * 3u;
      let zd = abs(bitcast<f32>(U2W[i + 2u]) - z) / max(z, 0.1);
      let w = wx[x] * wy[y] / (0.03 + zd * zd * 40.0 + zd);
      sum += vec4f(unpack2x16float(U2W[i]), unpack2x16float(U2W[i + 1u])) * w;
      wsum += w;
    }
  }
  return sum / max(wsum, 1e-6);
}
fn u2fx_spline(t: f32) -> vec4f {
  let s = 1.0 - t;
  return vec4f(s * s * s, 3.0 * t * t * t - 6.0 * t * t + 4.0, 3.0 * s * s * s - 6.0 * s * s + 4.0, t * t * t) / 6.0;
}
// How much of the colour here is smoke or another see-through thing well in front of the surface
fn u2fx_smoke(uv: vec2f, col: vec3f) -> f32 {
  if (U2F[2] == 0u || U2K.r.y <= 0.0) { return 0.0; }
  let top = vec2f(f32(U2F[0]), f32(U2F[1])) - 1.0;
  let q = clamp(uv * (top + 1.0) - 0.5, vec2f(0.0), top);
  let a = vec2u(q);
  let b = min(a + 1u, vec2u(top));
  let t = fract(q);
  let row = vec2u(64u) + vec2u(a.y, b.y) * U2F[2];
  let s = mix(mix(unpack2x16float(U2F[row.x + a.x]), unpack2x16float(U2F[row.x + b.x]), t.x),
    mix(unpack2x16float(U2F[row.y + a.x]), unpack2x16float(U2F[row.y + b.x]), t.x), t.y);
  return max(saturate(s.x / max(dot(col, vec3f(0.299, 0.587, 0.114)), 0.004)), s.y * s.y) * step(0.004, s.y) * U2K.r.y;
}
// Light the smoke here catches, already weighed by how thick it is
fn u2fx_smoke_glow(uv: vec2f) -> vec3f {
  if (U2F[2] == 0u || U2K.r.z <= 0.0) { return vec3f(0.0); }
  let top = vec2f(f32(U2F[0]), f32(U2F[1])) - 1.0;
  let q = clamp(uv * (top + 1.0) - 0.5, vec2f(0.0), top);
  let a = vec2u(q);
  let t = fract(q);
  var sum = vec3f(0.0);
  for (var k = 0u; k < 4u; k++) {
    let o = vec2u(k & 1u, k >> 1u);
    let c = min(a + o, vec2u(top));
    let i = 64u + U2F[2] * U2F[1] + c.y * U2F[3] + c.x * 2u;
    let w = mix(1.0 - t, t, vec2f(o));
    sum += vec3f(unpack2x16float(U2F[i]), unpack2x16float(U2F[i + 1u]).x) * (w.x * w.y);
  }
  return sum * U2K.r.z;
}
var<private> U2FX_TURN: f32;   // per-pixel turn of the sample pattern
fn u2fx_depth(k: u32, q: vec2i) -> f32 {
  let c = vec2u(clamp(q, vec2i(0), vec2i(${SM_PX - 1})));
  return U2D[((k / ${SM_COLS}u) * ${SM_PX}u + c.y) * ${SM_COLS * SM_PX}u + (k % ${SM_COLS}u) * ${SM_PX}u + c.x];
}
fn u2fx_lit(k: u32, at: vec2f, d: f32, tilt: vec2f) -> f32 {                   // 2 x 2 comparison, blended; each pixel against the surface at its own centre
  let b = at - 0.5;
  let i = vec2i(floor(b));
  let w = b - floor(b);
  let d0 = d - dot(tilt, w);
  let s = step(min(vec4f(d0, d0 + tilt.x, d0 + tilt.y, d0 + tilt.x + tilt.y), vec4f(1.0)), vec4f(u2fx_depth(k, i), u2fx_depth(k, i + vec2i(1, 0)), u2fx_depth(k, i + vec2i(0, 1)), u2fx_depth(k, i + vec2i(1, 1))));
  return mix(mix(s.x, s.y, w.x), mix(s.z, s.w, w.x), w.y);
}
// How much of tile k's light reaches p (camera-relative): sharp where the part casting the shadow is close, softer further away
fn u2fx_map(k: u32, p: vec3f, n: vec3f) -> f32 {
  let T = U2S.t[k];
  let q0 = p - T.o.xyz;
  let l0 = length(q0);
  let slope = 1.0 - saturate(-dot(n, q0) / max(l0, 0.01));
  let q = q0 + n * (0.012 + 0.03 * slope);
  let z = dot(q, T.f.xyz);
  if (z <= T.u.w + 0.05) { return 1.0; }
  let ndc = vec2f(dot(q, T.r.xyz), dot(q, T.u.xyz)) * T.r.w / z;
  if (any(abs(ndc) > vec2f(0.99))) { return 1.0; }
  let at = vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5) * ${f(SM_PX)};
  let zf = T.f.w;
  let zn = T.u.w;
  let A = zf / (zf - zn);
  let B = zn * A;
  let zr = z - 0.015 - 0.02 * slope;
  let d = min(A - B / zr, 1.0);                                                // past the far end nothing is drawn (1), which must count as lit
  // A tilted surface is nearer or further from the light at each sample, so compare with its own plane, not one depth
  let nf = dot(n, q) / z;
  var tilt = vec2f(0.0);
  if (nf < -0.02) { tilt = clamp(vec2f(-dot(n, T.r.xyz), dot(n, T.u.xyz)) / nf, vec2f(-8.0), vec2f(8.0)) * (B / (z * T.r.w * ${f(SM_PX / 2)})) * select(0.0, 1.0, d < 1.0); }
  let px = T.o.w * T.r.w * ${f(SM_PX / 2)};                                          // light radius -> pixels, times (1/blocker - 1/here)
  let reach = clamp(px * (1.0 / zn - 1.0 / zr), 2.0, 30.0);
  var sum = 0.0;
  var hits = 0.0;
  for (var i = 0; i < 10; i++) {
    let a = f32(i) * 2.3999632 + U2FX_TURN;
    let e = vec2f(cos(a), sin(a)) * (sqrt((f32(i) + 0.3) / 10.0) * reach);
    let c = floor(at + e);
    let x = u2fx_depth(k, vec2i(c));
    if (x < min(d + dot(tilt, c + 0.5 - at), 1.0)) { sum += x; hits += 1.0; }
  }
  if (hits < 0.5) { return 1.0; }
  let zb = B / (A - sum / hits);
  let soft = clamp(px * (1.0 / zb - 1.0 / zr), 1.0, 30.0);
  var lit = 0.0;
  for (var i = 0; i < 16; i++) {
    let a = f32(i) * 2.3999632 + U2FX_TURN;
    let e = vec2f(cos(a), sin(a)) * (sqrt((f32(i) + 0.5) / 16.0) * soft);
    lit += u2fx_lit(k, at + e, d + dot(tilt, e), tilt);
  }
  return 1.0 - (1.0 - lit / 16.0) * T.m.x;
}
fn u2fx_tiles() -> u32 {                                                      // a few frames old is fine (the maps stay put in the world), older ones don't count
  return select(0u, min(u32(U2S.h.y), ${SM_N}u), U2S.h.x >= 0.0 && (U.misc.x - U2S.h.x + 65536.0) % 65536.0 < 6.0);
}
// Light at 'to' (world) that reaches p (camera-relative). Every light is asked about twice per pixel, once for the light
// painted into the game and once for the light the port adds, so each map's answer is kept
var<private> U2FX_SEEN: array<f32, ${SM_N}>;     // 1 + share of the light that arrives, 0 = not looked up yet
fn u2fx_light_left(p: vec3f, n: vec3f, to: vec3f) -> f32 {
  var left = 1.0;
  let nt = u2fx_tiles();
  let cam = vec3f(U2S.v0.w, U2S.v1.w, U2S.v2.w);                                // the camera when the maps were drawn
  let q = p + (U.cam.xyz - cam);
  for (var k = 0u; k < nt; k++) {
    let e = U2S.t[k].o.xyz + cam - to;
    if (dot(e, e) < 0.25 && U2S.t[k].m.x > 0.0) {
      if (U2FX_SEEN[k] < 0.5) { U2FX_SEEN[k] = 1.0 + u2fx_map(k, q, n); }
      left *= U2FX_SEEN[k] - 1.0;
    }
  }
  return left;
}
// Which way the surface faces. With the game's antialiasing on, a pixel has four depths; the port's own function compares their average with
// one single sample next door, which turned tilted panels by 10-40 degrees. Here it's the nearest of the four everywhere
fn u2fx_facing(px: vec2i, zlim: vec2i, uv: vec2f) -> vec3f {
  let c = load_full_z_near(px, zlim);
  let l = load_full_z_near(px - vec2i(1, 0), zlim);
  let r = load_full_z_near(px + vec2i(1, 0), zlim);
  let u = load_full_z_near(px - vec2i(0, 1), zlim);
  let d = load_full_z_near(px + vec2i(0, 1), zlim);
  let dx = vec2f(U.res.z, 0.0);
  let dy = vec2f(0.0, U.res.w);
  let pr = select(abs(r - c) < abs(l - c), px.x == 0, px.x == 0 || px.x == zlim.x);
  let pd = select(abs(d - c) < abs(u - c), px.y == 0, px.y == 0 || px.y == zlim.y);
  let at = vis_rel_from_linz(uv, c);
  let x = vis_rel_from_linz(select(uv - dx, uv + dx, pr), select(l, r, pr));
  let y = vis_rel_from_linz(select(uv - dy, uv + dy, pd), select(u, d, pd));
  let raw = cross(select(at - y, y - at, pd), select(at - x, x - at, pr));
  let l2 = dot(raw, raw);
  if (l2 < VIS_NO_SURFACE) { return vec3f(0.0, 0.0, 1.0); }
  let n = raw * inverseSqrt(l2);
  return select(n, -n, dot(n, -at) < 0.0);
}
// The smooth direction the car's own shader noted for this pixel (w = 1), if it is about the surface seen here
@group(2) @binding(5) var<storage, read> U2N: array<u32>;
fn u2fx_smooth(px: vec2i, zlim: vec2i, dist: f32) -> vec4f {
  if (U2N[0] != u32(zlim.x + 1) || U2N[1] != u32(zlim.y + 1)) { return vec4f(0.0); }
  let v = U2N[4u + u32(px.y) * U2N[0] + u32(px.x)];
  if (v == 0u || abs(u2fx_noted_far(v) - dist) > 0.04 + dist * 0.012) { return vec4f(0.0); }
  return vec4f(u2fx_noted(v), 1.0);
}
// ---- Rounded edges. A real panel never ends in a perfectly sharp line: its edge is a few millimetres round and shows as a thin highlight that
// comes and goes with the angle you see it from. Looks around each car pixel for a crease or the end of a part
@group(2) @binding(6) var<uniform> U2L: array<vec4f, 46>;                      // the car shader's settings: 33-38 light from six sides of the car
struct U2fxEdge { n: vec3f, on: f32, mid: vec3f, shine: f32, soft: vec3f, lit: vec3f }       // rounded direction here and how close the crease is; direction half way round, how close a shining edge is; colour from across
fn u2fx_noted_far(v: u32) -> f32 { return exp2((f32(65536u - (v >> 16u)) - 0.5) / 7870.0) * 0.25; }
fn u2fx_noted(v: u32) -> vec3f {
  let o = (vec2f(f32((v >> 8u) & 255u), f32(v & 255u)) - 127.5) / 127.5;
  let n = vec3f(o, 1.0 - abs(o.x) - abs(o.y));
  return normalize(select(n, vec3f((vec2f(1.0) - abs(o.yx)) * select(vec2f(-1.0), vec2f(1.0), o >= vec2f(0.0)), n.z), n.z < 0.0));
}
// How much of an antialiased pixel its nearest surface covers. Without antialiasing always all of it (there the last number would be a mip level)
fn u2fx_covered(q: vec2i) -> f32 {
  if (!HAS_MSAA_EDGE) { return 1.0; }
  let z = vec4f(vis_lin_depth(textureLoad(zTex, q, 0)), vis_lin_depth(textureLoad(zTex, q, 1)), vis_lin_depth(textureLoad(zTex, q, 2)), vis_lin_depth(textureLoad(zTex, q, 3)));
  let first = min(min(z.x, z.y), min(z.z, z.w));
  // step, not a vector select: with that, Firefox on Windows can't make the 4x antialiasing pipeline and the whole final picture is lost (hamilton-junior)
  return dot(vec4f(1.0) - step(vec4f(first + max(0.1, first * 0.03)), z), vec4f(0.25));
}
// The smooth direction for a partly covered pixel: from the wholly covered one next to it on the same part. What is noted in the pixel itself can
// be the hidden panel just behind the edge, which gave dashes
fn u2fx_inner(px: vec2i, zlim: vec2i, uv: vec2f, z: f32, own: vec3f) -> vec3f {
  var best = own;
  var fit = max(0.15, z * 0.04);
  for (var k = 0; k < 4; k++) {
    let q = px + select(vec2i(0, 1), vec2i(1, 0), k < 2) * select(-1, 1, (k & 1) == 1);
    if (any(q < vec2i(0)) || any(q > zlim)) { continue; }
    let zq = load_full_z_near(q, zlim);
    if (abs(zq - z) >= fit || u2fx_covered(q) < 0.9) { continue; }
    let s = u2fx_smooth(q, zlim, length(vis_rel_from_linz(uv + vec2f(q - px) * U.res.zw, zq)));
    if (s.w > 0.5) { fit = abs(zq - z); best = s.xyz; }
  }
  return best;
}
// The nearest point seen in a pixel. With antialiasing its depth belongs to one of four fixed spots (the WebGPU standard's), not to the middle:
// taken for the middle, a crease seemed a third of a pixel closer from both sides. r = ray through the middle, rx and ry = one pixel further
fn u2fx_spot(q: vec2i, zlim: vec2i, r: vec3f, rx: vec3f, ry: vec3f) -> vec3f {
  if (!HAS_MSAA_EDGE) { return r * load_full_z_near(q, zlim); }
  var at = vec2f(-0.125, -0.375);
  var z = textureLoad(zTex, q, 0);
  let z1 = textureLoad(zTex, q, 1);
  let z2 = textureLoad(zTex, q, 2);
  let z3 = textureLoad(zTex, q, 3);
  if (z1 < z) { z = z1; at = vec2f(0.375, -0.125); }
  if (z2 < z) { z = z2; at = vec2f(-0.375, 0.125); }
  if (z3 < z) { z = z3; at = vec2f(0.125, 0.375); }
  return (r + rx * at.x + ry * at.y) * vis_lin_depth(z);
}
fn u2fx_edge(px: vec2i, zlim: vec2i, uv: vec2f, rel: vec3f, n: vec3f, ng: vec3f, here: vec3f) -> U2fxEdge {
  var E = U2fxEdge(n, 0.0, n, 0.0, vec3f(0.0), vec3f(0.0));
  let dist = length(rel);
  let v = -rel / dist;
  let ray = vis_rel_from_linz(uv, 1.0);
  let rx = vis_rel_from_linz(uv + vec2f(U.res.z, 0.0), 1.0) - ray;              // one pixel further
  let ry = vis_rel_from_linz(uv + vec2f(0.0, U.res.w), 1.0) - ray;
  let size = length(ry) * dist / length(ray);                                  // metres per pixel
  let want = U2K.e.x * 0.001 / size;                                           // width in pixels
  if (want < 0.3) { return E; }
  let R = clamp(want, 1.0, 6.0);
  let steps = i32(clamp(ceil(R), 1.0, 4.0));
  let flat_v = max(dot(ng, v), 0.05);

  let open = smoothstep(0.08, 0.4, dot(n, v));                                 // a round body's own outline is no edge
  var nsum = vec3f(0.0);                                                       // creases
  var msum = vec3f(0.0);                                                       // everything that shines
  var csum = vec3f(0.0);
  var cw = 0.0;
  var nw = 0.0;
  var mw = 0.0;
  var found = 0;
  for (var k = 0; k < 8; k++) {
    let a = f32(k) * 0.7853982;
    let e = vec2f(cos(a), sin(a));
    var last = vec2i(0);
    for (var j = 1; j <= steps; j++) {
      let o = vec2i(round(e * (R * f32(j) / f32(steps))));
      if (all(o == last)) { continue; }
      let before = px + last;                                                  // the last pixel still on this part
      last = o;
      let q = px + o;
      let q2 = q + vec2i(round(e * 2.0));                                      // two pixels past it: a single odd pixel isn't an edge
      if (any(min(q, q2) < vec2i(0)) || any(max(q, q2) > zlim)) { break; }
      let far = length(vec2f(o));
      let way = rx * f32(o.x) + ry * f32(o.y);
      let o2 = vec2f(q2 - px);
      let at = (ray + way) * load_full_z_near(q, zlim);                         // the real shape, from depth
      let at2 = (ray + rx * o2.x + ry * o2.y) * load_full_z_near(q2, zlim);
      let g1 = at - rel;
      let g2 = at2 - rel;
      let gap = length(g1) > 0.03 + 5.0 * size * far / flat_v;
      if (gap) {
        if (length(g2) > 0.03 + 5.0 * size * length(o2) / flat_v && length(at) > dist && length(at2) > dist) {
          let side = way - n * dot(way, n);
          // The part ends somewhere inside that last pixel: counting whole pixels only made the line jump in brightness along a slant
          let has = u2fx_covered(before);
          let own = all(before == px);                                         // this very pixel: only its covered part counts
          let half_px = select(0.5, 0.5 * has, own);
          let s = saturate(1.0 - select(max(far - 1.5 + has, 0.0), half_px, own) / R);
          let w = s * open;
          msum += normalize(n + side / max(length(side), 1e-7)) * w; mw += w;
          if (w > E.shine) { E.shine = w; E.lit = vec3f(s, open, half_px / R); }
          found++;
        }
        break;
      }
      let b = U2N[4u + u32(q.y) * U2N[0] + u32(q.x)];
      let b2 = U2N[4u + u32(q2.y) * U2N[0] + u32(q2.x)];
      if (b == 0u || b2 == 0u) { continue; }                                   // a sticker or plate lying on the panel
      let n2 = u2fx_noted(b);
      let sharp = 1.0 - smoothstep(0.72, 0.93, dot(n, n2));                     // from about 22 degrees, fully from 44
      if (sharp <= 0.0) { continue; }
      // Must hold two pixels on, and the surface itself must bend there: some flat panels have smooth directions that jump
      let bend = dot(ng, g2) / max(length(g2), 1e-5);                          // < 0: falls away (an outer edge), > 0: rises (an inner corner)
      let real = smoothstep(0.06, 0.16, abs(bend)) * smoothstep(0.96, 0.85, dot(n, u2fx_noted(b2))) * step(length(g2), 0.03 + 5.0 * size * length(o2) / flat_v);
      if (real <= 0.0) { continue; }
      // Where between the two pixels the panels really meet: there both planes are equally far away along the ray. Counting whole pixels
      // made a nearly level line thicker and thinner in waves, once for every pixel row it crosses
      let da = dot(ng, u2fx_spot(px, zlim, ray, rx, ry));
      let db = dot(n2, u2fx_spot(q, zlim, ray + way, rx, ry));
      let under = da * dot(n2, way) - db * dot(ng, way);
      let near_by = length(vec2f(before - px));
      var meet = far - 0.5;
      if (abs(under) > 1e-7) { meet = clamp((db * dot(ng, ray) - da * dot(n2, ray)) / under, 0.0, 1.0) * far; }
      let near = saturate(1.0 - clamp(meet, near_by, far) / R);
      let w = near * sharp * real;
      nsum += n2 * w; nw += w; found++;
      E.on = max(E.on, w);
      if (bend < 0.0) { msum += normalize(n + n2) * w; mw += w; if (w > E.shine) { E.shine = w; E.lit = vec3f(near, sharp * real, 0.5 / R); } }
      let c = textureLoad(sceneTex, q, 0);
      if (load_tag(q, c.a) < -0.4) { csum += min(max(c.rgb, vec3f(0.0)), vec3f(8.0)) * w; cw += w; }
      break;
    }
  }
  if (found == 0 || found > 6) { return U2fxEdge(n, 0.0, n, 0.0, vec3f(0.0), vec3f(0.0)); }   // all around: a speck, not a line
  let thin = saturate((want - 0.3) / 0.7);                                     // thinner than a pixel: fainter, not wider, and gone before the cut-off above
  if (nw > 0.0) { E.n = normalize(mix(n, nsum / nw, 0.5 * E.on)); }             // half way round exactly on the crease
  if (mw > 0.0) { E.mid = normalize(msum / mw + n * 1e-4); }
  E.shine *= thin;
  E.lit.y *= thin;
  if (cw > 0.0) { E.soft = (csum / cw - here) * (0.5 * E.on * thin); }
  return E;
}
// The highlight on it. Not from the lamps: it only depends on how the edge is turned to the camera, as if a wide soft light hung over your
// shoulder, so it swells, thins out and fades along the car's lines. It lifts the paint's own colour, so dark paint in the dark stays dark
// Brightness of the line averaged over the pixel. lit = how near the middle of the line is (1 = on it), strength, half a pixel in line widths. The line
// falls off as near^k to both sides, so the average has a formula. One reading per pixel made nearly level lines pulse
fn u2fx_line(lit: vec3f, k: f32) -> f32 {
  let h = max(lit.z, 1e-3);
  let m = k + 1.0;
  let over = clamp(lit.x + h - 1.0, 0.0, 1.0);                                 // the part of the pixel on the other side of the line
  let sum = pow(min(lit.x + h, 1.0), m) - pow(max(lit.x - h, 0.0), m) + 1.0 - pow(1.0 - over, m);
  return pow(lit.y, k) * sum / (2.0 * h * m);
}
fn u2fx_edge_light(E: U2fxEdge, rel: vec3f, col: vec3f, shade: f32, gloss: f32) -> vec3f {
  let v = -normalize(rel);
  let h = normalize(v + vec3f(0.0, 0.0, 0.7));
  let turn = pow(saturate(dot(E.mid, h)), max(U2K.e.w, 1.0));
  if (turn < 0.004) { return vec3f(0.0); }
  let line = u2fx_line(E.lit, mix(5.0, 1.3, turn)) * turn;                         // strongest: as wide as the rounding; weaker: a hairline
  var sky = 0.1;
  if (U2L[33].w > 0.5) { sky = dot((U2L[33].rgb + U2L[34].rgb + U2L[36].rgb + U2L[37].rgb + U2L[38].rgb) * 0.2, vec3f(0.299, 0.587, 0.114)); }
  let paint = min(max(col, vec3f(0.0)), vec3f(1.5));
  return (paint * 1.1 + vec3f(0.25 * min(sky, 0.6) * shade) * gloss) * (line * U2K.e.y);
}
// Some parts have odd smooth directions (even facing inwards); where one is far off the real polygon, the polygon counts
fn u2fx_sane(smooth_n: vec3f, flat_n: vec3f) -> vec3f {
  return normalize(mix(flat_n, smooth_n, smoothstep(0.45, 0.75, dot(smooth_n, flat_n))));
}
// The polygon's own direction, worked out from depth. On a single pixel where two panels meet it can be nonsense, so if it disagrees
// with the smooth one the four pixels around get a say
fn u2fx_flat(px: vec2i, zlim: vec2i, uv: vec2f, smooth_n: vec3f, first: vec3f) -> vec3f {
  var best = first;
  var fit = dot(first, smooth_n);
  for (var k = 0; k < 4 && fit < 0.75; k++) {
    let o = select(vec2i(0, 1), vec2i(1, 0), k < 2) * select(-1, 1, (k & 1) == 1);
    let q = clamp(px + o, vec2i(0), zlim);
    let f = u2fx_facing(q, zlim, uv + vec2f(q - px) * U.res.zw);
    let d = dot(f, smooth_n);
    if (d > fit) { fit = d; best = f; }
  }
  return best;
}
fn u2fx_near_car(p: vec3f) -> bool {
  let nc = min(U.coverMeta.z, 12u);
  for (var i = 0u; i < nc; i++) {
    let d = p - U.cars[i].posW.xyz;
    if (U.cars[i].fwdL.w >= 0.5 && dot(d, d) < 144.0) { return true; }
  }
  return false;
}
// How far under a car this piece of road is. The port already darkens it there, so the lamps' shadow mustn't fully do it again
fn u2fx_under_car(p: vec3f) -> f32 {
  var under = 0.0;
  let nc = min(U.coverMeta.z, 12u);
  for (var i = 0u; i < nc; i++) {
    let C = U.cars[i];
    let d = p - C.posW.xyz;
    let fl = length(C.fwdL.xyz);
    if (C.fwdL.w < 0.5 || fl < 1e-4 || d.z > 0.2 || d.z < -1.2 || dot(d.xy, d.xy) > 16.0) { continue; }
    let f = C.fwdL.xyz / fl;
    let a = abs(dot(d, f)) / max(C.fwdL.w * 0.94, 1.75);
    let b = abs(dot(d, normalize(vec3f(f.y, -f.x, 0.0) + vec3f(1e-5, 0.0, 0.0)))) / 0.9;
    under = max(under, 1.0 - smoothstep(0.62, 1.08, sqrt(sqrt(a * a * a * a + b * b * b * b))));
  }
  return under;
}
fn u2fx_own_beam(p: vec3f) -> vec4f {                                          // your headlights' light at p: direction, strength
  if (U.counts.z == 0u) { return vec4f(0.0); }
  let B = U.beams[0];
  let q = B.m * vec4f(p, 1.0);
  if (q.w <= 0.75 || q.w >= 55.0) { return vec4f(0.0); }
  let cone = 1.0 - smoothstep(0.45, 1.0, length(q.xy / q.w));
  return vec4f(normalize(B.org.xyz - p), dot(B.col.rgb, vec3f(0.299, 0.587, 0.114)) * cone / (1.0 + q.w * q.w / 121.0) * (1.0 - smoothstep(32.0, 55.0, q.w)));
}
fn u2fx_beam_on(b: vec4f, n: vec3f) -> f32 { return b.w * max(saturate(dot(n, b.xyz)), 0.3 * saturate(n.z)); }
var<private> U2FX_SHADE: f32 = 1.0;   // for the shadow view: light left here
var<private> U2FX_EDGE: vec3f;        // for the edge view
var<private> U2FX_SSR: vec3f;         // for the reflection view: what the road's screen-space reflections add
var<private> U2FX_LIFT: f32;   // share of the light here that is your headlights shining under a car: undoes the port's darkening there
// What lamp i gives here: x = on a car without asking which way the panel faces, y = how far it faces the lamp, z = both
fn u2fx_lamp_at(i: u32, pw: vec3f, n: vec3f, on_car: bool, reach: f32) -> vec3f {
  let L = U2S.l[i];
  let v = L.pr.xyz - pw;
  let d2 = dot(v, v);
  let r = min(clamp(L.pr.w * 0.72, 10.0, 32.0) * reach, 60.0);
  if (L.cd.w <= 0.0 || d2 >= r * r || v.z <= 0.0) { return vec3f(0.0); }
  let d = sqrt(d2);
  let c = dot(n, v) / d;
  let g = L.cd.w * dot(L.cd.rgb, vec3f(0.299, 0.587, 0.114)) * (1.0 - smoothstep(r * 0.35, r, d)) / (1.0 + d2 * 0.015 / (reach * reach)) * smoothstep(0.0, 0.35, v.z * reach / d);
  let t = select(saturate(c), smoothstep(0.0, 0.45, c), on_car);
  return vec3f(select(g * t, g, on_car), t, g * t);
}
fn u2fx_scene_shadow(p: vec3f, n: vec3f, ns: vec3f, on_car: bool, near: bool, beam: f32) -> f32 {
  let nt = u2fx_tiles();
  var hid = 0.0;                                                               // share of your headlights hidden here
  if (beam > 0.01 && U2K.k.y > 0.0) { hid = (1.0 - u2fx_light_left(p, n, U.beams[0].org.xyz)) * U2K.k.y; }
  if (!near && hid <= 0.0) { return 1.0; }
  let pw = p + U.cam.xyz;
  var all = beam;
  let nl = select(0u, ${SM_LAMPS}u, nt > 0u);
  let reach = max(U2K.r.x, 0.5);
  let face = select(n, ns, on_car);
  for (var i = 0u; i < nl; i++) {
    all += u2fx_lamp_at(i, pw, face, on_car, reach).z;
  }
  var under = 0.0;
  if (!on_car) { under = u2fx_under_car(pw); }
  let k = select(U2K.k.x * (1.0 - 0.6 * under), U2K.k.z, on_car);
  // Each light's shadow is as dark as that light is bright compared with the fill light and ${SM_OTHERS} x the other lights. Counting the
  // others in full would be right for one spot, but then every shadow vanishes the moment the next lamp comes near
  let fill = U2K.k.w;
  var left = 1.0 - hid * beam / max(beam + fill + ${SM_OTHERS} * (all - beam), 1e-3);
  if (k > 0.0) {
    for (var i = 0u; i < nl; i++) {
      let g = u2fx_lamp_at(i, pw, face, on_car, reach);
      let part = g.x / max(g.x + fill + ${SM_OTHERS} * (all - g.z), 1e-3);
      if (part < 0.02) { continue; }
      // A panel turned away from the lamp shades itself. Its smooth direction decides that: the shadow map would show the flat polygons
      var dark = 0.0;
      if (!on_car || g.y > 0.002) { dark = 1.0 - u2fx_light_left(p, n, U2S.l[i].pr.xyz); }
      if (on_car) { dark = mix(U2K.r.w, dark, g.y); }
      left *= 1.0 - part * smoothstep(0.02, 0.08, part) * dark * k;
    }
  }
  U2FX_LIFT = under * beam * (1.0 - hid) / max((all + fill) * left, 1e-3);
  return left;
}
`;
  /*PATCHES_BEGIN*/
  const LOD = { expr: null };          // handed from one edit of car-ssr to the next
  const PATCHES = [
    {
      id: 'car-shadows',
      label: 'vis composite',
      desc: 'Cars cast shadows on the road and on themselves, drawn from their own shape',
      unless: /@group\(2\)/,
      edits: [
        [
          'struct CompVsOut {',
          (m) => sceneShadowWgsl() + '\n' + m,
        ],
        [ // light already in the picture: painted lamp light and your own headlights
          '  if (HAS_AO && (fl & VIS_F_AO) != 0u && !is_sky) {',
          (m) => `  var u2fx_col = vec3f(col);                                                 // hf3 is the game's type for colours, 16 bits on some set-ups
  let u2fx_fog = select(0.0, u2fx_smoke(uv, u2fx_col), in_world && !is_sky);
  var u2fx_e = U2fxEdge(vec3f(0.0, 0.0, 1.0), 0.0, vec3f(0.0, 0.0, 1.0), 0.0, vec3f(0.0), vec3f(0.0));
  // Antialiased outline: the car covers a quarter to three quarters of the pixel. The highlight counts by that share, at the car's own distance
  // and in its own colour. Asking for half a car or more, at full strength, made a slanted outline dotted
  let u2fx_part = is_msaa_edge && edge_has_car;
  let u2fx_cov = select(1.0, msaa_near_cov, u2fx_part);
  var u2fx_erel = rel_p;
  if (U2K.e.x > 0.0 && in_world && has_native_z && is_hdr && !in_garage && !in_studio && (u2fx_part || (need_pos && !is_sky && is_car > 0.5))) {
    let ez = load_full_z_near(px, zlim);
    u2fx_erel = vis_rel_from_linz(uv, ez);
    let s = u2fx_smooth(px, zlim, length(u2fx_erel));
    if (ez < 40.0 && s.w > 0.5) {
      // Depth mixes car and background in a partly covered pixel: the direction worked out from it is nonsense there and gave stray dots
      var smooth_n = s.xyz;
      var flat_n = s.xyz;
      if (u2fx_part) { smooth_n = u2fx_inner(px, zlim, uv, ez, s.xyz); flat_n = smooth_n; }
      else { flat_n = u2fx_flat(px, zlim, uv, s.xyz, u2fx_facing(px, zlim, uv)); }
      u2fx_e = u2fx_edge(px, zlim, uv, u2fx_erel, u2fx_sane(smooth_n, flat_n), flat_n, select(src.rgb, vec3f(msaa_near_rgb), u2fx_part && msaa_has_near_rgb));
      u2fx_col = max(u2fx_col + u2fx_e.soft * (U2K.e.z * u2fx_cov), vec3f(0.0));
    }
  }
  if (U2K.k.x + U2K.k.y + U2K.k.z > 0.0 && in_world && need_pos && !is_sky && !in_garage && !in_studio && day < 0.5 && zc < 70.0) {
    let sp = rel_p + U.cam.xyz;
    let on_car = is_car > 0.5 || (edge_has_car && msaa_near_cov >= 0.5);        // antialiased outline, at least half car
    let near = on_car || u2fx_near_car(sp);
    var sn = vec3f(0.0, 0.0, 1.0);
    var beam = 0.0;
    var own = vec4f(0.0);
    if (!on_car) { own = u2fx_own_beam(sp); beam = u2fx_beam_on(own, sn); }
    if (near || beam > 0.01) {
      if (is_road < 0.5) {
        // Which way the surface faces, from the sharp depth: the small one gave whole blocks around spokes and panel gaps
        // the direction of whatever is next to them
        if (has_native_z) { sn = u2fx_facing(px, zlim, uv); } else { sn = reconstruct_normal(hpx, hlim, huv, z_hpx, rel_p); }
        if (!on_car) { beam = u2fx_beam_on(own, sn); }
      }
      let smx = max(u2fx_col.r, max(u2fx_col.g, u2fx_col.b));
      let ssat = (smx - min(u2fx_col.r, min(u2fx_col.g, u2fx_col.b))) / max(smx, 0.05);
      let neon = max(smoothstep(1.3, 2.4, smx), smoothstep(0.72, 0.95, ssat) * smoothstep(0.2, 0.5, smx));   // neon and lamps shine by themselves
      let tag = select(smoothstep(-1.8, -1.2, src_tag), 0.0, is_msaa_edge);         // on an outline the tag is a mix of car and background, not a lamp
      let glow = select(neon, max(tag, smoothstep(1.2, 2.4, smx)), on_car && is_hdr);
      let sk = (1.0 - glow) * (1.0 - u2fx_fog) * (1.0 - smoothstep(0.25, 0.5, day)) * (1.0 - smoothstep(50.0, 70.0, zc));
      U2FX_TURN = vis_ign(vec2f(px)) * 6.2831853;
      if (sk > 0.01) { 
        var ns = sn;
        if (on_car) { let s = u2fx_smooth(px, zlim, length(rel_p)); if (s.w > 0.5) { ns = u2fx_sane(s.xyz, u2fx_flat(px, zlim, uv, s.xyz, sn)); } if (u2fx_e.on > 0.0) { ns = normalize(mix(ns, u2fx_e.n, U2K.e.z)); } }
        U2FX_SHADE = mix(1.0, u2fx_scene_shadow(rel_p, sn, ns, on_car, near, beam), sk); u2fx_col *= U2FX_SHADE; }
    }
  }
  if (u2fx_e.shine > 0.0 && U2K.e.y > 0.0) {
    let paint = select(u2fx_col, vec3f(msaa_near_rgb) * U2FX_SHADE, u2fx_part && msaa_has_near_rgb);
    U2FX_EDGE = u2fx_edge_light(u2fx_e, u2fx_erel, paint, U2FX_SHADE, mix(0.2, 1.0, car_gloss)) * ((1.0 - u2fx_fog) * u2fx_cov);
    u2fx_col += U2FX_EDGE;
  }
  if (in_world) { u2fx_col += u2fx_smoke_glow(uv); }
  col = hf3(u2fx_col);
${m}`,
        ],
        [ // 3D smoke lies in front of all of it: after the lights, tire tracks and puddles, before the game's own fog and bloom
          '  // 4. Deterministic Volumetrics',
          (m) => `  let u2fx_vol = u2fx_cloud(uv, zc);
  col = hf3(vec3f(col) * (1.0 - u2fx_vol.a) + u2fx_vol.rgb);
${m}`,
        ],
        [ // the port leaves strongly coloured pixels alone (neon), but on a car only its lamps glow (tag -1), not red or teal paint
          'let ao_use = mix(aogi.a,',
          (m) => `let u2fx_em = select(f32(em_keep), max(select(smoothstep(-1.8, -1.2, src_tag), 0.0, is_msaa_edge), smoothstep(1.2, 2.4, f32(mx_c))), is_hdr && is_car > 0.5);
    ${m}`,
        ],
        [
          'col += gi_col * albedo_est * ((hf1(1.0) - em_keep) * gi_str);',
          () => `col += gi_col * albedo_est * hf1((1.0 - u2fx_em) * f32(gi_str) * U2K.g.x * (1.0 - u2fx_fog));`,
        ],
        [
          'let ao_vis = mix(hf1(1.0), ao_use, hf1(1.0) - em_keep);',
          'let ao_vis = hf1(mix(mix(1.0, f32(ao_use), 1.0 - u2fx_em), 1.0, max(0.8 * U2FX_LIFT, u2fx_fog)));',
        ],
        [ // light the port adds itself: streetlamps...
          'let lc_f32 = L.ck.rgb * (att * dir_w);',
          () => `var lc_f32 = L.ck.rgb * (att * dir_w);
      if (kind < 3.5) { lc_f32 *= 1.0 - u2fx_fog; }     // light on what's behind the smoke
      if (kind > 3.5 && kind < 4.5 && U2K.k.x > 0.0) { lc_f32 *= 1.0 - (1.0 - u2fx_light_left(wpos - U.cam.xyz, vec3f(0.0), L.pr.xyz)) * U2K.k.x; }`,
        ],
        [ // ...and every car's headlights
          'let bc_base = B.col.rgb * (beam_p * att_b * night_hl);',
          () => `var bc_base = B.col.rgb * (beam_p * att_b * night_hl);
        if (U2K.k.y > 0.0) { bc_base *= 1.0 - (1.0 - u2fx_light_left(wpos - U.cam.xyz, vec3f(0.0), B.org.xyz)) * U2K.k.y; }`,
        ],
      ],
    },
    {
      id: 'car-smooth',
      requires: 'car-shadows',
      label: 'vis composite',
      desc: "The port's own lamp light on cars follows the smooth surface too, not the flat polygons",
      edits: [[
        'n = reconstruct_native_car_normal(px, zlim, uv, z_car_c, rel_car_c, is_msaa_edge || half_edge);',
        (m) => `${m}
          let u2fx_sn = u2fx_smooth(px, zlim, length(rel_car_c));
          if (u2fx_sn.w > 0.5) { n = u2fx_sane(u2fx_sn.xyz, u2fx_flat(px, zlim, uv, u2fx_sn.xyz, n)); }`,
      ]],
    },
    {
      id: 'debug-views',
      requires: 'car-shadows',
      label: 'vis composite',
      desc: 'Debug views of only screen-space reflections and only shadows',
      edits: [
        [
          'col = col * hf1(1.0 - ssr_a * ssr_base_damp) + ssr.rgb * hf1(ssr_a);',
          (m) => `${m}\n        U2FX_SSR = vec3f(ssr.rgb) * ssr_a;`,
        ],
        [
          'rp = rp * hf1(1.0 - ssr_road_a * ssr_base_damp) + ssr.rgb * hf1(ssr_a);',
          (m) => `${m}\n        U2FX_SSR = vec3f(ssr.rgb) * ssr_a;`,
        ],
        [
          '// Write alpha = 0.0 (canvas alphaMode',
          (m) => `if (U2K.g.w > 17.5 && U2K.g.w < 18.5) {            // 18: only screen-space reflections (the car shader leaves only those on cars)
    let see = select(U2FX_SSR, src.rgb, is_car > 0.5);
    col = hf3(see / (vec3f(1.0) + see * 0.35));
  } else if (U2K.g.w > 19.5 && U2K.g.w < 20.5) {                         // 20: only the highlight on the rounded edges of cars, brightened; blue = found, but turned away
    col = hf3(U2FX_EDGE * 4.0 + vec3f(0.0, 0.0, 0.12) * max(u2fx_e.on, u2fx_e.shine));
  } else if (U2K.g.w > 18.5 && U2K.g.w < 19.5) {                         // 19: only shadows, over a faint copy of the scene, with more contrast than in the game
    col = hf3(vec3f(U2FX_SHADE * U2FX_SHADE * (0.85 + 0.15 * saturate(dot(vec3f(col), vec3f(0.299, 0.587, 0.114))))));
  }
  ${m}`,
        ],
      ],
    },
    {
      id: 'paint-sharp',
      label: 'ps_274_vis',
      desc: 'Sharper clearcoat cubemap reflection on car paint',
      edits: [[ // the blur level stands in the lookup itself, or in a line of its own just before it
        /(let (?:ibl_coat(?:_raw)?|coat_mip) = [^;\n]*?select\()0\.18(, 0\.55, in_garage\))/,
        (_m, a, b) => `${a}${f(TUNE.paintReflLod)}${b}`,
      ]],
    },
    {
      id: 'paint-coat',
      label: 'ps_274_vis',
      desc: 'Stronger clearcoat reflection',
      edits: [[
        /let coat_f = (\([^;\n]*\) \* gloss_a);/,
        (_m, expr) => `let coat_f = ${expr} * ${f(TUNE.clearcoatGain)};`,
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
      unless: /@group\(3\)/,   // the port's winter road map can take group 3; leave that variant alone
      edits: [
        [ // the last texture binding: there with and without the port's sun shadows (group 2)
          '@group(1) @binding(7) var smp3: sampler;',
          (m) => m + '\n' + CAR_SSR_WGSL + carShadowWgsl('U2V'),
        ],
        [
          /let (ibl_coat(?:_raw)?) = textureSampleLevel\(tex0, smp0, r_dir, ([^;\n]+)\)\.rgb;/,
          (_m, name, lod, _at, code) => {
            LOD.expr = /^\w+$/.test(lod) ? new RegExp(`let ${lod} = ([^;\\n]+);`).exec(code)?.[1] ?? '0.18' : lod;
            return `let ${name} = U2FX_ENV;`;
          },
        ],
        [ // The game's own first lines of vis_car_pbr (direction, wetness, kind of surface...), copied as they are, then our heavy work
          /\nfn vis_car_pbr\(([^)]*)\) -> vec3f \{\n((?:  [^\n]*\n)*?  let gloss_a = [^\n]*\n(?:  let is_matte_body = [^\n]*\n)?)/,
          (m0, args, head0, _at, code) => {
            const dry = (t) => t.replace(/(let wet = select\([^\n]*?)in_garage \|\| /, '$1in_garage || U2FX_INSIDE || ');      // no rain inside your car
            const m = dry(m0), head = dry(head0);
            // Dry matte parts and traffic never show a reflection: the port returns before using it
            const look = /let is_matte_body = /.test(head) && /if \(wet <= 0\.02\) \{ return c_cap; \}/.test(code) ? '!is_matte_body || wet > 0.02 || vinyl' : 'true';
            return `\nfn u2fx_once(${args}, vinyl: bool) {\n${head.replace(/return c;/g, 'return;')}  u2fx_heavy(u2, u0, v, n, rw, lpos, lfw, wet, t1.rgb, gloss_a, f5, fin, is_lamp, is_spec, in_garage, ${look}, ${LOD.expr});\n}${m}`;
          },
        ],
        [
          /\n(\s*)if \(chrome_w < 1\.0\) \{ lit_c = vis_car_pbr\(lit_c, ([^\n]*), psc\(24u\)\.z\); \}/,      // 4.25: what the game calls chrome vinyl with
          (m, ind, args) => `\n${ind}u2fx_once(lit_c, ${args}, select(u2fx_fin(t1.a, i.uv2.xyz, i.uv5.xyz), 4.25, chrome_w >= 1.0), chrome_w > 0.0);${m.replace('psc(24u).z', 'u2fx_fin(t1.a, i.uv2.xyz, i.uv5.xyz)')}`,
        ],
      ],
    },
    {
      id: 'car-frame',
      requires: 'car-ssr',
      label: 'ps_274_vis',
      desc: 'Core: pixel position and car rotation, for reflection history, droplets and taillights',
      edits: [
        [
          /\n(\s*)PIDX = i\.pidx;\n/,
          (m, ind) => `${m}${ind}U2FX_FRAG = i.pos.xy;\n${ind}U2FX_SPK = i.uv5.w;\n${ind}U2FX_DX = dpdx(i.uv5.xyz);\n${ind}U2FX_DY = dpdy(i.uv5.xyz);\n${ind}U2FX_HAS_FRAG = true;\n${ind}if (u2fx_hidden(i.uv2.xyz)) { discard; }\n`,
        ],
        [
          /\n(\s*)let vis_lfw = length\(fwidth\(i\.uv5\.xyz\)\);\n/,
          (m, ind) => `${m}${ind}u2fx_frame(i.uv2.xyz, i.uv5.xyz);\n`,
        ],
        [ // once holes in grilles are cut out
          /\n(\s*)let vis_o = day_end\([^;\n]*\);\n/,
          (m, ind) => `${m}${ind}u2fx_note_facing(i.uv2.xyz, i.uv4, csn_x);\n`,
        ],
        [
          /struct VOut \{[\s\S]*?\n\}/,
          (m) => `${m}\nconst U2FX_AA = ${/centroid/.test(m)};         // drawn with the game's antialiasing\nvar<private> U2FX_MASK: u32 = 1u;`,
        ],
        [
          /@fragment fn ps_main\(i: VOut\)( -> [^{]*)\{/,
          (_m, out) => `@fragment fn ps_main(i: VOut, @builtin(sample_mask) u2fx_mask: u32)${out}{\n  U2FX_MASK = u2fx_mask;`,
        ],
        [ // The car's smooth surface directions, for the shadows in the final picture (depth alone only shows flat polygons)
          '\nfn vis_car_pbr(',
          (m) => `
@group(3) @binding(10) var<storage, read_write> u2fxFacing: array<atomic<u32>>;    // 0-3 = width, then per pixel: nearness (16 bits), direction (2 x 8)
// Parts that don't hide what's behind them (glass and so on) get a tiny stand-in buffer. Told by the buffer and not by a constant, because
// every new value of a constant is another version of this shader to prepare, and until it's ready the game draws the part its plain way
fn u2fx_solid(od: vec2u) -> bool { return od.x >= 2u && arrayLength(&u2fxFacing) >= 4u + od.x * od.y; }
// Writing to buffers makes the graphics card shade hidden parts too. So a part behind something already drawn at this pixel stops here:
// the game's depth test would throw it away in the end. Not with antialiasing, where the nearer part may cover only a bit of the pixel
fn u2fx_hidden(rel: vec3f) -> bool {
  let od = textureDimensions(u2fxHistOutC);
  let px = vec2i(U2FX_FRAG);
  if (U2FX_AA || !u2fx_solid(od) || any(px < vec2i(0)) || any(px >= vec2i(od))) { return false; }
  let v = atomicLoad(&u2fxFacing[4u + u32(px.y) * od.x + u32(px.x)]) >> 16u;
  return v > 0u && length(rel) > exp2(f32(65536u - v) / 7870.0) * 0.25 * 1.003 + 0.01;
}
fn u2fx_note_facing(rel: vec3f, u4: vec4f, gn: vec3f) {
  let od = textureDimensions(u2fxHistOutC);
  let px = vec2i(U2FX_FRAG);
  let dist = length(rel);
  if (U2FX_INSIDE) { return; }                                                // no edge highlights there
  if (!U2FX_HAS_FRAG || !u2fx_solid(od) || any(px < vec2i(0)) || any(px >= vec2i(od)) || dist < 0.02 || dist > 79.0) { return; }
  var n = vis_car_norm(vec4f(0.0), -rel / dist, gn);                          // the flat polygon, turned to the camera...
  if (u4.w > 0.5 && dot(u4.xyz, u4.xyz) > 1e-5) { let s = normalize(u4.xyz); n = select(s, -s, dot(s, n) < 0.0); }    // ...tells which side of the smooth one is out
  var o = n.xy / max(abs(n.x) + abs(n.y) + abs(n.z), 1e-5);
  if (n.z < 0.0) { o = (vec2f(1.0) - abs(o.yx)) * select(vec2f(-1.0), vec2f(1.0), o >= vec2f(0.0)); }
  let q = vec2u(clamp(o * 127.5 + 127.5 + 0.5, vec2f(0.0), vec2f(255.0)));
  // Hidden parts are drawn too: the nearest one stays. Under antialiasing a face that covers only a bit of the pixel steps back 2 cm
  let far = dist + select(0.0, 0.02, U2FX_AA && countOneBits(U2FX_MASK) < 2u);
  let near = 65536u - clamp(u32(log2(clamp(far, 0.25, 80.0) * 4.0) * 7870.0) + 1u, 1u, 65535u);
  atomicMax(&u2fxFacing[4u + u32(px.y) * od.x + u32(px.x)], (near << 16u) | (q.x << 8u) | q.y);
}
${m}`,
        ],
      ],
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
      id: 'car-light',
      requires: 'car-ssr',
      label: 'ps_274_vis',
      desc: 'Paint brightness follows the surroundings; streetlamps and headlights light the paint',
      edits: [[
        /\n(\s*)if \(chrome_w < 1\.0\) \{ lit_c = vis_car_pbr\(lit_c, /,      // chrome vinyls are worked out apart and mixed in
        (m, ind) => `\n${ind}u2fx_find_light(select(lit_c, chrome_c, chrome_w > 0.0), t1.rgb, i.uv2.xyz, i.uv4, csn_x);\n${ind}if (chrome_w < 1.0) { lit_c = u2fx_relight(lit_c); }
${ind}if (chrome_w > 0.0) { chrome_c = u2fx_relight(chrome_c); }${m}`,
      ]],
    },
    {
      id: 'car-layers',
      requires: 'car-ssr',
      label: 'ps_274_vis',
      desc: 'Under-layer, ground bounce and light highlights on paint',
      edits: [[
        /\n(\s*)out_c \+= coat_spec;\n/,
        (m, ind) => `${m}${ind}out_c += U2FX_UNDER;\n${ind}out_c += u2fx_bounce(n, t1.rgb, in_garage);\n${ind}out_c += U2FX_HL;\n`,
      ]],
    },
    {
      id: 'car-glass-hl',
      requires: 'car-ssr',
      label: 'ps_274_vis',
      desc: 'Light highlights on car glass',
      edits: [[ // matches however the port extends the glass return (e.g. + g_wash)
        /return vis_car_out_cap\((deep \+ g_refl[^,;]*), in_garage\);/,
        (_m, expr) => `return vis_car_out_cap(${expr} + U2FX_HL, in_garage);`,
      ]],
    },
    {
      id: 'car-dirt-rain',
      requires: 'car-ssr',
      label: 'ps_274_vis',
      desc: 'Dust & grime, and wet film shine',
      edits: [
        [
          /\n(\s*)out_c \+= vis_car_rain_streaks\(lpos, n, v, coat_env, day_k, wet, /,
          (m, ind) => `\n${ind}out_c = u2fx_dirt(out_c, c_cap, t1.rgb, lpos, n, wet);${m}`,
        ],
        [ // only the film: the beads are lit separately
          /let film = (max\(coat_env - vec3f\(0\.30\), vec3f\(0\.0\)\) \* [^;]*);/,
          (_m, expr) => `let film = ${expr} * max(U2P.i.x, 0.0);`,
        ],
      ],
    },
    {
      id: 'car-dirt-matte',
      requires: 'car-dirt-rain',
      label: 'ps_274_vis',
      desc: 'Dust on matte paint, tyres and trim',      // the seats too: they are the same kind of surface to the game as some matte paint
      edits: [[
        /let c_cap = vis_car_sdr_cap\(c\);(\s*if \(wet <= 0\.02\) \{ return c_cap; \})/,
        (_m, rest) => `let c_cap = u2fx_dirt(vis_car_sdr_cap(c), vis_car_sdr_cap(c), t1.rgb, lpos, n, wet);${rest}`,
      ]],
    },
    {
      // Must stay AFTER car-glass-hl (it wraps whatever glass return is there).
      id: 'car-drops',
      requires: 'car-frame',
      label: 'ps_274_vis',
      desc: 'Individual animated rain droplets on paint and windows',
      edits: [
        [ // the port's own beads step aside when ours are on
          'if (bead_aa <= 0.015) { return film; }',
          'if (bead_aa <= 0.015 || U2P.t.x > 0.5) { return film; }',
        ],
        [
          /\n(\s*)out_c \+= vis_car_rain_streaks\([^;]*;\n/,
          (m, ind) => `${m}${ind}out_c = u2fx_drops(out_c, t1.rgb, false);\n`,
        ],
        [
          /return vis_car_out_cap\((deep \+ g_refl[^;]*), in_garage\);/,
          (_m, expr) => `return vis_car_out_cap(u2fx_drops(${expr}, vec3f(1.0), true), in_garage);`,
        ],
      ],
    },
    {
      id: 'car-drops-matte',
      requires: 'car-drops',
      label: 'ps_274_vis',
      desc: 'Rain droplets on matte paint',
      edits: [[
        /return vis_car_out_cap\((c_cap \* w_dark \+ w_sheen[^;]*), in_garage\);/,
        (_m, expr) => `return vis_car_out_cap(u2fx_drops(${expr}, t1.rgb, false), in_garage);`,
      ]],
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
      requires: 'car-frame',
      label: 'ps_274_vis',
      desc: 'Taillights with depth: inset emitters, angle-dependent glow, separate parking/brake levels',
      edits: [[
        'return vis_car_lamp(c, t1.rgb, m, ndv, f5, lpos, day_k, in_garage, studio_sharp);',
        'return u2fx_lamp(u2, u0, n, rw, c, t1.rgb, m, ndv, f5, lpos, lfw, day_k, in_garage, studio_sharp);',
      ]],
    },
    {
      id: 'car-headlens',
      requires: 'car-lamps',
      label: 'ps_274_vis',
      desc: 'Headlights: the texture seen through a thick or pressed lens',
      edits: [[
        't1 = vis_brake_blur(t1, tex1, smp1, tc1);',
        (m) => m + '\n  t1 = u2fx_head_tex(t1, tc1, i.uv2.xyz, i.uv5.xyz, vis_lfw);',
      ]],
    },
    {
      id: 'car-mark',
      requires: 'car-ssr',
      label: 'ps_274_vis',
      desc: 'Bodies turned into paint are marked as paint for the final picture (self-shadows, highlights)',
      edits: [[   // the mark for "neither paint nor metal" is the one lamps have, and shadows leave lamps alone
        'gloss_tag, (cmfl & 16u) != 0u);',
        'gloss_tag, (cmfl & 16u) != 0u || U2FX_FIXED);',
      ],
      [   // people: the mark for unpainted metal (32), which gets shadows but no paint shine
        'let cmfl = u32(max(psc(24u).x, 0.0) + 0.25);',
        'let cmfl = select(u32(max(psc(24u).x, 0.0) + 0.25), (u32(max(psc(24u).x, 0.0) + 0.25) & ~16u) | 32u, u2fx_person());',
      ]],
    },
    {
      id: 'car-tires',
      requires: 'car-ssr',
      label: 'ps_274_vis',
      desc: 'Rubber look for tires of your car that the game left unlabelled',
      edits: [[
        /\n(\s*)lit_c = vis_car_brake\(lit_c, t1\.rgb, i\.uv1\.xy\);\n/,
        (m, ind) => `\n${ind}if (U2FX_TIRE) { lit_c = u2fx_rubber(lit_c, i.uv2.xyz, i.uv4, csn_x); }${m}`,
      ]],
    },
    {
      id: 'car-debug',
      requires: 'car-ssr',
      label: 'ps_274_vis',
      desc: 'Debug views on the car',
      edits: [[
        /\n(\s*)lit_c = vis_car_brake\(lit_c, t1\.rgb, i\.uv1\.xy\);\n/,
        (m, ind) => `${m}${ind}lit_c = u2fx_part_view(u2fx_debug(lit_c), i.uv5.xyz, i.uv1.xy);\n`,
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
      if (p.unless && p.unless.test(code)) {
        results.push({ id: p.id, status: 'skipped (this shader variant uses the same slot)' });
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
  const GM_VERSION = '0.88';
  // ---- cubemap direction check ----
  // The shader works the direction out by itself every frame. This only reads a few samples from our own buffer now and
  // then, to show in the tuner how well the game still follows the rule in u2fx_measure. Nothing here changes the picture.
  const CUBE_KEEP = 1500;         // samples kept
  const CUBE = { shot: false, err: null, n: 0, pool: [], ticks: 0 };
  // Data: 16 floats per sample = normal, view ray, direction to the car, cubemap direction (each view space + pixel id)
  function cubeSamples(d) {
    const out = [];
    for (let i = 0; i + 15 < d.length; i += 16) {
      const id = d[i + 3];
      if (id > 0 && d[i + 7] === id && d[i + 11] === id && d[i + 15] === id) out.push(Array.from(d.subarray(i, i + 16)));
    }
    return out;
  }
  // Same sum as U2FX_FIT_ANG in the shader
  function cubeErr([nx, ny, nz, , ax, ay, az, , cx, cy, cz, , rx, ry, rz]) {
    const k = 2 * (rx * nx + ry * ny + rz * nz);
    const s = [ay * cz - az * cy, az * cx - ax * cz, ax * cy - ay * cx];
    const d = (rx - k * nx) * s[0] + (ry - k * ny) * s[1] + (rz - k * nz) * s[2];
    return Math.asin(Math.min(1, Math.abs(d) / Math.max(Math.hypot(...s), 0.04))) * 57.29578;
  }
  function cubeUse(data) {
    const add = cubeSamples(data);
    if (!add.length) return;        // car not drawn that frame
    const errs = add.map(cubeErr).sort((a, b) => a - b);
    CUBE.err = errs[errs.length >> 1];
    for (let i = 0; i < 40 && add.length; i++) CUBE.pool.push(add.splice((Math.random() * add.length) | 0, 1)[0]);
    if (CUBE.pool.length > CUBE_KEEP) CUBE.pool.splice(0, CUBE.pool.length - CUBE_KEEP);
    CUBE.n = CUBE.pool.length;
  }
  function cubeTick() {             // only while its debug view is on
    if (TUNE.ssr.debug !== 10 || CUBE.ticks++ % 15) return;
    const st = SSR.staging.find((x) => !x.busy);
    if (!st) return;
    const enc = SSR.dev.createCommandEncoder({ label: 'u2fx cube probe' });
    enc.copyBufferToBuffer(SSR.probe, 0, st.buf, 0, PROBE_BYTES);
    enc.clearBuffer(SSR.probe, 0, PROBE_BYTES);
    SSR.dev.queue.submit([enc.finish()]);
    st.busy = true;
    st.buf.mapAsync(GPUMapMode.READ).then(() => {
      const data = new Float32Array(st.buf.getMappedRange().slice(0));
      st.buf.unmap();
      st.busy = false;
      cubeUse(data);
    }).catch(() => { /* device lost or buffer gone: leave this one busy so it isn't used again */ });
  }
  // ---- light from the surroundings ----
  // The cubemap has no level blurry enough to stand for "all the light from this side": a single sample sees a few
  // centimetres of road, so the paint flickered with every crack and lane line. The shader hands over 64 wide samples per
  // face, and this averages them into six directions and eases towards the result every frame. The road only shows how much
  // light falls on it times how pale its surface is, so it counts for less, moves slower and leaves out lines and cracks.
  // Light at the cars around you: once per frame, a tiny compute pass looks at the road around each listed car (up to 12) in
  // last frame's picture. It stays on the GPU; only brightness totals go into the light log.
  const CAR_LIGHT_WGSL = CAR_SSR_WGSL.slice(0, CAR_SSR_WGSL.indexOf('@group(3) @binding(0)')) + /* wgsl */ `
@group(0) @binding(0) var<uniform> U2V: U2fxVis;
@group(0) @binding(1) var u2fxSmp: sampler;
@group(0) @binding(2) var u2fxHiz: texture_2d<f32>;
@group(0) @binding(3) var u2fxPyr: texture_2d<f32>;
@group(0) @binding(4) var<uniform> U2P: U2fxP;
// From 12256: 16 cars x 4 (position + frame, road light + how sure, pool hue, road's up direction + how far below the car it is)
// 12320: cubemap / picture brightness, usual side / road and sky / road light, usual road light
// 12321: road light at your car in the picture     12322: last frame, how far rain has washed the cars (u2fx_washed), when that was     12323: your car's position + frame     12324: the road under it
@group(0) @binding(9) var<storage, read_write> B: array<vec4f, 12325>;
const W = vec3f(0.299, 0.587, 0.114);

${PREV_EYE}
// How far the road is below a car: look at the picture in a ring around it, work out how high what's there really is, and take
// a value a little below the middle one (what stands on the road is higher than it). 0 = can't tell
fn drop_at(at: vec3f, f: vec3f, r: vec3f, up: vec3f, half_len: f32) -> f32 {
  let hd = textureDimensions(u2fxHiz, 0);
  let eye = u2fx_prev_eye();
  let hl = clamp(half_len, 1.8, 4.0) + 0.7;
  var v: array<f32, 32>;
  var n = 0u;
  for (var i = 0u; i < 32u; i++) {
    let a = (f32(i) + 0.5) * 0.19634954;
    let p = at - U2V.cam.xyz + f * (cos(a) * hl) + r * (sin(a) * 1.7) - up * 0.45;
    let c = U2V.prevVpRel * vec4f(p, 1.0);
    if (c.w < 0.5 || c.w > 80.0) { continue; }
    let uv = vec2f(c.x / c.w * 0.5 + 0.5, 0.5 - c.y / c.w * 0.5);
    if (any(uv < vec2f(0.01)) || any(uv > vec2f(0.99))) { continue; }
    let z = textureLoad(u2fxHiz, vec2i(uv * vec2f(hd)), 0).x;
    let q = eye + (p - eye) * (z / c.w);
    let x = dot(at - U2V.cam.xyz - q, up);
    if (!(x > 0.1 && x < 1.1) || length(q - p) > 3.0) { continue; }
    var j = n;
    while (j > 0u) { if (v[j - 1u] <= x) { break; } v[j] = v[j - 1u]; j--; }
    v[j] = x;
    n++;
  }
  if (n < 8u) { return 0.0; }
  return v[(n * 3u) / 5u];
}
fn keep_drop(at: u32, car: vec3f, forward: vec3f, half_len: f32, known: bool, dt: f32) -> f32 {
  let fl = length(forward);
  let f = select(vec3f(1.0, 0.0, 0.0), forward / max(fl, 1e-4), fl > 1e-3);
  let r = normalize(cross(f, vec3f(0.0, 0.0, 1.0)) + vec3f(1e-5));
  let up = cross(r, f);
  let old = select(0.0, B[at].w, known);
  let new_d = drop_at(car, f, r, up, half_len);
  var d = old;
  if (new_d > 0.0) { d = select(mix(old, new_d, 1.0 - exp(-dt / 0.2)), new_d, old <= 0.0); }
  B[at] = vec4f(up, d);
  return select(0.45, d, d > 0.0);
}

// Typical road colour in a ring around a car (between its darkest fifth and just past the middle, so its own shadow, neon
// glow, headlights and road paint mostly drop out). w = samples that really saw the road
fn road_at(at: vec3f, forward: vec3f, half_len: f32, drop: f32) -> vec4f {
  let hd = textureDimensions(u2fxHiz, 0);
  let pd = textureDimensions(u2fxPyr, 0);
  let fl = length(forward);
  let f = select(vec3f(1.0, 0.0, 0.0), forward / max(fl, 1e-4), fl > 1e-3);
  let r = normalize(cross(f, vec3f(0.0, 0.0, 1.0)) + vec3f(1e-5));
  let up = cross(r, f);
  let hl = clamp(half_len, 1.8, 4.0) + 1.5;
  var v: array<vec4f, 24>;
  var n = 0u;
  for (var i = 0u; i < 24u; i++) {
    let a = (f32(i) + 0.5) * 0.2617994;
    let p = at - U2V.cam.xyz + f * (cos(a) * hl) + r * (sin(a) * 2.6) - up * drop;
    let c = U2V.prevVpRel * vec4f(p, 1.0);
    if (c.w < 0.5 || c.w > 150.0) { continue; }
    let uv = vec2f(c.x / c.w * 0.5 + 0.5, 0.5 - c.y / c.w * 0.5);
    if (any(uv < vec2f(0.01)) || any(uv > vec2f(0.99))) { continue; }
    let z = textureLoad(u2fxHiz, vec2i(uv * vec2f(hd)), 0).x;
    if (abs(z - c.w) > 0.4 + 0.03 * c.w) { continue; }                     // something is in front of the road here
    let lod = clamp(log2(f32(pd.y) * 0.4 * max(-p.z, 0.3) / (c.w * c.w)), 0.0, 2.0);    // the road is seen at a low angle
    let col = min(textureSampleLevel(u2fxPyr, u2fxSmp, uv, lod).rgb, vec3f(8.0));
    let x = vec4f(col, dot(col, W));
    if (!(x.w >= 0.0)) { continue; }
    var j = n;
    while (j > 0u) { if (v[j - 1u].w <= x.w) { break; } v[j] = v[j - 1u]; j--; }
    v[j] = x;
    n++;
  }
  if (n < 6u) { return vec4f(0.0); }
  let from_i = n / 5u;
  let to_i = max(n * 3u / 5u, from_i + 1u);
  var sum = vec3f(0.0);
  for (var i = from_i; i < to_i; i++) { sum += v[i].rgb; }
  return vec4f(sum / f32(to_i - from_i), f32(n));
}

fn seg(h: vec3f, a: vec3f, b: vec3f) -> f32 { let d = b - a; return length(h - a - d * saturate(dot(h - a, d) / dot(d, d))); }
// Same as poolHue() in the script
fn pool_hue(road: vec3f) -> vec3f {
  let top = max(road.r, max(road.g, road.b));
  if (top <= 0.02) { return vec3f(0.0); }
  let warm = vec3f(1.0, 0.72, 0.42);
  let h = road / top;
  let off = min(seg(h, vec3f(0.8, 0.88, 1.0), vec3f(1.0)), min(seg(h, vec3f(1.0), warm), seg(h, warm, vec3f(1.0, 0.6, 0.0))));
  let x = saturate((off - 0.11) / 0.1);
  let sure = x * x * (3.0 - 2.0 * x) * min((top - 0.02) / 0.06, 1.0);
  let q = road / warm;
  let rest = road - warm * (0.3 * min(q.r, min(q.g, q.b)));
  return max(vec3f(1.0) - 2.0 * (vec3f(1.0) - rest / max(rest.r, max(rest.g, rest.b))), vec3f(0.0)) * sure;
}

@compute @workgroup_size(1) fn main() {
  let now = U2V.misc.x + 1.0;
  if (B[12322u].x == now || (U2V.counts.x & 512u) == 0u || textureDimensions(u2fxHiz, 0).x < 2u) { return; }   // same frame again, or not in the world
  B[12322u].x = now;
  let dt = clamp(U2V.padHdr.z, 0.002, 0.1);

  // Your own car is lit from the cubemap, so it tells how picture brightness translates
  let has_own = U2V.carPos.w > 0.0;
  var mine = vec4f(0.0);
  if (has_own) {
    let drop = keep_drop(12324u, U2V.carPos.xyz, U2V.carFwd.xyz, U2V.carFwd.w, true, dt);
    B[12323u] = vec4f(U2V.carPos.xyz, now);
    mine = road_at(U2V.carPos.xyz, U2V.carFwd.xyz, U2V.carFwd.w, drop);
    var glow_h = 0.0;                                                       // for the report: how high the game keeps the neon's light
    for (var i = 0u; i < min(U2V.counts.y, 24u); i++) {
      let L = U2V.lights[i];
      if (L.ck.w < 0.5 && length(L.pr.xyz - U2V.carPos.xyz) < 2.5) { glow_h = dot(B[12324u].xyz, L.pr.xyz - U2V.carPos.xyz) + B[12324u].w; break; }
    }
    B[12182u] = vec4f(B[12324u].w, glow_h, 0.0, 0.0);
  }
  let road = dot(U2P.amb[2].rgb, W);
  if (U2P.amb[0].w > 0.5 && road > 0.005) {
    var c = B[12320u];
    let sides = dot(U2P.amb[0].rgb + U2P.amb[1].rgb + U2P.amb[4].rgb + U2P.amb[5].rgb, W) * 0.25;
    let start = c.w <= 0.0;
    let k = select(1.0 - exp(-dt / 15.0), 1.0, start);
    let seen = mine.w > 0.0 && dot(mine.rgb, W) > 0.004;
    if (seen) {
      let own = dot(mine.rgb, W);
      let first = B[12321u].w < 0.5;
      let m = mix(B[12321u].x, own, select(1.0 - exp(-dt / 0.5), 1.0, first));    // the cubemap side is smoothed too
      B[12321u] = vec4f(m, B[12321u].y, 0.0, 1.0);
      c.x = mix(c.x, clamp(road / m, 0.1, 10.0), select(k, 1.0, first));
    } else if (start) { c.x = 1.0; }
    c.y = mix(c.y, clamp(sides / road, 0.02, 2.0), k);
    c.z = mix(c.z, clamp(dot(U2P.amb[3].rgb, W) / road, 0.0, 2.0), k);
    c.w = mix(c.w, road, k);
    B[12320u] = c;
  }
  let cal = B[12320u].x;

  let ncars = min(U2V.coverMeta.z, 12u);
  let ease = 1.0 - exp(-dt / max(U2P.i.z, 0.05));
  var used = 0u;                                                            // one bit per slot taken this frame
  var stats = vec4f(0.0, 0.0, 99.0, 0.0);
  for (var ci = 0u; ci < ncars; ci++) {
    let C = U2V.cars[ci];
    if (C.fwdL.w < 0.5 || (has_own && length(C.posW.xyz - U2V.carPos.xyz) < 1.5)) { continue; }
    // The list's order can change, so find this car again by where it was; otherwise take over the oldest slot
    var slot = 0u;
    var near = 6.0;
    var oldest = -1.0;
    var found = false;
    for (var i = 0u; i < 16u; i++) {
      if ((used & (1u << i)) != 0u) { continue; }
      let p = B[12256u + i * 4u];
      let age = select((now + 65536.0 - p.w) % 65536.0, 1e6, p.w < 0.5);
      let d = length(p.xyz - C.posW.xyz);
      if (age < 180.0 && d < near) { near = d; slot = i; found = true; }
      if (!found && age > oldest) { oldest = age; slot = i; }
    }
    used |= 1u << slot;
    let b = 12256u + slot * 4u;
    var l = select(vec4f(0.0), B[b + 1u], found);
    let g = road_at(C.posW.xyz, C.fwdL.xyz, C.fwdL.w, keep_drop(b + 3u, C.posW.xyz, C.fwdL.xyz, C.fwdL.w, found, dt));
    if (g.w > 0.0) {                                                        // hidden or off screen: keep the last reading
      l = vec4f(mix(l.rgb, g.rgb, select(ease, 1.0, l.w <= 0.0)), min(l.w + dt * 2.0, 1.0));
      stats.y += 1.0;
    }
    B[b] = vec4f(C.posW.xyz, now);
    B[b + 1u] = l;
    B[b + 2u] = vec4f(pool_hue(l.rgb * cal), 0.0);
    stats.x += 1.0;
    if (l.w > 0.0) { stats.z = min(stats.z, dot(l.rgb, W) * cal); stats.w = max(stats.w, dot(l.rgb, W) * cal); }
  }
  if (stats.w <= 0.0) { stats.z = 0.0; }
  B[12180u] = stats;
  B[12181u] = B[12320u];
}
`;
  const CARS = { pipe: null, bg: null, ver: -1, off: false, busy: false };
  function carLightTick(enc) {
    const R = ssrCurrentRes();
    if (!R || CARS.off || CARS.busy) return;
    const dev = SSR.dev;
    if (!CARS.pipe || CARS.ver !== SSR.ver) {           // (re)build and check it before the first use
      dev.pushErrorScope('validation');
      let pipe = CARS.pipe;
      let bg = null;
      const ver = SSR.ver;
      try {
        if (!pipe) {
          const C = GPUShaderStage.COMPUTE;
          CARS.bgl = dev.createBindGroupLayout({ label: 'car light', entries: [
            { binding: 0, visibility: C, buffer: { type: 'uniform' } },
            { binding: 1, visibility: C, sampler: { type: 'filtering' } },
            { binding: 2, visibility: C, texture: { sampleType: 'unfilterable-float' } },
            { binding: 3, visibility: C, texture: { sampleType: 'float' } },
            { binding: 4, visibility: C, buffer: { type: 'uniform' } },
            { binding: 9, visibility: C, buffer: { type: 'storage' } },
          ] });
          pipe = origCreateComputePipeline.call(dev, {
            label: 'car light',
            layout: origCreatePipelineLayout.call(dev, { label: 'car light', bindGroupLayouts: [CARS.bgl] }),
            compute: { module: dev.createShaderModule({ label: 'car light', code: CAR_LIGHT_WGSL }), entryPoint: 'main' },
          });
        }
        bg = origCreateBindGroup.call(dev, { label: 'car light', layout: CARS.bgl, entries: [
          { binding: 0, resource: { buffer: R.buf, offset: R.off, size: VISU_BYTES } },
          { binding: 1, resource: SSR.sampler },
          { binding: 2, resource: R.hiz },
          { binding: 3, resource: R.pyr },
          { binding: 4, resource: { buffer: SSR.params[0] } },
          { binding: 9, resource: { buffer: SSR.probe } },
        ] });
      } finally {
        CARS.busy = true;
        dev.popErrorScope().then((err) => {
          CARS.busy = false;
          if (err || !bg) {
            CARS.fails = (CARS.fails ?? 0) + 1;
            CARS.off = CARS.fails > 5;
            console.error('[u2fx] light for other cars failed, they share yours:', err?.message);
          } else { Object.assign(CARS, { pipe, bg, ver }); }
        }).catch(() => { CARS.off = true; });
      }
      return;
    }
    const pass = enc.beginComputePass({ label: 'car light' });
    pass.setPipeline(CARS.pipe);
    pass.setBindGroup(0, CARS.bg);
    pass.dispatchWorkgroups(1);
    pass.end();
  }
  const LIGHT = { now: new Array(24).fill(0), goal: null, bufs: [], last: 0, frame: 0, log: [] };
  const LIGHT_WEIGHTS = (() => {    // how much each of the 384 samples lights a surface facing each cubemap axis
    const face = [(u, v) => [1, -v, -u], (u, v) => [-1, -v, u], (u, v) => [u, 1, v], (u, v) => [u, -1, -v], (u, v) => [u, -v, 1], (u, v) => [-u, -v, -1]];
    const out = [];
    for (let k = 0; k < 384; k++) {
      const [x, y, z] = face[k >> 6]((k % 8 + 0.5) / 4 - 1, ((k >> 3) % 8 + 0.5) / 4 - 1);
      const r = Math.hypot(x, y, z);
      // cosine x solid angle; samples that look down at the road only count for the road
      out.push([x, -x, y, -y, z, -z].map((c, a) => (a !== 2 && y > 0 ? 0 : Math.max(c, 0) / r ** 4)));
    }
    return out;
  })();
  const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
  // Typical road colour: the samples between the darkest fifth and the middle, so paint, cracks and light spots drop out
  function roadColour(d) {
    const px = [];
    for (let k = 0; k < 384; k++) {
      const w = LIGHT_WEIGHTS[k][2];
      if (w > 0 && d[k * 4 + 3] > 0) px.push([luma(d[k * 4], d[k * 4 + 1], d[k * 4 + 2]), w, k * 4]);
    }
    px.sort((a, b) => a[0] - b[0]);
    const all = px.reduce((t, p) => t + p[1], 0);
    const out = [0, 0, 0];
    let seen = 0;
    let used = 0;
    for (const [, w, i] of px) {
      const w2 = Math.max(0, Math.min(seen + w, all * 0.5) - Math.max(seen, all * 0.2));
      for (let c = 0; c < 3; c++) out[c] += Math.min(d[i + c], 8) * w2;
      used += w2;
      seen += w;
    }
    return out.map((v) => v / used);
  }
  function lightUse(d) {
    LIGHT.road = [d[390 * 4], d[390 * 4 + 1]].map((x) => +x.toFixed(3));
    const sum = Array.from({ length: 6 }, () => [0, 0, 0, 0]);
    let n = 0;
    for (let k = 0; k < 384; k++) {
      if (!(d[k * 4 + 3] > 0)) continue;
      n++;
      for (let a = 0; a < 6; a++) {
        const w = LIGHT_WEIGHTS[k][a];
        if (w > 0) { for (let c = 0; c < 3; c++) sum[a][c] += Math.min(d[k * 4 + c], 8) * w; sum[a][3] += w; }
      }
    }
    if (n < 300 || sum.some((x) => !(x[3] > 0))) return;       // not enough of the car seen yet
    LIGHT.goal = sum.flatMap((x) => [x[0] / x[3], x[1] / x[3], x[2] / x[3], 1]);
    const plainRoad = luma(LIGHT.goal[8], LIGHT.goal[9], LIGHT.goal[10]);
    // Only what glows: bright samples, in the direction they shine from (the road's own brightness doesn't count)
    const glow = Array.from({ length: 6 }, () => [0, 0, 0, 0]);
    for (let k = 0; k < 384; k++) {
      if (!(d[k * 4 + 3] > 0)) continue;
      const px = [d[k * 4], d[k * 4 + 1], d[k * 4 + 2]].map((v) => Math.min(v, 4));
      const x = Math.min(Math.max((Math.max(...px) - 0.35) / 0.35, 0), 1);
      const bright = x * x * (3 - 2 * x);
      for (let a = 0; a < 6; a++) {
        const w = a === 2 ? 0 : LIGHT_WEIGHTS[k][a];
        if (w > 0) { for (let c = 0; c < 3; c++) glow[a][c] += px[c] * bright * w; glow[a][3] += w; }
      }
    }
    LIGHT.glowGoal = glow.flatMap((x) => [...x.slice(0, 3).map((v) => (x[3] ? v / x[3] : 0)), 0]);
    roadColour(d).forEach((v, c) => { LIGHT.goal[8 + c] = v; });
    const at = (i) => Array.from(d.subarray(i * 4, i * 4 + 4));
    const lums = (x) => [0, 1, 2, 3, 4, 5].map((a) => luma(x[a * 4], x[a * 4 + 1], x[a * 4 + 2]));
    const [lamps, beams, misc, nearest] = [at(384), at(385), at(386), at(387)];
    const top = [0, 0, 0, 0];
    for (let i = 400; i < 464; i++) {                          // only panel samples from the last few frames
      const age = misc[3] - d[i * 4 + 3];
      if (d[i * 4 + 3] > 0 && age >= 0 && age < 4) { top[3]++; for (let c = 0; c < 3; c++) top[c] += d[i * 4 + c]; }
    }
    while (LIGHT.log.length && performance.now() - LIGHT.log[0][0] > 30000) LIGHT.log.shift();
    LIGHT.day = misc[2];
    LIGHT.dayAt = performance.now();
    LIGHT.direct = [0, 1, 2].map((c) => lamps[c] + beams[c]);
    LIGHT.street = lamps.slice(0, 3);
    LIGHT.from = at(391);
    LIGHT.log.push([performance.now(), misc[3], ...lums(LIGHT.goal), ...lums(LIGHT.now), luma(...lamps), lamps[3], misc[0], luma(...beams), beams[3], misc[1], misc[2],
      ...[0, 1, 2].map((c) => (top[3] ? top[c] / top[3] : -1)), top[3], plainRoad, ...lamps.slice(0, 3), ...nearest.slice(0, 3), ...LIGHT.goal.slice(8, 11), ...[0, 1, 2].map((c) => (LIGHT.goal[c] + LIGHT.goal[4 + c] + LIGHT.goal[16 + c] + LIGHT.goal[20 + c]) / 4), ...poolHue(LIGHT.now.slice(8, 11)), ...at(388), ...at(389), ...[0, 1, 2].map((c) => [0, 4, 12, 16, 20].reduce((q, i) => Math.max(q, LIGHT.glowGoal[i + c]), 0))].map((x) => +x.toFixed(4)));
  }
  const LIGHT_COLUMNS = ['ms', 'frame', ...['right', 'left', 'road', 'sky', 'ahead', 'behind'].map((x) => `raw_${x}`), ...['right', 'left', 'road', 'sky', 'ahead', 'behind'].map((x) => `used_${x}`),
    'lamp_light', 'lamps_listed', 'nearest_lamp_m', 'beam_light', 'beams_listed', 'speed', 'day', 'game_light_on_top', 'our_light_on_top', 'surroundings_factor', 'panel_samples', 'road_plain_average',
    ...['lamp_light', 'nearest_lamp', 'raw_road', 'raw_sides', 'pool'].flatMap((x) => ['r', 'g', 'b'].map((c) => `${x}_${c}`)),
    'other_cars', 'other_cars_seen', 'other_road_min', 'other_road_max', 'picture_to_cubemap', 'usual_sides', 'usual_sky', 'usual_road', 'glow_r', 'glow_g', 'glow_b'];
  // Hue of a coloured pool of light on the road (times how sure we are), e.g. under a mod shop's light. The road also gets
  // ordinary warm lamp light, so part of that is taken out before the hue is made more vivid. [0, 0, 0] on ordinary roads.
  function poolHue(road) {
    const warm = [1, 0.72, 0.42];
    const top = Math.max(...road);
    if (!(top > 0.02)) return [0, 0, 0];
    const hue = road.map((x) => x / top);
    // Distance from the colours ordinary roads have: bluish asphalt, white, warm, deep orange
    const usual = [[0.8, 0.88, 1], [1, 1, 1], warm, [1, 0.6, 0]];
    const off = Math.min(...[0, 1, 2].map((i) => {
      const [a, b] = [usual[i], usual[i + 1]];
      const d = b.map((q, c) => q - a[c]);
      const at = d.reduce((q, y, c) => q + y * (hue[c] - a[c]), 0) / d.reduce((q, y) => q + y * y, 0);
      return Math.hypot(...hue.map((q, c) => q - a[c] - d[c] * Math.min(Math.max(at, 0), 1)));
    }));
    const x = Math.min(Math.max((off - 0.11) / 0.1, 0), 1);
    const sure = x * x * (3 - 2 * x) * Math.min((top - 0.02) / 0.06, 1);
    const less = 0.3 * Math.min(...road.map((r, c) => r / warm[c]));
    const rest = road.map((r, c) => r - less * warm[c]);
    const restTop = Math.max(...rest);
    return rest.map((r) => Math.max(1 - 2 * (1 - r / restTop), 0) * sure);
  }
  // LIGHT.now as the shader wants it, with the settings and the pool colour in the spare fourth values
  function lightRows(t, now) {
    const pool = now[3] ? poolHue(now.slice(8, 11)) : [0, 0, 0];
    const extra = { 7: t.sceneRoad, 11: t.lampTint, 15: pool[0] * t.lampTint, 19: pool[1] * t.lampTint, 23: pool[2] * t.lampTint };
    return now.map((x, i) => extra[i] ?? x);
  }
  // LIGHT.glow as the shader wants it: 6 x rgb-, held back when there is a lot of it
  function glowRows(t, light) {
    const v = Array.from({ length: 24 }, (_, i) => (i % 4 === 3 ? 0 : (light.glow?.[i] ?? 0) * t.glowLight));
    return v.map((x, i) => (i === 3 ? t.headShadows : i === 7 ? t.paintFix : i === 11 ? t.lensTex : x / (1 + 0.7 * Math.max(...v.slice(i & ~3, (i & ~3) + 3)))));   // a street full of signs shouldn't bleach the paint
  }
  // The paint light for widgets that draw on the car (Trunk Speakers), 1 = the game's own brightness: what a surface facing
  // each side gets (right, left, road, sky, ahead, behind) and what lamps and headlights add. Same sums as u2fx_find_light.
  // null: nothing to say (switched off, in the garage, or the car hasn't been drawn lately)
  function lightForWidgets() {
    const t = CMP.side(1) ?? CMP.sets()[0];
    if (SSR.allOff || !t || !LIGHT.now[3] || !(performance.now() - LIGHT.dayAt < 1500)) return null;
    const sat = (x) => Math.min(Math.max(x, 0), 1);
    const night = 1 - 0.85 * sat(LIGHT.day);
    const rows = lightRows(t, LIGHT.now), glow = glowRows(t, LIGHT);
    const pool = [rows[15], rows[19], rows[23]], sure = sat(Math.max(...pool));
    const poolC = pool.map((x) => (sure ? x / sure : 1)), poolL = Math.max(luma(...poolC), 0.5);
    const near = (v, dir) => sat(v.reduce((q, x, c) => q + x * dir[c], 0) / dir.reduce((q, x) => q + x * x, 0));
    const coloured = (e) => {
      const top = Math.max(...e, 1e-4), v = e.map((x) => x / top - 1), warm = [0, -0.28, -0.58], deep = [0, -0.12, -0.42];
      const w = v.map((x, c) => x - warm[c]), a = near(v, warm), b = near(w, deep);
      const x = sat((Math.min(Math.hypot(...v.map((q, c) => q - warm[c] * a)), Math.hypot(...w.map((q, c) => q - deep[c] * b))) - 0.12) / 0.28);
      return x * x * (3 - 2 * x) * sat(t.lampTint);
    };
    const sides = [0, 1, 2, 3, 4, 5].map((a) => {
      const e = [0, 1, 2].map((c) => rows[a * 4 + c] + (rows[8 + c] - rows[a * 4 + c]) * sat(t.sceneRoad));
      const col = coloured(e), y = luma(...e), l = y + (Math.max(y, 0.5 * Math.max(...e)) - y) * col;
      const level = Math.min(Math.max(l / Math.max(t.sceneRef, 0.01), t.sceneMin), 1.5);
      return e.map((x, c) => {
        const own = 1 + (x / Math.max(l, 1e-3) - 1) * (0.3 + 0.55 * col), tint = own + (poolC[c] / poolL - own) * 0.85 * sure;
        return +(1 + (tint * level - 1) * sat(t.sceneLight) * night + glow[a * 4 + c] * night).toFixed(4);
      });
    });
    const seen = (add) => { const y = luma(...add); return add.map((x, c) => +((x + (poolC[c] / poolL * y - x) * 0.85 * sure) * t.lampLight * night).toFixed(4)); };
    // The streetlamps' share of `lamps` with the direction it comes from (car axes: ahead, left, up; length 1). even: 0 = one lamp, towards 1 = from all around
    const f = LIGHT.from, long = f ? Math.hypot(f[0], f[1], f[2]) : 0, rgb = seen(LIGHT.street ?? [0, 0, 0]);
    const street = f && f[3] > 0.5 && long > 0.01 && Math.max(...rgb) > 0.001 ? { from: f.slice(0, 3).map((x) => +(x / long).toFixed(4)), rgb, even: +sat(1 - long).toFixed(3) } : null;
    return { sides, lamps: seen(LIGHT.direct ?? [0, 0, 0]), street };
  }
  // Returns what to do once the command list has been sent, if anything
  function lightTick(enc) {
    const t = CMP.side(1) ?? CMP.sets()[0];
    if (!CMP.sets().some((x) => x?.sceneLight > 0)) return null;
    const now = performance.now();
    const dt = Math.min((now - LIGHT.last) / 1000, 0.25);
    LIGHT.last = now;
    if (LIGHT.goal) {
      const ease = (sec) => (LIGHT.now[3] ? 1 - Math.exp(-dt / Math.max(sec, 0.001)) : 1);
      const road = (v, o) => luma(v[o], v[o + 1], v[o + 2]);
      // A brighter road is usually paler concrete or paint, and lamps light the car directly anyway, so brighten slowly
      const [k, kRoad] = [ease(t.sceneEase), ease(t.roadEase * (road(LIGHT.goal, 8) > road(LIGHT.now, 8) ? 4 : 1))];
      LIGHT.now = LIGHT.now.map((x, i) => (i % 4 === 3 ? 1 : x + (LIGHT.goal[i] - x) * (i >> 2 === 2 ? kRoad : k)));
      LIGHT.glow = LIGHT.glowGoal.map((x, i) => { const o = LIGHT.glow?.[i] ?? 0; return o + (x - o) * k; });
      CMP.sets().forEach((x, i) => { if (x) SSR.dev.queue.writeBuffer(SSR.params[i], 528, new Float32Array([...lightRows(x, LIGHT.now), ...glowRows(x, LIGHT)])); });
    }
    if (!LIGHT.bufs.length) {
      LIGHT.bufs = [0, 1, 2].map((i) => ({ busy: false, buf: SSR.dev.createBuffer({ label: `u2fx light read ${i}`, size: LIGHT_BYTES, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }) }));
    }
    if (LIGHT.frame++ % 2) return null;          // every other frame is plenty for a smoothed value
    const st = LIGHT.bufs.find((x) => !x.busy);
    if (!st) return null;
    enc.copyBufferToBuffer(SSR.probe, LIGHT_AT, st.buf, 0, LIGHT_BYTES);
    st.busy = true;
    return () => st.buf.mapAsync(GPUMapMode.READ).then(() => {
      const d = new Float32Array(st.buf.getMappedRange().slice(0));
      st.buf.unmap();
      st.busy = false;
      lightUse(d);
    }).catch(() => { /* device lost or buffer gone: leave this one busy so it isn't used again */ });
  }
  function saveJson(name, data) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  // The last 30 seconds of light readings are always kept; this downloads them as u2fx-lightlog.json
  const lightLogData = () => ({ version: GM_VERSION, tune: Object.fromEntries(['sceneLight', 'sceneRef', 'sceneMin', 'sceneRoad', 'sceneEase', 'roadEase', 'lampLight', 'lampTint', 'otherCars', 'otherEase', 'glowLight', 'selfShade', 'glowWorld', 'reflGain', 'cubeGain', 'parallax', 'debug'].map((k) => [k, TUNE.ssr[k]])), columns: LIGHT_COLUMNS, rows: LIGHT.log });
  function lightLog() {
    const n = LIGHT.log.length;
    const msg = n ? `Saved the last ${Math.round((LIGHT.log[n - 1][0] - LIGHT.log[0][0]) / 1000)} s` : 'Nothing to save yet';
    if (n) saveJson('u2fx-lightlog.json', lightLogData());
    console.log(`[u2fx] light log: ${msg} (${n} readings)`);
    return msg;
  }

  // One capture for a report: { faces, screen, rays, axes, diag }. Waits until your car has been drawn often enough to fill
  // it (the game may not be drawing while another window has the focus). Without a picture, only diag says what happened.
  async function cubeShot(maxWait = 30000, onProgress = null) {
    const diag = { waited: 0, frames: 0, realBinds: SSR.log.realBinds, dummyBinds: SSR.log.dummyBinds, focus: [], filled: [] };
    if (!SSR.dev || !SSR.probe || SSR.allOff || CUBE.shot) {
      diag.reason = CUBE.shot ? 'another capture is running' : SSR.allOff ? 'switched off after GPU errors' : 'no graphics device yet';
      return { diag };
    }
    const dev = SSR.dev;
    const size = LIGHT_AT - PROBE_BYTES;
    const count = () => { diag.frames++; if (CUBE.shot) requestAnimationFrame(count); };
    const t0 = performance.now();
    let d = null;
    let share = 0;
    try {
      const clear = dev.createCommandEncoder({ label: 'u2fx cube capture' });
      clear.clearBuffer(SSR.probe, PROBE_BYTES, size);
      dev.queue.submit([clear.finish()]);
      CUBE.shot = true;
      requestAnimationFrame(count);
      ssrPush();
      while (share < 0.97 && performance.now() - t0 < maxWait) {
        await new Promise((r) => setTimeout(r, 500));
        const out = dev.createBuffer({ label: 'u2fx cube capture', size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
        const enc = dev.createCommandEncoder({ label: 'u2fx cube capture' });
        enc.copyBufferToBuffer(SSR.probe, PROBE_BYTES, out, 0, size);
        dev.queue.submit([enc.finish()]);
        await out.mapAsync(GPUMapMode.READ);
        d = new Float32Array(out.getMappedRange().slice(0));
        out.destroy();
        let n = 0;
        for (let i = 0; i < 10752; i++) n += d[i * 4 + 3] > 0;
        share = n / 10752;
        diag.filled.push(+share.toFixed(3));
        diag.focus.push(document.hasFocus() ? 1 : 0);
        onProgress?.(share);
      }
    } finally {
      CUBE.shot = false;
      ssrPush();
    }
    diag.waited = Math.round(performance.now() - t0);
    diag.realBinds = SSR.log.realBinds - diag.realBinds;
    diag.dummyBinds = SSR.log.dummyBinds - diag.dummyBinds;
    if (!share) return { diag };
    const part = (from, n) => {
      const a = [];
      for (let i = from; i < from + n; i++) a.push(...(d[i * 4 + 3] > 0 ? [0, 1, 2].map((c) => Math.round(d[i * 4 + c] * 1000)) : [null, null, null]));
      return a;
    };
    return { filled: share, faces: part(0, 6144), screen: part(6144, 2304), rays: part(8448, 2304), axes: part(10752, 8), basisValid: d[10752 * 4 + 3] - 1, diag };
  }
  // Downloads u2fx-report.json: patch results, the car/reflection shader sources and one cubemap capture
  // Switches parts off in turn and times the game's pictures, to find out what costs how much where you are now
  const SPEED = { on: false, last: 0, times: [], result: null, cost: null, mine: null, pictures: 0 };
  function speedTick() {                                  // once per picture of the game
    const now = performance.now();
    if (SPEED.last) SPEED.times.push(now - SPEED.last);
    SPEED.last = now;
  }
  async function speedTest(onProgress = null) {
    if (SPEED.on || SSR.allOff || CMP.mode) return SPEED.on ? 'Already testing' : 'Switch Compare to My tweaks first';
    const mine = SPEED.mine = { ...TUNE.ssr };
    const parts = [['everything on', {}], ...Object.keys(SWITCHES).filter((k) => mine[k] > 0.5).map((k) => [`without ${k}`, { [k]: 0 }])];
    parts.splice(Math.ceil(parts.length / 2), 0, parts[0]);        // once more halfway: the speed drifts, and this is what the rest is compared with
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const got = new Map();
    const set = (values) => { Object.assign(TUNE.ssr, mine, values); ssrPush(); };      // not saved
    SPEED.on = true;
    try {
      for (let round = 0; round < 2; round++) {            // twice, so that something passing by doesn't decide it
        for (const [i, [name, off]] of parts.entries()) {
          onProgress?.((round * parts.length + i) / (2 * parts.length));
          set(off);
          await wait(700);
          SPEED.times = []; SPEED.last = 0;
          await wait(1500);
          got.set(name, [...(got.get(name) ?? []), ...SPEED.times]);
        }
      }
    } finally { set({}); SPEED.on = false; SPEED.mine = null; SPEED.times = []; }
    const row = (list) => {
      const t = [...list].sort((a, b) => a - b), at = (q) => +(t[Math.min(t.length - 1, Math.floor(t.length * q))] ?? 0).toFixed(2);
      return { pictures: t.length, mean: +(t.reduce((a, b) => a + b, 0) / Math.max(1, t.length)).toFixed(2), middle: at(0.5), slow: at(0.95), worst: at(0.999) };
    };
    SPEED.result = { size: SSR.hist ? `${SSR.hist.w}x${SSR.hist.h}` : null, ms: Object.fromEntries([...got].map(([k, v]) => [k, row(v)])) };
    console.table(SPEED.result.ms);
    const all = SPEED.result.ms['everything on'].mean;
    if (!all) return 'No pictures were drawn, try again while driving';
    // Pictures per second won by switching each one off. Less than 3% can't be told from chance
    const won = (ms) => { const d = 1000 / ms - 1000 / all; return d > 30 / all ? +d.toFixed(1) : 0; };
    SPEED.cost = Object.fromEntries(Object.entries(SPEED.result.ms).slice(1).filter(([, v]) => v.mean > 0).map(([k, v]) => [k.replace('without ', ''), won(v.mean)]));
    return `Done: ${Math.round(1000 / all)} fps with everything you have on`;
  }
  async function saveReport(onProgress = null) {
    const glows = fxGlows();
    let shot;
    try { shot = await cubeShot(30000, onProgress); } catch (e) { shot = { error: String(e) }; }
    const want = /^ps_\d+_vis|vis ssr trace|winter glass|vis cube ibl/;
    const shaders = [...fx.shaders].map(([hash, x]) => ({ hash, label: x.label, lines: x.code.split('\n').length }));
    const sources = {};
    const used = new Set(glows.list.flatMap((g) => [g.vs, g.fs]).map((x) => String(x).split(' ').pop()));
    for (const [hash, x] of fx.shaders) {
      if (want.test(String(x.label)) && /ibl_coat|in_garage|coat_|ssr|glass|blur_face/.test(x.code) || used.has(hash)) sources[`${x.label} ${hash}`] = x.code;
    }
    const out = { version: GM_VERSION, loading: { now: Math.round(performance.now()), late: LATE.on, wanted: LATE.wanted, ready: LATE.ready, failed: LATE.failed, preparing: [...LATE.busy][0]?.label ?? null, ...LOAD }, tune: TUNE.ssr, speakers: { ...SPK.log, music: SPK.music }, cubeShot: shot, lightLog: lightLogData(), speed: SPEED.result, resources: SSR.ver, shadows: SM.log, smoke: { ...FX.log, volume: { state: VOL.state, error: VOL.error, draws: VOL.draws, maps: VOL.maps, air: VOL.air, puffs: VOL.puffs, ...VOL.log, neonSheets: VOL.sheets, neonSeen: VOL.neonSeen, flushes: VOL.lastFlushes }, puffs: [...FX.groups.values()] }, neon: { roadBelowCar: LIGHT.road?.[0], lightAboveRoad: LIGHT.road?.[1] }, glows, ssr: SSR.log, live: !!ssrCurrentRes(), gpuErrors: SSR.fault, ua: navigator.userAgent, cube: fx.cubeInfo(),
      page: document.querySelector('script[src*="main.js"]')?.src, shaderCount: fx.shaders.size, patchLog: fx.patchState(), shaders, sources };
    saveJson('u2fx-report.json', out);
    const msg = shot.faces ? `Report saved, cubemap captured ${Math.round(shot.filled * 100)}%` : 'Report saved, but no cubemap captured';
    console.log(`[u2fx] ${msg}`);
    return msg;
  }
  const PROBE_BYTES = 16384;      // the part read back for the check
  const LIGHT_AT = 11792 * 16;    // light readings: 384 cubemap samples, 16 totals, 64 panel samples
  const LIGHT_BYTES = 464 * 16;
  const PROBE_ALL = LIGHT_AT + LIGHT_BYTES + 69 * 16;   // then the light at other cars

  if (typeof window === 'undefined') { globalThis.__u2fxTest = { cubeErr, cubeSamples, CUBE, PATCHES, TUNE, applyPatches }; return; }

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
    patchLog: [],
    disabled: new Set(ls(OFF_KEY, '[]')),
    overrides: ls(OVERRIDE_KEY, '{}'),
    PATCHES, TUNE,

    // What became of every patch, including those whose shader the game hasn't made (or has renamed)
    patchState() {
      const missing = PATCHES.filter((p) => !this.patchLog.some((r) => r.id === p.id && r.shader === p.label));
      return [...this.patchLog, ...missing.map((p) => ({ shader: p.label, id: p.id, status: 'shader not seen' }))];
    },
    status() { console.table(this.patchState()); },
    shadowLog: () => ({ ...SM.log, vertex: SM.log.vertex ? `${SM.log.vertex.length} characters` : null }),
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

    table() {
      console.table([...this.shaders].map(([h, s]) => ({ hash: h, label: s.label, lines: s.code.split('\n').length })));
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
  });

  // ---- compare: your tweaks against the original game or a saved preset ----------
  // The game's own pipelines are kept next to the patched ones, so "original" really is the unmodded shader. For a split
  // screen every patched draw is made twice, each clipped to its own side. 0 = your tweaks, 1 = the other side, 2 = split.
  const PRESET_KEY = 'u2fx.preset';          // the only one there was before v0.85
  const PRESETS_KEY = 'u2fx.presets';
  const CMP = {
    mode: 0, with: 'original', at: 0.5,
    list: [], used: null, before: null,        // saved presets { id, name, at, car, carName, placed, theirs, ssr }, the last one used, and the look before that
    pick: null,                                // the one being compared with
    get preset() { return this.list.find((p) => p.id === this.pick) ?? null; },
    code: new WeakMap(),        // patched GPUShaderModule -> the game's own descriptor of it
    recs: new Map(),            // patched pipeline -> { dev, desc, label, orig, state }
    waiting: 0, failed: 0,
    cur: null, pass: null,      // while splitting: how to draw the other side, and in which pass
    whole(what) { return this.mode === 1 && this.with === what; },
    // Settings for the two buffers: yours, and the preset while it's being compared
    // As the switches leave them. Asked for many times per picture, so kept until ssrPush says something changed
    sets() { return (this.now ??= [switched(TUNE.ssr), this.mode && this.with === 'preset' && this.preset ? switched(this.live(this.preset)) : null]); },
    fits(p) { return p.car === car.model || (!!p.carName && p.carName === car.name); },
    // What a preset looks like here and now. A debug view applies to both sides. Lamps belong to the car the preset was saved in, so on
    // another car they stay yours. From someone else's preset the switches and ray steps are left out: those depend on the computer
    live(p) {
      const now = SPEED.mine ?? TUNE.ssr;
      const own = !this.fits(p) ? lampKeys() : p.placed === false ? lampKeys().filter((k) => BULB_KEY.test(k)) : [];
      if (p.theirs) own.push('steps', ...Object.keys(SWITCHES));
      return { ...SSR_DEFAULTS, ...p.ssr, ...Object.fromEntries(['debug', ...own].map((k) => [k, now[k]])) };
    },
    changed(p) { const now = SPEED.mine ?? TUNE.ssr, was = this.live(p); return Object.keys(SSR_DEFAULTS).filter((k) => was[k] !== now[k]).length; },
    side(mode) { return this.mode === mode ? this.sets()[1] : null; },
  };
  // ---- saved presets, and the files to share them ----
  const presetName = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const shortText = (s) => (typeof s === 'string' && s ? s.slice(0, 80) : null);
  let presetIds = 0;
  function presetMake(o) {           // from the saved list or a file: keep only what we know
    if (!o || typeof o !== 'object' || !o.ssr || typeof o.ssr !== 'object') return null;
    return { id: shortText(o.id) ?? `${Date.now().toString(36)}-${(++presetIds).toString(36)}-${Math.random().toString(36).slice(2, 8)}`, name: presetName(o.name) || 'Preset',
      at: Number.isFinite(o.at) ? o.at : null, car: o.car == null ? null : String(o.car).slice(0, 80), carName: shortText(o.carName), placed: o.placed !== false, theirs: !!o.theirs,
      ssr: { ...ssrClean(o.ssr), debug: 0 } };
  }
  function presetsRead() {           // again before every change: the game may be open in a second tab
    try {
      const all = localStorage.getItem(PRESETS_KEY);
      if (all !== null) {
        const o = JSON.parse(all);
        CMP.list = (Array.isArray(o.list) ? o.list : []).map(presetMake).filter(Boolean);
        CMP.used = o.used ?? null;
        return;
      }
      const old = JSON.parse(localStorage.getItem(PRESET_KEY) || 'null');
      if (old?.ssr) { const p = presetMake({ ...old, id: 'first', name: 'My preset' }); CMP.list = [p]; CMP.used = p.id; }
    } catch { /* ignore */ }
  }
  presetsRead();
  // Changes the list and saves it. If the browser won't keep it, nothing changes
  function presetsChange(act) {
    presetsRead();
    const was = [CMP.list, CMP.used];
    CMP.list = CMP.list.map((p) => ({ ...p }));
    const done = act();
    try { localStorage.setItem(PRESETS_KEY, JSON.stringify({ list: CMP.list, used: CMP.used })); } catch { [CMP.list, CMP.used] = was; return 'The browser has no room left, nothing was saved'; }
    if (!CMP.preset) { CMP.pick = null; if (CMP.with === 'preset') { CMP.with = 'original'; CMP.mode = 0; } }
    ssrPush();
    return done;
  }
  function presetFree(name) {        // "Night", "Night (2)", ...
    const base = presetName(name) || 'Preset', has = (n) => CMP.list.some((p) => p.name.toLowerCase() === n.toLowerCase());
    let n = base;
    for (let i = 2; has(n); i++) n = `${base} (${i})`;
    return n;
  }
  const presetNow = () => ({ at: Date.now(), car: car.model, carName: car.name, placed: bulbsPlaced(), theirs: false, ssr: { ...(SPEED.mine ?? TUNE.ssr), debug: 0 } });
  const presetGet = (id) => CMP.list.find((p) => p.id === id);
  function presetSave(name, id) {    // with an id: replaces that one's settings
    return presetsChange(() => {
      const old = id && presetGet(id);
      if (id && !old) return 'That preset is gone';
      if (old) { Object.assign(old, presetNow()); CMP.used = old.id; return `"${old.name}" now has your current look`; }
      const p = presetMake({ ...presetNow(), name: presetFree(name || 'My preset') });
      CMP.list.push(p);
      CMP.used = p.id;
      return `Saved as "${p.name}"`;
    });
  }
  const presetRename = (id, name) => presetsChange(() => {
    const p = presetGet(id);
    if (!p || !presetName(name) || presetName(name) === p.name) return '';
    p.name = '';                     // its own old name isn't taken
    p.name = presetFree(name);
    return `Renamed to "${p.name}"`;
  });
  const presetDelete = (id) => presetsChange(() => {
    const p = presetGet(id);
    CMP.list = CMP.list.filter((x) => x !== p);
    if (CMP.used === id) CMP.used = null;
    return p ? `"${p.name}" deleted` : '';
  });
  function presetApply(p) {          // only what differs, so bulbs nobody placed don't count as placed
    const to = CMP.live(p);
    fx.ssrSet(Object.fromEntries(Object.entries(to).filter(([k, v]) => TUNE.ssr[k] !== v)), true);
  }
  function presetUse(id) {
    if (SPEED.on) return '';
    presetsRead();
    const p = presetGet(id ?? CMP.used) ?? (id ? null : CMP.list[0]);
    if (!p) return 'That preset is gone';
    const before = { ...presetNow(), placed: true, used: CMP.used };
    if (CMP.changed(p)) CMP.before = before;
    presetsChange(() => { CMP.used = p.id; });
    presetApply(p);
    return `Using "${p.name}"`;
  }
  function presetBack() {
    const b = CMP.before;
    if (!b || SPEED.on) return '';
    CMP.before = null;
    presetsChange(() => { CMP.used = CMP.list.some((p) => p.id === b.used) ? b.used : null; });
    presetApply(b);
    return 'Back to the look you had before';
  }
  // One preset, or all of them without an id
  function presetShare(id) {
    presetsRead();
    const list = id ? CMP.list.filter((p) => p.id === id) : CMP.list;
    if (!list.length) return 'Nothing to save';
    const slug = (id ? list[0].name : 'all presets').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'preset';
    saveJson(`u2fx-${slug}.json`, { kind: 'u2fx presets', version: GM_VERSION, presets: list.map(({ name, at, car: c, carName, placed, ssr }) => ({ name, at, car: c, carName, placed, ssr })) });
    return `Downloaded u2fx-${slug}.json`;
  }
  // Files from "Share" and from "Export my settings". Numbers far beyond anything a slider can reach are left out
  function presetImport(str) {
    let o;
    try { o = JSON.parse(str); } catch { return 'That file can\'t be read. Pick a U2FX preset file (.json).'; }
    const found = o?.kind === 'u2fx presets' && Array.isArray(o.presets) ? o.presets
      : o?.kind === 'u2fx settings' ? [{ name: `Settings${shortText(o.car) ? ', ' + shortText(o.car) : ''}`, carName: o.car, ssr: o.ssr }] : null;
    const list = (found ?? []).slice(0, 100).map((p) => presetMake({ ...p, id: null, theirs: true })).filter(Boolean);
    for (const p of list) for (const [k, v] of Object.entries(p.ssr)) if (Math.abs(v) > 1000) delete p.ssr[k];
    if (!list.some((p) => Object.keys(p.ssr).length > 1)) return 'There are no U2FX presets in that file.';
    return presetsChange(() => {
      const same = (a, b) => Object.keys(SSR_DEFAULTS).every((k) => (a.ssr[k] ?? SSR_DEFAULTS[k]) === (b.ssr[k] ?? SSR_DEFAULTS[k]));
      const add = list.filter((p) => !CMP.list.some((q) => q.name === p.name && q.carName === p.carName && same(p, q)));
      for (const p of add) { p.name = presetFree(p.name); CMP.list.push(p); }
      return !add.length ? (list.length === 1 ? `You already have "${list[0].name}"` : 'You already have all of these')
        : add.length === 1 ? `Added "${add[0].name}". Press Use to try it.` : `Added ${add.length} presets`;
    });
  }
  function cmpNote(pipe, dev, desc, late) {    // called for every pipeline the game makes
    const fm = desc?.fragment?.module;
    const own = fm && CMP.code.get(fm);
    if (!own) return;
    const rec = { dev, desc: { ...desc }, own, label: own.label, orig: null, state: 0 };
    if (late) { rec.orig = pipe; rec.state = 1; rec.late = { desc: late, pipe: null, state: 0 }; }     // the game got its own version, ours follows
    CMP.recs.set(pipe, rec);
    if (CMP.mode && CMP.with === 'original') cmpOrig(rec);
  }
  function cmpOrig(rec) {                      // make the game's own version of a pipeline
    if (rec.state) return;
    rec.state = 1;
    CMP.waiting++;
    const { dev, desc, own } = rec;
    const mod = (CMP.mods ??= new WeakMap()).get(own) ?? origCreateShaderModule.call(dev, own);
    CMP.mods.set(own, mod);
    const swap = (st) => (st?.module === desc.fragment.module ? { ...st, module: mod } : st);
    origCreateRenderPipelineAsync.call(dev, { ...desc, vertex: swap(desc.vertex), fragment: swap(desc.fragment) }).then(
      (p) => { rec.orig = p; }, (e) => { CMP.failed++; console.error('[u2fx] original version of', rec.label, 'failed:', e?.message ?? e); },
    ).finally(() => { CMP.waiting--; });
  }
  function cmpSet({ mode, with: other, at, id } = {}) {
    if (other === 'preset') CMP.pick = (presetGet(id) ?? CMP.preset ?? presetGet(CMP.used) ?? CMP.list[0])?.id ?? null;
    if (other === 'original' || (other === 'preset' && CMP.preset)) CMP.with = other;
    if (mode === 0 || mode === 1 || mode === 2) CMP.mode = mode;
    if (Number.isFinite(at)) CMP.at = Math.min(0.95, Math.max(0.05, at));
    CMP.cur = null;
    if (CMP.mode && CMP.with === 'original') for (const rec of CMP.recs.values()) cmpOrig(rec);
    ssrPush();
  }
  // How the other side of the split draws with this pipeline: { pipe, i, bg }, or null if both sides are the same
  function cmpOther(rec, pipe, at, i, group) {
    if (CMP.mode !== 2 || !at || rec.label.startsWith('vis cube')) return null;     // the blurred cubemap is one picture for the whole screen
    if (!/^vis (composite|ssr)/.test(rec.label) && !(SSR.hist && at.w === SSR.hist.w && at.h === SSR.hist.h)) return null;
    const line = rec.label.startsWith('vis composite') ? 1 : 0;       // leaves a thin black line between the sides
    if (CMP.with === 'original') return rec.orig ? { pipe: rec.orig, back: pipe, line, at } : null;
    return group ? { pipe, back: null, line, at, i, bg: group(1), bgBack: group(0) } : null;
  }

  // ---- starting up in Firefox ----------------------------------------------------
  // There the game prepares its shaders one after another and nothing is kept from the last visit. Ours are much longer, so
  // the whole queue had to wait for them. Now the game gets its own versions right away, and ours are prepared next to that,
  // one at a time and only for what is really on screen. Each one takes over as soon as it's ready.
  // In Chrome the same for car paint only: until a version of the paint is ready the game draws that part with flat old paint.
  // Its own good paint takes well under a second, so that one fills in.
  const LATE = {
    on: /Firefox\//.test(navigator.userAgent),
    text: new WeakMap(),        // the game's module -> { desc: our version, tag, mod }
    queue: [], busy: new Set(), hold: [], wanted: 0, ready: 0, failed: 0,
    comp: false,                // a final picture of ours has been ready: later variants are made directly, so shadows don't blink off
  };
  const LOAD = { shader: null, car: null, inputs: null, pipes: [] };      // when things happened (ms since the page opened), for the report
  const loadMark = (k) => { LOAD[k] ??= Math.round(performance.now()); };
  const PAINT = { wanted: 0, ready: 0, failed: 0 };       // our car and final-picture shaders asked for so far, for the tuner's status line
  const loadPipe = (label, from, ok) => { if (LOAD.pipes.length < 300) LOAD.pipes.push({ label, at: Math.round(from), ms: Math.round(performance.now() - from), ...(ok ? {} : { failed: true }) }); };
  function lateMod(dev, own) {
    if (!own.mod) { own.mod = origCreateShaderModule.call(dev, own.desc); checkCompiled(own.mod, own.tag); }
    return own.mod;
  }
  function lateSwap(dev, desc, st) {
    const own = st && LATE.text.get(st.module);
    return own ? { ...st, module: lateMod(dev, own) } : st;
  }
  // What to hand to the browser now, and what to make later
  function latePlan(dev, desc, info) {
    const own = LATE.text.get(desc?.fragment?.module ?? desc?.compute?.module);
    if (!own) return info;
    if (desc.compute) return { ...info, desc: { ...info.desc, compute: lateSwap(dev, info.desc, info.desc.compute) } };
    if (desc.layout === 'auto' || (info.comp && LATE.comp)) {
      return { ...info, desc: { ...info.desc, vertex: lateSwap(dev, info.desc, info.desc.vertex), fragment: lateSwap(dev, info.desc, info.desc.fragment) }, now: true };
    }
    return { ...info, desc, late: info.desc };
  }
  const lateRank = (rec) => (rec.label.startsWith('vis composite') ? 0 : rec.label.startsWith('ps_') ? 1 : 2);
  const lateKey = (rec) => JSON.stringify(rec.late.desc.fragment?.constants ?? null);
  const lateKind = ({ desc }) => [Object.entries(desc.fragment?.constants ?? {}).map((x) => x.join('=')).join(' '), `${desc.fragment?.targets?.length ?? 0} targets`,
    desc.fragment?.targets?.[0]?.blend ? 'blended' : 'opaque', desc.depthStencil?.depthWriteEnabled ? 'depth' : 'no depth', `x${desc.multisample?.count ?? 1}`].join(', ');
  function lateWant(rec) {                     // it's being drawn (Chrome: the game asked for it): ours is needed
    rec.late.state = 1;
    rec.late.key = lateKey(rec);
    LATE.wanted++;
    LATE.queue.push(rec);
    latePump();
  }
  // Car paint takes over in one go once nothing is being prepared any more, so a car isn't half and half. Nothing waits longer than 15 s
  function lateShow() {
    const now = performance.now();
    const more = LATE.queue.length || LATE.busy.size;
    LATE.hold = LATE.hold.filter((h) => {
      if (more && now - h.at < 15000) return true;
      h.late.pipe = h.pipe;
      h.note.shown = Math.round(now);
      return false;
    });
    if (LATE.hold.length) setTimeout(lateShow, 1000);
  }
  function latePump() {
    LATE.queue.sort((a, b) => lateRank(a) - lateRank(b));
    while (LATE.busy.size < (LATE.on ? 1 : 2)) {
      // Two with the same code and constants: the second is nearly free once the first is done, so it waits
      const i = LATE.queue.findIndex((q) => ![...LATE.busy].some((x) => x.own === q.own && x.late.key === q.late.key));
      if (i < 0) return;
      const rec = LATE.queue.splice(i, 1)[0];
      LATE.busy.add(rec);
      lateMake(rec);
    }
  }
  function lateMake(rec) {
    const { dev, late } = rec, from = performance.now();
    const done = (ok) => {
      loadPipe(rec.label, from, ok);
      const note = LOAD.pipes[LOAD.pipes.length - 1];
      note.kind ??= lateKind(late);
      setTimeout(() => { LATE.busy.delete(rec); latePump(); if (LATE.hold.length && !LATE.queue.length && !LATE.busy.size) lateShow(); }, 50);     // lets a few pictures through in between
      return note;
    };
    const fail = (e) => {
      if (rec.desc.vertex && SPK.mods.get(rec.desc.vertex.module) === late.desc.vertex?.module) {      // once more without the speakers, so they can't cost you the paint
        spkFail(e?.message ?? e);
        late.desc = { ...late.desc, vertex: rec.desc.vertex };
        return void lateMake(rec);
      }
      late.state = 3; LATE.failed++; console.error('[u2fx] our version of', rec.label, 'failed, the game\'s own stays:', e?.message ?? e); done(false); };
    try {
      origCreateRenderPipelineAsync.call(dev, { ...late.desc, vertex: lateSwap(dev, late.desc, late.desc.vertex), fragment: lateSwap(dev, late.desc, late.desc.fragment) }).then((p) => {
        late.state = 2; LATE.ready++;
        if (lateRank(rec) === 0) LATE.comp = true;
        const note = done(true);
        if (LATE.on) { late.pipe = p; return; }
        LATE.hold.push({ late, pipe: p, at: performance.now(), note });
        if (LATE.hold.length === 1) setTimeout(lateShow, 1000);
      }, fail);
    } catch (e) { fail(e); }
  }

  // ---- car SSR plumbing state ------------------------------------------------
  const VISU_BYTES = 3264; // size of the VisU uniform we read (through the cubemap basis)
  const SSR = {
    dev: null,
    carModules: new WeakSet(),
    solid: new WeakSet(),       // car pipelines that write depth, so they hide what's behind them
    cuts: 0, cutAt: 0,          // full-size passes that started with empty depth: so far, and when the picture began
    layoutBGLs: new WeakMap(),  // GPUPipelineLayout -> [GPUBindGroupLayout]
    modInfo: new WeakMap(),     // GPUShaderModule -> { label, binds: [{ g, b, kind }] }
    layoutTags: new WeakMap(),  // GPUBindGroupLayout -> { label, binds: Map(binding -> kind) }
    parts: { U: null, hiz: null, pyr: null }, // latest captured { v, src, frame, n }
    declared: {},               // shader label -> kinds it declares (for ssrStatus)
    frame: 0,
    carPipes: new WeakMap(),    // GPURenderPipeline -> 'auto' | 'explicit' | 'plain'
    plainModules: new WeakSet(), // car shaders our patches didn't fit: drawn as the game made them, but still followed for shadows and smoke
    ver: 0,                     // bumps whenever a captured part changes
    cache: new WeakMap(), EXPL: {},
    bgl: null, sampler: null, params: null, paramsOff: null, dummy: null,
    fresh: true,                // the game finished a picture, so the next car it draws starts a new one
    gameFrame: -1e9,
    log: { carPipelines: 0, plainPipelines: 0, captured: 0, realBinds: 0, dummyBinds: 0, error: null },
  };

  // Dirt builds up over time (the script can't read speed); rain washes it visually in the shader.
  let dirtStart = performance.now();
  function ssrDirtNow(t) {
    if (!(t.dirtBuild > 0)) return t.dirt;
    return t.dirt * Math.min(1, (performance.now() - dirtStart) / (t.dirtBuild * 60000));
  }
  // Droplet animation clock (seconds); wraps hourly so the shader keeps sub-millisecond precision.
  const DROP_TIME_OFFSET = 504;   // byte offset of U2fxP.w.z
  const dropClock = () => (performance.now() / 1000) % 3600;
  const dropTimeBuf = new Float32Array(1);
  function dropTick() {
    dropTimeBuf[0] = dropClock();
    CMP.sets().forEach((t, i) => {
      if (!(t?.dropsMode > 0.5 || t?.dirt > 0)) return;      // rain washing the dirt off runs on this clock too
      SSR.dev.queue.writeBuffer(SSR.params[i], DROP_TIME_OFFSET, dropTimeBuf);
      SSR.dev.queue.writeBuffer(SSR.paramsOff[i], DROP_TIME_OFFSET, dropTimeBuf);
    });
  }
  function ssrParamData(t) {
    return new Float32Array([
      t.enabled, t.strength, t.gain, t.startOffset,
      t.maxDist, t.steps, t.thickness, t.maxCamDist,
      t.lod, t.cap, t.cubeGain, t.jitter,
      t.debug, t.stockRefl, t.reflGain, t.otherCars,
      t.scatter, t.scatterLod, t.scatterThresh, t.cubeScatter,
      t.peel, t.peelFreq, t.wave, t.waveFreq,
      t.under, t.underDepth, t.underLod, CUBE.shot ? 1 : 0,
      ssrDirtNow(t), t.dirtHeight, t.dirtScale, t.dirtRear,
      t.dropGain, t.dropsWind, t.otherEase, t.flakeGain,
      t.bounce, t.bounceSoft, t.bounceWide, t.horizon,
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
      t.dropsMode, t.dropsSize, t.dropsDensity, t.dropsLens,
      t.dropsRefl, t.dropsRun, t.dropsRunSpeed, t.dropsFar,
      t.dropsDry, t.dropsGlass, dropClock(), t.dropsDist,
      t.sceneLight, t.sceneRef, t.lampLight, t.sceneMin,
      ...lightRows(t, LIGHT.now),
      ...glowRows(t, LIGHT),
      t.neonBounce, t.dirtHaze, t.mud, t.mudSize,
      t.dirtShade, t.dirtRain, t.dirtWash > 0 ? 1 / (t.dirtWash * 60) : 0, 1 / (Math.max(t.dirtBuild, 1) * 60),
      t.headTex, t.headGlow, t.headRefl, t.headDepth,
      t.headPattern, t.headSize, t.headBend, t.headFilm,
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
        { binding: 0, visibility: F | GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
        { binding: 1, visibility: F, sampler: { type: 'filtering' } },
        { binding: 2, visibility: F, texture: { sampleType: 'unfilterable-float' } },
        { binding: 3, visibility: F, texture: { sampleType: 'float' } },
        { binding: 4, visibility: F, buffer: { type: 'uniform' } },
        { binding: 5, visibility: F, texture: { sampleType: 'unfilterable-float' } },
        { binding: 6, visibility: F, texture: { sampleType: 'unfilterable-float' } },
        { binding: 7, visibility: F, storageTexture: { access: 'write-only', format: 'rgba16float' } },
        { binding: 8, visibility: F, storageTexture: { access: 'write-only', format: 'rgba32float' } },
        { binding: 9, visibility: F, buffer: { type: 'storage' } },
        { binding: 10, visibility: F, buffer: { type: 'storage' } },
        { binding: 11, visibility: F | GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
      ],
    });
    SPK.buf = dev.createBuffer({ label: 'u2fx speakers', size: SPK_BYTES, usage: U.UNIFORM | U.STORAGE | U.COPY_DST | GPUBufferUsage.COPY_SRC });
    SSR.sampler = dev.createSampler({ label: 'u2fx ssr smp', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    // [your tweaks, the preset you compare with]
    SSR.params = [0, 1].map((i) => dev.createBuffer({ label: `u2fx ssr params ${i}`, size: 784, usage: U.UNIFORM | U.COPY_DST }));
    SSR.paramsOff = [0, 1].map((i) => dev.createBuffer({ label: `u2fx ssr params off ${i}`, size: 784, usage: U.UNIFORM | U.COPY_DST }));
    SSR.probe = dev.createBuffer({ label: 'u2fx cube probe', size: PROBE_ALL, usage: U.STORAGE | U.COPY_SRC | U.COPY_DST });
    SSR.dummyProbe = dev.createBuffer({ label: 'u2fx cube probe off', size: PROBE_ALL, usage: U.STORAGE });
    SSR.staging = [0, 1, 2, 3].map((i) => ({ busy: false, buf: dev.createBuffer({ label: `u2fx cube probe read ${i}`, size: PROBE_BYTES, usage: U.MAP_READ | U.COPY_DST }) }));
    ssrPush();
    // Dummy resources so car pipelines always have a valid group 3 (garage, menus, before SSR exists).
    const tex = () => dev.createTexture({ size: [1, 1], format: 'rgba16float', usage: T.TEXTURE_BINDING }).createView();
    SSR.dummy = { buf: dev.createBuffer({ size: VISU_BYTES, usage: U.UNIFORM }), off: 0, hiz: tex(), pyr: tex() };
    const st = (format) => dev.createTexture({ size: [1, 1], format, usage: T.TEXTURE_BINDING | T.STORAGE_BINDING }).createView();
    SSR.dummyHist = { inC: st('rgba16float'), inP: st('rgba32float'), outC: st('rgba16float'), outP: st('rgba32float'), facing: dev.createBuffer({ label: 'u2fx facing off', size: 32, usage: U.STORAGE }) };
  }

  // ---- reflection history textures (ping-pong at the car pass's render size) ----
  SSR.hist = null;      // { w, h, C: [view, view], P: [view, view], tex: [...] }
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
    const facing = SSR.dev.createBuffer({ label: 'u2fx facing', size: 16 + w * h * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    SSR.dev.queue.writeBuffer(facing, 0, new Uint32Array([w, h, 0, 0]));
    tex.push(facing);                                      // goes away with the textures
    SSR.hist = { w, h, tex, facing, C: [tex[0].createView(), tex[1].createView()], P: [tex[2].createView(), tex[3].createView()] };
    SSR.ver++;
    if (SM.dev) smBind();
    const enc = SSR.dev.createCommandEncoder({ label: 'u2fx hist clear' });
    ssrClearHist(enc, 0);
    ssrClearHist(enc, 1);
    SSR.dev.queue.submit([enc.finish()]);
  }
  function ssrClearHist(enc, i) {
    const z = { r: 0, g: 0, b: 0, a: 0 };
    origBeginRenderPass.call(enc, { label: 'u2fx hist clear', colorAttachments: [
      { view: SSR.hist.C[i], loadOp: 'clear', storeOp: 'store', clearValue: z },
      { view: SSR.hist.P[i], loadOp: 'clear', storeOp: 'store', clearValue: z },
    ] }).end();
  }
  // Everything the script does once per frame of the GAME, in one command list sent before the game's own. Called when the
  // game starts drawing cars for a new picture; the browser's clock runs at another speed, so it's only the fallback.
  function gameFrame() {
    SSR.gameFrame = SSR.frame;
    if (!SSR.dev || SSR.allOff || CMP.whole('original')) return;
    SM.log.frames++;
    dropTick();
    spkTick();
    const enc = SSR.dev.createCommandEncoder({ label: 'u2fx frame' });
    if (SSR.hist) {                       // swap history: last frame's output becomes this frame's input
      SSR.parity = 1 - SSR.parity;
      ssrClearHist(enc, 1 - SSR.parity);
      enc.clearBuffer(SSR.hist.facing, 16);
    }
    const after = lightTick(enc);
    carLightTick(enc);
    SSR.dev.queue.submit([enc.finish()]);
    after?.();
    cubeTick();
  }
  function ssrHistViews(par) {
    if (!SSR.hist) return SSR.dummyHist;
    return { inC: SSR.hist.C[par], inP: SSR.hist.P[par], outC: SSR.hist.C[1 - par], outP: SSR.hist.P[1 - par], facing: SSR.hist.facing };
  }

  function ssrMakeBG(layout, r, paramsBuf, h, probe = SSR.dummyProbe) {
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
        { binding: 9, resource: { buffer: probe } },
        { binding: 10, resource: { buffer: h.facing } },
        { binding: 11, resource: { buffer: SPK.buf } },
      ],
    });
  }

  // Returns the bind group to put in slot 3 for this car pipeline.
  // The first real bind group per layout is validated asynchronously; until it
  // passes we bind the dummy (SSR off), and if it fails we stay on the dummy.
  function ssrBindGroup(pipe, kind, useHist, set = 0) {       // set: 0 = your tweaks, 1 = the preset
    const key = kind === 'explicit' ? SSR.EXPL : pipe;
    let c = SSR.cache.get(key);
    if (!c) {
      const layout = kind === 'explicit' ? SSR.bgl : pipe.getBindGroupLayout(3);
      c = { layout, dummyBG: SSR.paramsOff.map((b) => ssrMakeBG(layout, SSR.dummy, b, SSR.dummyHist)), realBG: null, realVer: -1, trust: undefined, testing: false, failVer: -1 };
      SSR.cache.set(key, c);
    }
    const R = ssrCurrentRes();
    const ver = SSR.ver;            // goes up with every new input or history texture
    if (!R || c.failVer === ver || SSR.allOff) { SSR.log.dummyBinds++; return c.dummyBG[set]; }
    const makeAll = () => SSR.params.map((b) => [
      ...[0, 1].map((par) => ssrMakeBG(c.layout, R, b, ssrHistViews(par), SSR.probe)),
      ...[0, 1].map((par) => ssrMakeBG(c.layout, R, b, { ...ssrHistViews(par), facing: SSR.dummyHist.facing }, SSR.probe)),     // parts that don't write depth
      ssrMakeBG(c.layout, R, b, SSR.dummyHist),               // passes that aren't the main view
    ]);
    if (c.realVer !== ver) {
      if (c.trust === undefined) {
        if (c.testing) { SSR.log.dummyBinds++; return c.dummyBG[set]; }
        c.testing = true;
        SSR.dev.pushErrorScope('validation');
        c.realBG = makeAll();
        c.realVer = ver;
        const testedVer = ver;
        SSR.dev.popErrorScope().then((err) => {
          c.testing = false;
          if (err) {
            c.failVer = testedVer; c.realVer = -1;   // retried automatically if a different input gets captured
            SSR.log.error = err.message;
            console.error('[u2fx] car SSR bind group rejected (will retry on new inputs):', err.message);
          } else { c.trust = true; console.log('[u2fx] car SSR live'); }
        });
        SSR.log.dummyBinds++;
        return c.dummyBG[set];
      }
      c.realBG = makeAll();
      c.realVer = ver;
    }
    if (c.trust) { SSR.log.realBinds++; return c.realBG[set][useHist ? SSR.parity + (SSR.solid.has(pipe) ? 0 : 2) : 4]; }
    SSR.log.dummyBinds++;
    return c.dummyBG[set];
  }

  // ---- car shadow maps ---------------------------------------------------------
  // The car's own draw calls are noted while the game draws its main view, then repeated once from the lights' point of
  // view. Everything stays on the GPU: a small compute step picks the lights and cars, nothing is read back.
  const SM_SETUP_WGSL = CAR_SSR_WGSL.slice(0, CAR_SSR_WGSL.indexOf('@group(3) @binding(0)')) + SM_STRUCTS + /* wgsl */ `
@group(0) @binding(0) var<uniform> U2V: U2fxVis;
@group(0) @binding(1) var<storage, read_write> S: U2fxTiles;
const W = vec3f(0.299, 0.587, 0.114);
@compute @workgroup_size(1) fn main() {
  let cam0 = vec3f(S.v0.w, S.v1.w, S.v2.w);                                    // the camera when the last maps were drawn
  let fresh = S.h.x >= 0.0 && (U2V.misc.x - S.h.x + 65536.0) % 65536.0 < 30.0;
  S.h = vec4f(U2V.misc.x, 0.0, S.h.z, 0.0);
  let reach = max(S.h.z, 0.5);
  S.v0 = vec4f(U2V.view[0].xyz, U2V.cam.x);
  S.v1 = vec4f(U2V.view[1].xyz, U2V.cam.y);
  S.v2 = vec4f(U2V.view[2].xyz, U2V.cam.z);
  S.p = vec4f(1.0 / U2V.pad[0].x, 1.0 / U2V.pad[1].y, U2V.pad[2].x, U2V.pad[2].y);
  if ((U2V.counts.x & 512u) == 0u || U2V.env0.w >= 0.5) {                      // only out in the world, at night
    for (var k = 0u; k < ${SM_N}u; k++) { S.t[k].m = vec4f(0.0); }
    return;
  }
  // Lamp memory: match the game's list by position, keep what's missing for lampHold seconds, then fade it over lampFade
  let dt = clamp(U2V.padHdr.z, 0.002, 0.1);
  let now = min(U2V.counts.w, 16u);
  var used = 0u;
  var known = 0u;
  for (var turn = 0u; turn < 2u; turn++) {                                     // first the lamps we know, then new ones take the least useful places
    for (var j = 0u; j < now; j++) {
      if ((known & (1u << j)) != 0u) { continue; }
      let L = U2V.lamps[j];
      var at = ${SM_LAMPS}u;
      var near = 1.0;
      var free = 0u;
      var least = 1e9;
      for (var i = 0u; i < ${SM_LAMPS}u; i++) {
        if ((used & (1u << i)) != 0u) { continue; }
        let M = S.l[i];
        let d = length(M.pr.xyz - L.pr.xyz);
        if (M.cd.w > 0.0 && d < near) { near = d; at = i; }
        let keep = M.cd.w / (1.0 + 0.02 * length(M.pr.xyz - U2V.cam.xyz));     // of the lamps that are gone, the furthest goes first
        if (keep < least) { least = keep; free = i; }
      }
      if (at < ${SM_LAMPS}u) {
        let old = S.l[at].cd;
        let k = select(1.0 - exp(-dt), 1.0, dot(L.cd.rgb, W) >= dot(old.rgb, W));     // the game may dim a lamp just before it drops it
        S.l[at] = U2fxMem(L.pr, vec4f(mix(old.rgb, L.cd.rgb, k), min(old.w + dt / 0.35, 1.0)), vec4f(0.0));
      } else if (turn == 1u) {
        at = free;
        S.l[at] = U2fxMem(L.pr, vec4f(L.cd.rgb, min(dt / 0.35, 1.0)), vec4f(0.0));
      } else { continue; }
      used |= 1u << at;
      known |= 1u << j;
    }
  }
  for (var i = 0u; i < ${SM_LAMPS}u; i++) {
    if ((used & (1u << i)) != 0u || S.l[i].cd.w <= 0.0) { continue; }
    let v = S.l[i].pr.xyz - U2V.cam.xyz;
    let s = (U2V.view * vec4f(v, 0.0)).xyz;
    let seen = s.z > 0.0 && abs(s.x) * U2V.pad[0].x < s.z * 0.95 && abs(s.y) * U2V.pad[1].y < s.z * 0.95;
    let close = !seen && S.g.y > 0.0 && length(v) < 60.0;                      // it only left the picture; a street lamp is still there
    let gone = S.l[i].m.x + select(dt, dt * 0.2, close);
    S.l[i].m.x = gone;
    let away = length(v) > 120.0;                    // moved elsewhere (reset, new race)
    if (away) { S.l[i].cd.w = 0.0; }
    else if (gone > S.g.y) { S.l[i].cd.w = max(S.l[i].cd.w - select(dt, dt * 0.4, close) / max(S.g.z, 0.05), 0.0); }
  }
  // Which pair (car, light) each slot held last time. Cars and headlights are found again by where they were
  var held: array<vec2u, ${SM_N}>;                                               // car + 1, light + 1; 0 = free
  for (var k = 0u; k < ${SM_N}u; k++) {
    let T = S.t[k];
    if (!fresh || T.m.z <= 0.0 || T.m.y < 0.5) { S.t[k].m = vec4f(0.0); continue; }
    let o = T.o.xyz + cam0;
    let c = T.c.xyz + cam0;
    var h = vec2u(0u);
    var near = 4.0;
    for (var i = 0u; i < min(U2V.coverMeta.z, 12u); i++) {
      let d = length(U2V.cars[i].posW.xyz - c);
      if (U2V.cars[i].fwdL.w >= 0.5 && d < near) { near = d; h.x = i + 1u; }
    }
    let j = u32(T.m.y + 0.5);
    if (j <= ${SM_LAMPS}u) {
      if (S.l[j - 1u].cd.w > 0.0 && length(S.l[j - 1u].pr.xyz - o) < 1.5) { h.y = j; }
    } else {
      near = 4.0;
      for (var i = 0u; i < min(U2V.counts.z, 8u); i++) {
        let d = length(U2V.beams[i].org.xyz - o);
        if (d < near) { near = d; h.y = ${SM_LAMPS + 1}u + i; }
      }
    }
    for (var i = 0u; i < k; i++) { if (all(held[i] == h)) { h.y = 0u; } }
    if (h.x == 0u || h.y == 0u) { S.t[k].m = vec4f(0.0); } else { held[k] = h; }
  }
  var best: array<vec4f, ${SM_N}>;                                               // the most useful pairs with a lamp: score, car, light
  var bestb: array<vec4f, ${SM_BEAMS}>;                                               // same for headlights, which only get a few places
  let nc = min(U2V.coverMeta.z, 12u);
  for (var i = 0u; i < nc; i++) {
    let C = U2V.cars[i];
    if (C.fwdL.w < 0.5) { continue; }
    let R = max(C.fwdL.w * 1.12 + 0.35, 2.7);
    let own = U2V.carPos.w > 0.0 && length(C.posW.xyz - U2V.carPos.xyz) < 1.5;
    let away = C.posW.xyz - U2V.cam.xyz;
    let far = dot(away, away);
    if (far > 4900.0) { continue; }
    let worth = select(1.0, 3.0, own) / (1.0 + far / 300.0);
    for (var j = 0u; j < ${SM_LAMPS + 8}u; j++) {
      var score = 0.0;
      if (j < ${SM_LAMPS}u) {
        let L = S.l[j];
        if (L.cd.w <= 0.0) { continue; }
        let v = L.pr.xyz - C.posW.xyz;
        let d = length(v);
        let r = min(clamp(L.pr.w * 0.72, 10.0, 32.0) * reach, 60.0);
        if (d >= r || d < R * 1.1 || v.z <= 0.0) { continue; }
        score = L.cd.w * dot(L.cd.rgb, W) * (1.0 - smoothstep(r * 0.35, r, d)) / (1.0 + d * d * 0.015 / (reach * reach)) * smoothstep(0.0, 0.35, v.z * reach / d) * v.z / d;
      } else {
        if (j - ${SM_LAMPS}u >= min(U2V.counts.z, 8u)) { continue; }
        let B = U2V.beams[j - ${SM_LAMPS}u];
        let q = B.m * vec4f(C.posW.xyz, 1.0);
        if (q.w < R || q.w > 45.0 || length(B.org.xyz - C.posW.xyz) < R * 1.1) { continue; }   // too close = the car carrying the light
        score = dot(B.col.rgb, W) * (1.0 - smoothstep(0.7, 1.3, length(q.xy / q.w))) / (1.0 + q.w * q.w / 121.0);
      }
      score *= worth;
      if (!(score > 0.002)) { continue; }
      for (var k = 0u; k < ${SM_N}u; k++) { if (all(held[k] == vec2u(i + 1u, j + 1u))) { score *= 1.5; } }     // no swapping back and forth
      var x = vec4f(score, f32(i), f32(j), 0.0);
      if (j < ${SM_LAMPS}u) {
        for (var k = 0u; k < ${SM_N}u; k++) { if (x.x > best[k].x) { let y = best[k]; best[k] = x; x = y; } }
      } else {
        for (var k = 0u; k < ${SM_BEAMS}u; k++) { if (x.x > bestb[k].x) { let y = bestb[k]; bestb[k] = x; x = y; } }
      }
    }
  }
  var want: array<vec4f, ${SM_N}>;
  var nw = 0u;
  for (var k = 0u; k < ${SM_BEAMS}u; k++) { if (bestb[k].x > 0.0) { want[nw] = bestb[k]; nw++; } }
  for (var k = 0u; k < ${SM_N}u && nw < ${SM_N}u; k++) { if (best[k].x > 0.0) { want[nw] = best[k]; nw++; } }
  // A slot in use fades in or out; a new pair has to wait until one is free, so no shadow is ever cut off for another
  var show: array<f32, ${SM_N}>;
  for (var k = 0u; k < ${SM_N}u; k++) {
    if (held[k].x == 0u) { continue; }
    var there = false;
    for (var i = 0u; i < nw; i++) {
      if (all(held[k] == vec2u(want[i].yz) + 1u)) { there = true; show[k] = saturate((want[i].x - 0.002) / 0.006); want[i].x = 0.0; }
    }
    let was = S.t[k].m.z;
    if (there) { S.t[k].m.z = min(was + dt / 0.3, 1.0); } else { S.t[k].m.z = was - dt / 0.6; show[k] = 1.0; }
    if (S.t[k].m.z <= 0.0) { held[k] = vec2u(0u); }
  }
  for (var i = 0u; i < nw; i++) {
    if (want[i].x <= 0.0) { continue; }
    for (var k = 0u; k < ${SM_N}u; k++) {
      if (held[k].x != 0u) { continue; }
      held[k] = vec2u(want[i].yz) + 1u;
      S.t[k].m.z = min(dt / 0.3, 1.0);
      show[k] = saturate((want[i].x - 0.002) / 0.006);
      break;
    }
  }
  var n = 0u;
  for (var k = 0u; k < ${SM_N}u; k++) {
    if (held[k].x == 0u) { S.t[k].m = vec4f(0.0); continue; }
    let C = U2V.cars[held[k].x - 1u];
    let j = held[k].y - 1u;
    var at = vec3f(0.0);
    var size = 0.4;
    if (j < ${SM_LAMPS}u) { at = S.l[j].pr.xyz; } else { at = U2V.beams[j - ${SM_LAMPS}u].org.xyz; size = 0.12; }
    let R = max(C.fwdL.w * 1.12 + 0.35, 2.7);
    let c = C.posW.xyz - U2V.cam.xyz;
    let o = at - U2V.cam.xyz;
    let D = length(c - o);
    if (D < R * 1.05) { S.t[k].m = vec4f(0.0); continue; }                     // the light is inside the car's own space
    let l = (c - o) / D;
    let sg = select(-1.0, 1.0, l.z >= 0.0);
    let a = -1.0 / (sg + l.z);
    let e = l.x * l.y * a;
    let r = vec3f(1.0 + sg * l.x * l.x * a, sg * e, -sg * l.x);
    let u = vec3f(e, sg + l.y * l.y * a, -l.y);
    let z = S.t[k].m.z;
    S.t[k] = U2fxTile(vec4f(o, size), vec4f(r, sqrt(max(D * D - R * R, 0.01)) / R), vec4f(u, max(D - R, 0.2)), vec4f(l, D + R), vec4f(c, R),
      vec4f(max(z * z * (3.0 - 2.0 * z) * show[k], 1e-4), f32(j + 1u), z, 0.0));
    n = k + 1u;
  }
  S.h.y = f32(n);
}
`;
  // The car's vertex shader, with its result turned from the camera's view to each light's. One instance = one light.
  function smVertex(code, entry) {
    const m = code.match(new RegExp(`@vertex\\s+fn\\s+${entry ?? '(?:vs_main|\\w+)'}\\s*\\(([^{]*?)\\)\\s*->\\s*VOut\\s*\\{`));
    if (!m || /@group\(1\)/.test(code) || /@location/.test(m[1])) return null;
    const args = [...m[1].matchAll(/@builtin\((\w+)\)\s*(\w+)\s*:\s*u32/g)];
    if (!args.length || args.some((a) => a[1] !== 'vertex_index' && a[1] !== 'instance_index')) return null;
    const own = `fn u2fx_car_vs(${args.map((a) => `${a[2]}: u32`).join(', ')}) -> VOut {`;
    return code.replace(m[0], () => own) + SM_STRUCTS + /* wgsl */ `
@group(1) @binding(0) var<storage, read> U2S: U2fxTiles;
struct U2fxShadowV { @builtin(position) pos: vec4f, @location(0) q: vec3f }
@vertex fn u2fx_shadow_vs(@builtin(vertex_index) u2fx_v: u32, @builtin(instance_index) u2fx_i: u32) -> U2fxShadowV {
  var o: U2fxShadowV;
  o.pos = vec4f(0.0, 0.0, -1.0, 1.0);                                          // clipped away
  let k = u2fx_i % ${SM_N}u;
  if (k >= u32(U2S.h.y) || U2S.t[k].m.x <= 0.0) { return o; }
  let c = u2fx_car_vs(${args.map((a) => (a[1] === 'vertex_index' ? 'u2fx_v' : `u2fx_i / ${SM_N}u`)).join(', ')}).pos;
  let v = vec3f((c.xy - U2S.p.zw * c.w) * U2S.p.xy, c.w);
  let p = vec3f(dot(U2S.v0.xyz, v), dot(U2S.v1.xyz, v), dot(U2S.v2.xyz, v));
  let T = U2S.t[k];
  if (length(p - T.c.xyz) > T.c.w * 1.6) { return o; }                         // another car
  let q = p - T.o.xyz;
  let z = dot(q, T.f.xyz);
  let xy = vec2f(dot(q, T.r.xyz), dot(q, T.u.xyz)) * T.r.w;
  let at = vec2f(f32(k % ${SM_COLS}u) * 2.0 + 1.0, f32(k / ${SM_COLS}u) * 2.0 + 1.0) * vec2f(${f(1 / SM_COLS)}, ${f(1 / SM_ROWS)});
  o.pos = vec4f(xy * vec2f(${f(1 / SM_COLS)}, ${f(1 / SM_ROWS)}) + vec2f(at.x - 1.0, 1.0 - at.y) * z, (z - T.u.w) * T.f.w / (T.f.w - T.u.w), z);
  o.q = vec3f(xy, z);
  return o;
}
@fragment fn u2fx_shadow_fs(i: U2fxShadowV) {
  if (any(abs(i.q.xy) > vec2f(i.q.z))) { discard; }                           // over the edge of this light's picture
}
`;
  }
  const SM = {
    vsCode: new WeakMap(),      // vertex GPUShaderModule -> its text
    pipes: new WeakMap(),       // the game's car pipeline -> { pipe } once ready, null if it can't be used
    mods: new WeakMap(),        // vertex GPUShaderModule -> { mod: our copy, made: pipelines using it }
    ids: new WeakMap(), nextId: 1,
    names: new WeakMap(),       // GPUShaderModule -> its label, for the report
    comp: new WeakSet(),        // final picture modules and pipelines reading the maps
    compPipes: new WeakSet(),
    on: false, off: false, mine: false, trust: undefined, fresh: true, frame: -1, ver: -1, pass: null, draws: [],
    log: { pipelines: 0, unusable: 0, draws: 0, maps: 0, frames: 0, pictures: 0, missed: 0, state: 'waiting for a car', error: null, vertex: null },
  };
  const smUsed = () => !SM.off && !fx.disabled.has('car-shadows');
  function smFail(msg) {
    SM.off = true;
    SM.on = false;
    SM.log.state = 'off after an error';
    SM.log.error = String(msg).slice(0, 600);
    console.error('[u2fx] car shadows switched off:', msg);
    try { SM.dev.queue.writeBuffer(SM.tiles, 0, new Float32Array([-1, 0, 0, 0])); } catch { /* ignore */ }
  }
  function smPush() {          // the shadow settings apply at once
    if (!SM.dev) return;
    const row = (t) => new Float32Array([t.lampShadows, t.headShadows, t.selfShade, t.shadowFill, t.glowWorld, t.lampHold, t.lampFade, t.debug, t.lampReach, t.smokeHide, t.smokeLight, t.selfAway ?? 0.6, t.edgeWidth ?? 6, t.edgeShine ?? 1.5, t.edgeSoft ?? 0.7, t.edgeFade ?? 14]);
    const own = row(CMP.side(1) ?? CMP.sets()[0]);                                   // one lamp memory for both sides
    SM.dev.queue.writeBuffer(SM.tiles, 80, own, 0, 8);
    SM.dev.queue.writeBuffer(SM.tiles, 8, own, 8, 1);
    SM.sets.forEach((b, i) => { const t = CMP.sets()[i]; if (t) SM.dev.queue.writeBuffer(b, 0, row(t)); });
  }
  function smBind() {          // what the final picture reads: shadows, settings, smoke
    SM.readBg = SM.sets.map((buffer) => origCreateBindGroup.call(SM.dev, { label: 'u2fx shadow read', layout: SM.readBgl, entries: [{ binding: 0, resource: { buffer: SM.tiles } }, { binding: 1, resource: { buffer: SM.depth } }, { binding: 2, resource: { buffer } }, { binding: 3, resource: { buffer: FX.buf ?? FX.none } }, { binding: 4, resource: { buffer: VOL.buf ?? FX.none } }, { binding: 5, resource: { buffer: SSR.hist?.facing ?? FX.none } }, { binding: 6, resource: { buffer: SSR.params?.[SM.sets.indexOf(buffer)] ?? SM.noLight } }] }));
  }
  function smInit(dev) {
    if (SM.dev) return;
    SM.dev = dev;
    const B = GPUBufferUsage, F = GPUShaderStage.FRAGMENT, V = GPUShaderStage.VERTEX, C = GPUShaderStage.COMPUTE;
    const ro = { type: 'read-only-storage' };
    SM.tiles = dev.createBuffer({ label: 'u2fx shadow tiles', size: 112 + 96 * SM_N + 48 * SM_LAMPS, usage: B.STORAGE | B.COPY_DST });
    SM.depth = dev.createBuffer({ label: 'u2fx shadow depth', size: SM_PX * SM_PX * SM_N * 4, usage: B.STORAGE | B.COPY_DST });
    SM.tex = dev.createTexture({ label: 'u2fx shadow map', size: [SM_PX * SM_COLS, SM_PX * SM_ROWS], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    SM.view = SM.tex.createView();
    SM.sets = [0, 1].map((i) => dev.createBuffer({ label: `u2fx shadow settings ${i}`, size: 64, usage: B.UNIFORM | B.COPY_DST }));
    smPush();
    SM.readBgl = dev.createBindGroupLayout({ label: 'u2fx shadow read', entries: [{ binding: 0, visibility: F, buffer: ro }, { binding: 1, visibility: F, buffer: ro }, { binding: 2, visibility: F, buffer: { type: 'uniform' } }, { binding: 3, visibility: F, buffer: ro }, { binding: 4, visibility: F, buffer: ro }, { binding: 5, visibility: F, buffer: ro }, { binding: 6, visibility: F, buffer: { type: 'uniform' } }] });
    SM.noLight = dev.createBuffer({ label: 'u2fx shadow no light', size: 784, usage: B.UNIFORM });
    FX.none = dev.createBuffer({ label: 'u2fx no smoke', size: 512, usage: B.STORAGE });
    smBind();
    SM.drawBgl = dev.createBindGroupLayout({ label: 'u2fx shadow draw', entries: [{ binding: 0, visibility: V, buffer: ro }] });
    SM.drawBg = origCreateBindGroup.call(dev, { label: 'u2fx shadow draw', layout: SM.drawBgl, entries: [{ binding: 0, resource: { buffer: SM.tiles } }] });
    SM.setupBgl = dev.createBindGroupLayout({ label: 'u2fx shadow setup', entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform' } }, { binding: 1, visibility: C, buffer: { type: 'storage' } }] });
    origCreateComputePipelineAsync.call(dev, {
      label: 'u2fx shadow setup',
      layout: origCreatePipelineLayout.call(dev, { label: 'u2fx shadow setup', bindGroupLayouts: [SM.setupBgl] }),
      compute: { module: dev.createShaderModule({ label: 'u2fx shadow setup', code: SM_SETUP_WGSL }), entryPoint: 'main' },
    }).then((p) => { SM.setup = p; }, (e) => smFail(e?.message ?? e));
    dev.addEventListener?.('uncapturederror', (ev) => {          // whatever a mistake of ours is about, that part stops at once, before the game gives up
      const msg = String(ev?.error?.message ?? '');
      if (/u2fx[ _]shadow/.test(msg) && !SM.off) smFail(msg);
      if (/u2fx speaker/.test(msg)) spkFail(msg);
      if (/u2fx smoke/.test(msg) && !FX.off) fxFail(msg);
      if (/u2fx volume/.test(msg) && !VOL.off) volFail(msg);
    });
  }
  // A copy of one of the game's car pipelines that only draws depth, for all lights at once
  function smCarPipe(dev, desc, pipe) {
    if (!smUsed() || SM.pipes.has(pipe)) return;
    SM.pipes.set(pipe, null);
    const ds = desc.depthStencil;
    const bgl0 = SSR.layoutBGLs.get(desc.layout)?.[0];
    const text = SM.vsCode.get(desc.vertex?.module);
    if (!ds?.depthWriteEnabled || [...(desc.fragment?.targets ?? [])].every((t) => t?.writeMask === 0)) return;     // see-through parts cast no shadow
    const code = text && smVertex(text, desc.vertex.entryPoint);
    SM.log.vertex ??= text ?? null;
    if (!code || !bgl0 || [...(desc.vertex.buffers ?? [])].length) { SM.log.unusable++; return; }
    smInit(dev);
    // Pipelines that differ only in how they colour the car draw the same shadow, so they share one
    let own = SM.mods.get(desc.vertex.module);
    if (!own) { own = { mod: dev.createShaderModule({ label: 'u2fx shadow car', code }), made: new Map() }; SM.mods.set(desc.vertex.module, own); }
    const { mod, made } = own;
    if (!SM.ids.has(bgl0)) SM.ids.set(bgl0, SM.nextId++);
    const { topology, stripIndexFormat, frontFace, unclippedDepth } = desc.primitive ?? {};
    const key = JSON.stringify([SM.ids.get(bgl0), topology, stripIndexFormat, frontFace, unclippedDepth, desc.vertex.entryPoint, desc.vertex.constants]);
    if (!made.has(key)) made.set(key, origCreateRenderPipelineAsync.call(dev, {
      label: 'u2fx shadow car',
      layout: origCreatePipelineLayout.call(dev, { label: 'u2fx shadow car', bindGroupLayouts: [bgl0, SM.drawBgl] }),
      vertex: { module: mod, entryPoint: 'u2fx_shadow_vs', ...(desc.vertex.constants ? { constants: desc.vertex.constants } : {}) },
      fragment: { module: mod, entryPoint: 'u2fx_shadow_fs', targets: [] },
      primitive: { ...(desc.primitive ?? {}), cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    }).then((p) => { SM.log.pipelines++; return p; }));
    made.get(key).then((p) => { SM.pipes.set(pipe, { pipe: p }); }, (e) => { SM.log.unusable++; SM.log.error = String(e?.message ?? e).slice(0, 600); console.error('[u2fx] shadow pipeline failed:', e?.message ?? e); });
  }
  // ---- speakers that move with the music -------------------------------------------------
  // The game has no label for speakers. Their cones are fans of triangles around one middle point, in a part with a surface kind of its own.
  // Every two seconds the small parts of your car are drawn once as points into a table on the graphics card (place -> how many triangles
  // meet there). A compute shader picks the fans, and flat square ones next to them. The car's vertex shader then pushes what lies within a
  // speaker's rim. Nothing of this comes back to the script. The beat is from the page's own audio feed (feeds.html), which carries levels only.
  const SPK_BYTES = 256 + 16 + 48 * 16 + 2048 + 512 + 512 + 16 + 2048, SPK_SLOTS = 16384;
  const SPK = {
    buf: null, dev: null, off: false, trust: undefined, at: 0, mods: new WeakMap(), pipes: new WeakMap(), ids: new WeakMap(), idn: 0, looked: new Map(), who: null, find: null, table: null, asked: 0,
    music: null, level: [0, 0], seen: 0, follow: [0, 1].map(() => ({ low: null, high: 0, env: 0 })), rest: true,
    log: { state: 'waiting for a car', pipelines: 0, unusable: 0, scans: 0, draws: 0, audio: 0, error: null },
  };
  function spkFail(msg) {
    if (SPK.off) return;
    SPK.off = true;
    SPK.log.state = 'off after an error';
    SPK.log.error = String(msg).slice(0, 600);
    console.error('[u2fx] speakers switched off:', msg);
    try { SSR.dev.queue.writeBuffer(SPK.buf, 0, new Float32Array(SPK_BYTES / 4)); } catch { /* ignore */ }
  }
  // Where the game's vertex shader has its point (v0) and normal (v1) and hasn't used them yet. null if it doesn't look as expected
  const SPK_AT = '  var oPos = vec4f(0.0, 0.0, 0.0, 1.0);\n';
  function spkFits(code) {
    return !!code && code.split(SPK_AT).length === 2 && code.includes('  oT5 = v0;') && /\bvar v0: vec4f;/.test(code) && /\bvar v1: vec4f;/.test(code) && !/@group\(3\)/.test(code)
      && [['34', 'x'], ['35', 'y'], ['36', 'z']].every(([k, c]) => code.includes(`dot((v0), (K.c[kb + ${k}u]))); oT2.${c} = e.${c};`));
  }
  // Parts of one car can have zero points of their own (the cones do, the rubber around them belongs to the body). So speakers are kept in a frame
  // all of them share: from the car's middle, forward, left and up along the part's own axes. The game keeps one half of a trunk and draws it again
  // mirrored for the other side, so an axis can point the other way there. m: the three rows that take a part's points to the world, seen from the camera
  const SPK_PLACE = /* wgsl */ `
struct U2fxPlace { off: vec3f, front: vec3f, own: bool, F: vec3f, S: vec3f, U: vec3f }      // off, front: in the shared frame. F, S, U: its directions in the part's own axes
fn u2fx_snap(v: vec3f) -> vec3f {                                              // the axis closest to it
  let a = abs(v);
  if (a.x >= a.y && a.x >= a.z) { return vec3f(select(1.0, -1.0, v.x < 0.0), 0.0, 0.0); }
  if (a.y >= a.z) { return vec3f(0.0, select(1.0, -1.0, v.y < 0.0), 0.0); }
  return vec3f(0.0, 0.0, select(1.0, -1.0, v.z < 0.0));
}
fn u2fx_to(at: U2fxPlace, v: vec3f) -> vec3f { return vec3f(dot(v, at.F), dot(v, at.S), dot(v, at.U)); }
fn u2fx_back(at: U2fxPlace, v: vec3f) -> vec3f { return at.F * v.x + at.S * v.y + at.U * v.z; }
fn u2fx_place(a: vec4f, b: vec4f, c: vec4f, car: vec4f, fwd: vec4f, cam: vec4f) -> U2fxPlace {
  let o = vec3f(a.w, b.w, c.w) - (car.xyz - cam.xyz);
  let f = normalize(vec3f(fwd.xy, 0.0) + vec3f(1e-6, 0.0, 0.0));
  let beside = abs(o.x * f.y - o.y * f.x);
  let front = a.xyz * f.x + b.xyz * f.y + c.xyz * f.z;
  let left = b.xyz * f.x - a.xyz * f.y;
  let F = u2fx_snap(front);
  let S = u2fx_snap(left - F * dot(left, F));
  let U = u2fx_snap(c.xyz - F * dot(c.xyz, F) - S * dot(c.xyz, S));
  var at = U2fxPlace(vec3f(0.0), vec3f(0.0), car.w > 0.0 && length(o) < 3.2 && beside < 0.55, F, S, U);      // wheels sit further out
  at.off = u2fx_to(at, a.xyz * o.x + b.xyz * o.y + c.xyz * o.z);
  at.front = u2fx_to(at, front);
  return at;
}
`;
  // What a model is, whatever its pose and wherever it's kept: the places on the texture of a few of its points. Points are numbered from 0 in every
  // object, so their numbers say nothing. Only for the game's shader as we know it; 0 = don't know
  const spkMesh = (code) => (code.includes('fn u2fx_mesh(') ? '' : code.includes('  let KH = bitcast<vec4u>(K.c[kb]);\n  let B = KH.z + vid * KH.x;') && code.includes('ldf2(B + 28u)') && code.includes('fn ld32(a: u32) -> u32 {') ? /* wgsl */ `
fn u2fx_mesh(iid: u32) -> u32 {
  let H = bitcast<vec4u>(K.c[iid & 0xFFFu]);
  var h = H.x * 2654435761u;
  let u0 = vec2u(ld32(H.z + 28u), ld32(H.z + 32u));
  var plain = true;                                                             // one spot of the texture all over: too many things look like that
  for (var k = 0u; k < 6u; k++) {
    let a = H.z + (k * k + k) / 2u * H.x + 28u;
    let q = vec2u(ld32(a), ld32(a + 4u));
    plain = plain && all(q == u0);
    h = (h ^ q.x) * 2246822519u; h = h ^ (h >> 15u);
    h = (h ^ q.y) * 3266489917u; h = h ^ (h >> 13u);
  }
  return select(max(h, 1u), 0u, plain);
}
` : '\nfn u2fx_mesh(iid: u32) -> u32 { return 0u; }\n');
  function spkVertex(dev, vertex) {
    const code = SM.vsCode.get(vertex?.module);
    if (SPK.off || fx.disabled.has('car-shadows') || !spkFits(code)) return vertex;
    let mod = SPK.mods.get(vertex.module);
    if (!mod) {
      mod = origCreateShaderModule.call(dev, { label: 'u2fx speaker car', code: code.replace(SPK_AT, () => `  u2fx_speak(&v0, &v1, K.c[kb + 34u], K.c[kb + 35u], K.c[kb + 36u], ${/fn vs_eval\(\w+: u32, (\w+): u32\)/.exec(code)?.[1] ?? '0u'});\n${SPK_AT}`).replace('  oT5 = v0;', '  oT5 = vec4f(v0.xyz, U2FX_SPK);') + spkMesh(code) + /* wgsl */ `
${SPK_WGSL}
struct U2fxSpkVis { a: array<vec4f, 204> }
@group(3) @binding(0) var<uniform> U2SV: U2fxSpkVis;
@group(3) @binding(11) var<uniform> U2SP: U2fxSpk;
var<private> U2FX_SPK: f32 = 0.75;                                             // told to the fragment shader: 2 on a cone, 0.5 not your car, 3 a person
${SPK_PLACE}
fn u2fx_speak(p: ptr<function, vec4f>, nrm: ptr<function, vec4f>, a: vec4f, b: vec4f, c: vec4f, iid: u32) {
  if (U2SP.folk.x != 0u) {
    let me = u2fx_mesh(iid);
    if (me != 0u && any(U2SP.who[me & 63u] == vec4u(me))) { U2FX_SPK = 3.0; return; }
  }
  let lv = U2SP.lv;
  let at = u2fx_place(a, b, c, U2SV.a[31], U2SV.a[32], U2SV.a[28]);
  if (!at.own) { U2FX_SPK = 0.5; return; }
  for (var i = 0u; i < min(U2SP.n.x, 16u); i++) {
    let C = U2SP.s[i * 3u];
    let A = U2SP.s[i * 3u + 1u];
    if (dot(at.front, U2SP.s[i * 3u + 2u].xyz) < 0.97) { continue; }            // turned another way: a wheel, an open lid
    let d = u2fx_to(at, (*p).xyz) + at.off - C.xyz;
    let h = dot(d, A.xyz);
    let side = d - A.xyz * h;
    let r = length(side) / C.w;
    if (r > 1.3 || abs(h) > 0.35 * C.w + 0.02) { continue; }
    if (r < 1.02) { U2FX_SPK = 2.0; }
    let most = max(0.033, 0.6 * C.w);                                           // a small one can't come out as far as a big one
    let push = clamp(select(lv.x, lv.y, A.w > 0.5), -most, most);
    *p = vec4f((*p).xyz + u2fx_back(at, A.xyz) * (push * (1.0 - smoothstep(0.75, 1.3, r))), (*p).w);     // the rubber around the cone gives way
    *nrm = vec4f(normalize((*nrm).xyz + u2fx_back(at, side) * (push * 0.8 / (C.w * C.w))), (*nrm).w);
    return;
  }
}
` });
      checkCompiled(mod, 'speakers');
      SPK.mods.set(vertex.module, mod);
    }
    return { ...vertex, module: mod };
  }
  // The car's parts as points: every use of a point in a triangle adds one to its place in the table
  const SPK_ENTRY = 'struct U2fxSpkE { key: U, uses: U, part: U, x: U, y: U, z: U, nx: U, ny: U, nz: U, fx: U, fy: U, fz: U, first: U, tu: U, tv: U, kind: U }';
  function spkPipe(dev, desc, pipe) {
    if (SPK.off || SPK.pipes.has(pipe) || fx.disabled.has('car-shadows')) return;
    SPK.pipes.set(pipe, null);
    const ds = desc.depthStencil, text = SM.vsCode.get(desc.vertex?.module), fs = FX.code.get(desc.fragment?.module) ?? '';
    const bgl0 = SSR.layoutBGLs.get(desc.layout)?.[0];
    const one = (re) => fs.match(re)?.[0] ?? null;
    const psc = [/^struct PSDraw \{[^\n]*\}$/m, /^@group\(0\) @binding\(\d+\) var<[^>]+> PD: [^\n]+;$/m, /^@group\(0\) @binding\(\d+\) var<[^>]+> PSC: [^\n]+;$/m, /^var<private> PIDX: u32;$/m, /^var<private> PBASE: u32;$/m, /^fn psc\(k: u32\) -> vec4f \{[^\n]*\}$/m].map(one);
    const extra = ['PSDrawU', 'PSCU'].map((n) => one(new RegExp(`^struct ${n} \\{[^\\n]*\\}$`, 'm'))).filter(Boolean);
    const base = one(/^  PBASE = PD[^\n]*;$/m);
    if (!ds?.depthWriteEnabled || !bgl0 || (desc.primitive?.topology ?? 'triangle-list') !== 'triangle-list' || [...(desc.vertex.buffers ?? [])].length) return;
    if (!spkFits(text) || !base || psc.includes(null)) { SPK.log.unusable++; return; }
    SPK.numbered = text.includes('o.pidx = iid >> 12u;');
    spkInit(dev);
    const layoutId = (SM.ids.has(bgl0) || SM.ids.set(bgl0, SM.nextId++), SM.ids.get(bgl0));
    let made = SPK.made.get(desc.vertex.module);
    if (!made) SPK.made.set(desc.vertex.module, made = new Map());
    const key = JSON.stringify([layoutId, desc.vertex.constants]);
    if (!made.has(key)) {
      const code = text.replace(SPK_AT, () => `  U2FX_P = v0.xyz; U2FX_N = v1.xyz; U2FX_A = K.c[kb + 34u]; U2FX_B = K.c[kb + 35u]; U2FX_C = K.c[kb + 36u];\n${SPK_AT}`).replace(/@vertex\s+fn/g, 'fn').replace(/^fn (\w+)\(([^{]*)\{/gm, (m, name, rest) => (/@builtin/.test(rest) ? `fn ${name}(${rest.replace(/@builtin\(\w+\)\s*/g, '')}{` : m));
      const vsMod = origCreateShaderModule.call(dev, { label: 'u2fx speaker points', code: `var<private> U2FX_P: vec3f;
var<private> U2FX_N: vec3f;
var<private> U2FX_A: vec4f;
var<private> U2FX_B: vec4f;
var<private> U2FX_C: vec4f;
${code}${spkMesh(code)}
struct U2fxPt { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) p: vec3f, @location(1) @interpolate(flat) n: vec3f, @location(2) @interpolate(flat) i: u32, @location(3) @interpolate(flat) a: vec4f, @location(4) @interpolate(flat) b: vec4f, @location(5) @interpolate(flat) c: vec4f, @location(6) @interpolate(flat) v: u32, @location(7) @interpolate(flat) uv: vec2f, @location(8) @interpolate(flat) mesh: u32 }
@vertex fn u2fx_points(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> U2fxPt {
  let o = vs_eval(v, i);
  return U2fxPt(vec4f(0.0, 0.0, 0.5, 1.0), U2FX_P, U2FX_N, o.pidx, U2FX_A, U2FX_B, U2FX_C, v, o.uv1.xy, u2fx_mesh(i));
}
` });
      const fsMod = origCreateShaderModule.call(dev, { label: 'u2fx speaker points', code: `${[...extra, ...psc].join('\n')}
${SPK_ENTRY.replace(/: U\b/g, ': atomic<u32>')}
struct U2fxPt { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) p: vec3f, @location(1) @interpolate(flat) n: vec3f, @location(2) @interpolate(flat) i: u32, @location(3) @interpolate(flat) a: vec4f, @location(4) @interpolate(flat) b: vec4f, @location(5) @interpolate(flat) c: vec4f, @location(6) @interpolate(flat) v: u32, @location(7) @interpolate(flat) uv: vec2f, @location(8) @interpolate(flat) mesh: u32 }
struct U2fxSpkVis { a: array<vec4f, 204> }
${SPK_PLACE}
fn u2fx_part_key() -> u32 { let q = bitcast<vec4u>(psc(24u)); var h = (q.x * 73856093u) ^ (q.y * 19349663u) ^ (q.z * 83492791u) ^ (q.w * 2654435761u); h = (h ^ (h >> 15u)) * 2246822519u; return (h ^ (h >> 13u)) & 4095u; }
@group(1) @binding(0) var<uniform> V: U2fxSpkVis;
@group(1) @binding(1) var<storage, read_write> T: array<U2fxSpkE>;
@fragment fn note(i: U2fxPt) -> @location(0) vec4f {
  PIDX = i.i;
${base}
  let mat = u2fx_part_key();
  let w = ${SPK_SLOTS}u + (mat >> 5u);
  let bit = 1u << (mat & 31u);
  atomicOr(&T[w].key, bit);
  if (atomicLoad(&T[${SPK_SLOTS}u].x) == 3u) {                                       // looking for people: size of each object in its own frame, and its range of points
    let b = i.i % 4096u;
    atomicStore(&T[b].key, i.i + 1u); atomicAdd(&T[b].uses, 1u);
    let lo = vec3u(vec3i(round(clamp(-i.p, vec3f(-50.0), vec3f(50.0)) * 1000.0)) + 100000);
    let hi = vec3u(vec3i(round(clamp(i.p, vec3f(-50.0), vec3f(50.0)) * 1000.0)) + 100000);
    atomicMax(&T[b].x, hi.x); atomicMax(&T[b].y, hi.y); atomicMax(&T[b].z, hi.z);
    atomicMax(&T[b].nx, lo.x); atomicMax(&T[b].ny, lo.y); atomicMax(&T[b].nz, lo.z);
    { let m = psc(24u); atomicStore(&T[b].kind, select(0u, 1u, abs(m.z - 1.0) < 0.5 && (u32(max(m.x, 0.0) + 0.25) & 16u) != 0u)); }     // people are marked as paint, wheels aren't
    var h = (i.mesh ^ (i.i * 73856093u)) * 2654435761u;                             // its models: a person is drawn in a few pieces, each with its own
    h = max(h ^ (h >> 15u), 1u);
    for (var k = 0u; k < 32u && i.mesh != 0u; k++) {
      let s = 4096u + (h + k) % 8192u;
      var was = atomicLoad(&T[s].key);
      if (was == 0u) { let r = atomicCompareExchangeWeak(&T[s].key, 0u, h); was = select(r.old_value, h, r.exchanged); }
      if (was == h) {
        atomicStore(&T[s].tu, i.mesh); atomicStore(&T[s].part, i.i + 1u);
        atomicMax(&T[s].x, hi.x); atomicMax(&T[s].y, hi.y); atomicMax(&T[s].z, hi.z);
        atomicMax(&T[s].nx, lo.x); atomicMax(&T[s].ny, lo.y); atomicMax(&T[s].nz, lo.z);
        break;
      }
    }
    return vec4f(0.0);
  }
  if (atomicLoad(&T[${SPK_SLOTS}u].x) == 2u) {                                       // only for fx.partLook: size of each object in its own frame, and its material values
    let b = (i.i % 1200u) * 13u;
    atomicStore(&T[b].key, i.i + 1u); atomicAdd(&T[b].uses, 1u);
    atomicMax(&T[b].first, i.v); atomicMax(&T[b].tu, 0xFFFFFFFFu - i.v);
    let lo = vec3u(vec3i(round(clamp(-i.p, vec3f(-50.0), vec3f(50.0)) * 1000.0)) + 100000);
    let hi = vec3u(vec3i(round(clamp(i.p, vec3f(-50.0), vec3f(50.0)) * 1000.0)) + 100000);
    atomicMax(&T[b].x, hi.x); atomicMax(&T[b].y, hi.y); atomicMax(&T[b].z, hi.z);
    atomicMax(&T[b].nx, lo.x); atomicMax(&T[b].ny, lo.y); atomicMax(&T[b].nz, lo.z);
    atomicStore(&T[b].fx, bitcast<u32>(length(i.a.xyz))); atomicStore(&T[b].fy, bitcast<u32>(length(i.b.xyz))); atomicStore(&T[b].fz, bitcast<u32>(length(i.c.xyz)));
    { let c = bitcast<vec4u>(psc(0u)); atomicStore(&T[b + 1u].key, c.x); atomicStore(&T[b + 1u].uses, c.y); atomicStore(&T[b + 1u].part, c.z); atomicStore(&T[b + 1u].x, c.w); }
    { let c = bitcast<vec4u>(psc(1u)); atomicStore(&T[b + 1u].y, c.x); atomicStore(&T[b + 1u].z, c.y); atomicStore(&T[b + 1u].nx, c.z); atomicStore(&T[b + 1u].ny, c.w); }
    { let c = bitcast<vec4u>(psc(2u)); atomicStore(&T[b + 1u].nz, c.x); atomicStore(&T[b + 1u].fx, c.y); atomicStore(&T[b + 1u].fy, c.z); atomicStore(&T[b + 1u].fz, c.w); }
    { let c = bitcast<vec4u>(psc(3u)); atomicStore(&T[b + 1u].first, c.x); atomicStore(&T[b + 1u].tu, c.y); atomicStore(&T[b + 1u].tv, c.z); atomicStore(&T[b + 1u].kind, c.w); }
    { let c = bitcast<vec4u>(psc(4u)); atomicStore(&T[b + 2u].key, c.x); atomicStore(&T[b + 2u].uses, c.y); atomicStore(&T[b + 2u].part, c.z); atomicStore(&T[b + 2u].x, c.w); }
    { let c = bitcast<vec4u>(psc(5u)); atomicStore(&T[b + 2u].y, c.x); atomicStore(&T[b + 2u].z, c.y); atomicStore(&T[b + 2u].nx, c.z); atomicStore(&T[b + 2u].ny, c.w); }
    { let c = bitcast<vec4u>(psc(6u)); atomicStore(&T[b + 2u].nz, c.x); atomicStore(&T[b + 2u].fx, c.y); atomicStore(&T[b + 2u].fy, c.z); atomicStore(&T[b + 2u].fz, c.w); }
    { let c = bitcast<vec4u>(psc(7u)); atomicStore(&T[b + 2u].first, c.x); atomicStore(&T[b + 2u].tu, c.y); atomicStore(&T[b + 2u].tv, c.z); atomicStore(&T[b + 2u].kind, c.w); }
    { let c = bitcast<vec4u>(psc(8u)); atomicStore(&T[b + 3u].key, c.x); atomicStore(&T[b + 3u].uses, c.y); atomicStore(&T[b + 3u].part, c.z); atomicStore(&T[b + 3u].x, c.w); }
    { let c = bitcast<vec4u>(psc(9u)); atomicStore(&T[b + 3u].y, c.x); atomicStore(&T[b + 3u].z, c.y); atomicStore(&T[b + 3u].nx, c.z); atomicStore(&T[b + 3u].ny, c.w); }
    { let c = bitcast<vec4u>(psc(10u)); atomicStore(&T[b + 3u].nz, c.x); atomicStore(&T[b + 3u].fx, c.y); atomicStore(&T[b + 3u].fy, c.z); atomicStore(&T[b + 3u].fz, c.w); }
    { let c = bitcast<vec4u>(psc(11u)); atomicStore(&T[b + 3u].first, c.x); atomicStore(&T[b + 3u].tu, c.y); atomicStore(&T[b + 3u].tv, c.z); atomicStore(&T[b + 3u].kind, c.w); }
    { let c = bitcast<vec4u>(psc(12u)); atomicStore(&T[b + 4u].key, c.x); atomicStore(&T[b + 4u].uses, c.y); atomicStore(&T[b + 4u].part, c.z); atomicStore(&T[b + 4u].x, c.w); }
    { let c = bitcast<vec4u>(psc(13u)); atomicStore(&T[b + 4u].y, c.x); atomicStore(&T[b + 4u].z, c.y); atomicStore(&T[b + 4u].nx, c.z); atomicStore(&T[b + 4u].ny, c.w); }
    { let c = bitcast<vec4u>(psc(14u)); atomicStore(&T[b + 4u].nz, c.x); atomicStore(&T[b + 4u].fx, c.y); atomicStore(&T[b + 4u].fy, c.z); atomicStore(&T[b + 4u].fz, c.w); }
    { let c = bitcast<vec4u>(psc(15u)); atomicStore(&T[b + 4u].first, c.x); atomicStore(&T[b + 4u].tu, c.y); atomicStore(&T[b + 4u].tv, c.z); atomicStore(&T[b + 4u].kind, c.w); }
    { let c = bitcast<vec4u>(psc(16u)); atomicStore(&T[b + 5u].key, c.x); atomicStore(&T[b + 5u].uses, c.y); atomicStore(&T[b + 5u].part, c.z); atomicStore(&T[b + 5u].x, c.w); }
    { let c = bitcast<vec4u>(psc(17u)); atomicStore(&T[b + 5u].y, c.x); atomicStore(&T[b + 5u].z, c.y); atomicStore(&T[b + 5u].nx, c.z); atomicStore(&T[b + 5u].ny, c.w); }
    { let c = bitcast<vec4u>(psc(18u)); atomicStore(&T[b + 5u].nz, c.x); atomicStore(&T[b + 5u].fx, c.y); atomicStore(&T[b + 5u].fy, c.z); atomicStore(&T[b + 5u].fz, c.w); }
    { let c = bitcast<vec4u>(psc(19u)); atomicStore(&T[b + 5u].first, c.x); atomicStore(&T[b + 5u].tu, c.y); atomicStore(&T[b + 5u].tv, c.z); atomicStore(&T[b + 5u].kind, c.w); }
    { let c = bitcast<vec4u>(psc(20u)); atomicStore(&T[b + 6u].key, c.x); atomicStore(&T[b + 6u].uses, c.y); atomicStore(&T[b + 6u].part, c.z); atomicStore(&T[b + 6u].x, c.w); }
    { let c = bitcast<vec4u>(psc(21u)); atomicStore(&T[b + 6u].y, c.x); atomicStore(&T[b + 6u].z, c.y); atomicStore(&T[b + 6u].nx, c.z); atomicStore(&T[b + 6u].ny, c.w); }
    { let c = bitcast<vec4u>(psc(22u)); atomicStore(&T[b + 6u].nz, c.x); atomicStore(&T[b + 6u].fx, c.y); atomicStore(&T[b + 6u].fy, c.z); atomicStore(&T[b + 6u].fz, c.w); }
    { let c = bitcast<vec4u>(psc(23u)); atomicStore(&T[b + 6u].first, c.x); atomicStore(&T[b + 6u].tu, c.y); atomicStore(&T[b + 6u].tv, c.z); atomicStore(&T[b + 6u].kind, c.w); }
    { let c = bitcast<vec4u>(psc(24u)); atomicStore(&T[b + 7u].key, c.x); atomicStore(&T[b + 7u].uses, c.y); atomicStore(&T[b + 7u].part, c.z); atomicStore(&T[b + 7u].x, c.w); }
    { let c = bitcast<vec4u>(psc(25u)); atomicStore(&T[b + 7u].y, c.x); atomicStore(&T[b + 7u].z, c.y); atomicStore(&T[b + 7u].nx, c.z); atomicStore(&T[b + 7u].ny, c.w); }
    { let c = bitcast<vec4u>(psc(26u)); atomicStore(&T[b + 7u].nz, c.x); atomicStore(&T[b + 7u].fx, c.y); atomicStore(&T[b + 7u].fy, c.z); atomicStore(&T[b + 7u].fz, c.w); }
    { let c = bitcast<vec4u>(psc(27u)); atomicStore(&T[b + 7u].first, c.x); atomicStore(&T[b + 7u].tu, c.y); atomicStore(&T[b + 7u].tv, c.z); atomicStore(&T[b + 7u].kind, c.w); }
    { let c = bitcast<vec4u>(psc(28u)); atomicStore(&T[b + 8u].key, c.x); atomicStore(&T[b + 8u].uses, c.y); atomicStore(&T[b + 8u].part, c.z); atomicStore(&T[b + 8u].x, c.w); }
    { let c = bitcast<vec4u>(psc(29u)); atomicStore(&T[b + 8u].y, c.x); atomicStore(&T[b + 8u].z, c.y); atomicStore(&T[b + 8u].nx, c.z); atomicStore(&T[b + 8u].ny, c.w); }
    { let c = bitcast<vec4u>(psc(30u)); atomicStore(&T[b + 8u].nz, c.x); atomicStore(&T[b + 8u].fx, c.y); atomicStore(&T[b + 8u].fy, c.z); atomicStore(&T[b + 8u].fz, c.w); }
    { let c = bitcast<vec4u>(psc(31u)); atomicStore(&T[b + 8u].first, c.x); atomicStore(&T[b + 8u].tu, c.y); atomicStore(&T[b + 8u].tv, c.z); atomicStore(&T[b + 8u].kind, c.w); }
    { let c = bitcast<vec4u>(psc(32u)); atomicStore(&T[b + 9u].key, c.x); atomicStore(&T[b + 9u].uses, c.y); atomicStore(&T[b + 9u].part, c.z); atomicStore(&T[b + 9u].x, c.w); }
    { let c = bitcast<vec4u>(psc(33u)); atomicStore(&T[b + 9u].y, c.x); atomicStore(&T[b + 9u].z, c.y); atomicStore(&T[b + 9u].nx, c.z); atomicStore(&T[b + 9u].ny, c.w); }
    { let c = bitcast<vec4u>(psc(34u)); atomicStore(&T[b + 9u].nz, c.x); atomicStore(&T[b + 9u].fx, c.y); atomicStore(&T[b + 9u].fy, c.z); atomicStore(&T[b + 9u].fz, c.w); }
    { let c = bitcast<vec4u>(psc(35u)); atomicStore(&T[b + 9u].first, c.x); atomicStore(&T[b + 9u].tu, c.y); atomicStore(&T[b + 9u].tv, c.z); atomicStore(&T[b + 9u].kind, c.w); }
    { let c = bitcast<vec4u>(psc(36u)); atomicStore(&T[b + 10u].key, c.x); atomicStore(&T[b + 10u].uses, c.y); atomicStore(&T[b + 10u].part, c.z); atomicStore(&T[b + 10u].x, c.w); }
    { let c = bitcast<vec4u>(psc(37u)); atomicStore(&T[b + 10u].y, c.x); atomicStore(&T[b + 10u].z, c.y); atomicStore(&T[b + 10u].nx, c.z); atomicStore(&T[b + 10u].ny, c.w); }
    { let c = bitcast<vec4u>(psc(38u)); atomicStore(&T[b + 10u].nz, c.x); atomicStore(&T[b + 10u].fx, c.y); atomicStore(&T[b + 10u].fy, c.z); atomicStore(&T[b + 10u].fz, c.w); }
    { let c = bitcast<vec4u>(psc(39u)); atomicStore(&T[b + 10u].first, c.x); atomicStore(&T[b + 10u].tu, c.y); atomicStore(&T[b + 10u].tv, c.z); atomicStore(&T[b + 10u].kind, c.w); }
    { let c = bitcast<vec4u>(psc(40u)); atomicStore(&T[b + 11u].key, c.x); atomicStore(&T[b + 11u].uses, c.y); atomicStore(&T[b + 11u].part, c.z); atomicStore(&T[b + 11u].x, c.w); }
    { let c = bitcast<vec4u>(psc(41u)); atomicStore(&T[b + 11u].y, c.x); atomicStore(&T[b + 11u].z, c.y); atomicStore(&T[b + 11u].nx, c.z); atomicStore(&T[b + 11u].ny, c.w); }
    { let c = bitcast<vec4u>(psc(42u)); atomicStore(&T[b + 11u].nz, c.x); atomicStore(&T[b + 11u].fx, c.y); atomicStore(&T[b + 11u].fy, c.z); atomicStore(&T[b + 11u].fz, c.w); }
    { let c = bitcast<vec4u>(psc(43u)); atomicStore(&T[b + 11u].first, c.x); atomicStore(&T[b + 11u].tu, c.y); atomicStore(&T[b + 11u].tv, c.z); atomicStore(&T[b + 11u].kind, c.w); }
    { let c = bitcast<vec4u>(psc(44u)); atomicStore(&T[b + 12u].key, c.x); atomicStore(&T[b + 12u].uses, c.y); atomicStore(&T[b + 12u].part, c.z); atomicStore(&T[b + 12u].x, c.w); }
    { let c = bitcast<vec4u>(psc(45u)); atomicStore(&T[b + 12u].y, c.x); atomicStore(&T[b + 12u].z, c.y); atomicStore(&T[b + 12u].nx, c.z); atomicStore(&T[b + 12u].ny, c.w); }
    { let c = bitcast<vec4u>(psc(46u)); atomicStore(&T[b + 12u].nz, c.x); atomicStore(&T[b + 12u].fx, c.y); atomicStore(&T[b + 12u].fy, c.z); atomicStore(&T[b + 12u].fz, c.w); }
    { let c = bitcast<vec4u>(psc(47u)); atomicStore(&T[b + 12u].first, c.x); atomicStore(&T[b + 12u].tu, c.y); atomicStore(&T[b + 12u].tv, c.z); atomicStore(&T[b + 12u].kind, c.w); }
    return vec4f(0.0);
  }
  let kind = psc(24u).z;
  let car = V.a[31];
  let at = u2fx_place(i.a, i.b, i.c, car, V.a[32], V.a[28]);
  let q0 = u2fx_to(at, i.p) + at.off;
  let wide = atomicLoad(&T[${SPK_SLOTS}u].x) != 0u;                               // only for fx.speakerPoints
  if (!at.own || dot(q0, at.front) > select(0.3, -0.2, wide) || (wide && abs(q0.y) > 0.75)) { return vec4f(0.0); }                  // the trunk is behind the middle
  atomicOr(&T[w].uses, bit);
  if (kind < 0.5 || kind > 3.5) { if (!wide) { return vec4f(0.0); } } else { atomicOr(&T[w].part, bit); }
  let part = (i.i & 0xFFFFFu) | (mat << 20u);
  let q = bitcast<vec3u>(vec3i(round(q0 * 2000.0)));                              // where it is on the car: the mirrored half has the same own places                             // same place: within half a millimetre
  var h = (q.x * 73856093u) ^ (q.y * 19349663u) ^ (q.z * 83492791u) ^ (i.i * 2654435761u);
  h = (h ^ (h >> 15u)) * 2246822519u;
  h = max(h ^ (h >> 13u), 1u);
  var begin = (q.x * 73856093u) ^ (q.y * 19349663u) ^ (q.z * 83492791u);           // where to start looking doesn't depend on the part's number, or the order would change with it
  begin = (begin ^ (begin >> 15u)) * 2246822519u;
  begin = begin ^ (begin >> 13u);
  for (var k = 0u; k < select(24u, 200u, wide); k++) {
    let s = (begin + k) % ${SPK_SLOTS}u;
    var was = atomicLoad(&T[s].key);
    if (was == 0u) {
      let r = atomicCompareExchangeWeak(&T[s].key, 0u, h);
      if (r.exchanged) { was = h; } else if (r.old_value != 0u) { was = r.old_value; } else { continue; }
    }
    if (was != h) { continue; }
    atomicAdd(&T[s].uses, 1u);
    let o = bitcast<vec3u>(vec3i(round(at.off * 100.0)));                           // the same part drawn twice (mirrored or not): keep the two apart
    let copy = (((o.x * 73856093u) ^ (o.y * 19349663u) ^ (o.z * 83492791u)) * 2654435761u) >> 19u;                                   // 13 bits, so a dozen items rarely share one
    atomicMax(&T[s].first, (0x3FFFFu - (i.v & 0x3FFFFu)) | (copy << 18u) | select(0u, 0x80000000u, dot(cross(at.F, at.S), at.U) < 0.0));                                     // its number in the model: points of one shape follow each other
    atomicStore(&T[s].tu, bitcast<u32>(i.uv.x)); atomicStore(&T[s].tv, bitcast<u32>(i.uv.y));
    atomicStore(&T[s].kind, bitcast<u32>(kind));
    atomicStore(&T[s].part, part);
    let p = bitcast<vec3u>(q0);
    let n = bitcast<vec3u>(u2fx_to(at, i.n));
    let f = bitcast<vec3u>(at.front);
    atomicStore(&T[s].fx, f.x); atomicStore(&T[s].fy, f.y); atomicStore(&T[s].fz, f.z);
    atomicStore(&T[s].x, p.x); atomicStore(&T[s].y, p.y); atomicStore(&T[s].z, p.z);
    atomicStore(&T[s].nx, n.x); atomicStore(&T[s].ny, n.y); atomicStore(&T[s].nz, n.z);
    break;
  }
  return vec4f(0.0);
}
` });
      made.set(key, origCreateRenderPipelineAsync.call(dev, {
        label: 'u2fx speaker points',
        layout: origCreatePipelineLayout.call(dev, { label: 'u2fx speaker points', bindGroupLayouts: [bgl0, SPK.bgl] }),
        vertex: { module: vsMod, entryPoint: 'u2fx_points', ...(desc.vertex.constants ? { constants: desc.vertex.constants } : {}) },
        fragment: { module: fsMod, entryPoint: 'note', targets: [{ format: 'r8unorm', writeMask: 0 }] },
        primitive: { topology: 'point-list' },
      }));
    }
    made.get(key).then((p) => { SPK.log.pipelines++; SPK.pipes.set(pipe, p); }, (e) => { SPK.log.unusable++; spkFail(e?.message ?? e); });
  }
  // People among the objects: upright, 1.4 to 2.3 m tall with the feet at zero, and much taller than wide. No car or car part is
  const SPK_WHO_WGSL = /* wgsl */ `
${SPK_ENTRY.replace(/: U\b/g, ': u32')}
struct Found { n: vec4u, s: array<vec4f, 48>, why: array<vec4u, 128>, dbg: array<vec4u, 32>, uv: array<vec4f, 32>, folk: vec4u, who: array<vec4u, 128> }
@group(0) @binding(0) var<storage, read> T: array<U2fxSpkE>;
@group(0) @binding(1) var<storage, read_write> O: Found;
@group(0) @binding(2) var<storage, read_write> L: array<u32>;
fn size(i: u32) -> vec3f { return (vec3f(f32(T[i].x), f32(T[i].y), f32(T[i].z)) + vec3f(f32(T[i].nx), f32(T[i].ny), f32(T[i].nz)) - 200000.0) * 0.001; }
// Often several people at once: the game gives all of them one number. Someone sitting reaches below zero, arms make the group wide
fn person(i: u32) -> bool {
  let e = size(i);
  let feet = 100.0 - f32(T[i].nz) * 0.001;
  let wide = max(e.x, e.y);
  let mid = 0.0005 * abs(vec2f(f32(T[i].x), f32(T[i].y)) - vec2f(f32(T[i].nx), f32(T[i].ny)));
  return T[i].kind == 1u && T[i].uses >= 1000u && e.z >= 1.5 && e.z <= 2.3 && e.z >= 1.1 * wide && wide >= 0.25 && abs(feet) <= 0.27 && mid.x <= 0.25 && mid.y <= 0.4;
}
fn fits(s: u32, down: f32) -> bool {                                               // could this piece by itself be part of a person
  let hi = vec3f(f32(T[s].x), f32(T[s].y), f32(T[s].z)) * 0.001 - 100.0;
  let lo = 100.0 - vec3f(f32(T[s].nx), f32(T[s].ny), f32(T[s].nz)) * 0.001;
  return all(hi <= vec3f(1.2, 1.2, 2.3)) && all(lo >= vec3f(-1.2, -1.2, -down));
}
@compute @workgroup_size(1) fn main() {
  L[0] = 0u;
  for (var pass_ = 0u; pass_ < 2u; pass_++) {                                       // first what can't be one: a model that reaches too far is never a person again
    for (var s = 4096u; s < 12288u; s++) {
      if (T[s].key == 0u) { continue; }
      let i = (T[s].part - 1u) % 4096u;
      if (T[i].key != T[s].part) { continue; }
      let mesh = T[s].tu;
      let d = mesh & 63u;
      if (pass_ == 0u) {                                                            // by its own size, not its object's: the game sometimes puts several things under one number
        if (fits(s, 1.2)) { continue; }
        for (var k = 0u; k < 4u; k++) { if (O.who[d][k] == mesh) { O.who[d][k] = 0u; O.who[64u + d][(mesh >> 6u) & 3u] = mesh; } }
        continue;
      }
      if (!person(i) || !fits(s, 0.4) || any(O.who[d] == vec4u(mesh)) || any(O.who[64u + d] == vec4u(mesh))) { continue; }
      var at = (mesh >> 6u) & 3u;                                                   // all four taken: someone has to go
      for (var k = 0u; k < 4u; k++) { if (O.who[d][k] == 0u) { at = k; } }
      O.who[d][at] = mesh;
      O.folk.x = 1u;
    }
  }
}
`;
  const SPK_FIND_WGSL = /* wgsl */ `
${SPK_ENTRY.replace(/: U\b/g, ': u32')}
struct Found { n: vec4u, s: array<vec4f, 48>, why: array<vec4u, 128>, dbg: array<vec4u, 32>, uv: array<vec4f, 32> }      // uv: place on the texture, 16 found ones, then 16 flat shapes on cars without any. dbg: how far each candidate got, counts only
fn step(k: u32, v: u32) { if (k >= 1u && k <= 32u) { O.dbg[k - 1u].z = v; } }
@group(0) @binding(0) var<storage, read> T: array<U2fxSpkE>;
@group(0) @binding(1) var<storage, read_write> O: Found;
@group(0) @binding(2) var<storage, read_write> L: array<u32>;      // slots in use
fn at(i: u32) -> vec3f { return bitcast<vec3f>(vec3u(T[L[i]].x, T[L[i]].y, T[L[i]].z)); }
fn nrm(i: u32) -> vec3f { return bitcast<vec3f>(vec3u(T[L[i]].nx, T[L[i]].ny, T[L[i]].nz)); }
var<private> N: u32 = 0u;
var<private> S: array<vec4f, 96>;
fn front(i: u32) -> vec3f { return bitcast<vec3f>(vec3u(T[L[i]].fx, T[L[i]].fy, T[L[i]].fz)); }
fn outward(axis: vec3f, i: u32) -> vec3f {                                      // the way the surface looks
  let k = dot(axis, nrm(i));
  return axis * select(1.0, -1.0, k < 0.0);
}
var<private> UV: array<vec4f, 32>;
fn grow(box: vec4f, i: u32) -> vec4f { let q = bitcast<vec2f>(vec2u(T[L[i]].tu, T[L[i]].tv)); return vec4f(min(box.xy, q), max(box.zw, q)); }
fn picture(box: vec4f) -> bool {                                                // a speaker's picture on the texture is as wide as high. Amplifiers and screens have long ones, a crossover or a switched-off screen a dot
  let s = box.zw - box.xy;
  return all(box == vec4f(0.0)) || (min(s.x, s.y) > 0.08 && max(s.x, s.y) < 0.35 && max(s.x, s.y) < 1.15 * min(s.x, s.y));      // all zero: the part has no texture, nothing to go by
}
var<private> good: array<bool, 32>;
var<private> mixed: array<bool, 32>;                                           // the whole speaker box in one part: cones, panels, screens
var<private> flats: array<bool, 32>;                                           // flat shapes found in this part
fn known(c: vec3f, r: f32) -> bool {
  for (var i = 0u; i < N; i++) { if (length(S[i * 3u].xyz - c) < 0.6 * max(S[i * 3u].w, r)) { return true; } }
  return false;
}
fn taken(p: vec3f) -> bool {                                                    // belongs to a speaker already found
  for (var i = 0u; i < N; i++) { if (length(S[i * 3u].xyz - p) < 1.12 * S[i * 3u].w) { return true; } }
  return false;
}
fn add(c: vec3f, r: f32, axis: vec3f, f: vec3f) {
  if (N >= 32u || r < 0.035 || r > 0.25 || known(c, r)) { return; }
  S[N * 3u] = vec4f(c, r);
  S[N * 3u + 1u] = vec4f(axis, select(0.0, 1.0, r < 0.085));
  S[N * 3u + 2u] = vec4f(f, 0.0);
  N++;
}
@compute @workgroup_size(1) fn main() {
  var n = 0u;
  // Cones are a small part made of nothing else. Big parts (the body, with its round holes and caps) are left out from the start
  for (var i = 0u; i < 4096u; i++) { L[${SPK_SLOTS}u + i] = 0u; }
  for (var i = 0u; i < ${SPK_SLOTS}u; i++) { if (T[i].key != 0u) { L[${SPK_SLOTS}u + (T[i].part & 4095u)]++; } }
  for (var i = 0u; i < ${SPK_SLOTS}u; i++) { if (T[i].key != 0u && L[${SPK_SLOTS}u + (T[i].part & 4095u)] <= 600u) { L[n] = i; n++; } }
  for (var i = 0u; i < 128u; i++) { let w = T[${SPK_SLOTS}u + i]; O.why[i] = vec4u(w.key, w.uses, w.part, 0u); }
  var parts: array<u32, 32>;
  var tried = 0u;
  for (var i = 0u; i < 32u; i++) { O.dbg[i] = vec4u(0u); }
  for (var i = 0u; i < n; i++) {
    if (T[L[i]].uses < 10u || N >= 32u) { continue; }                               // many triangles meet here
    let c = at(i);
    let part = T[L[i]].part;
    O.why[part >> 25u].w |= 1u << ((part >> 20u) & 31u);
    tried++;
    if (tried <= 32u) { O.dbg[tried - 1u] = vec4u(part, T[L[i]].uses, 1u, L[${SPK_SLOTS}u + (part & 4095u)]); }
    var near = 1e9;
    for (var k = 0u; k < n; k++) { if (k != i && T[L[k]].part == part) { let d = length(at(k) - c); if (d > 0.002) { near = min(near, d); } } }
    step(tried, 2u + (u32(near * 1000.0) << 8u));
    if (near > 0.25) { continue; }
    var rim = 0u;
    var sum = 0.0;
    var turn = vec3f(0.0);
    for (var k = 0u; k < n; k++) {                                                 // a full ring of points around it, about equally far away
      if (k == i || T[L[k]].part != part) { continue; }
      let v = at(k) - c;
      let d = length(v);
      if (d < 0.002 || d > near * 1.15) { continue; }
      rim++; sum += d; turn += v;
    }
    step(tried, 3u + (rim << 8u));
    if (rim < 8u) { continue; }
    let mid = turn / f32(rim);                                                     // the rim's own middle: straight above or below the fan's
    var axis = vec3f(0.0);
    var first = vec3f(0.0);
    for (var k = 0u; k < n; k++) {
      if (k == i || T[L[k]].part != part) { continue; }
      let v = at(k) - c;
      let d = length(v);
      if (d < 0.002 || d > near * 1.15) { continue; }
      if (dot(first, first) == 0.0) { first = v - mid; continue; }
      let x = cross(first, v - mid);
      axis += x * select(1.0, -1.0, dot(x, axis) < 0.0);
    }
    if (dot(axis, axis) < 1e-12) { continue; }
    axis = outward(normalize(axis), i);
    let mean = sum / f32(rim);
    step(tried, 4u + (u32(1000.0 * length(mid) / mean) << 8u));
    if (length(mid - axis * dot(mid, axis)) > 0.2 * mean || abs(dot(mid, axis)) > 0.6 * mean) { continue; }
    var flat_ = true;
    for (var k = 0u; k < n; k++) {
      if (k == i || T[L[k]].part != part) { continue; }
      let v = at(k) - c;
      let d = length(v);
      if (d >= 0.002 && d <= near * 1.15 && abs(dot(v - mid, axis)) > 0.25 * mean) { flat_ = false; }
    }
    step(tried, 5u + (u32(mean * 1000.0) << 8u));
    if (!flat_) { continue; }
    let had = N;
    add(c, mean, axis, front(i));
    step(tried, 6u + (u32(mean * 1000.0) << 8u));
    if (N > had) {
      var box = vec4f(1e9, 1e9, -1e9, -1e9);
      for (var k = 0u; k < n; k++) { if (T[L[k]].part == part && length(at(k) - c) <= near * 1.15) { box = grow(box, k); } }
      UV[had] = box;
    }
    if (N > had) { parts[had] = part; step(tried, 7u + (u32(mean * 1000.0) << 8u)); }
  }
  let raw = N;
  var keep = 0u;
  for (var i = 0u; i < N; i++) {                                                   // does this part consist of speakers? Room for some square ones too
    var all = 0u;
    var inside = 0u;
    var cones = 0u;
    for (var j = 0u; j < N; j++) { cones += select(0u, 1u, parts[j] == parts[i] && S[j * 3u].w >= 0.06); }
    for (var k = 0u; k < n; k++) {
      if (T[L[k]].part != parts[i]) { continue; }
      all++;
      for (var j = 0u; j < N; j++) { if (parts[j] == parts[i] && length(S[j * 3u].xyz - at(k)) < 1.12 * S[j * 3u].w) { inside++; break; } }
    }
    good[i] = inside * 4u >= all;
    mixed[i] = !good[i];
    good[i] = good[i] || (cones >= 3u && inside * 10u >= all);                      // several cones in one box
  }
  for (var i = 0u; i < N && keep < 16u; i++) {
    if (!good[i]) { continue; }
    S[keep * 3u] = S[i * 3u]; S[keep * 3u + 1u] = S[i * 3u + 1u]; S[keep * 3u + 2u] = S[i * 3u + 2u];
    parts[keep] = parts[i];
    UV[keep] = UV[i];
    mixed[keep] = mixed[i];
    flats[keep] = mixed[i];                                                        // only the careful search for flat ones there
    keep++;
  }
  N = keep;
  let fans = N;
  for (var o = 0u; o < fans; o++) {                                                // flat ones: 4 to 24 points in a row in the model, that belong to no fan
    var done = false;
    for (var k = 0u; k < o; k++) { done = done || parts[k] == parts[o]; }
    if (done) { continue; }
    var row: array<u32, 64>;
    var m = 0u;
    var last = 0xFFFFFFFFu;
    for (var j = 0u; j < 64u; j++) {                                               // the next one in the model's order
      var best = 0u;
      var slot = 0u;
      for (var k = 0u; k < n; k++) { let e = T[L[k]].first; if (T[L[k]].part == parts[o] && (!mixed[o] || T[L[k]].uses <= 2u) && e < last && e > best && !taken(at(k))) { best = e; slot = k; } }
      if (best == 0u) { break; }
      row[m] = slot; m++; last = best;
    }
    var j = 0u;
    while (j + 4u <= m && N < 16u) {
      if (taken(at(row[j]))) { j++; continue; }                                    // an inner edge of the last one
      var used = 0u;
      for (var len = 4u; len <= min(24u, m - j) && used == 0u; len++) {
        if ((T[L[row[j]]].first ^ T[L[row[j + len - 1u]]].first) >= 0x40000u) { break; }     // another copy begins
        if (mixed[o] && (len > 4u || T[L[row[j]]].first - T[L[row[j + len - 1u]]].first > 8u)) { break; }     // four corners right after each other, that touch nothing else
        var mid = vec3f(0.0);
        for (var k = 0u; k < len; k++) { mid += at(row[j + k]); }
        mid /= f32(len);
        var far = 0.0;
        for (var k = 0u; k < len; k++) { far = max(far, length(at(row[j + k]) - mid)); }
        if (far < 0.035 || far > 0.25) { continue; }
        var axis = vec3f(0.0);
        for (var k = 1u; k < len; k++) { let x = cross(at(row[j]) - mid, at(row[j + k]) - mid); axis += x * select(1.0, -1.0, dot(x, axis) < 0.0); }
        if (dot(axis, axis) < 1e-12) { for (var k = 2u; k < len; k++) { let x = cross(at(row[j + 1u]) - mid, at(row[j + k]) - mid); axis += x * select(1.0, -1.0, dot(x, axis) < 0.0); } }
        if (dot(axis, axis) < 1e-12) { continue; }
        axis = outward(normalize(axis), row[j]);
        var fits = true;
        var edge = 0u;
        for (var k = 0u; k < len && fits; k++) {
          let v = at(row[j + k]) - mid;
          if (abs(dot(v, axis)) > 0.35 * far) { fits = false; }
          if (length(v) < 0.65 * far) { continue; }
          edge++;
          var twin = false;                                                        // each corner has one across
          for (var q = 0u; q < len; q++) { if (length(at(row[j + q]) - mid + v) < 0.2 * far) { twin = true; break; } }
          fits = twin;
        }
        if (mixed[o] && fits) {                                                    // about as wide as high: a cone, not a screen or a strip
          let v = normalize(at(row[j]) - mid);
          var wide = 0.0;
          var across = 1u;                                                         // the opposite corner is the one furthest away
          for (var k = 2u; k < 4u; k++) { if (length(at(row[j + k]) - at(row[j])) > length(at(row[j + across]) - at(row[j]))) { across = k; } }
          for (var k = 1u; k < 4u; k++) { if (k != across) { wide = max(wide, abs(dot(v, normalize(at(row[j + k]) - mid)))); } }
          fits = far > 0.05 && wide < 0.45;
        }
        if (fits && edge >= 4u) {
          for (var k = 0u; k < N; k++) {                                           // the outer edge of one already found
            if (k >= fans && far <= 0.25 && length(S[k * 3u].xyz - mid) < 0.3 * far) { S[k * 3u].w = max(S[k * 3u].w, far); used = len; }
          }
          let had = N;
          var box = vec4f(1e9, 1e9, -1e9, -1e9);
          for (var k = 0u; k < len; k++) { box = grow(box, row[j + k]); }
          if (used == 0u && picture(box)) { add(mid, far, axis, front(row[j])); }
          if (N > had) {
            used = len;
            UV[had] = box;
          }
          if (used > 0u) { for (var k = 0u; k < fans; k++) { flats[k] = flats[k] || parts[k] == parts[o]; } }
        }
      }
      j += max(used, 1u);
    }
  }
  for (var i = 0u; i < n && fans > 0u; i++) {                                      // flat square ones: four corners that belong to no fan
    if (T[L[i]].uses > 8u || N >= 16u) { continue; }
    let part = T[L[i]].part;
    var ours = false;
    for (var k = 0u; k < fans; k++) { ours = ours || (parts[k] == part && !flats[k]); }
    let a = at(i);
    if (!ours || taken(a)) { continue; }
    var best = array<vec2f, 3>(vec2f(1e9, 0.0), vec2f(1e9, 0.0), vec2f(1e9, 0.0));
    for (var k = 0u; k < n; k++) {
      if (k == i || T[L[k]].part != part || taken(at(k))) { continue; }
      let d = length(at(k) - a);
      if (d < best[0].x) { best[2] = best[1]; best[1] = best[0]; best[0] = vec2f(d, f32(k)); }
      else if (d < best[1].x) { best[2] = best[1]; best[1] = vec2f(d, f32(k)); }
      else if (d < best[2].x) { best[2] = vec2f(d, f32(k)); }
    }
    if (best[2].x > 0.5) { continue; }
    let b = at(u32(best[0].y)); let c = at(u32(best[1].y)); let e = at(u32(best[2].y));
    let m = (a + b + c + e) * 0.25;
    let r = vec4f(length(a - m), length(b - m), length(c - m), length(e - m));
    let mean = dot(r, vec4f(0.25));
    if (any(abs(r - mean) > vec4f(0.15 * mean)) || known(m, mean * 0.8)) { continue; }
    let x1 = cross(a - m, b - m);
    let x2 = cross(a - m, c - m);
    let x = select(x2, x1, dot(x1, x1) > dot(x2, x2));
    if (dot(x, x) < 1e-12) { continue; }
    let axis = outward(normalize(x), i);
    if (max(abs(dot(b - m, axis)), max(abs(dot(c - m, axis)), abs(dot(e - m, axis)))) > 0.3 * mean) { continue; }
    let box = grow(grow(grow(grow(vec4f(1e9, 1e9, -1e9, -1e9), i), u32(best[0].y)), u32(best[1].y)), u32(best[2].y));
    if (!picture(box)) { continue; }
    if (N < 32u) { UV[N] = box; }
    add(m, mean, axis, front(i));
  }
  for (var i = 0u; i < n && fans > 0u; i++) {                                      // the same with more points: cut corners, a middle point
    if (T[L[i]].uses > 8u || N >= 16u) { continue; }
    let part = T[L[i]].part;
    var ours = false;
    for (var k = 0u; k < fans; k++) { ours = ours || (parts[k] == part && !flats[k]); }
    let a = at(i);
    if (!ours || taken(a)) { continue; }
    for (var size = 0.1; size < 0.55; size += 0.05) {                             // others may be close by, so start small
    var m = vec3f(0.0);
    var count = 0u;
    for (var k = 0u; k < n; k++) { if (T[L[k]].part == part && !taken(at(k)) && length(at(k) - a) < size) { m += at(k); count++; } }
    if (count < 4u || count > 40u) { continue; }
    m /= f32(count);
    var far = 0.0;
    for (var k = 0u; k < n; k++) { if (T[L[k]].part == part && !taken(at(k)) && length(at(k) - a) < size) { far = max(far, length(at(k) - m)); } }
    var edge = 0u;                                                                 // the outer points: all around, and flat
    var mid = vec3f(0.0);
    var first = vec3f(0.0);
    var axis = vec3f(0.0);
    for (var k = 0u; k < n; k++) {
      let v = at(k) - m;
      if (T[L[k]].part != part || taken(at(k)) || length(at(k) - a) >= size || length(v) < 0.65 * far) { continue; }
      edge++; mid += v;
      if (edge == 1u) { first = v; continue; }
      let x = cross(first, v);
      axis += x * select(1.0, -1.0, dot(x, axis) < 0.0);
    }
    if (edge < 4u || length(mid) > 0.2 * far * f32(edge) || dot(axis, axis) < 1e-12) { continue; }
    mid = mid / f32(edge);
    axis = outward(normalize(axis), i);
    var even = true;
    var box = vec4f(1e9, 1e9, -1e9, -1e9);
    for (var k = 0u; k < n; k++) {
      let v = at(k) - m - mid;
      if (T[L[k]].part != part || taken(at(k)) || length(at(k) - a) >= size) { continue; }
      if (abs(dot(v, axis)) > 0.35 * far) { even = false; }
      if (length(v) < 0.65 * far) { continue; }
      box = grow(box, k);
      var twin = false;                                                            // each corner has one across, or it's half of something else
      for (var j = 0u; j < n; j++) { if (T[L[j]].part == part && !taken(at(j)) && length(at(j) - m - mid + v) < 0.2 * far) { twin = true; break; } }
      even = even && twin;
    }
    if (even && picture(box)) {
      let had = N;
      if (N < 32u) { UV[N] = box; }
      add(m + mid, far, axis, front(i));
      if (N > had) { break; }
    }
    }
  }
  // Square cones on their own, also without a round one nearby: a flat square with its four corners cut off (eight points right after each other
  // that touch nothing else), set into a frame. An amplifier or a screen has plain corners or isn't square, a cap is round
  for (var i = 0u; i < n && n <= 3000u && N < 16u; i++) {
    if (T[L[i]].uses > 6u) { continue; }
    let part = T[L[i]].part;
    let e0 = T[L[i]].first;
    var q: array<u32, 8>;
    var has = 0u;
    for (var k = 0u; k < n; k++) {
      let d = e0 - T[L[k]].first;                                                  // wraps round when it's the other way
      if (d < 8u && T[L[k]].part == part && ((T[L[k]].first ^ e0) >> 18u) == 0u) { q[d] = k; has |= 1u << d; }
    }
    if (has != 255u) { continue; }
    var m = vec3f(0.0);
    var uses = 0u;
    for (var k = 0u; k < 8u; k++) { m += at(q[k]) * 0.125; uses += T[L[q[k]]].uses; }
    if (uses != 18u) { continue; }                                                 // six triangles and no more
    var r = 0.0;
    for (var k = 0u; k < 8u; k++) { r += length(at(q[k]) - m) * 0.125; }
    if (r < 0.05 || r > 0.25) { continue; }
    var axis = vec3f(0.0);
    for (var k = 1u; k < 8u; k++) { let x = cross(at(q[0]) - m, at(q[k]) - m); axis += x * select(1.0, -1.0, dot(x, axis) < 0.0); }
    if (dot(axis, axis) < 1e-12) { continue; }
    axis = outward(normalize(axis), q[0]);
    var fits = true;
    var corner: array<vec3f, 8>;
    for (var k = 0u; k < 8u; k++) {
      let v = at(q[k]) - m;
      var next = 1e9;
      var by = v;
      for (var j = 0u; j < 8u; j++) { let g = length(at(q[j]) - at(q[k])); if (j != k && g < next) { next = g; by = at(q[j]) - m; } }
      corner[k] = normalize(v + by);
      fits = fits && abs(length(v) - r) < 0.1 * r && abs(dot(v, axis)) < 0.08 * r && next < 0.5 * r;
    }
    for (var k = 1u; k < 8u; k++) { let g = abs(dot(corner[0], corner[k])); fits = fits && (g < 0.3 || g > 0.95); }
    if (!fits) { continue; }
    var frame = 0u;
    for (var k = 0u; k < n; k++) {
      if (T[L[k]].part != part || e0 - T[L[k]].first < 8u) { continue; }
      let v = at(k) - m;
      if (length(v) > 1.02 * r && length(v) < 1.8 * r && abs(dot(v, axis)) < 0.35 * r) { frame++; }
    }
    if (frame < 8u) { continue; }
    var box = vec4f(1e9, 1e9, -1e9, -1e9);
    for (var k = 0u; k < 8u; k++) { box = grow(box, q[k]); }
    if (!picture(box)) { continue; }
    if (N < 32u) { UV[N] = box; }
    add(m, r, axis, front(i));
  }
  if (N == 1u) { S[1].w = 0.0; }                                                   // the only one gets the bass
  for (var i = 0u; i < 32u; i++) { O.uv[i] = select(vec4f(0.0), UV[min(i, 31u)], i < N); }
  // Once found they are kept: parts hidden from view can make a later search poorer. Given up after five poorer ones in a row
  let was = O.n;
  let poorer = was.w >> 16u;
  if (N < was.x && poorer < 5u) { O.n = vec4u(was.x, n | (N << 16u), tried | (raw << 16u), fans | ((poorer + 1u) << 16u)); return; }
  O.n = vec4u(N, n | (N << 16u), tried | (raw << 16u), fans);
  for (var i = 0u; i < 48u; i++) { O.s[i] = S[i]; }
}
`;
  function spkInit(dev) {
    if (SPK.dev) return;
    SPK.dev = dev;
    SPK.made = new WeakMap();
    const B = GPUBufferUsage, F = GPUShaderStage.FRAGMENT, C = GPUShaderStage.COMPUTE;
    SPK.table = dev.createBuffer({ label: 'u2fx speaker table', size: (SPK_SLOTS + 128) * 64, usage: B.STORAGE | B.COPY_DST | B.COPY_SRC });
    SPK.list = dev.createBuffer({ label: 'u2fx speaker list', size: (SPK_SLOTS + 4096) * 4, usage: B.STORAGE });
    SPK.view = dev.createTexture({ label: 'u2fx speaker points', size: [1, 1], format: 'r8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT }).createView();
    SPK.bgl = dev.createBindGroupLayout({ label: 'u2fx speaker points', entries: [{ binding: 0, visibility: F, buffer: { type: 'uniform' } }, { binding: 1, visibility: F, buffer: { type: 'storage' } }] });
    const bgl = dev.createBindGroupLayout({ label: 'u2fx speaker find', entries: [{ binding: 0, visibility: C, buffer: { type: 'read-only-storage' } }, { binding: 1, visibility: C, buffer: { type: 'storage' } }, { binding: 2, visibility: C, buffer: { type: 'storage' } }] });
    SPK.findBg = origCreateBindGroup.call(dev, { label: 'u2fx speaker find', layout: bgl, entries: [{ binding: 0, resource: { buffer: SPK.table } }, { binding: 1, resource: { buffer: SPK.buf, offset: 256, size: SPK_BYTES - 256 } }, { binding: 2, resource: { buffer: SPK.list } }] });
    origCreateComputePipelineAsync.call(dev, { label: 'u2fx speaker find', layout: origCreatePipelineLayout.call(dev, { label: 'u2fx speaker find', bindGroupLayouts: [bgl] }),
      compute: { module: origCreateShaderModule.call(dev, { label: 'u2fx speaker find', code: SPK_FIND_WGSL }), entryPoint: 'main' } }).then((p) => { SPK.find = p; }, (e) => spkFail(e?.message ?? e));
    SPK.three = dev.createBuffer({ label: 'u2fx three', size: 4, usage: B.COPY_SRC | B.COPY_DST });
    dev.queue.writeBuffer(SPK.three, 0, new Uint32Array([3]));
    origCreateComputePipelineAsync.call(dev, { label: 'u2fx people find', layout: origCreatePipelineLayout.call(dev, { label: 'u2fx people find', bindGroupLayouts: [bgl] }),
      compute: { module: origCreateShaderModule.call(dev, { label: 'u2fx people find', code: SPK_WHO_WGSL }), entryPoint: 'main' } }).then((p) => { SPK.who = p; }, (e) => spkFail(e?.message ?? e));
  }
  // After the main view: look for speakers now and then. The first time in a command list of its own, so a mistake can't spoil the game's picture
  const spkId = (o) => (o ? SPK.ids.get(o) ?? (SPK.ids.set(o, ++SPK.idn), SPK.idn) : 0);
  // Test view 29 only: read how many were found and where the others fell out. Counts, no places
  function spkCount(info) {
    if (SPK.reading || performance.now() - (SPK.readAt ?? 0) < 250) return;
    SPK.reading = true; SPK.readAt = performance.now();
    const r = SPK.dev.createBuffer({ label: 'u2fx speaker counts', size: 528 + 768 + 512, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    setTimeout(() => {                                                           // later, in a command list of its own: this can't touch the game's picture
      const enc = SPK.dev.createCommandEncoder({ label: 'u2fx speaker counts' });
      enc.copyBufferToBuffer(SPK.buf, 256, r, 0, 16);
      enc.copyBufferToBuffer(SPK.buf, 256 + 16 + 48 * 16 + 2048, r, 16, 512);
      enc.copyBufferToBuffer(SPK.buf, 256 + 16, r, 528, 768);
      enc.copyBufferToBuffer(SPK.buf, 256 + 16 + 48 * 16 + 2048 + 512, r, 1296, 512);
      SPK.dev.queue.submit([enc.finish()]);
      r.mapAsync(GPUMapMode.READ).then(() => {
      const u = new Uint32Array(r.getMappedRange()), f = new Float32Array(u.buffer, 528), rows = [];
      const shapes = Array.from({ length: Math.min(16, u[0]) }, (_, i) => [0, 1, 2, 3].map((k) => Math.round(f[i * 12 + k] * 100)).join());      // cm, measured on the car itself
      for (let i = 1; i <= 32; i++) if (u[i * 4 + 2]) rows.push([(u[i * 4] >>> 0).toString(16), u[i * 4 + 1], u[i * 4 + 2] & 255, u[i * 4 + 2] >>> 8, u[i * 4 + 3]].join(':'));
      (SPK.log.seen = [...(SPK.log.seen ?? []), { kept: u[0], found: u[1] >>> 16, points: u[1] & 65535, tried: u[2] & 65535, raw: u[2] >>> 16, fans: u[3] & 65535, ...info, rows }].slice(-12));
      SPK.log.shapes = shapes.join(' | ');
      const uv = new Float32Array(u.buffer, 1296), spot = (i) => [0, 1, 2, 3].map((k) => uv[i * 4 + k].toFixed(3)).join();      // thousandths of the texture
      SPK.log.spots = shapes.map((_, i) => spot(i)).join(' | ');
      SPK.log.flats = Array.from({ length: 16 }, (_, i) => i + 16).filter((i) => uv[i * 4 + 2] !== 0 || uv[i * 4 + 3] !== 0).map(spot).join(' | ');
      r.destroy(); SPK.reading = false;
    }).catch(() => { SPK.reading = false; }); }, 60);
  }
  function spkFind(gameEnc, noted) {
    const now = performance.now(), R = SSR.parts.U?.v;
    if (SPK.off || !SPK.find || !R || !noted.length || SPK.trust === false || SPK.wide === 2) return;
    const cones = SPK.wide === 1 || CMP.sets()[0].speakers > 0 && now - SPK.at >= (CMP.sets()[0].debug === 29 ? 0 : 2000), folk = !!SPK.who && SPK.wide !== 1 && now - (SPK.whoAt ?? 0) >= 250;
    if (!cones && !folk) return;
    // How big each part is altogether (its number is in the draw's first instance). The body comes in many pieces, some of them small
    const seen = new Set(), size = new Map();
    const each = noted.filter((d) => {
      const key = [d.n, d.first, d.base, d.inst, d.io, spkId(d.ib), spkId(d.bg), ...d.off].join();
      return !seen.has(key) && seen.add(key);
    });
    for (const d of each) size.set(d.inst >>> 12, (size.get(d.inst >>> 12) ?? 0) + d.n);
    const wide = SPK.wide === 1;
    let news = [];                                                                 // objects big enough to be a person that weren't looked at lately
    if (folk) {
      SPK.whoAt = now;
      const parts = new Map();
      for (const d of each) { const k = d.inst >>> 12, n = size.get(k); if (d.ib && n >= 1500 && n <= 40000) parts.set(k, [...(parts.get(k) ?? []), d]); }
      if (SPK.looked.size > 1000) SPK.looked.clear();
      for (const l of parts.values()) {
        const key = l.map((d) => `${d.first}:${d.n}:${spkId(d.ib)}`).sort().join();
        if (now - (SPK.looked.get(key) ?? -1e9) < 20000 || !l.every((d) => SPK.pipes.get(d.game))) continue;
        SPK.looked.set(key, now); news.push(...l);
      }
    }
    if (!news.length && !cones) return;
    const draws = news.length ? news : each.filter((d) => d.ib && wide && SPK.pipes.get(d.game) || d.ib && d.n >= 6 && (size.get(d.inst >>> 12) <= 2400 || !SPK.numbered) && d.n <= 2400 && SPK.pipes.get(d.game));     // cones are a small part
    if (!draws.length) return;
    if (!news.length) SPK.at = now;
    const test = SPK.trust === undefined;
    if (test) { SPK.trust = false; SPK.dev.pushErrorScope('validation'); }
    const enc = test ? SPK.dev.createCommandEncoder({ label: 'u2fx speaker test' }) : gameEnc;
    try {
      if (SPK.ver !== SSR.ver) {
        SPK.bg = origCreateBindGroup.call(SPK.dev, { label: 'u2fx speaker points', layout: SPK.bgl, entries: [{ binding: 0, resource: { buffer: R.buf, offset: R.off, size: VISU_BYTES } }, { binding: 1, resource: { buffer: SPK.table } }] });
        SPK.ver = SSR.ver;
      }
      enc.clearBuffer(SPK.table);
      if (news.length) enc.copyBufferToBuffer(SPK.three, 0, SPK.table, SPK_SLOTS * 64 + 12, 4);
      if (wide) enc.copyBufferToBuffer(SPK.one, 0, SPK.table, SPK_SLOTS * 64 + 12, 4);
      const p = origBeginRenderPass.call(enc, { label: 'u2fx speaker points', colorAttachments: [{ view: SPK.view, loadOp: 'clear', storeOp: 'discard' }] });
      p.setBindGroup(1, SPK.bg);
      for (const d of draws) {
        origSetPipeline.call(p, SPK.pipes.get(d.game));
        p.setBindGroup(0, d.bg, d.off);
        if (d.is === undefined) p.setIndexBuffer(d.ib, d.fmt, d.io); else p.setIndexBuffer(d.ib, d.fmt, d.io, d.is);
        p.drawIndexed(d.n, 1, d.first, d.base, d.inst);
      }
      p.end();
      if (wide) { SPK.wide = 2; SPK.wideDraws = each.map((d) => ({ part: d.inst >>> 12, n: d.n, first: d.first, ok: !!SPK.pipes.get(d.game) })); SPK.wideDone(); return; }
      const c = enc.beginComputePass({ label: 'u2fx speaker find' });
      c.setPipeline(news.length ? SPK.who : SPK.find);
      c.setBindGroup(0, SPK.findBg);
      c.dispatchWorkgroups(1);
      c.end();
      if (news.length) SPK.log.people = (SPK.log.people ?? 0) + 1; else { SPK.log.scans++; SPK.log.draws = draws.length; }
      if (!news.length && CMP.sets()[0].debug === 29 && !test) spkCount({ numbered: !!SPK.numbered, noted: noted.length, each: each.length, multi: SPK.multi ?? 0, draws: draws.map((d) => `${d.inst >>> 12}:${d.n}/${size.get(d.inst >>> 12)}@${d.first}+${d.base}#${spkId(d.tex)}${d.tex ? `(${d.tex.width})` : ''}`).join(' '), big: [...size].filter(([, v]) => v > 2400).map(([k, v]) => `${k}:${v}`).join(' ') });
      if (test) SPK.dev.queue.submit([enc.finish()]);
    } catch (err) { spkFail(err?.message ?? err); }
    if (test) SPK.dev.popErrorScope().then((err) => { if (err) spkFail(err.message); else if (!SPK.off) { SPK.trust = true; SPK.log.state = 'live'; } }, (e) => spkFail(e?.message ?? e));
  }
  // The page's read-only feeds. Levels hold everything that sounds, the engine too, so they only count while music is playing, and only as far as
  // they rise and fall: the steady part is taken off, and quiet songs move the speakers as much as loud ones
  window.addEventListener('message', (ev) => {
    const m = ev.data;
    if (ev.source !== window || !m || typeof m !== 'object') return;
    if (m.nfsu2 === 'music') SPK.music = m.off || m.ended ? 'off' : String(m.kind);
    if (m.nfsu2 !== 'audio' || !Array.isArray(m.spectrum)) return;
    const now = performance.now(), dt = Math.min(0.1, Math.max(0.001, (now - SPK.seen) / 1000)), s = m.spectrum;
    SPK.seen = now;
    SPK.log.audio++;
    const plays = m.active && (SPK.music === 'folder' || SPK.music === 'game');
    [Math.max(+s[0] || 0, 0.8 * (+s[1] || 0)), Math.max(+s[2] || 0, +s[3] || 0)].forEach((v, i) => {
      const f = SPK.follow[i];
      f.low = f.low === null ? v : v < f.low ? f.low + (v - f.low) * (1 - Math.exp(-dt / 0.15)) : f.low + (v - f.low) * (1 - Math.exp(-dt / 2.5));
      f.high = v > f.high ? v : f.high + (v - f.high) * (1 - Math.exp(-dt / 4));
      const want = plays ? Math.min(1, Math.max(0, (v - f.low) / Math.max(f.high - f.low, 0.05))) : 0;
      f.env += (want - f.env) * (1 - Math.exp(-dt / (want > f.env ? 0.012 : 0.09)));
    });
  });
  function spkTick() {
    if (!SPK.buf) return;
    const now = performance.now(), t = CMP.sets()[CMP.whole('preset') ? 1 : 0], amp = SPK.off || CMP.whole('original') ? 0 : Math.min(90, Math.max(0, t.speakers)) / 1000;
    if (amp > 0 && SPK.asked < 5 && now - (SPK.askedAt ?? -1e9) > 5000 && !SPK.log.audio) {
      SPK.asked++; SPK.askedAt = now;
      for (const k of ['audio-on', 'car-on']) window.postMessage({ nfsu2: k }, location.origin);      // car-on brings the messages about the music
    }
    const old = now - SPK.seen > 300;                                               // the feed stopped: come to rest
    const lv = SPK.follow.map((f, i) => {
      if (old) f.env *= 0.8;
      if (t.debug === 29) return amp * Math.sin(now / 1000 * 2 * Math.PI * (i ? 1.5 : 1));
      return f.env < 0.01 ? 0 : amp * (i ? 0.5 : 1) * f.env * (0.85 + 0.25 * Math.sin(now / 1000 * 2 * Math.PI * (i ? 27 : 19)));
    });
    const rest = lv[0] === 0 && lv[1] === 0;
    if (rest && SPK.rest) return;
    SPK.rest = rest;
    SSR.dev.queue.writeBuffer(SPK.buf, 0, new Float32Array([lv[0], lv[1], 0, 0]));
  }
  // For developing the search, only when called by hand: the points behind the middle of your car, big parts included, as measured on the car itself
  // (mm from its middle). Not where the car is, not part of the report. Each: part, number in the model, triangles that meet there, x, y, z, place on the texture, surface kind
  const spkRead = async (what, use) => {
    if (!SPK.table || SPK.off || !SPK.trust || SPK.wide) return [];
    SPK.one ??= SPK.dev.createBuffer({ label: 'u2fx one', size: 4, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    SPK.dev.queue.writeBuffer(SPK.one, 0, new Uint32Array([what]));
    const size = SPK_SLOTS * 64;
    let r = null;
    try {
      const done = new Promise((res) => { SPK.wideDone = () => res(true); });
      SPK.wide = 1;
      if (!await Promise.race([done, new Promise((res) => setTimeout(res, 5000))])) return [];
      await new Promise((res) => setTimeout(res, 100));                             // the game sends its list first
      r = SPK.dev.createBuffer({ label: 'u2fx speaker points read', size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      const enc = SPK.dev.createCommandEncoder({ label: 'u2fx speaker points read' });
      enc.copyBufferToBuffer(SPK.table, 0, r, 0, size);
      SPK.dev.queue.submit([enc.finish()]);
      await r.mapAsync(GPUMapMode.READ);
      const u = new Uint32Array(r.getMappedRange());
      return use(u, new Float32Array(u.buffer));
    } finally { SPK.wide = 0; r?.destroy(); }
  };
  fx.speakerPoints = () => spkRead(1, (u, v) => {
      const out = [];
      for (let i = 0; i < u.length; i += 16) if (u[i]) out.push([u[i + 2] & 0xFFFFF, 0x3FFFF - (u[i + 12] & 0x3FFFF), u[i + 1], ...[3, 4, 5].map((k) => Math.round(v[i + k] * 1000)), ...[13, 14].map((k) => +v[i + k].toFixed(4)), v[i + 15]]);
      return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  });
  // The same way: what the game sends for each object drawn with the car shader. Size in its own frame (mm), scale, material values, draws. No places
  fx.partLook = () => spkRead(2, (u, v) => {
    const out = [];
    for (let e = 0; e < 1200 * 13; e += 13) {
      const i = e * 16;
      if (u[i]) out.push({ part: u[i] - 1, points: u[i + 1], range: [(0xFFFFFFFF - u[i + 13]) >>> 0, u[i + 12]], min: [6, 7, 8].map((k) => 100000 - u[i + k]), max: [3, 4, 5].map((k) => u[i + k] - 100000), scale: [9, 10, 11].map((k) => +v[i + k].toFixed(3)), psc: Array.from({ length: 48 }, (_, k) => [0, 1, 2, 3].map((q) => +v[i + 16 + k * 4 + q].toPrecision(4))), draws: SPK.wideDraws.filter((d) => d.part === u[i] - 1) });
    }
    return out;
  });
  fx.people = async () => {                                                        // who counts as a person right now: fingerprints of the models
    if (!SPK.dev || SPK.off) return [];
    const r = SPK.dev.createBuffer({ label: 'u2fx people read', size: 2048, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), enc = SPK.dev.createCommandEncoder({ label: 'u2fx people read' });
    enc.copyBufferToBuffer(SPK.buf, SPK_BYTES - 2048, r, 0, 2048);
    SPK.dev.queue.submit([enc.finish()]);
    await r.mapAsync(GPUMapMode.READ);
    const u = new Uint32Array(r.getMappedRange()), out = [...u.slice(0, 256)].filter(Boolean);
    out.refused = [...u.slice(256)].filter(Boolean).length;
    r.destroy();
    return out;
  };
  fx.speakers = () => console.table({ ...SPK.log, music: SPK.music, big: SPK.follow[0].env, small: SPK.follow[1].env });
  // ---- smoke ----------------------------------------------------------------------
  // The game blends smoke into its picture and only then darkens it with ambient occlusion and shadows, so those show through.
  // Here the see-through draws of the main view are repeated at half size, keeping only their brightness and how much they
  // cover, where they float clearly in front of the scene. The final picture then leaves that share alone.
  const FX = {
    code: new WeakMap(),        // fragment GPUShaderModule -> its text
    texOf: new WeakMap(),       // GPUBindGroup -> texture of its first slot
    groups: new Map(),          // texture -> how its puffs are drawn
    volNow: false,              // the draw going on is smoke that becomes a volume
    mods: new WeakMap(),        // fragment GPUShaderModule -> { ours, ms }
    pipes: new WeakMap(),       // the game's pipeline -> ours, once ready
    made: new Map(), info: new WeakMap(), queue: [],
    cur: null, note: null, draws: [], fresh: true, empty: true, on: false, off: false, trust: undefined, ver: -1, w: 0, h: 0,
    glows: new Map(), seen: null,
    log: { pipelines: 0, unusable: 0, draws: 0, maps: 0, state: 'waiting for smoke', error: null },
  };
  const FX_AT = 256;            // bytes before the picture in the buffer
  function fxFail(msg) {
    FX.off = true;
    FX.log.state = 'off after an error';
    FX.log.error = String(msg).slice(0, 600);
    console.error('[u2fx] smoke fix switched off:', msg);
    try { if (FX.buf) SM.dev.queue.writeBuffer(FX.buf, 0, new Uint32Array(3)); } catch { /* ignore */ }
  }
  // shaded = with the cars' shadows
  const fxLightWgsl = (shaded, neonApart = false) => {
    const left = (i) => (shaded ? ` * u2fx_left(${i}, p)` : '');
    return /* wgsl */ `
${neonApart ? 'var<private> U2FX_NEON_LIGHT: vec3f;                                            // light of the neons in the game\'s list, kept apart\n' : ''}// Light that smoke catches at p. Every point is lit by its own place in the world, so it falls off softly
fn u2fx_fx_light(p: vec3f, a: f32) -> vec3f {
  let n = bitcast<vec4u>(U2F_V[3]);
  var sum = vec3f(0.0);${neonApart ? '\n  var neon = vec3f(0.0);' : ''}
  for (var i = 0u; i < min(n.y, 24u); i++) {
    let L = U2F_V[36u + i * 2u];
    let C = U2F_V[37u + i * 2u];
    if (C.w >= 3.5) { continue; }
    var v = p - L.xyz;
    if (dot(v, v) > select(10.24, 81.0, C.w < 0.5)) { continue; }                // out of reach (a neon strip is as long as its car)
    if (C.w < 0.5) {                                                            // neon: a glowing strip as long and wide as the car, not a point
      for (var k = 0u; k < min(bitcast<u32>(U2F_V[35].z), 12u); k++) {
        let car = U2F_V[164u + k * 3u];
        let f = U2F_V[165u + k * 3u];
        if (f.w < 0.5 || length(car.xyz - L.xyz) > 2.5) { continue; }
        let e = p - car.xyz;
        let fw = f.xyz / max(length(f.xyz), 1e-4);
        let side = normalize(vec3f(-fw.y, fw.x, 1e-5));
        let x = dot(e, fw);
        let y = dot(e, side);
        v = vec3f(max(abs(x) - f.w * 0.85, 0.0), max(abs(y) - 0.75, 0.0), e.z + 0.3);
        break;
      }
    }
    let d2 = dot(v, v);
    let reach = min(L.w, 3.2);
    let got = max(C.rgb, vec3f(0.0)) * ((1.0 - smoothstep(reach * 0.3, reach, sqrt(d2))) / (1.0 + d2 * 3.0));
    ${neonApart ? 'if (C.w < 0.5) { neon += got; continue; }\n    ' : ''}sum += got;
  }
${neonApart ? '  U2FX_NEON_LIGHT = min(neon * (0.8 - 0.36 * a), vec3f(4.0));\n' : ''}  var far = vec3f(0.0);
  for (var i = 0u; i < min(n.w, 16u); i++) {
    let L = U2F_V[132u + i * 2u];
    let v = L.xyz - p;
    let d = length(v);
    let r = clamp(L.w * 0.72, 10.0, 32.0);
    if (d >= r || v.z <= 0.0) { continue; }
    far += U2F_V[133u + i * 2u].rgb * ((1.0 - smoothstep(r * 0.35, r, d)) / (1.0 + d * d * 0.015) * smoothstep(0.0, 0.35, v.z / max(d, 0.1)) * 0.25)${left('i')};
  }
  for (var i = 0u; i < min(n.z, 8u); i++) {
    let b = 84u + i * 6u;
    let q = U2F_V[b] * p.x + U2F_V[b + 1u] * p.y + U2F_V[b + 2u] * p.z + U2F_V[b + 3u];
    if (q.w <= 0.35 || q.w >= 40.0 || dot(q.xy, q.xy) >= q.w * q.w) { continue; }
    let ray = normalize(p - U2F_V[b + 5u].xyz);
    let to_eye = normalize(U2F_V[28].xyz - p);
    let haze = 0.35 + 0.9 * pow(saturate(dot(ray, to_eye)), 4.0);               // smoke is brightest looking into the light
    far += U2F_V[b + 4u].rgb * ((1.0 - smoothstep(0.2, 1.0, length(q.xy / q.w))) / (1.0 + q.w * q.w / 60.0) * (1.0 - smoothstep(20.0, 40.0, q.w)) * haze * 0.6)${left('16u + i')};
  }
  return min((sum * 0.8 + far * 0.4) * (1.0 - 0.45 * a), vec3f(4.0));           // the thick middle of a puff gets less than its edges
}
`;
  };
  // Smoke as a volume. The puffs only exist as flat cards on the GPU, so first every card is written down at quarter size:
  // how much smoke, what colour, how far away and how big (order doesn't matter, it all adds up). Then each pixel walks
  // through the cloud those add up to, thinned by drifting noise, lit at every step and shaded by the cars.
  const VOL_TARGETS = [['rgba16float', 'add'], ['rgba16float', 'add']];
  // How much of a place the simulated air has (0..1); q = metres from the corner of the box. The road is close to the bottom of the
  // box, so there it reaches a bit lower
  const IN_BOX = /* wgsl */ `
fn u2fx_boxed(q: vec3f) -> f32 {
  let e = min(q + vec3f(0.0, 0.0, 1.5), BOX - q);
  return 1.0 - smoothstep(-0.5, 2.0, 1.5 - min(e.x, min(e.y, e.z)));
}
`;
  // The same vertices as the game's, but a puff that's all in the simulated air is not drawn at all: near the camera hundreds of
  // big cards would be worked out for nothing. Null = leave the game's shader as it is
  function volCardVs(code, entry) {
    const v = code.match(new RegExp(`@vertex\\s+fn\\s+${entry ?? 'vs_main'}\\s*\\(([^{]*?)\\)\\s*->\\s*VOut\\s*\\{`));
    const args = v && [...v[1].matchAll(/@builtin\((\w+)\)\s*(\w+)\s*:\s*u32/g)];
    if (!v || !args.length || args.some((a) => a[1] !== 'vertex_index' && a[1] !== 'instance_index') || /@group\([23]\)/.test(code) || !/@builtin\(position\)\s*pos\s*:/.test(code)) return null;
    const call = (x) => args.map((a) => (a[1] === 'vertex_index' ? x : 'u2fx_i')).join(', ');
    return code.replace(v[0], () => `fn u2fx_card_inner(${args.map((a) => `${a[2]}: u32`).join(', ')}) -> VOut {`) + SIM_HEAD() + IN_BOX + /* wgsl */ `
@group(2) @binding(0) var<uniform> U2N_V: array<vec4f, 200>;
@group(2) @binding(2) var<storage, read> U2N_G: array<vec4f, 64>;
@group(2) @binding(3) var<uniform> U2N_D: vec4u;                                // first vertex, vertices per puff (0 = draw them all)
@vertex fn u2fx_card_vs(@builtin(vertex_index) u2fx_v: u32, @builtin(instance_index) u2fx_i: u32) -> VOut {
  var o = u2fx_card_inner(${call('u2fx_v')});
  let per = min(U2N_D.y, 6u);
  if (per == 0u || U2N_G[0].w <= 0.5) { return o; }
  let first = u2fx_v - (u2fx_v - U2N_D.x) % per;
  var least = 1.0;
  for (var k = 0u; k < per; k++) {
    let c = u2fx_card_inner(${call('first + k')}).pos;
    let v = vec3f((c.xy - U2N_V[14].xy * c.w) / vec2f(U2N_V[12].x, U2N_V[13].y), c.w);
    least = min(least, u2fx_boxed(vec3f(dot(U2N_V[8].xyz, v), dot(U2N_V[9].xyz, v), dot(U2N_V[10].xyz, v)) + U2N_V[28].xyz - U2N_G[0].xyz));
  }
  if (least > 0.9) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); }
  return o;
}
`;
  }
  function volCards(code, entry, ms) {
    const text = fxShader(code, entry, ms);
    if (!text || !/\buv0:\s*vec4f/.test(code)) return null;
    const i = text.indexOf('override U2FX_LIT'), j = text.indexOf('@group(2) @binding(1) var u2fx_fx_z');
    const k = text.indexOf('  var o: U2fxOut;'), at = text.match(/u2fx_fx_lin\((\w+)\.(\w+)\.z\)/);
    return (text.slice(0, i) + SIM_HEAD() + IN_BOX + '@group(2) @binding(2) var<storage, read> U2F_G: array<vec4f, 64>;\nstruct U2fxOut { @location(0) c: vec4f, @location(1) d: vec4f }\n' + text.slice(j, k)).replace(/ {2}let a = saturate\(c\.a\)[^\n]*\n/, '') + /* wgsl */ `
  let w = u2fx_fx_lin(${at[1]}.${at[2]}.z);
  let ndc = ${at[1]}.${at[2]}.xy * 8.0 / vec2f(dim) - 1.0;
  let p = vec3f((vec2f(ndc.x, -ndc.y) - U2F_V[14].xy) / vec2f(U2F_V[12].x, U2F_V[13].y), 1.0) * w;
  let uv = ${at[1]}.uv0.xy;
  let r = clamp(0.5 * length(dpdx(p)) / max(length(dpdx(uv)), 1e-5), 0.15, 2.5);                 // the card runs from 0 to 1, so this is half its size (m)
  let zs = u2fx_fx_lin(z);
  var o: U2fxOut;
  let q = vec3f(dot(U2F_V[8].xyz, p), dot(U2F_V[9].xyz, p), dot(U2F_V[10].xyz, p)) + U2F_V[28].xyz - U2F_G[0].xyz;
  let boxed = select(0.0, u2fx_boxed(q), U2F_G[0].w > 0.5);      // the simulated air has this one
  let a = min(saturate(c.a), 0.97) * smoothstep(0.15, 0.9, w) * (1.0 - boxed);
  if (a < 0.002 || w - r > zs) { discard; }                                                       // nothing here, or all of it behind something
  let t = -log(1.0 - a);
  let far = log2(w / clamp(length(U2F_V[31].xyz - U2F_V[28].xyz), 2.0, 60.0));
  o.c = vec4f(clamp(c.rgb, vec3f(0.0), vec3f(8.0)) * t, t);
  o.d = vec4f(far * t, far * far * t, r * t, 0.0);
  return o;
}
`;
  }
  // The game's puffs vanish quickly and don't move with the air, so near your car they only feed a box of air that we simulate
  // ourselves: 112 x 112 x 24 cells of 35 cm. Every picture the smoke drifts with the air in its cell, spreads, rises and
  // slowly fades; cars drag it along. All of it stays on the GPU. Puffs outside the box are drawn as before (volCards).
  const SIM_X = 112, SIM_Z = 24, SIM_C = 0.35, SIM_PUFFS = 4096, SIM_DRAWS = 256;
  const SIM_HEAD = () => /* wgsl */ `
const SX = ${SIM_X};
const SZ = ${SIM_Z};
const CELL = ${SIM_C};
const BOX = vec3f(${f(SIM_X * SIM_C)}, ${f(SIM_X * SIM_C)}, ${f(SIM_Z * SIM_C)});
`;
  // One tiny patch of a picture per puff: where its middle is, how big it is, and its colour and thickness there
  function simList(vsText, vsEntry, fsText, fsEntry) {
    const v = vsText.match(new RegExp(`@vertex\\s+fn\\s+${vsEntry ?? 'vs_main'}\\s*\\(([^{]*?)\\)\\s*->\\s*VOut\\s*\\{`));
    const m = fsText.match(new RegExp(`@fragment\\s+fn\\s+${fsEntry ?? '\\w+'}\\s*\\(\\s*(\\w+)\\s*:\\s*VOut\\s*,?\\s*\\)\\s*->\\s*@location\\(0\\)\\s*vec4f\\s*\\{`));
    const args = v && [...v[1].matchAll(/@builtin\((\w+)\)\s*(\w+)\s*:\s*u32/g)];
    if (!v || !m || !args.length || args.some((a) => a[1] !== 'vertex_index' && a[1] !== 'instance_index')) return null;
    if (/@group\([23]\)/.test(vsText + fsText) || !/\buv0:\s*vec4f/.test(vsText) || !/\buv0:\s*vec4f/.test(fsText) || !/@builtin\(position\)\s*pos\s*:/.test(vsText)) return null;
    const call = (x) => args.map((a) => (a[1] === 'vertex_index' ? x : 'u2fx_i')).join(', ');
    const fields = vsText.match(/struct\s+VOut\s*\{([^}]*)\}/)[1];
    const locs = [...fields.matchAll(/@location\((\d+)\)/g)].map((x) => +x[1]);
    const free = Array.from({ length: 16 }, (_, i) => i).filter((i) => !locs.includes(i));
    const out = (n) => `struct ${n} {${fields.trimEnd().replace(/,?$/, ',')}\n  @location(${free[0]}) @interpolate(flat) u2fx_c: vec4f,\n  @location(${free[1]}) @interpolate(flat) u2fx_uv: vec4f,\n}\n`;
    const names = [...fields.matchAll(/(\w+)\s*:\s*[\w<>]+/g)].map((x) => x[1]);
    return {
      vs: vsText.replace(v[0], () => `fn u2fx_puff_vs(${args.map((a) => `${a[2]}: u32`).join(', ')}) -> VOut {`) + out('U2fxPuffV') + /* wgsl */ `
@group(2) @binding(0) var<uniform> U2N_V: array<vec4f, 200>;
@group(2) @binding(1) var<uniform> U2N_D: vec4u;                                // first puff's place in the list, first vertex, vertices per puff
@vertex fn u2fx_list_vs(@builtin(vertex_index) u2fx_v: u32, @builtin(instance_index) u2fx_i: u32) -> U2fxPuffV {
  let per = max(U2N_D.z, 1u);
  let q = (u2fx_v - U2N_D.y) / per;
  let first = U2N_D.y + q * per;
  var mid = vec3f(0.0);
  var lo = vec2f(1e9);
  var hi = vec2f(-1e9);
  var at: array<vec3f, 6>;
  for (var k = 0u; k < per; k++) {
    let x = u2fx_puff_vs(${call('first + k')});
    let c = x.pos;
    let v = vec3f((c.xy - U2N_V[14].xy * c.w) / vec2f(U2N_V[12].x, U2N_V[13].y), c.w);
    at[k] = v;
    mid += v / f32(per);
    lo = min(lo, x.uv0.xy);
    hi = max(hi, x.uv0.xy);
  }
  var r = 0.0;
  for (var k = 0u; k < per; k++) { r = max(r, length(at[k] - mid)); }
  let me = u2fx_puff_vs(${call('u2fx_v')});
  var o: U2fxPuffV;
${names.map((n) => `  o.${n} = me.${n};`).join('\n')}
  let corner = (me.uv0.xy - lo) / max(hi - lo, vec2f(1e-5));
  o.pos = vec4f((f32(U2N_D.x + q) + corner.x) / ${f(SIM_PUFFS / 2)} - 1.0, corner.y * 2.0 - 1.0, 0.5, 1.0);
  o.u2fx_c = vec4f(dot(U2N_V[8].xyz, mid), dot(U2N_V[9].xyz, mid), dot(U2N_V[10].xyz, mid), r * 0.7071);
  o.u2fx_uv = vec4f(lo, hi);
  return o;
}
`,
      fs: fsText.replace(m[0], () => `fn u2fx_puff_fs(${m[1]}: VOut) -> vec4f {`) + out('U2fxPuffF') + /* wgsl */ `
struct U2fxPuffO { @location(0) c: vec4f, @location(1) d: vec4f }
@fragment fn u2fx_list_fs(i: U2fxPuffF) -> U2fxPuffO {
  var v: VOut;
${names.map((n) => `  v.${n} = i.${n};`).join('\n')}
  var sum = vec4f(0.0);
  for (var k = 0; k < 5; k++) {                                                 // the picture on the card, in the middle and around it
    let e = select(vec2f(f32(k % 2) * 0.4 + 0.3, f32(k / 2) * 0.4 + 0.3), vec2f(0.5), k == 4);
    v.uv0 = vec4f(mix(i.u2fx_uv.xy, i.u2fx_uv.zw, e), v.uv0.zw);
    let c = u2fx_puff_fs(v);
    let a = min(saturate(c.a), 0.97) * select(1.0, 2.0, k == 4);
    sum += vec4f(clamp(c.rgb, vec3f(0.0), vec3f(8.0)) * a, a);
  }
  var o: U2fxPuffO;
  o.c = i.u2fx_c;
  o.d = vec4f(sum.rgb / max(sum.a, 1e-4), sum.a / 5.0);
  return o;
}
`,
    };
  }
  // The neon sheets of all cars, seen from above: which colour of light comes up from the road where
  function simNeon(vsText, vsEntry) {
    const v = vsText.match(new RegExp(`@vertex\\s+fn\\s+${vsEntry ?? 'vs_main'}\\s*\\(([^{]*?)\\)\\s*->\\s*VOut\\s*\\{`));
    const args = v && [...v[1].matchAll(/@builtin\((\w+)\)\s*(\w+)\s*:\s*u32/g)];
    if (!v || !args.length || /@group\([23]\)/.test(vsText) || !/@builtin\(position\)\s*pos\s*:/.test(vsText)) return null;
    return vsText.replace(v[0], () => `fn u2fx_neon_inner(${args.map((a) => `${a[2]}: u32`).join(', ')}) -> VOut {`) + SIM_HEAD() + /* wgsl */ `
@group(2) @binding(0) var<uniform> U2N_V: array<vec4f, 200>;
@group(2) @binding(1) var<storage, read> U2N_S: array<vec4f, 64>;
@vertex fn u2fx_neon_vs(${v[1]}) -> VOut {
  var o = u2fx_neon_inner(${args.map((a) => a[2]).join(', ')});
  let c = o.pos;
  let v = vec3f((c.xy - U2N_V[14].xy * c.w) / vec2f(U2N_V[12].x, U2N_V[13].y), c.w);
  let p = vec3f(dot(U2N_V[8].xyz, v), dot(U2N_V[9].xyz, v), dot(U2N_V[10].xyz, v)) + (U2N_V[28].xyz - U2N_S[0].xyz);
  o.pos = vec4f(p.x / BOX.x * 2.0 - 1.0, 1.0 - p.y / BOX.y * 2.0, 0.5, 1.0);
  return o;
}
`;
  }
  // State: 0 corner of the box (world), 1 = set up   1 how many cells it moved, time step   2 colour of the smoke
  // 3 road plane: up, height = dot(up, p) + w   4.. 13 cars x 2: position + known, velocity + burnout (0-1, below 0 = with the front wheels)
  // 32.. 37 which shadow picture belongs to each of 24 lights, -1 = none
  // 53 brightness of coloured smoke, how long there may still be some (s), -, known
  // 40.. how much each of 13 cars smokes: rear wheels, front wheels, 1 = the trail stands in for the game's puffs
  // 30 how wet, spray left (s), smoke left (s), 1 = worked on the last picture   31 colour of the spray
  const SIM_SETS = /* wgsl */ `
@group(0) @binding(0) var<uniform> U2F_V: array<vec4f, 200>;
@group(0) @binding(1) var<uniform> P: array<vec4f, 5>;                          // puffs, fade (s), spread, rise   push, thickness, light, time   restart, neon sheets, spray, work for the picture (x + y * 4096)   how long spray hangs (s), burnout jet, cloud around the car, drift trail   how long nitrous hangs (s)
@group(0) @binding(2) var<storage, read_write> G: array<vec4f, 64>;
@group(0) @binding(3) var<storage, read_write> A: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> O: array<atomic<u32>>;           // 8 x 8 x 8 blocks of cells with smoke in them
@group(0) @binding(5) var<storage, read> R: array<vec4f, 12325>;
@group(0) @binding(6) var<storage, read> U2S: U2fxTiles;
@group(0) @binding(7) var<storage, read> U2D: array<f32>;
@group(0) @binding(8) var L0: texture_2d<f32>;
@group(0) @binding(9) var L1: texture_2d<f32>;
@group(0) @binding(10) var Old: texture_3d<f32>;                                // velocity (m/s), smoke per metre
@group(0) @binding(11) var smp: sampler;
@group(0) @binding(12) var New: texture_storage_3d<rgba16float, write>;
@group(0) @binding(13) var Lit: texture_storage_3d<rgba16float, write>;         // light, how open it is upwards
@group(0) @binding(14) var Neon: texture_2d<f32>;
@group(0) @binding(15) var MistOld: texture_3d<f32>;                            // spray per metre, in the same air; the rest: how much of the smoke has a colour of its own, times that colour
@group(0) @binding(16) var MistNew: texture_storage_3d<rgba16float, write>;
@group(0) @binding(17) var<storage, read_write> Jobs: array<u32, 8>;            // work for the air (3), for the picture (3), 1 = there is something to see
`;
  const SHADOW_LOOKUP = () => /* wgsl */ `
// Which shadow picture belongs to each light: 0-15 lamps, 16-23 headlights
var<private> MAP: array<i32, 24>;
fn find_maps() {
  let nt = select(0u, min(u32(U2S.h.y), ${SM_N}u), U2S.h.x >= 0.0 && (U2F_V[6].x - U2S.h.x + 65536.0) % 65536.0 < 6.0);
  for (var i = 0u; i < 24u; i++) {
    MAP[i] = -1;
    let to = select(U2F_V[132u + (i & 15u) * 2u].xyz, U2F_V[84u + (i & 7u) * 6u + 5u].xyz, i >= 16u);
    for (var k = 0u; k < nt; k++) {
      let e = U2S.t[k].o.xyz + vec3f(U2S.v0.w, U2S.v1.w, U2S.v2.w) - to;
      if (dot(e, e) < 0.25 && U2S.t[k].m.x > 0.0) { MAP[i] = i32(k); break; }
    }
  }
}
fn u2fx_left(i: u32, p: vec3f) -> f32 {
  if (MAP[i] < 0) { return 1.0; }
  let k = u32(MAP[i]);
  let T = U2S.t[k];
  let q = p - vec3f(U2S.v0.w, U2S.v1.w, U2S.v2.w) - T.o.xyz;
  let z = dot(q, T.f.xyz);
  if (z <= T.u.w + 0.05) { return 1.0; }
  let ndc = vec2f(dot(q, T.r.xyz), dot(q, T.u.xyz)) * T.r.w / z;
  if (any(abs(ndc) > vec2f(0.99))) { return 1.0; }
  let at = vec2u(vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5) * ${f(SM_PX)});
  let zr = z - 0.05;
  let d = min(T.f.w / (T.f.w - T.u.w) * (1.0 - T.u.w / zr), 1.0);
  let lit = U2D[((k / ${SM_COLS}u) * ${SM_PX}u + at.y) * ${SM_COLS * SM_PX}u + (k % ${SM_COLS}u) * ${SM_PX}u + at.x] >= d;
  return select(1.0 - T.m.x, 1.0, lit);
}
`;
  const simWgsl = () => SM_STRUCTS + SIM_HEAD() + SIM_SETS + SHADOW_LOOKUP() + fxLightWgsl(true, true) + /* wgsl */ `
const SIZE = vec3i(SX, SX, SZ);
const SXU = u32(SX);
const SZU = u32(SZ);
fn cell_at(c: vec3i) -> u32 { return u32((c.z * SX + c.y) * SX + c.x); }
fn block_at(c: vec3i) -> u32 { return u32((c.z / 8) * (SX / 8) * (SX / 8) + (c.y / 8) * (SX / 8) + c.x / 8); }
// How strongly coloured something is: 0 = gray like tire smoke, 1 = a colour of its own, like nitrous
fn top3(c: vec3f) -> f32 { return max(c.r, max(c.g, c.b)); }
fn tinted(c: vec3f) -> f32 { let top = top3(c); return smoothstep(0.35, 0.6, (top - min(c.r, min(c.g, c.b))) / max(top, 1e-4)); }
fn heading(i: u32) -> vec3f {                                                    // which way a car points; 12 = your own
  let h = select(U2F_V[165u + min(i, 11u) * 3u].xyz, U2F_V[32].xyz, i == 12u);
  let l = length(h.xy);
  return select(vec3f(1.0, 0.0, 0.0), vec3f(h.xy / max(l, 1e-4), 0.0), l > 1e-3);
}
@compute @workgroup_size(1) fn begin() {
  let dt = clamp(U2F_V[7].z, 0.002, 0.05);
  let own = U2F_V[31];
  let mid = select(U2F_V[28].xyz, own.xyz, own.w > 0.0);
  let corner = floor(mid / CELL) - vec3f(${f(SIM_X / 2)}, ${f(SIM_X / 2)}, 6.0);
  let moved = corner - round(G[0].xyz / CELL);
  let restart = G[0].w < 0.5 || P[2].x > 0.5 || any(abs(moved) > vec3f(60.0));
  let idle = restart || G[30].w < 0.5;                                           // the air was left alone, so what's in it is old
  G[0] = vec4f(corner * CELL, 1.0);
  G[1] = vec4f(select(moved, vec3f(9999.0), idle), dt);
  // Each car's velocity, from where it was a picture ago
  var was: array<vec4f, 13>;
  var vel: array<vec4f, 13>;
  var old_smoke: array<vec4f, 13>;
  for (var i = 0u; i < 13u; i++) { was[i] = G[4u + i * 2u]; vel[i] = G[5u + i * 2u]; old_smoke[i] = G[40u + i]; }
  let n = min(bitcast<u32>(U2F_V[35].z), 12u);
  var quick = 0.0;
  for (var i = 0u; i < 13u; i++) {
    var now = vec4f(0.0);
    if (i < n && U2F_V[165u + i * 3u].w >= 0.5) { now = vec4f(U2F_V[164u + i * 3u].xyz, 1.0); }
    if (i == 12u && own.w > 0.0) { now = vec4f(own.xyz, 1.0); }
    var v = vec3f(0.0);
    var had = 0.0;
    var smoked = vec4f(0.0);
    if (now.w > 0.5 && !restart) {
      var best = 3.0;
      for (var k = 0u; k < 13u; k++) {
        if (was[k].w < 0.5) { continue; }
        let d = length(was[k].xyz + vel[k].xyz * dt - now.xyz);
        if (d < best) { best = d; had = vel[k].w; smoked = old_smoke[k]; v = mix(vel[k].xyz, (now.xyz - was[k].xyz) / dt, 1.0 - exp(-dt / 0.12)); }
      }
      v *= min(1.0, 90.0 / max(length(v), 1e-3));
    }
    if (now.w > 0.5) { quick = max(quick, length(v)); }
    G[4u + i * 2u] = now;
    G[5u + i * 2u] = vec4f(v, had);
    G[40u + i] = smoked;
  }
  var sum = vec4f(0.0);
  var own_sum = vec2f(0.0);
  var axle: array<vec2f, 13>;                                                    // smoke at each car's rear and front wheels
  for (var i = 0; i < min(i32(P[0].x), ${SIM_PUFFS}); i++) {
    let c = textureLoad(L1, vec2i(i, 0), 0);
    let k_own = tinted(c.rgb);                                                   // coloured smoke only gives its brightness: the colour is kept in every cell
    sum += vec4f(c.rgb, 1.0) * (c.a * (1.0 - k_own));
    own_sum += vec2f(top3(c.rgb), 1.0) * (c.a * k_own);
    if ((P[3].y <= 0.0 && P[3].w <= 0.0) || c.a <= 0.002 || k_own > 0.95) { continue; }
    let at = textureLoad(L0, vec2i(i, 0), 0).xyz + U2F_V[28].xyz;
    for (var k = 0u; k < 13u; k++) {
      if (G[4u + k * 2u].w < 0.5) { continue; }
      let d = at - G[4u + k * 2u].xyz;
      if (dot(d, d) > 9.0 || abs(d.z) > 0.9) { continue; }
      let ahead = heading(k);
      let x = dot(d, ahead);
      let a = c.a * (1.0 - k_own) * step(abs(dot(d, vec3f(-ahead.y, ahead.x, 0.0))), 1.4);
      axle[k] += a * (1.0 - smoothstep(vec2f(0.5), vec2f(1.2), abs(vec2f(x + 1.35, x - 1.35))));
    }
  }
  // A burnout: fresh smoke at a wheel of a car that hardly moves. Which axle it is counts, for cars with front wheel drive
  for (var i = 0u; i < 13u; i++) {
    let was_v = G[5u + i * 2u];
    let burn = saturate(max(axle[i].x, axle[i].y) * 4.0) * (1.0 - smoothstep(4.0, 11.0, length(was_v.xyz))) * select(1.0, -1.0, axle[i].y > axle[i].x * 1.3);
    G[5u + i * 2u].w = mix(was_v.w, burn, 1.0 - exp(-dt / select(0.35, 0.15, abs(burn) > abs(was_v.w))));
    let to = vec3f(saturate(axle[i]), step(0.05, max(axle[i].x, axle[i].y)));
    let had = G[40u + i].xyz;                                                    // comes on at once, goes slowly: the game's puffs come one by one
    G[40u + i] = vec4f(mix(had, to, 1.0 - exp(-dt / select(vec3f(0.3, 0.3, 1.2), vec3f(0.06), to > had))), 0.0);
  }
  let own_left = select(max(select(G[53].y, 0.0, restart) - dt, 0.0), P[4].x * 8.0 + 0.5, own_sum.y > 0.001);
  G[53] = vec4f(select(G[53].x, mix(G[53].x, own_sum.x / max(own_sum.y, 1e-4), select(1.0 - exp(-dt / 0.3), 1.0, G[53].w < 0.5)), own_sum.y > 0.01), own_left, 0.0, select(G[53].w, 1.0, own_sum.y > 0.01));
  if (sum.a > 0.01) { G[2] = vec4f(mix(G[2].rgb, mix(vec3f(dot(sum.rgb / sum.a, vec3f(0.299, 0.587, 0.114))), sum.rgb / sum.a, 0.15), select(1.0 - exp(-dt / 0.3), 1.0, G[2].w < 0.5)), 1.0); }
  let up = R[12324];
  let known = up.w > 0.0 && up.z > 0.5;
  G[3] = select(vec4f(0.0, 0.0, 1.0, 0.45 - mid.z), vec4f(up.xyz, up.w - dot(up.xyz, R[12323].xyz)), known && own.w > 0.0);
  // A wet road under open sky, not snow: fast cars throw up spray, about as bright as the road around you is lit
  let flags = bitcast<u32>(U2F_V[3].x);
  let sky = U2F_V[4];
  let wet = select(0.0, smoothstep(0.08, 0.6, sky.x) * (1.0 - smoothstep(0.04, 0.92, sky.z)), (flags & 512u) != 0u && (flags & 4096u) == 0u) * P[2].z;
  let was_on = select(G[30], vec4f(0.0), restart);
  let spray = select(max(was_on.y - dt, 0.0), max(4.0, P[3].x * 5.0), wet > 0.01 && quick > 4.0);
  let smoke = select(max(was_on.z - dt, 0.0), P[0].y * 6.0 + 0.5, P[0].x > 0.0);
  let on = spray > 0.0 || smoke > 0.0;
  G[30] = vec4f(wet, spray, smoke, select(0.0, 1.0, on));
  let road = select(0.22, R[12321].x, R[12321].w > 0.5);
  let tone = mix(clamp(road * 1.25, 0.07, 0.5), clamp(road * 1.25, 0.25, 0.8), saturate(sky.w));
  let old = select(G[31].rgb, vec3f(tone), was_on.w < 0.5);
  G[31] = vec4f(mix(old, vec3f(0.97, 0.99, 1.02) * tone, 1.0 - exp(-dt / 0.4)), 1.0);
  find_maps();
  for (var i = 0u; i < 6u; i++) { G[32u + i] = vec4f(f32(MAP[i * 4u]), f32(MAP[i * 4u + 1u]), f32(MAP[i * 4u + 2u]), f32(MAP[i * 4u + 3u])); }
  let xy = u32(P[2].w + 0.5);
  Jobs[0] = select(0u, SXU / 8u, on); Jobs[1] = Jobs[0]; Jobs[2] = select(0u, SZU / 4u, on);
  Jobs[3] = select(0u, xy & 4095u, on); Jobs[4] = select(0u, xy >> 12u, on); Jobs[5] = select(0u, 1u, on);
  Jobs[6] = select(0u, 1u, on);
}
// Every puff of the game's is written into the cells it covers
@compute @workgroup_size(16) fn splat(@builtin(global_invocation_id) id: vec3u) {
  if (f32(id.x) >= P[0].x) { return; }
  let c = textureLoad(L0, vec2i(i32(id.x), 0), 0);
  let L = textureLoad(L1, vec2i(i32(id.x), 0), 0);
  let a = L.a;
  let hue = L.rgb / max(top3(L.rgb), 1e-4) * tinted(L.rgb);
  if (!(a > 0.002) || !(c.w > 0.02)) { return; }
  let r = clamp(c.w, 0.3, 2.4);
  let q = (c.xyz + (U2F_V[28].xyz - G[0].xyz)) / CELL;
  let rc = r * 1.2 / CELL;
  if (any(q < vec3f(-rc)) || any(q > vec3f(SIZE) + rc)) { return; }
  let dens = -log(1.0 - min(a, 0.95)) / (r * 1.2);
  let most = log(dens / 0.0005) / 2.2 + 0.001;                                   // farther out than this there's too little to count
  if (most <= 0.0) { return; }
  let lo = max(vec3i(floor(q - rc)), vec3i(0));
  let hi = min(vec3i(ceil(q + rc)), SIZE - 1);
  for (var z = lo.z; z <= hi.z; z++) { for (var y = lo.y; y <= hi.y; y++) {
    let off = (vec2f(vec2i(y, z)) + 0.5 - q.yz) * CELL / r;
    let rest = most - dot(off, off);
    if (rest <= 0.0) { continue; }
    let half = sqrt(rest) * r / CELL;
    for (var x = max(lo.x, i32(ceil(q.x - half - 0.5))); x <= min(hi.x, i32(floor(q.x + half - 0.5))); x++) {
      let e = (vec3f(vec3i(x, y, z)) + 0.5 - q) * CELL / r;
      let g = dens * exp(-2.2 * dot(e, e));
      if (g > 0.0005) {
        let i = cell_at(vec3i(x, y, z)) * 4u;
        atomicAdd(&A[i], u32(g * 4096.0));
        if (hue.r + hue.g + hue.b > 0.0) { for (var k = 0u; k < 3u; k++) { atomicAdd(&A[i + 1u + k], u32(g * hue[k] * 4096.0)); } }
      }
    }
  } }
}
fn air(q: vec3f) -> vec4f {                                                      // q in cells of the last picture's box; nothing comes in from outside
  let u = q / vec3f(SIZE);
  if (any(u < vec3f(0.0)) || any(u > vec3f(1.0))) { return vec4f(0.0); }
  return textureSampleLevel(Old, smp, u, 0.0);
}
fn mist4(q: vec3f) -> vec4f {
  let u = q / vec3f(SIZE);
  if (any(u < vec3f(0.0)) || any(u > vec3f(1.0))) { return vec4f(0.0); }
  return textureSampleLevel(MistOld, smp, u, 0.0);
}
fn mist(q: vec3f) -> f32 { return mist4(q).x; }
@compute @workgroup_size(8, 8, 4) fn step_air(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (any(c >= SIZE)) { return; }
  let dt = G[1].w;
  let at = vec3f(c) + 0.5 + G[1].xyz;                                           // the same place in last picture's box
  let p = (vec3f(c) + 0.5) * CELL + G[0].xyz;
  let fi = cell_at(c) * 4u;
  var fed = f32(atomicLoad(&A[fi])) / 4096.0;
  let fed_tint = vec3f(f32(atomicLoad(&A[fi + 1u])), f32(atomicLoad(&A[fi + 2u])), f32(atomicLoad(&A[fi + 3u]))) / 4096.0;
  let here = air(at);
  let from_q = at - here.xyz * (dt / CELL);
  var s = air(from_q);
  // Neighbours: smoke evens out and is pushed from thick to thin
  let xp = air(from_q + vec3f(1.0, 0.0, 0.0)); let xm = air(from_q - vec3f(1.0, 0.0, 0.0));
  let yp = air(from_q + vec3f(0.0, 1.0, 0.0)); let ym = air(from_q - vec3f(0.0, 1.0, 0.0));
  let zp = air(from_q + vec3f(0.0, 0.0, 1.0)); let zm = air(from_q - vec3f(0.0, 0.0, 1.0));
  let around = (xp + xm + yp + ym + zp + zm) / 6.0;
  let spread = P[0].z;
  let raining = G[30].y > 0.0;
  var m = 0.0;
  if (raining) {
    let i = vec3f(1.0, 0.0, 0.0);
    m = mix(mist(from_q), (mist(from_q + i) + mist(from_q - i) + mist(from_q + i.yxy) + mist(from_q - i.yxy) + mist(from_q + i.yyx) + mist(from_q - i.yyx)) / 6.0, 1.0 - exp(-dt * 2.0));
    let hang = max(P[3].x, 0.05);
    m = m * exp(-dt / hang) / (1.0 + m * 8.0 * dt / hang);                               // heavy drops fall out at once, the fine mist hangs a little
  }
  var thrown = 0.0;
  s = mix(s, around, 1.0 - exp(-dt * vec4f(vec3f(1.5), 1.6 * spread)));
  var tint = vec3f(0.0);                                                 // the coloured part of the smoke goes wherever the smoke goes
  if (G[53].y > 0.0 && s.w > 0.0) {
    tint = mist4(from_q).yzw;
    let i = vec3f(1.0, 0.0, 0.0);
    let beside = (mist4(from_q + i) + mist4(from_q - i) + mist4(from_q + i.yxy) + mist4(from_q - i.yxy) + mist4(from_q + i.yyx) + mist4(from_q - i.yyx)).yzw / 6.0;
    tint = mix(tint, beside, 1.0 - exp(-dt * 1.6 * spread));
  }
  var v = s.xyz;
  let slope = vec3f(xp.w - xm.w, yp.w - ym.w, (zp.w - zm.w) * 0.6);
  v -= slope * (min(1.0, 1.0 / (0.15 + s.w)) * 3.2 * spread * dt);
  let thick = saturate(s.w * 6.0);
  v.z += 1.1 * P[0].w * thick * dt;                                              // warm smoke rises
  let t = P[1].w;                                                               // slow swirls
  v += vec3f(sin(p.y * 1.7 + t * 0.9) + cos(p.z * 2.3 - t), sin(p.z * 1.9 + t * 0.7) + cos(p.x * 1.6 + t * 1.1), 0.5 * (sin(p.x * 2.1 - t * 0.8) + cos(p.y * 1.8 + t))) * (1.8 * max(thick, saturate(m * 4.0)) * dt);
  v *= exp(-dt * 0.9);                                                          // the air comes to rest again
  // Cars drag the air around and behind them along
  var gust = vec3f(0.0);
  var pull = 0.0;
  var close = 900.0;                                                            // how fast the nearest car is, within 30 m
  var rush = 0.0;
  var jet = vec3f(0.0);                                                         // a burnout: air thrown back by the spinning wheels, in a widening cone
  var blow = 0.0;
  var thin = 0.0;
  var curl = vec4f(0.0);                                                        // air turning with a spinning wheel, how much
  var feed = 9.0;
  var stray = vec4f(0.0);                                                       // smoke around the car but outside the cone: which way it's drawn, how much
  var made = 0.0;                                                               // smoke laid down by the wheels in one even trail
  var keep = 1.0;                                                               // how much the game's own puffs still count
  for (var i = 0u; i < 13u; i++) {
    let car = G[4u + i * 2u];
    let cv = G[5u + i * 2u].xyz;
    let speed = length(cv);
    if (car.w < 0.5) { continue; }
    let d = p - car.xyz;
    if (dot(d, d) < close) { close = dot(d, d); rush = speed; }
    let burn = abs(G[5u + i * 2u].w) * min(P[3].y, 1.0);
    if (burn > 0.01 && dot(d, d) < 400.0) {
      let ahead = heading(i);
      let side = vec3f(-ahead.y, ahead.x, 0.0);
      let x = select(-1.35, 1.35, G[5u + i * 2u].w < 0.0) - dot(d, ahead);       // metres behind the axle
      let y = dot(d, side);
      let z = d.z + 0.42;                                                       // above the road
      let far = max(x, 0.0);
      let hub = vec3f(x, abs(y) - 0.75, z - 0.35);
      let grip = burn * exp(-dot(hub, hub) * 2.2);
      if (grip > curl.w) { curl = vec4f((ahead * hub.z + vec3f(0.0, 0.0, hub.x) + side * (0.35 * sign(y))) * 5.0, grip); }
      let wide = vec2f(max(abs(y) - 0.7, 0.0) / (0.45 + 0.34 * far), max(z - 0.25 - 0.12 * far, 0.0) / (0.4 + 0.3 * far));
      let cone = smoothstep(-0.5, 0.2, x) * exp(-1.5 * dot(wide, wide));
      let b = burn * (1.0 - smoothstep(9.0, 17.0, x)) * cone;
      let out = burn * (1.0 - cone) * (1.0 - smoothstep(3.0, 6.0, length(d)));
      if (out > stray.w) { stray = vec4f(-ahead * 3.0 - side * (0.6 * y) - vec3f(0.0, 0.0, 0.5), out); }
      if (b > blow) {
        let u = 7.0 * P[3].y * exp(-far / 7.0);
        blow = b;
        jet = (side * (y / (far + 2.0)) - ahead + vec3f(0.0, 0.0, 0.15)) * u;
        thin = 0.15 + 0.07 * far;                                           // the wider the cone, the thinner the smoke
      }
      // Only what comes off the tires counts now: the game's older puffs stay around the car and made a dome
      let off = vec3f(max(abs(x - 0.2) - 0.5, 0.0), max(abs(y) - 0.9, 0.0), max(z - 0.35, 0.0));
      if (dot(d, d) < 64.0) { feed = min(feed, mix(1.0, max(2.3 * exp(-dot(off, off) * 6.0), min(0.3 * P[3].z, 1.0)), burn)); }
    }
    let smokes = G[40u + i];
    if (P[3].w > 0.0 && smokes.z > 0.01 && dot(d, d) < 484.0) {
      keep = min(keep, 1.0 - smokes.z * (1.0 - burn) * (1.0 - smoothstep(18.0, 22.0, length(d))));
      if (dot(d, d) < 36.0) {
        let ahead = heading(i);
        let side = vec3f(-ahead.y, ahead.x, 0.0);
        let path = cv / max(speed, 0.5);
        let long = 0.5 + min(speed * dt * 1.5, 3.0);                             // reaches back past where the wheel was a picture ago, so there are no gaps
        for (var k = 0u; k < 4u; k++) {
          let rear = k < 2u;
          let e0 = d + vec3f(0.0, 0.0, 0.2) - ahead * select(1.35, -1.35, rear) - side * select(-0.75, 0.75, (k & 1u) == 0u);
          let back = clamp(-dot(e0, path), 0.0, long);
          let e = e0 + path * back;
          let r = 0.42 + 0.1 * back;
          made = max(made, select(smokes.y, smokes.x, rear) * (1.0 - burn) * P[3].w * exp(-dot(e, e) / (r * r)));
        }
      }
    }
    if (speed < 0.7) { continue; }
    if (dot(d, d) > 64.0) { continue; }
    let f = cv / speed;
    let x = dot(d, f);
    let e = vec3f(length(d - f * x - vec3f(0.0, 0.0, 0.2)) / 1.4, max(x - 1.2, 0.0) / 1.0, max(-x - 2.0, 0.0) / 2.5);
    let w = exp(-dot(e, e) * 1.5);
    if (w > pull) { pull = w; gust = cv; }
    if (G[30].x <= 0.0 || speed < 4.0) { continue; }
    // Spray: thrown back by the wheels, most by the rear ones, plus a thin veil around the car
    let ahead = select(U2F_V[165u + i * 3u].xyz, U2F_V[32].xyz, i == 12u);
    let side = vec3f(-ahead.y, ahead.x, 0.0);
    let fast = saturate((speed - 4.0) / 40.0);
    let force = G[30].x * fast * (0.6 + 0.4 * fast);
    let low = d + vec3f(0.0, 0.0, 0.42);                                         // from the road below the middle of the car
    let l = vec3f(dot(low, ahead), dot(low, side), low.z);
    let long = 0.9 + 1.4 * fast + min(speed * dt, 3.0);
    for (var k = 0u; k < 4u; k++) {
      let rear = k < 2u;
      let e0 = low - ahead * select(1.3, -1.5, rear) - side * select(-0.78, 0.78, (k & 1u) == 0u) - vec3f(0.0, 0.0, 0.22);
      let back = clamp(-dot(e0, f), 0.0, long);
      let e = e0 + f * back;
      let r = 0.3 + 0.2 * back / long + 0.1 * back * fast;
      let up = e.z - 0.12 * back;
      let g = exp(-(dot(e.xy, e.xy) + up * up * 1.4) / (r * r));
      thrown = max(thrown, g * force * select(0.9, 2.8, rear) * (1.0 - 0.45 * back / long));
    }
    let veil = vec3f(max(abs(l.x) - 2.0, 0.0) / 0.9, max(abs(l.y) - 0.75, 0.0) / 0.55, max(l.z - 0.2, 0.0) / 0.7);
    thrown = max(thrown, 0.4 * force * exp(-dot(veil, veil)));
  }
  v = mix(v, gust * (0.45 * P[1].x), pull * (1.0 - exp(-dt * 5.0)) * step(0.001, P[1].x));
  // The game's own puffs behind a car that's driving, not spinning its wheels, on a wet road are water: they become spray
  // Only gray smoke comes from the tires; nitrous stays as the game makes it
  let own = min(top3(fed_tint), fed);
  fed = (fed - own) * select(feed, 1.0, feed > 8.0) * keep;
  fed = max(fed, made * (0.8 + 0.2 * sin(p.x * 2.3 + t * 5.0) * sin(p.y * 2.9 - t * 4.0)));
  let water = fed * smoothstep(5.0, 11.0, rush) * saturate(G[30].x * 4.0);
  fed += own - water;
  // New smoke moves with the car that made it, a little slower, and wells up
  if (fed > 0.003) { v = mix(v, gust * (0.3 * P[1].x * min(pull * 2.0, 1.0)) + vec3f(0.0, 0.0, 0.5 * P[0].w), (1.0 - exp(-dt * 4.0)) * fed / (fed + s.w)); }
  v = mix(v, stray.xyz * P[3].y, stray.w * (1.0 - exp(-dt * 1.0)));                // the draught of the jet pulls that smoke in
  v = mix(v, jet, blow * (1.0 - exp(-dt * 8.0)));
  v = mix(v, curl.xyz, 0.75 * curl.w * (1.0 - exp(-dt * 14.0)));
  let left = exp(-dt * (1.0 / max(P[0].y, 0.05) + thin * blow * (1.0 + 4.0 * min(s.w, 1.0)) + stray.w * min(0.05 + 5.0 * s.w / max(P[3].z, 0.2), 4.0)));
  // Nitrous is a jet of gas that's gone at once, tire smoke hangs around
  let left_own = exp(-dt / max(P[4].x, 0.03));
  let was_own = min(top3(tint), s.w);
  var w = (s.w - was_own) * left + was_own * left_own;
  w = max(w, 0.0) - 0.0006 * dt;
  w = max(w, fed);
  tint = max(tint * left_own, fed_tint);
  if (raining) {
    let gusty = 0.72 + 0.28 * sin(p.x * 3.1 + t * 23.0) * sin(p.y * 2.7 - t * 19.0);      // never quite even
    thrown *= gusty;
    if (thrown > 0.01) { v = mix(v, gust * 0.35 + vec3f(0.0, 0.0, 0.8), (1.0 - exp(-dt * 6.0)) * thrown / (thrown + s.w + 0.1)); }
    m = max(m, max(thrown, min(water * 3.0, 3.0) * min(G[30].x, 1.0)));
  }
  let h = dot(G[3].xyz, p) + G[3].w;
  if (h < 0.35) { v.z = max(v.z, 0.0); }                                         // the road stops it
  let edge = min(min(f32(min(c.x, SX - 1 - c.x)), f32(min(c.y, SX - 1 - c.y))), f32(SZ - 1 - c.z) + 1.0) / 8.0;
  w *= mix(exp(-dt * 6.0), 1.0, saturate(edge));                                  // thins out at the edge of the box
  m *= mix(exp(-dt * 6.0), 1.0, saturate(edge));
  tint *= mix(exp(-dt * 6.0), 1.0, saturate(edge));
  if (w < 0.0008) { w = 0.0; }
  w = min(w, 20.0);
  tint *= min(1.0, w / max(top3(tint), 1e-5));
  if (m < 0.003) { m = 0.0; }
  v *= min(1.0, 40.0 / max(length(v), 1e-3));
  if (w > 0.004 || m > 0.006) { atomicStore(&O[block_at(c)], 1u); }
  textureStore(MistNew, c, vec4f(min(m, 20.0), tint));
  textureStore(New, c, vec4f(v, min(w, 20.0)));
}
// Light in every cell with smoke. Here 'Old' is the air just worked out
@compute @workgroup_size(8, 8, 4) fn light(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (any(c >= SIZE)) { return; }
  let s = textureLoad(Old, c, 0);
  let near = max(max(textureLoad(Old, min(c + vec3i(1, 0, 0), SIZE - 1), 0).w, textureLoad(Old, max(c - vec3i(1, 0, 0), vec3i(0)), 0).w), max(max(textureLoad(Old, min(c + vec3i(0, 1, 0), SIZE - 1), 0).w, textureLoad(Old, max(c - vec3i(0, 1, 0), vec3i(0)), 0).w), max(textureLoad(Old, min(c + vec3i(0, 0, 1), SIZE - 1), 0).w, textureLoad(Old, max(c - vec3i(0, 0, 1), vec3i(0)), 0).w)));
  let damp = G[30].y > 0.0 && textureLoad(MistOld, c, 0).x > 0.002;
  if (max(s.w, near) < 0.002 && !damp) { textureStore(Lit, c, vec4f(0.0, 0.0, 0.0, 1.0)); return; }
  var over = 0.0;                                                               // smoke between here and the sky
  for (var k = 1; k <= 5; k++) { over += air(vec3f(c) + 0.5 + vec3f(0.0, 0.0, f32(k * (k + 1)) * 0.5)).w * f32(k); }
  let open = exp(-0.5 * over * CELL * P[1].y);
  var l = vec3f(0.0);
  if ((bitcast<u32>(U2F_V[3].x) & 512u) != 0u && U2F_V[4].w < 0.5 && P[1].z > 0.0) {      // out in the world, at night
    for (var i = 0u; i < 24u; i++) { MAP[i] = i32(round(G[32u + i / 4u][i % 4u])); }
    let p = (vec3f(c) + 0.5) * CELL + G[0].xyz;
    let h = max(dot(G[3].xyz, p) + G[3].w, 0.05);
    let low = exp(-h / 0.9);
    var glow = vec3f(0.0);
    if (low > 0.02) {
      let u = (vec2f(c.xy) + 0.5 + select(G[1].xy, vec2f(0.0), G[1].x > 9000.0)) / f32(SX);        // the map was made just before the box moved on
      for (var k = 0; k < 16; k++) {
        let a = f32(k) * 2.3999632;
        let r = sqrt((f32(k) + 0.5) / 16.0) * (0.5 + 1.1 * h);
        glow += textureSampleLevel(Neon, smp, (u + vec2f(cos(a), sin(a)) * (r / BOX.x)) * vec2f(1.0, 1.0), 0.0).rgb;
      }
      glow *= low * 3.0 / 16.0;
    }
    // The game lists some cars' neon as lights and draws a sheet of glow for some, sometimes both: the brighter one counts,
    // so a car keeps its colour whichever other cars come into view
    let other = u2fx_fx_light(p, 0.6 * (1.0 - open));
    l = (other + max(glow, U2FX_NEON_LIGHT)) * P[1].z;
    l *= select(vec3f(0.85), mix(vec3f(0.8), min(G[2].rgb * 2.0, vec3f(1.0)), 0.5), G[2].w > 0.5);
  }
  textureStore(Lit, c, vec4f(min(l, vec3f(8.0)), open));
}
`;
  const volMarch = (ms) => /* wgsl */ `
@group(0) @binding(0) var<uniform> U2F_V: array<vec4f, 200>;
@group(0) @binding(1) var zTex: texture_depth_${ms ? 'multisampled_' : ''}2d;
@group(0) @binding(2) var cTex: texture_2d<f32>;
@group(0) @binding(3) var dTex: texture_2d<f32>;
@group(0) @binding(4) var Air: texture_3d<f32>;
@group(0) @binding(5) var<uniform> Q: array<vec4f, 3>;                          // width, height, thickness, wisps   time, light, 1 = there is simulated air, 1 = puffs outside it   how much light smoke throws back (gray), how white thick spray is, how thick nitrous is
@group(0) @binding(6) var<storage, read> U2S: U2fxTiles;
@group(0) @binding(7) var<storage, read> U2D: array<f32>;
@group(0) @binding(8) var<storage, read_write> OUT: array<u32>;
@group(0) @binding(9) var<storage, read> G: array<vec4f, 64>;
@group(0) @binding(10) var<storage, read> O: array<u32>;
@group(0) @binding(11) var Lit: texture_3d<f32>;
@group(0) @binding(12) var smp: sampler;
@group(0) @binding(13) var Mist: texture_3d<f32>;
${SIM_HEAD()}${SM_STRUCTS}
fn lin(z: f32) -> f32 { let c = U2F_V[18] * z + U2F_V[19]; return clamp(abs(c.z / select(c.w, 1e-5, abs(c.w) < 1e-5)), 0.02, 2000.0); }
fn hash(p: vec3i) -> f32 {
  var h = bitcast<u32>(p.x) * 374761393u + bitcast<u32>(p.y) * 668265263u + bitcast<u32>(p.z) * 2147483647u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return f32((h ^ (h >> 16u)) & 65535u) / 65535.0;
}
fn noise(p: vec3f) -> f32 {
  let i = vec3i(floor(p));
  let q = fract(p);
  let u = q * q * (3.0 - 2.0 * q);
  let o = vec2i(0, 1);
  return mix(mix(mix(hash(i), hash(i + o.yxx), u.x), mix(hash(i + o.xyx), hash(i + o.yyx), u.x), u.y),
    mix(mix(hash(i + o.xxy), hash(i + o.yxy), u.x), mix(hash(i + o.xyy), hash(i + o.yyy), u.x), u.y), u.z);
}
${SHADOW_LOOKUP()}${fxLightWgsl(true)}
fn amount(ndc: vec2f) -> f32 {
  let d = vec2i(Q[0].xy);
  return textureLoad(cTex, clamp(vec2i(vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5) * Q[0].xy), vec2i(0), d - 1), 0).a * Q[0].z;
}
fn to_ndc(v: vec3f) -> vec2f { return (v.xy * vec2f(U2F_V[12].x, U2F_V[13].y) + U2F_V[14].xy * v.z) / max(v.z, 0.05); }
// The simulated air: walk along the line of sight, skipping blocks of cells without smoke
fn wisps(p: vec3f, s: vec4f, z: f32, all: f32, wet: f32) -> f32 {                                     // thin smoke is ragged, thick smoke full
  let rag = mix(Q[0].w, max(Q[0].w, 0.4), wet);                                    // spray is always a bit streaky
  if (rag <= 0.0) { return 1.0; }
  var n = 0.0;
  for (var k = 0; k < 2; k++) {                                                  // the pattern drifts with the air, in two alternating turns so it never stretches
    let t = fract(Q[1].x / 1.8 + f32(k) * 0.5);
    let q = (p - s.xyz * ((t - 0.5) * 1.8)) * 1.9 + f32(k) * 17.3;
    let a = noise(q);
    n += (1.0 - abs(2.0 * t - 1.0)) * (a * 0.6 + noise(q * 2.9 + a * 1.5) * 0.4);
  }
  let much = rag * (1.0 + 2.5 * exp(-4.0 * all)) * (1.0 - smoothstep(15.0, 45.0, z));
  return mix(1.0, 2.0 * smoothstep(0.3, 0.7, n), min(much, 1.0));
}
// Thin spray is a darker gray than the thick white plume right behind the wheels
fn spray_colour(m: f32) -> vec3f {
  let k = smoothstep(0.08, 1.1, m);
  return min(G[31].rgb * mix(0.75, 0.8 + 2.2 * Q[2].y, k), vec3f(1.2));
}
fn walk(cam: vec3f, ray: vec3f, zs: f32, jitter: f32, base: vec3f) -> vec4f {
  let o = cam - G[0].xyz;
  let inv = 1.0 / select(ray, vec3f(1e-5), abs(ray) < vec3f(1e-5));
  let ta = -o * inv;
  let tb = (BOX - o) * inv;
  let near = min(ta, tb);
  let far = max(ta, tb);
  var z = max(max(near.x, max(near.y, near.z)), 0.12);
  let end = min(min(far.x, min(far.y, far.z)), zs);
  let len = length(ray);
  let raining = G[30].y > 0.0;
  var T = 1.0;
  var sum = vec3f(0.0);
  var h = clamp(z * 0.03, 0.16, 0.6);
  z += h * jitter;
  for (var i = 0; i < 90; i++) {
    if (z >= end || T < 0.015) { break; }
    let q = (o + ray * z) / CELL;
    let b = vec3i(clamp(q, vec3f(0.0), vec3f(f32(SX) - 1.0, f32(SX) - 1.0, f32(SZ) - 1.0))) / 8;
    if (O[u32((b.z * (SX / 8) + b.y) * (SX / 8) + b.x)] == 0u) {
      let e = (vec3f(b) * 8.0 + select(vec3f(0.0), vec3f(8.0), inv > vec3f(0.0))) * CELL;
      let out = (e - o) * inv;
      z = max(min(out.x, min(out.y, out.z)), z) + 0.02 + 0.1 * h * jitter;
      continue;
    }
    h = clamp(z * 0.03, 0.16, 0.6);
    let u = q / vec3f(vec3i(SX, SX, SZ));
    let s = textureSampleLevel(Air, smp, u, 0.0);
    let M = textureSampleLevel(Mist, smp, u, 0.0);
    let m = select(0.0, M.x, raining);
    if (max(s.w, m) > 0.003) {
      let top = max(M.y, max(M.z, M.w));
      let own = saturate(top / max(s.w, 1e-4));                                   // smoke with a colour of its own (nitrous) keeps it, and stays as thick as the game's
      let hue = mix(vec3f(1.0), M.yzw / max(top, 1e-4), own);
      let gray = mix(Q[2].x, 1.0, own);
      let all = s.w * mix(Q[0].z, ${f(SIM_THICK)} * Q[2].z, own) + m;
      let wet = m / max(all, 1e-4);
      let k = all * wisps(o + ray * z + G[0].xyz, s, z, all, wet) * h * len * saturate((zs - z) / h + 0.3) * smoothstep(0.2, 1.4, z);
      let a = 1.0 - exp(-k);
      let l = textureSampleLevel(Lit, smp, u, 0.0);
      let c = mix(mix(base * gray, hue * G[53].x, own), spray_colour(m), wet) * mix(0.62, 1.15, l.a) + l.rgb * mix(hue * gray, vec3f(1.0), wet);
      sum += c * (a * T);
      T *= 1.0 - a;
    }
    z += h;
  }
  return vec4f(sum, 1.0 - T);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2u(Q[0].xy);
  if (any(id.xy >= size)) { return; }
  let at = ${VOL_AT}u + (id.y * size.x + id.x) * 3u;
  let px = vec2i(id.xy);
  let dim = vec2i(textureDimensions(zTex));
  let zs = lin(textureLoad(zTex, clamp(vec2i((vec2f(px) + 0.5) * vec2f(dim) / vec2f(size)), vec2i(0), dim - 1), 0));
  OUT[at + 2u] = bitcast<u32>(zs);
  let ndc = vec2f((f32(px.x) + 0.5) / Q[0].x * 2.0 - 1.0, 1.0 - (f32(px.y) + 0.5) / Q[0].y * 2.0);
  let v = vec3f((ndc - U2F_V[14].xy) / vec2f(U2F_V[12].x, U2F_V[13].y), 1.0);       // this pixel's line of sight, 1 m deep
  let ray = vec3f(dot(U2F_V[8].xyz, v), dot(U2F_V[9].xyz, v), dot(U2F_V[10].xyz, v));
  let cam = U2F_V[28].xyz;
  let jitter = fract(52.9829189 * fract(dot(vec2f(px), vec2f(0.06711056, 0.00583715))));
  var got = vec4f(0.0);
  if (Q[1].z > 0.5) { got = walk(cam, ray, zs, jitter, G[2].rgb); }
  let C = textureLoad(cTex, px, 0);
  let flat_c = C.rgb / max(C.a, 1e-4);
  let top = max(flat_c.r, max(flat_c.g, flat_c.b));
  let own = smoothstep(0.35, 0.6, (top - min(flat_c.r, min(flat_c.g, flat_c.b))) / max(top, 1e-4));     // the same for puffs outside the box
  let gray = mix(Q[2].x, 1.0, own);
  let tau = C.a * mix(Q[0].z, ${f(SIM_THICK)} * Q[2].z, own) * Q[1].w;
  if (tau < 0.003 || got.a > 0.98) { OUT[at] = pack2x16float(got.rg); OUT[at + 1u] = pack2x16float(got.ba); return; }
  let D = textureLoad(dTex, px, 0);
  var base = mix(vec3f(dot(C.rgb / C.a, vec3f(0.299, 0.587, 0.114))), C.rgb / C.a, mix(0.15, 1.0, own));     // only a hint of the colour the game gave it, unless it's a strong one
  if (G[30].x > 0.0) { base = mix(base, spray_colour(0.5) / max(Q[2].x, 0.1), saturate(G[30].x) * (1.0 - own)); }      // cars farther away throw up spray too
  let mid = clamp(length(U2F_V[31].xyz - cam), 2.0, 60.0) * exp2(D.x / C.a);
  let wide = clamp(0.75 * D.z / C.a + 0.8 * mid * sqrt(max(D.y / C.a - D.x * D.x / (C.a * C.a), 0.0)), 0.12, 8.0);     // half the depth of the cloud here
  let z0 = max(mid - wide * 1.7, 0.15);
  let z1 = max(mid + wide * 1.7, z0 + 0.1);
  let night = (bitcast<u32>(U2F_V[3].x) & 512u) != 0u && U2F_V[4].w < 0.5 && Q[1].y > 0.0;
  find_maps();
  // Light from above has to get through the smoke that's on top: compare with how much there is a little higher up
  let vup = vec3f(U2F_V[10].x, U2F_V[10].y, U2F_V[10].z);                          // world up, seen from the camera
  let m = v * mid;
  let over = 0.6 * amount(to_ndc(m + vup * wide * 0.5)) + 0.4 * amount(to_ndc(m + vup * wide));
  let open = exp(-0.45 * over);
  const N = 12;
  let step_z = (z1 - z0) / f32(N);
  var dens: array<f32, N>;
  var total = 0.0;
  let len = length(ray);
  for (var i = 0; i < N; i++) {
    let z = z0 + (f32(i) + jitter) * step_z;
    let g = (z - mid) / wide;
    let p = ray * z + cam;
    let q = p * 2.1 - vec3f(0.0, 0.0, Q[1].x * 0.5);
    let n1 = noise(q + vec3f(0.0, Q[1].x * 0.12, 0.0));
    let n2 = noise(q * 2.7 + n1 * 1.5);
    let n3 = noise(q * 6.3 + n2);
    let n0 = n1 * 0.55 + n2 * 0.3 + n3 * 0.15;
    let near = 1.0 - smoothstep(12.0, 45.0, z);                                    // far away the wisps would only be noise
    let d = exp(-g * g);
    total += d;
    dens[i] = d * mix(1.0, 2.1 * smoothstep(0.3, 0.72, n0), min(Q[0].w * near, 1.0));
  }
  var T = 1.0;
  var sum = vec3f(0.0);
  for (var i = 0; i < N; i++) {
    let z = z0 + (f32(i) + jitter) * step_z;
    let clear = saturate((zs - z) / step_z + 0.5);                                 // ends softly at whatever stands in it
    if (clear <= 0.0) { break; }
    let k = dens[i] / max(total, 1e-3) * tau * clear;
    if (k < 1e-4) { continue; }
    let a = 1.0 - exp(-k);
    var l = base * mix(0.62, 1.15, open);
    if (night) { l += u2fx_fx_light(ray * z + cam, 0.6 * (1.0 - open)) * Q[1].y * mix(mix(vec3f(0.8), min(base * 2.0, vec3f(1.0)), 0.5), flat_c / max(top, 1e-4), own); }
    sum += l * (gray * a * T);
    T *= 1.0 - a;
    if (T < 0.01) { break; }
  }
  sum = got.rgb + sum * (1.0 - got.a);                                             // the rest is farther away, behind the simulated air
  OUT[at] = pack2x16float(sum.rg);
  OUT[at + 1u] = pack2x16float(vec2f(sum.b, 1.0 - T * (1.0 - got.a)));
}
`;
  // Since build 71416545 the game writes the kind of surface next to the colour: its shader became `gbuf_body_<name>`, called by a new
  // <name> with two results. For ours the colour alone will do, so put it back the way it was
  function oneTarget(code) {
    for (const [all, name, args] of [...code.matchAll(/@fragment fn (\w+)\(([^{]*)\) -> GbufOut \{[\s\S]*?\n\}/g)]) {
      const head = code.match(new RegExp(`fn gbuf_body_${name}\\([^{]*\\) -> vec4f \\{`));
      if (head) code = code.replace(all, () => '').replace(head[0], () => `@fragment fn ${name}(${args}) -> @location(0) vec4f {`);
    }
    return code;
  }
  function fxShader(code, entry, ms) {
    const m = code.match(new RegExp(`@fragment\\s+fn\\s+${entry ?? '\\w+'}\\s*\\(([^{]*?)\\)\\s*->\\s*@location\\(0\\)\\s*vec4f\\s*\\{`));
    const pos = code.match(/struct\s+VOut\s*\{[^}]*?@builtin\(position\)\s*(?:@\w+(?:\([^)]*\))?\s*)*(\w+)\s*:/)?.[1];
    if (!m || !pos || /@group\([23]\)/.test(code)) return null;
    const args = m[1].trim().replace(/,$/, '');
    const plain = args.replace(/@builtin\(\w+\)\s*/g, '');
    const names = [...plain.matchAll(/(\w+)\s*:/g)].map((x) => x[1]);
    const at = plain.match(/(\w+)\s*:\s*VOut\b/)?.[1];
    if (!at) return null;
    return code.replace(m[0], () => `fn u2fx_fx_inner(${plain}) -> vec4f {`) + `
@group(2) @binding(0) var<uniform> U2F_V: array<vec4f, 200>;                    // VisU: 3 counts, 8 view, 12 projection, 28 camera, 35 number of cars, 36 lights, 84 beams, 132 lamps, 164 cars
override U2FX_LIT: f32 = 0.0;                                                   // 1 = smoke, 0 = fences, windows and so on
struct U2fxOut { @location(0) c: vec4f, @location(1) l: vec4f }
${fxLightWgsl('')}
@group(2) @binding(1) var u2fx_fx_z: texture_depth_${ms ? 'multisampled_' : ''}2d;
fn u2fx_fx_lin(z: f32) -> f32 { let c = U2F_V[18] * z + U2F_V[19]; return clamp(abs(c.z / select(c.w, 1e-5, abs(c.w) < 1e-5)), 0.02, 2000.0); }
@fragment fn u2fx_fx_fs(${args}) -> U2fxOut {
  let c = u2fx_fx_inner(${names.join(', ')});
  let dim = vec2i(textureDimensions(u2fx_fx_z));
  let z = textureLoad(u2fx_fx_z, clamp(vec2i(${at}.${pos}.xy * 2.0), vec2i(0), dim - 1), 0);
  let a = saturate(c.a) * smoothstep(0.08, 0.4, u2fx_fx_lin(z) - u2fx_fx_lin(${at}.${pos}.z));     // things lying on a surface, like skid marks, don't count
  var o: U2fxOut;
  o.c = vec4f(dot(clamp(c.rgb, vec3f(0.0), vec3f(24.0)), vec3f(0.299, 0.587, 0.114)) * a, a, 0.0, a);
  o.l = vec4f(0.0, 0.0, 0.0, a);
  if (U2FX_LIT > 0.5 && a > 0.003 && (bitcast<u32>(U2F_V[3].x) & 512u) != 0u && U2F_V[4].w < 0.5) {      // out in the world, at night
    let w = u2fx_fx_lin(${at}.${pos}.z);
    let ndc = ${at}.${pos}.xy * 4.0 / vec2f(dim) - 1.0;
    let v = vec3f((vec2f(ndc.x, -ndc.y) - U2F_V[14].xy) / vec2f(U2F_V[12].x, U2F_V[13].y), 1.0) * w;
    let p = vec3f(dot(U2F_V[8].xyz, v), dot(U2F_V[9].xyz, v), dot(U2F_V[10].xyz, v)) + U2F_V[28].xyz;
    o.l = vec4f(u2fx_fx_light(p, a) * a, a);
  }
  return o;
}
`;
  }
  // The game's puffs of smoke and dust, told apart from other see-through things by the kind of vertex shader they use
  const FX_SMOKE = /^\/\/ vs_main: vs_1_1, 17 instructions, vs_kmax 13\b/;
  const FX_NEON = /^\/\/ vs_main: vs_1_1, 15 instructions, vs_kmax 10\b/;       // the sheet of glow under a car
  // Note the game's see-through pipelines; ours are made once the first of their draws shows up
  function fxNote(dev, desc, pipe) {
    const t = desc?.fragment?.targets?.[0];
    const b = t?.blend;
    const thin = t?.format === 'rg11b10ufloat';                 // no alpha there, so its blending says nothing
    if (!b || !(thin || t.format === 'rgba16float') || !/^p\d/.test(desc.label ?? '')) return;
    const smoke = b.color?.srcFactor === 'src-alpha' && b.color?.dstFactor === 'one-minus-src-alpha' && (thin ? !desc.depthStencil?.depthWriteEnabled : b.alpha?.srcFactor === 'zero' && b.alpha?.dstFactor === 'one-minus-src-alpha');
    const vs = SM.vsCode.get(desc.vertex?.module) ?? '';
    const puff = smoke && FX_SMOKE.test(vs);
    FX.info.set(pipe, { dev, desc: { ...desc }, smoke, puff, sheet: !smoke && b.color?.srcFactor === 'src-alpha' && b.color?.dstFactor === 'one' && FX_NEON.test(vs), state: 0 });
  }
  function fxMake(pipe, info) {
    const { dev, desc } = info;
    const z = SSR.parts.z?.v;
    if (info.state || FX.off || !z || !SM.dev) return;
    info.state = 1;
    const ms = (viewMs.get(z) ?? 1) > 1;
    const bgls = SSR.layoutBGLs.get(desc.layout);
    const text = FX.code.get(desc.fragment.module);
    if (!bgls || bgls.length !== 2 || !text || [...(desc.vertex.buffers ?? [])].length) { FX.log.unusable++; return; }
    let own = FX.mods.get(desc.fragment.module);
    dev.pushErrorScope('validation');
    try {
      if (!own) {
        const code = fxShader(text, desc.fragment.entryPoint, ms);
        own = { mod: code && origCreateShaderModule.call(dev, { label: 'u2fx smoke', code }) };
        FX.mods.set(desc.fragment.module, own);
      }
      if (!own.mod) { FX.log.unusable++; return; }
      FX.bgl ??= dev.createBindGroupLayout({ label: 'u2fx smoke', entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth', multisampled: ms } }] });
      origCreateRenderPipelineAsync.call(dev, {
        label: 'u2fx smoke',
        layout: origCreatePipelineLayout.call(dev, { label: 'u2fx smoke', bindGroupLayouts: [...bgls, FX.bgl] }),
        vertex: desc.vertex,
        fragment: { module: own.mod, entryPoint: 'u2fx_fx_fs', constants: { ...(desc.fragment.constants ?? {}), U2FX_LIT: info.puff ? 1 : 0 }, targets: ['rg16float', 'rgba16float'].map((format) => ({ format, blend: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } })) },
        primitive: desc.primitive,
      }).then((p) => { FX.pipes.set(pipe, p); FX.log.pipelines++; }, (e) => { FX.log.unusable++; FX.log.error = String(e?.message ?? e).slice(0, 600); });
    } finally {
      dev.popErrorScope().then((e) => { if (e) FX.log.error = e.message.slice(0, 600); }, () => {});
    }
  }
  // Smoke is what's drawn in ever changing amounts with the same picture on it; other effects with this shader keep theirs
  function volIs(n) {
    const tex = FX.texOf.get(FX.bg1?.bg);
    if (!tex) return false;
    let g = FX.groups.get(tex);
    if (!g) {
      if (FX.groups.size > 60) for (const [k, x] of FX.groups) if (!x.smoke) FX.groups.delete(k);      // what is known to be smoke stays known
      FX.groups.set(tex, g = { size: `${tex.width}x${tex.height}`, format: tex.format, label: tex.label, draws: 0, sizes: {}, smoke: false });
    }
    g.draws++;
    if (g.sizes[n] || Object.keys(g.sizes).length < 40) g.sizes[n] = (g.sizes[n] ?? 0) + 1;
    if (!g.smoke && Object.keys(g.sizes).filter((x) => x % 9).length >= 5) g.smoke = true;     // others grow too: tire tracks by 27 vertices, some by 18 or 54
    return g.smoke;
  }
  const VOL = { state: 'waiting for smoke', error: null, draws: 0, maps: 0, pipes: new WeakMap(), cards: [], neon: [], neonAge: 9, sheets: 0, neonSeen: 0, neonPipes: new WeakMap(), lists: new WeakMap(), ready: false, flushes: 0, lastFlushes: 1, stepped: true, puffedAt: 0, waitFor: 0, listed: 0, listPuffs: 0, log: { most: 0, lost: 0, late: 0 }, activeUntil: 0, turn: 0, fresh: true, off: false, on: false, empty: true, w: 0, h: 0 };
  function volFail(msg) {
    VOL.off = true; VOL.ready = false;
    VOL.state = 'off after an error'; VOL.error = String(msg).slice(0, 600);
    console.error('[u2fx] 3D smoke switched off:', msg);
    try { if (VOL.buf) SM.dev.queue.writeBuffer(VOL.buf, 0, new Uint32Array(3)); } catch { /* ignore */ }
  }
  const volWanted = () => volOn() && (CMP.side(1) ?? CMP.sets()[0]).smokeThick > 0;       // smoke
  const mistWanted = () => volOn() && (CMP.side(1) ?? CMP.sets()[0]).rainMist > 0;       // spray in the rain
  const volOn = () => !VOL.off && !FX.off && !!SM.dev && !CMP.whole('original') && !!SSR.hist && SM.log.pictures > 0 && SM.mine && smUsed();
  // What smoke and spray share: the air and the walk through it
  function volBase(dev, ms) {
    const F = GPUShaderStage.FRAGMENT, C = GPUShaderStage.COMPUTE, V = GPUShaderStage.VERTEX;
    const depth = { sampleType: 'depth', multisampled: ms }, raw = { sampleType: 'unfilterable-float' }, ro = { type: 'read-only-storage' }, rw = { type: 'storage' }, un = { type: 'uniform' };
    const vol3 = { sampleType: 'float', viewDimension: '3d' }, out3 = { access: 'write-only', format: 'rgba16float', viewDimension: '3d' };
    VOL.bgl ??= dev.createBindGroupLayout({ label: 'u2fx volume cards', entries: [{ binding: 0, visibility: F | V, buffer: un }, { binding: 1, visibility: F, texture: depth }, { binding: 2, visibility: F | V, buffer: ro },
      { binding: 3, visibility: V, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 16 } }] });
    if (!VOL.marchBgl) {
      const layout = (bgl) => origCreatePipelineLayout.call(dev, { label: 'u2fx volume', bindGroupLayouts: [bgl] });
      const make = (bgl, module, entryPoint) => origCreateComputePipelineAsync.call(dev, { label: `u2fx volume ${entryPoint}`, layout: layout(bgl), compute: { module, entryPoint } });
      VOL.marchBgl = dev.createBindGroupLayout({ label: 'u2fx volume', entries: [
        ...[un, , , , , un, ro, ro, rw, ro, ro].flatMap((buffer, binding) => (buffer ? [{ binding, visibility: C, buffer }] : [])),
        { binding: 1, visibility: C, texture: depth }, { binding: 2, visibility: C, texture: raw }, { binding: 3, visibility: C, texture: raw }, { binding: 4, visibility: C, texture: vol3 }, { binding: 11, visibility: C, texture: vol3 }, { binding: 12, visibility: C, sampler: {} }, { binding: 13, visibility: C, texture: vol3 }] });
      VOL.simBgl = dev.createBindGroupLayout({ label: 'u2fx volume air', entries: [
        ...[un, un, rw, rw, rw, ro, ro, ro].map((buffer, binding) => ({ binding, visibility: C, buffer })),
        { binding: 8, visibility: C, texture: raw }, { binding: 9, visibility: C, texture: raw }, { binding: 10, visibility: C, texture: vol3 }, { binding: 11, visibility: C, sampler: {} },
        { binding: 12, visibility: C, storageTexture: out3 }, { binding: 13, visibility: C, storageTexture: out3 }, { binding: 14, visibility: C, texture: { sampleType: 'float' } },
          { binding: 15, visibility: C, texture: vol3 }, { binding: 16, visibility: C, storageTexture: out3 }, { binding: 17, visibility: C, buffer: rw }] });
      const march = origCreateShaderModule.call(dev, { label: 'u2fx volume', code: volMarch(ms) }), sim = origCreateShaderModule.call(dev, { label: 'u2fx volume air', code: simWgsl() });
      Promise.all([make(VOL.marchBgl, march, 'main'), ...['begin', 'splat', 'step_air', 'light'].map((x) => make(VOL.simBgl, sim, x))])
        .then(([main, begin, splat, stepAir, light]) => { VOL.sim = { begin, splat, stepAir, light }; VOL.march = main; }, (e) => volFail(e?.message ?? e));
      simInit(dev);
    }
  }
  function mistMake() {
    if (VOL.marchBgl || !SSR.parts.z?.v || !SSR.probe) return;
    const dev = SM.dev;
    dev.pushErrorScope('validation');
    try { volBase(dev, (viewMs.get(SSR.parts.z.v) ?? 1) > 1); } finally { dev.popErrorScope().then((e) => { if (e) volFail(e.message); }, () => {}); }
  }
  function volMake(pipe, info) {
    if (info.vol !== undefined || !SSR.parts.z?.v || !SM.dev || !SSR.probe || VOL.off) return;
    info.vol = null;
    const { dev, desc } = info;
    const ms = (viewMs.get(SSR.parts.z.v) ?? 1) > 1;
    const bgls = SSR.layoutBGLs.get(desc.layout);
    const fsText = FX.code.get(desc.fragment.module) ?? '';
    const usable = bgls?.length === 2 && ![...(desc.vertex.buffers ?? [])].length;
    const code = usable && volCards(fsText, desc.fragment.entryPoint, ms);
    const list = usable && simList(SM.vsCode.get(desc.vertex.module) ?? '', desc.vertex.entryPoint, fsText, desc.fragment.entryPoint);
    if (!code || !list) { VOL.error = 'unexpected smoke shader'; return; }
    const cull = volCardVs(SM.vsCode.get(desc.vertex.module) ?? '', desc.vertex.entryPoint);
    dev.pushErrorScope('validation');
    try {
      volBase(dev, ms);
      const opt = desc.fragment.constants ? { constants: desc.fragment.constants } : {};
      const target = (format, operation) => { const b = { srcFactor: 'one', dstFactor: 'one', operation }; return { format, blend: { color: b, alpha: b } }; };
      const mod = (label, text) => origCreateShaderModule.call(dev, { label, code: text });
      const all = [
        origCreateRenderPipelineAsync.call(dev, { label: 'u2fx volume cards',
          layout: origCreatePipelineLayout.call(dev, { label: 'u2fx volume cards', bindGroupLayouts: [...bgls, VOL.bgl] }),
          vertex: cull ? { ...desc.vertex, module: mod('u2fx volume cards', cull), entryPoint: 'u2fx_card_vs' } : desc.vertex, primitive: desc.primitive,
          fragment: { module: mod('u2fx volume cards', code), entryPoint: 'u2fx_fx_fs', ...opt, targets: VOL_TARGETS.map((t) => target(...t)) } }),
        origCreateRenderPipelineAsync.call(dev, { label: 'u2fx volume puffs',
          layout: origCreatePipelineLayout.call(dev, { label: 'u2fx volume puffs', bindGroupLayouts: [...bgls, VOL.listBgl] }),
          vertex: { ...desc.vertex, module: mod('u2fx volume puffs', list.vs), entryPoint: 'u2fx_list_vs' }, primitive: { topology: 'triangle-list' },
          fragment: { module: mod('u2fx volume puffs', list.fs), entryPoint: 'u2fx_list_fs', ...opt, targets: [{ format: 'rgba32float' }, { format: 'rgba16float' }] } })];
      Promise.all(all).then(([cards, puffs]) => { VOL.lists.set(pipe, puffs); VOL.pipes.set(pipe, cards); }, (e) => volFail(e?.message ?? e));
    } finally { dev.popErrorScope().then((e) => { if (e) volFail(e.message); }, () => {}); }
  }
  function simNeonMake(pipe, info) {
    if (!VOL.neonBgl) return;               // with the first smoke
    info.vol = null;
    const { dev, desc } = info;
    const bgls = SSR.layoutBGLs.get(desc.layout);
    const code = bgls?.length === 2 && ![...(desc.vertex.buffers ?? [])].length && simNeon(SM.vsCode.get(desc.vertex.module) ?? '', desc.vertex.entryPoint);
    if (!code) return;
    dev.pushErrorScope('validation');
    try {
      const b = { srcFactor: 'src-alpha', dstFactor: 'one', operation: 'add' };
      origCreateRenderPipelineAsync.call(dev, { label: 'u2fx volume neon',
        layout: origCreatePipelineLayout.call(dev, { label: 'u2fx volume neon', bindGroupLayouts: [...bgls, VOL.neonBgl] }),
        vertex: { ...desc.vertex, module: origCreateShaderModule.call(dev, { label: 'u2fx volume neon', code }), entryPoint: 'u2fx_neon_vs' },
        primitive: { ...(desc.primitive ?? {}), cullMode: 'none' },
        fragment: { ...desc.fragment, targets: [{ format: 'rgba16float', blend: { color: b, alpha: b } }] },
      }).then((p) => VOL.neonPipes.set(pipe, p), (e) => { VOL.error = String(e?.message ?? e).slice(0, 600); });
    } finally { dev.popErrorScope().then((e) => { if (e) { VOL.neonPipes.delete(pipe); VOL.error = e.message.slice(0, 600); } }, () => {}); }
  }
  function simInit(dev) {
    const B = GPUBufferUsage, T = GPUTextureUsage, V = GPUShaderStage.VERTEX;
    const buf = (size, usage) => dev.createBuffer({ label: 'u2fx volume air', size, usage });
    VOL.set = dev.createBuffer({ label: 'u2fx volume settings', size: 48, usage: B.UNIFORM | B.COPY_DST });
    VOL.simSet = buf(80, B.UNIFORM | B.COPY_DST);
    VOL.state = 'starting';
    VOL.box = buf(64 * 16, B.STORAGE);
    VOL.fed = buf(SIM_X * SIM_X * SIM_Z * 16, B.STORAGE | B.COPY_DST);     // per cell: amount, coloured amount x 3
    VOL.cardSet = buf(256 * CARD_SETS, B.UNIFORM | B.COPY_DST);
    VOL.occ = buf((SIM_X / 8) ** 2 * (SIM_Z / 8) * 4, B.STORAGE | B.COPY_DST);
    VOL.drawSet = buf(256 * SIM_DRAWS, B.UNIFORM | B.COPY_DST);
    const tex = (size, format, dimension, usage) => dev.createTexture({ label: 'u2fx volume air', size, format, dimension, usage }).createView();
    const cube = () => tex([SIM_X, SIM_X, SIM_Z], 'rgba16float', '3d', T.STORAGE_BINDING | T.TEXTURE_BINDING);
    VOL.airs = [cube(), cube()];
    VOL.mists = [cube(), cube()];
    VOL.jobs = buf(32, B.STORAGE | B.COPY_SRC);
    VOL.go = buf(32, B.INDIRECT | B.COPY_DST);          // a copy: the same pass can't both start from it and hold it writable
    VOL.lit = cube();
    VOL.listTex = ['rgba32float', 'rgba16float'].map((x) => tex([SIM_PUFFS, 1], x, '2d', T.RENDER_ATTACHMENT | T.TEXTURE_BINDING));
    VOL.neonTex = tex([SIM_X, SIM_X], 'rgba16float', '2d', T.RENDER_ATTACHMENT | T.TEXTURE_BINDING);
    VOL.listBgl = dev.createBindGroupLayout({ label: 'u2fx volume puffs', entries: [{ binding: 0, visibility: V, buffer: { type: 'uniform' } }, { binding: 1, visibility: V, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 16 } }] });
    VOL.neonBgl = dev.createBindGroupLayout({ label: 'u2fx volume neon', entries: [{ binding: 0, visibility: V, buffer: { type: 'uniform' } }, { binding: 1, visibility: V, buffer: { type: 'read-only-storage' } }] });
  }
  function volSize(w, h) {
    const T = GPUTextureUsage, B = GPUBufferUsage;
    for (const x of [...(VOL.tex ?? []), VOL.buf]) if (x) SSR.grave.push({ tex: x, frame: SSR.frame });
    VOL.w = w; VOL.h = h;
    VOL.tex = VOL_TARGETS.map(([format]) => SM.dev.createTexture({ label: 'u2fx volume', size: [w, h], format, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING }));
    VOL.views = VOL.tex.map((t) => t.createView());
    VOL.buf = SM.dev.createBuffer({ label: 'u2fx volume', size: VOL_AT * 4 + w * h * 12, usage: B.STORAGE | B.COPY_DST });
    VOL.head ??= SM.dev.createBuffer({ label: 'u2fx volume size', size: 16, usage: B.COPY_SRC | B.COPY_DST });
    SM.dev.queue.writeBuffer(VOL.head, 0, new Uint32Array([w, h, 1, 0]));
    VOL.bg = null;
    smBind();
  }
  function volBind(U, z) {
    const dev = SM.dev, buffer = (binding, b, extra) => ({ binding, resource: { buffer: b, ...extra } }), visu = buffer(0, U.buf, { offset: U.off, size: 3200 });
    const group = (label, layout, entries) => origCreateBindGroup.call(dev, { label, layout, entries });
    VOL.bg = group('u2fx volume cards', VOL.bgl, [visu, { binding: 1, resource: z }, buffer(2, VOL.box), buffer(3, VOL.cardSet, { size: 16 })]);
    VOL.listBg = group('u2fx volume puffs', VOL.listBgl, [visu, buffer(1, VOL.drawSet, { size: 16 })]);
    VOL.neonBg = group('u2fx volume neon', VOL.neonBgl, [visu, buffer(1, VOL.box)]);
    // [k]: k = which of the two airs is the newer one
    VOL.marchBg = VOL.airs.map((air, k) => group('u2fx volume', VOL.marchBgl, [visu, { binding: 1, resource: z }, { binding: 2, resource: VOL.views[0] }, { binding: 3, resource: VOL.views[1] }, { binding: 4, resource: air },
      buffer(5, VOL.set), buffer(6, SM.tiles), buffer(7, SM.depth), buffer(8, VOL.buf), buffer(9, VOL.box), buffer(10, VOL.occ), { binding: 11, resource: VOL.lit }, { binding: 12, resource: SSR.sampler }, { binding: 13, resource: VOL.mists[k] }]));
    // [k]: reads air k, writes the other one
    VOL.simBg = VOL.airs.map((air, k) => group('u2fx volume air', VOL.simBgl, [visu, buffer(1, VOL.simSet), buffer(2, VOL.box), buffer(3, VOL.fed), buffer(4, VOL.occ), buffer(5, SSR.probe, { size: 12325 * 16 }), buffer(6, SM.tiles), buffer(7, SM.depth),
      { binding: 8, resource: VOL.listTex[0] }, { binding: 9, resource: VOL.listTex[1] }, { binding: 10, resource: air }, { binding: 11, resource: SSR.sampler }, { binding: 12, resource: VOL.airs[1 - k] }, { binding: 13, resource: VOL.lit }, { binding: 14, resource: VOL.neonTex },
      { binding: 15, resource: VOL.mists[k] }, { binding: 16, resource: VOL.mists[1 - k] }, buffer(17, VOL.jobs)]));
    VOL.ver = SSR.ver;
  }
  const volDraw = (p, d) => {
    p.setBindGroup(0, d.g0.bg, d.g0.off);
    p.setBindGroup(1, d.g1.bg, d.g1.off);
    if (d.ib) {
      if (d.ib.size === undefined) p.setIndexBuffer(d.ib.b, d.ib.fmt, d.ib.off); else p.setIndexBuffer(d.ib.b, d.ib.fmt, d.ib.off, d.ib.size);
      p.drawIndexed(...d.args);
    } else p.draw(...d.args);
  };
  function neonDraw(enc) {
    const g = origBeginRenderPass.call(enc, { label: 'u2fx volume neon', colorAttachments: [{ view: VOL.neonTex, loadOp: VOL.neonAge ? 'clear' : 'load', clearValue: [0, 0, 0, 0], storeOp: 'store' }] });
    for (const d of VOL.neon) { origSetPipeline.call(g, d.pipe); g.setBindGroup(2, VOL.neonBg); volDraw(g, d); }
    g.end();
    VOL.sheets = VOL.neon.length + (VOL.neonAge ? 0 : VOL.sheets);
    if (VOL.neon.length) VOL.neonAge = 0;
    VOL.neon = [];
  }
  // Where the puffs of each draw start, so that its vertices can be put together again. Every draw of a picture gets a place of its own;
  // the last place stays empty and is for draws that came too late
  const CARD_SETS = 512;
  function cardSets(cards) {
    const from = VOL.cardAt ?? 0, n = Math.min(cards.length, CARD_SETS - 1 - from);
    if (n > 0) {
      const data = new Uint32Array(n * 64);
      for (let i = 0; i < n; i++) { const { ib, args: [, , first, base] } = cards[i]; data.set(ib ? [base + first / 6 * 4, 4] : [first, 6], i * 64); }
      SM.dev.queue.writeBuffer(VOL.cardSet, from * 256, data);
      VOL.cardAt = from + n;
    }
    return (i) => [(i < n ? from + i : CARD_SETS - 1) * 256];
  }
  // The game draws a picture in several passes and any of them can have smoke: every batch joins the list, then the air moves on.
  // A batch that doesn't fit is cut short, never left out: the game's own cards are hidden by now, so its smoke would be gone
  function listPuffs(enc, cards) {
    const data = new Uint32Array(64 * SIM_DRAWS), list = [], from = VOL.listed;
    let puffs = VOL.listPuffs;
    for (const d of cards) {
      const [n, count, first, base, inst] = d.args;
      const all = Math.floor(n / 6), take = from + list.length < SIM_DRAWS && VOL.lists.get(d.game) ? Math.min(all, SIM_PUFFS - puffs) : 0;
      VOL.log.lost += all - take;
      if (!take) continue;
      const per = d.ib ? 4 : 6;                        // corners stored per puff
      data.set([puffs, d.ib ? base + first / 6 * 4 : first, per, 0], list.length * 64);
      list.push(take === all ? d : { ...d, args: d.ib ? [take * 6, count, first, base, inst] : [take * 6, count, first, base] });
      puffs += take;
    }
    if (!list.length) return;
    SM.dev.queue.writeBuffer(VOL.drawSet, from * 256, data, 0, list.length * 64);
    const l = origBeginRenderPass.call(enc, { label: 'u2fx volume puffs', colorAttachments: VOL.listTex.map((view) => ({ view, loadOp: from ? 'load' : 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' })) });
    list.forEach((d, k) => { origSetPipeline.call(l, VOL.lists.get(d.game)); l.setBindGroup(2, VOL.listBg, [(from + k) * 256]); volDraw(l, d); });
    l.end();
    VOL.listed += list.length; VOL.listPuffs = puffs;
    VOL.log.most = Math.max(VOL.log.most, puffs);
  }
  function simStep(enc, t) {
    const dev = SM.dev, puffs = VOL.listPuffs;
    dev.queue.writeBuffer(VOL.simSet, 0, new Float32Array([puffs, t.smokeFade, t.smokeSpread, t.smokeRise, t.smokePush, t.smokeThick * SIM_THICK, t.smokeLight, (performance.now() / 1000) % 3600, VOL.fresh0 ? 0 : 1, VOL.neonAge > 1 ? 0 : VOL.sheets, t.rainMist, Math.ceil(VOL.w / 8) + Math.ceil(VOL.h / 8) * 4096, t.sprayFade, t.smokeJet, t.smokeCloud, t.smokeTrail, t.nosFade, 0, 0, 0]));
    VOL.fresh0 = true;
    const run = (label, k, jobs) => {
      const c = enc.beginComputePass({ label });
      c.setBindGroup(0, VOL.simBg[k]);
      for (const [pipe, n] of jobs) { c.setPipeline(pipe); if (n) c.dispatchWorkgroups(n); else c.dispatchWorkgroupsIndirect(VOL.go, 0); }
      c.end();
    };
    const S = VOL.sim, k = VOL.turn;                   // 'begin' sees on the GPU whether there's any smoke or spray; if not, the rest has nothing to do
    if (puffs || VOL.puffs !== 0) enc.clearBuffer(VOL.fed);
    enc.clearBuffer(VOL.occ);
    run('u2fx volume begin', k, [[S.begin, 1]]);
    enc.copyBufferToBuffer(VOL.jobs, 0, VOL.go, 0, 32);
    if (VOL.neonAge > 1 && VOL.sheets) neonDraw(enc);      // no neon in sight any more
    run('u2fx volume air', k, [...(puffs ? [[S.splat, Math.ceil(puffs / 16)]] : []), [S.stepAir]]);
    VOL.turn = 1 - k;
    run('u2fx volume light', VOL.turn, [[S.light]]);
    VOL.stepped = true;
    VOL.puffs = puffs;
    VOL.air = (VOL.air ?? 0) + 1;
  }
  const SIM_THICK = 3;                               // so that thickness 1 looks as thick as the game's smoke
  function volFlush(gameEnc) {
    const cards = VOL.cards;
    VOL.cards = [];
    const U = SSR.parts.U?.v, z = SSR.parts.z?.v;
    const now = performance.now();
    const t = CMP.side(1) ?? CMP.sets()[0];
    if (cards.length) VOL.activeUntil = now + Math.min(t.smokeFade * 6, 60) * 1000 + 500;
    const last = ++VOL.flushes >= VOL.lastFlushes;
    const rain = mistWanted();
    if (rain) mistMake();
    const alive = rain || (VOL.ready && now < VOL.activeUntil);
    if ((!cards.length && !alive) || !(rain || volWanted()) || !VOL.march || !U || !z) {
      if (VOL.on && last) { gameEnc.clearBuffer(VOL.buf, 0, 16); VOL.on = false; VOL.fresh0 = false; }
      return;
    }
    if (VOL.testing) return;
    const test = !VOL.ready;       // first in a command list of its own; until that went well the game keeps drawing its cards
    // The air moves on once per picture: after the last pass that had puffs in the picture before, or, if that had none, right away
    if (cards.length) VOL.puffedAt = VOL.flushes;
    if (cards.length && VOL.stepped && !test) VOL.log.late += cards.length;                // more passes with smoke than last time: the next picture waits for them
    const move = test || (!VOL.stepped && (VOL.flushes >= VOL.waitFor || last));
    if (!test && !move && !cards.length && !last && !VOL.neon.length) return;
    if (test) { VOL.testing = true; SM.dev.pushErrorScope('validation'); }
    const enc = test ? SM.dev.createCommandEncoder({ label: 'u2fx volume test' }) : gameEnc;
    try {
      const w = Math.max(1, SSR.hist.w >> 2), h = Math.max(1, SSR.hist.h >> 2);
      if (w !== VOL.w || h !== VOL.h) volSize(w, h);
      if (VOL.ver !== SSR.ver || !VOL.bg) volBind(U, z);
      if (VOL.neon.length && !test) neonDraw(enc);
      if (test) VOL.listed = VOL.listPuffs = 0;
      if (cards.length && (test || !VOL.stepped)) listPuffs(enc, cards);
      if (move) simStep(enc, t);
      SM.dev.queue.writeBuffer(VOL.set, 0, new Float32Array([w, h, t.smokeThick * SIM_THICK, t.smokeWisps, (now / 1000) % 3600, t.smokeLight, 1, VOL.empty && !cards.length ? 0 : 1, 1 - 0.6 * t.smokeGray, t.sprayWhite, t.nosThick, 0]));
      const clear = VOL.empty || test;
      if (test || cards.length) {
        const p = origBeginRenderPass.call(enc, { label: 'u2fx volume cards', colorAttachments: VOL.views.map((view) => ({ view, loadOp: clear ? 'clear' : 'load', clearValue: [0, 0, 0, 0], storeOp: 'store' })) });
        const at = cardSets(cards);
        cards.forEach((d, i) => { origSetPipeline.call(p, d.pipe); p.setBindGroup(2, VOL.bg, at(i)); volDraw(p, d); });
        p.end();
        if (!test) VOL.empty = false;
      }
      if (test || last || !VOL.on) {                   // the scene is complete now
        const c = enc.beginComputePass({ label: 'u2fx volume' });
        c.setPipeline(VOL.march);
        c.setBindGroup(0, VOL.marchBg[VOL.turn]);
        c.dispatchWorkgroupsIndirect(VOL.go, 12);
        c.end();
        VOL.maps++;
        if (!test) { enc.copyBufferToBuffer(VOL.head, 0, VOL.buf, 0, 16); enc.copyBufferToBuffer(VOL.jobs, 24, VOL.buf, 8, 4); VOL.on = true; }
      }
      if (cards.length) VOL.draws = cards.length;
      if (test) SM.dev.queue.submit([enc.finish()]);
    } catch (err) { volFail(err?.message ?? err); }
    if (test) {
      SM.dev.popErrorScope().then((err) => {
        VOL.testing = false;
        if (err) volFail(err.message);
        else if (!VOL.off) { VOL.ready = true; VOL.state = 'live'; console.log('[u2fx] 3D smoke live'); }
      }, (e) => volFail(e?.message ?? e));
    }
  }
  function fxSize(w, h) {        // buffer and picture for this screen size
    const row = Math.ceil(w * 4 / 256) * 256, wide = Math.ceil(w * 8 / 256) * 256;
    const T = GPUTextureUsage, B = GPUBufferUsage;
    if (FX.tex) SSR.grave.push({ tex: FX.tex, frame: SSR.frame }, { tex: FX.lit, frame: SSR.frame }, { tex: FX.buf, frame: SSR.frame });
    FX.w = w; FX.h = h; FX.row = row; FX.wide = wide;
    FX.tex = SM.dev.createTexture({ label: 'u2fx smoke', size: [w, h], format: 'rg16float', usage: T.RENDER_ATTACHMENT | T.COPY_SRC });
    FX.view = FX.tex.createView();
    FX.lit = SM.dev.createTexture({ label: 'u2fx smoke light', size: [w, h], format: 'rgba16float', usage: T.RENDER_ATTACHMENT | T.COPY_SRC });
    FX.litView = FX.lit.createView();
    FX.buf = SM.dev.createBuffer({ label: 'u2fx smoke', size: FX_AT + (row + wide) * h, usage: B.STORAGE | B.COPY_DST });
    FX.head ??= SM.dev.createBuffer({ label: 'u2fx smoke size', size: 16, usage: B.COPY_SRC | B.COPY_DST });
    SM.dev.queue.writeBuffer(FX.head, 0, new Uint32Array([w, h, row / 4, wide / 4]));
    smBind();
  }
  function fxFlush(gameEnc) {
    const draws = FX.draws;
    FX.draws = [];
    if (FX.off || !SM.dev) return;
    const first = FX.fresh;
    const U = SSR.parts.U?.v, z = SSR.parts.z?.v;
    if (!draws.length || !U || !z || !SSR.hist || FX.trust === false || !CMP.sets().some((t) => t?.smokeHide > 0 || t?.smokeLight > 0) || CMP.whole('original')) {
      if (first && FX.on) { gameEnc.clearBuffer(FX.buf, 0, 16); FX.on = false; }
      if (first) FX.fresh = false;
      return;
    }
    const test = FX.trust === undefined;       // the first time in a command list of its own, so a mistake can't spoil the game's picture
    if (test) { FX.trust = false; SM.dev.pushErrorScope('validation'); }
    const enc = test ? SM.dev.createCommandEncoder({ label: 'u2fx smoke test' }) : gameEnc;
    try {
      const w = Math.max(1, SSR.hist.w >> 1), h = Math.max(1, SSR.hist.h >> 1);
      if (w !== FX.w || h !== FX.h) fxSize(w, h);
      if (FX.ver !== SSR.ver || !FX.bg) {
        FX.bg = origCreateBindGroup.call(SM.dev, { label: 'u2fx smoke', layout: FX.bgl, entries: [{ binding: 0, resource: { buffer: U.buf, offset: U.off, size: 3200 } }, { binding: 1, resource: z }] });
        FX.ver = SSR.ver;
      }
      const p = origBeginRenderPass.call(enc, { label: 'u2fx smoke', colorAttachments: [FX.view, FX.litView].map((view) => ({ view, loadOp: FX.empty || test ? 'clear' : 'load', clearValue: [0, 0, 0, 0], storeOp: 'store' })) });
      let pipe = null;
      for (const d of draws) {
        if (d.pipe !== pipe) { origSetPipeline.call(p, d.pipe); p.setBindGroup(2, FX.bg); pipe = d.pipe; }
        p.setBindGroup(0, d.g0.bg, d.g0.off);
        p.setBindGroup(1, d.g1.bg, d.g1.off);
        if (d.ib) {
          if (d.ib.size === undefined) p.setIndexBuffer(d.ib.b, d.ib.fmt, d.ib.off); else p.setIndexBuffer(d.ib.b, d.ib.fmt, d.ib.off, d.ib.size);
          p.drawIndexed(...d.args);
        } else p.draw(...d.args);
      }
      p.end();
      enc.copyTextureToBuffer({ texture: FX.tex }, { buffer: FX.buf, offset: FX_AT, bytesPerRow: FX.row, rowsPerImage: h }, [w, h]);
      enc.copyTextureToBuffer({ texture: FX.lit }, { buffer: FX.buf, offset: FX_AT + FX.row * h, bytesPerRow: FX.wide, rowsPerImage: h }, [w, h]);
      enc.copyBufferToBuffer(FX.head, 0, FX.buf, 0, 16);
      FX.log.draws = draws.length;
      FX.log.maps++;
      if (test) SM.dev.queue.submit([enc.finish()]);
      else { FX.on = true; FX.fresh = FX.empty = false; }
    } catch (err) { fxFail(err?.message ?? err); }
    if (test) {
      SM.dev.popErrorScope().then((err) => {
        if (err) fxFail(err.message);
        else if (!FX.off) { FX.trust = true; FX.on = true; FX.log.state = 'live'; console.log('[u2fx] smoke fix live'); }
      }, (e) => fxFail(e?.message ?? e));
    }
  }
  // For Save report: which see-through and glowing things the game drew in the last few seconds, and how (never where)
  function fxCount(info, n) {
    let g = FX.glows.get(info);
    if (!g) {
      if (FX.glows.size > 400) return;
      const d = info.desc, c = d.fragment.targets[0].blend.color;
      FX.glows.set(info, g = { label: d.label, vs: SM.names.get(d.vertex.module), fs: SM.names.get(d.fragment.module), blend: `${c.srcFactor} ${c.operation ?? 'add'} ${c.dstFactor}`, smoke: info.smoke, depth: d.depthStencil ? { ...d.depthStencil } : null, cull: d.primitive?.cullMode, constants: d.fragment.constants, draws: 0, sizes: {} });
    }
    g.draws++;
    g.at = performance.now();
    if (g.sizes[n] || Object.keys(g.sizes).length < 40) g.sizes[n] = (g.sizes[n] ?? 0) + 1;
  }
  function fxGlows() {
    const last = Math.max(0, ...[...FX.glows.values()].map((g) => g.at));     // counted back from the last draw: the game may be paused
    const list = [...FX.glows.values()].filter((g) => last - g.at < 4000).map(({ at, ...g }) => g);
    return { pictures: SM.log.pictures, list };
  }

  // Called when the game finishes a pass of its main view: draw what was noted, from the lights
  function smFlush(gameEnc) {
    const draws = SM.draws;
    SM.draws = [];
    const R = SSR.parts.U?.v;
    if (!CMP.sets().some((t) => t && (t.lampShadows > 0 || t.headShadows > 0 || t.selfShade > 0))) return;
    if (LIGHT.day >= 0.5 && performance.now() - LIGHT.dayAt < 1000) return;      // daylight: the final picture doesn't ask for them
    if (!draws.length || !SM.setup || !R || SM.trust === false || !smUsed()) return;
    // A new picture starts after the game's last final-picture step. Not counted in browser frames: the game runs on its own clock
    const first = SM.fresh || SSR.frame - SM.frame > 30;
    // Try it once in a command list of its own, so a mistake can't spoil the game's picture
    const test = SM.trust === undefined;
    if (test) { SM.trust = false; SM.dev.pushErrorScope('validation'); }
    const enc = test ? SM.dev.createCommandEncoder({ label: 'u2fx shadow test' }) : gameEnc;
    try {
      if (SM.ver !== SSR.ver || !SM.setupBg) {
        SM.setupBg = origCreateBindGroup.call(SM.dev, { label: 'u2fx shadow setup', layout: SM.setupBgl, entries: [{ binding: 0, resource: { buffer: R.buf, offset: R.off, size: VISU_BYTES } }, { binding: 1, resource: { buffer: SM.tiles } }] });
        SM.ver = SSR.ver;
      }
      if (first || test) {
        const c = enc.beginComputePass({ label: 'u2fx shadow setup' });
        c.setPipeline(SM.setup);
        c.setBindGroup(0, SM.setupBg);
        c.dispatchWorkgroups(1);
        c.end();
        SM.log.draws = 0;
      }
      const p = origBeginRenderPass.call(enc, { label: 'u2fx shadow map', colorAttachments: [], depthStencilAttachment: { view: SM.view, depthClearValue: 1, depthLoadOp: first || test ? 'clear' : 'load', depthStoreOp: 'store' } });
      p.setBindGroup(1, SM.drawBg);
      let pipe = null, ib = null, fmt = null, io = 0;
      for (const d of draws) {
        if (d.pipe !== pipe) { p.setPipeline(d.pipe); pipe = d.pipe; }
        p.setBindGroup(0, d.bg, d.off);
        if (d.ib) {
          if (d.ib !== ib || d.fmt !== fmt || d.io !== io) { if (d.is === undefined) p.setIndexBuffer(d.ib, d.fmt, d.io); else p.setIndexBuffer(d.ib, d.fmt, d.io, d.is); ib = d.ib; fmt = d.fmt; io = d.io; }
          p.drawIndexed(d.n, SM_N, d.first, d.base, d.inst * SM_N);
        } else p.draw(d.n, SM_N, d.first, d.inst * SM_N);
      }
      p.end();
      enc.copyTextureToBuffer({ texture: SM.tex }, { buffer: SM.depth, bytesPerRow: SM_PX * SM_COLS * 4, rowsPerImage: SM_PX * SM_ROWS }, [SM_PX * SM_COLS, SM_PX * SM_ROWS]);
      SM.log.draws += draws.length;
      SM.log.maps++;
      if (test) SM.dev.queue.submit([enc.finish()]);
      else { SM.frame = SSR.frame; SM.fresh = false; }
    } catch (err) { smFail(err?.message ?? err); }
    if (test) {
      SM.dev.popErrorScope().then((err) => {
        if (err) smFail(err.message);
        else if (!SM.off) { SM.trust = true; SM.log.state = 'live'; console.log('[u2fx] car shadow maps live'); }
      }, (e) => smFail(e?.message ?? e));
    }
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
    if (/^vis composite/.test(label ?? '') && (m = /@group\((\d+)\)\s*@binding\((\d+)\)\s*var\s+zTex\s*:\s*texture_depth/.exec(code))) out.push({ g: +m[1], b: +m[2], kind: 'z' });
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
    if (LOAD.inputs === null && ssrCurrentRes()) loadMark('inputs');
  }

  // The game's pipeline layout with our group added as number n. Made once per layout: many pipelines share one
  const padded = new WeakMap();
  function padLayout(dev, label, gameLayout, n, ours) {
    let l = padded.get(gameLayout);
    if (!l) {
      const all = [...SSR.layoutBGLs.get(gameLayout)];
      while (all.length < n) all.push(dev.createBindGroupLayout({ label: 'u2fx empty bgl', entries: [] }));
      l = origCreatePipelineLayout.call(dev, { label, bindGroupLayouts: [...all, ours] });
      padded.set(gameLayout, l);
    }
    return l;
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
      // Without sun shadows the port has no group 2. An empty layout needs nothing bound, so the port's own bindings stay untouched.
      const layout = padLayout(dev, 'u2fx car+ssr layout', desc.layout, 3, SSR.bgl);
      let fragment = desc.fragment;
      // The game makes a version of the shader for each value of PROJ, only to save it a look at its own table (256 = look there). Ours take
      // seconds each, and meanwhile the game draws the part its plain way. So one version for all
      if (fragment.constants?.PROJ !== undefined) fragment = { ...fragment, constants: { ...fragment.constants, PROJ: 256 } };
      return { desc: { ...desc, layout, fragment, vertex: spkVertex(dev, desc.vertex) }, kind: 'explicit' };
    }
    if (fm && SSR.plainModules.has(fm)) {
      ssrInit(dev);
      return { desc, kind: 'plain' };
    }
    if (fm && SM.comp.has(fm)) {        // the final picture reads the car shadow maps as group 2
      const bgls = SSR.layoutBGLs.get(desc.layout);
      if (bgls && bgls.length <= 2) {
        smInit(dev);
        const layout = padLayout(dev, 'u2fx composite layout', desc.layout, 2, SM.readBgl);
        return { ...ssrPrepTap({ ...desc, layout }, desc.layout), comp: true };
      }
      console.error('[u2fx] unexpected final picture layout - switch car-shadows off');
    }
    return ssrPrepTap(desc, desc?.layout);
  }
  function ssrPrepTap(desc, gameLayout) {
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
    if (groups.size) return { desc, kind: 'tap', layout: gameLayout, groups, label: label ?? '?' };
    return { desc, kind: null };
  }
  function ssrTagLayout(l, label, binds) {
    const prev = SSR.layoutTags.get(l);
    SSR.layoutTags.set(l, { label: prev?.label ?? label, binds: new Map([...(prev?.binds ?? []), ...binds]) });
  }
  function ssrPostPipeline(pipe, info, dev, desc) {
    if (dev) {
      cmpNote(pipe, dev, desc, info.late);
      const rec = info.late && !LATE.on ? CMP.recs.get(pipe) : null;
      if (rec) lateWant(rec);
      try { fxNote(dev, desc, pipe); } catch { /* ignore */ }
    }
    if (info.comp) SM.compPipes.add(pipe);
    if (info.kind === 'explicit' || (info.kind === 'plain' && desc.layout !== 'auto')) { try { smCarPipe(dev, desc, pipe); } catch (err) { console.error('[u2fx] shadow pipeline', err); } try { spkPipe(dev, desc, pipe); } catch (err) { spkFail(err?.message ?? err); } }
    if (info.kind === 'auto' || info.kind === 'explicit') { SSR.carPipes.set(pipe, info.kind); SSR.log.carPipelines++; if (desc?.depthStencil?.depthWriteEnabled && /^less/.test(desc.depthStencil.depthCompare ?? '')) SSR.solid.add(pipe); }
    if (info.kind === 'plain') { SSR.carPipes.set(pipe, 'plain'); SSR.log.plainPipelines++; }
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
    const info = latePlan(this, desc, ssrPrepPipeline(this, desc));
    return ssrPostPipeline(origCreateRenderPipeline.call(this, info.desc), info, this, desc);
  };
  const origCreateRenderPipelineAsync = GPUDevice.prototype.createRenderPipelineAsync;
  GPUDevice.prototype.createRenderPipelineAsync = function (desc) {
    const info = latePlan(this, desc, ssrPrepPipeline(this, desc));
    const own = !info.late && CMP.code.get(desc?.fragment?.module), from = performance.now();
    const paint = own && /^(ps_\d+_vis|vis composite)/.test(own.label);
    if (paint) PAINT.wanted++;
    return origCreateRenderPipelineAsync.call(this, info.desc).then((p) => { if (paint) PAINT.ready++; if (own) loadPipe(own.label, from, true); return ssrPostPipeline(p, info, this, desc); },
      (e) => { if (paint) PAINT.failed++; if (own) loadPipe(own.label, from, false); throw e; });      // the game still gets to see the error
  };
  const origCreateComputePipeline = GPUDevice.prototype.createComputePipeline;
  GPUDevice.prototype.createComputePipeline = function (desc) {
    const info = latePlan(this, desc, ssrPrepPipeline(this, desc));
    return ssrPostPipeline(origCreateComputePipeline.call(this, info.desc), info);
  };
  const origCreateComputePipelineAsync = GPUDevice.prototype.createComputePipelineAsync;
  GPUDevice.prototype.createComputePipelineAsync = function (desc) {
    const info = latePlan(this, desc, ssrPrepPipeline(this, desc));
    return origCreateComputePipelineAsync.call(this, info.desc).then((p) => ssrPostPipeline(p, info));
  };

  const origCreateBindGroup = GPUDevice.prototype.createBindGroup;
  GPUDevice.prototype.createBindGroup = function (desc) {
    const bg = origCreateBindGroup.call(this, desc);
    try {
      const first = viewTex.get(desc?.entries?.[0]?.resource);
      if (first) FX.texOf.set(bg, first);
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

  // Browser frames: housekeeping, and how fresh each captured part is
  if (typeof requestAnimationFrame === 'function') {
    const tick = () => {
      SSR.frame++;
      if (SSR.frame - SSR.gameFrame > 30) { try { gameFrame(); SSR.gameFrame = SSR.frame - 30; } catch { /* ignore */ } }   // the final picture isn't being followed
      if (SSR.grave.length) {             // destroy retired history textures once nothing can still use them
        SSR.grave = SSR.grave.filter((g) => {
          if (SSR.frame - g.frame < 10) return true;
          try { g.tex.destroy(); } catch { /* ignore */ }
          return false;
        });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // ---- track render-pass sizes so history matches the car pass's resolution ----
  const viewSize = new WeakMap();   // GPUTextureView -> [w, h]
  const viewTex = new WeakMap();    // GPUTextureView -> its texture
  const viewMs = new WeakMap();     // GPUTextureView -> samples per pixel
  const passInfo = new WeakMap();   // GPURenderPassEncoder -> { w, h, seen: car size noted, main: the main view }
  const origCreateView = GPUTexture.prototype.createView;
  GPUTexture.prototype.createView = function (d) {
    const v = origCreateView.call(this, d);
    try {
      const lvl = d?.baseMipLevel ?? 0;
      viewMs.set(v, this.sampleCount);
      if (this.sampleCount === 1 && (this.usage & GPUTextureUsage.RENDER_ATTACHMENT) === 0) viewTex.set(v, this);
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
      if (sz) passInfo.set(pass, { w: sz[0], h: sz[1], seen: false, main: false });
      if (sz && desc.depthStencilAttachment?.depthLoadOp === 'clear' && SSR.hist && sz[0] === SSR.hist.w && sz[1] === SSR.hist.h) SSR.cuts++;
      if (SM.dev && smUsed() && sz && SSR.hist && sz[0] === SSR.hist.w && sz[1] === SSR.hist.h) smWatch(pass, this);
    } catch { /* ignore */ }
    return pass;
  };

  // ---- hook: note the car's draw calls in the main view -------------------------
  function smWatch(pass, enc) {
    SM.pass = pass;
    SM.enc = enc;
    SM.cur = SM.bg = SM.ib = FX.cur = FX.note = FX.bg1 = null;
    SM.draws = [];
    FX.draws = [];
    FX.volNow = false;
    VOL.cards = [];
  }
  if (globalThis.GPURenderPassEncoder) {
    const P = GPURenderPassEncoder.prototype;
    const { setBindGroup, setIndexBuffer, setScissorRect, draw, drawIndexed, end } = P;
    const fxCompared = () => CMP.mode === 2 && CMP.with === 'original';
    const fxSide = (pass, ours, one) => {                                       // split screen against the original: only our side, or only the other
      const at = passInfo.get(pass);
      if (!fxCompared() || !at) return one();
      const [x, y, w, h] = at.clip ?? [0, 0, at.w, at.h];
      const cut = Math.min(Math.max(Math.round(at.w * CMP.at), x), x + w);
      const [from, to] = ours ? [cut, x + w] : [x, cut];
      if (to > from) { setScissorRect.call(pass, from, y, to - from, h); one(); setScissorRect.call(pass, x, y, w, h); }
      return undefined;
    };
    // Puffs of smoke we draw as a volume: true = the game's own flat cards are not needed
    const fxPuff = (pass, ib, args) => {
      if (!FX.volNow) return false;
      if (fxCompared()) fxSide(pass, false, () => { if (ib) drawIndexed.apply(pass, args); else draw.apply(pass, args); });
      return true;
    };
    P.setScissorRect = function (x, y, w, h) {
      if (CMP.mode === 2) { const at = passInfo.get(this); if (at) at.clip = [x, y, w, h]; }
      return setScissorRect.call(this, x, y, w, h);
    };
    // One draw, twice: your tweaks right of the line, the other side left of it
    const splitDraw = (pass, how, one) => {
      const { at, line } = how;
      const [x, y, w, h] = at.clip ?? [0, 0, at.w, at.h];
      const cut = Math.round(at.w * CMP.at);
      const from = Math.max(x, cut + line);
      if (x + w > from) { setScissorRect.call(pass, from, y, x + w - from, h); one(); }
      const to = Math.min(x + w, cut - line);
      if (to > x) {
        setScissorRect.call(pass, x, y, to - x, h);
        if (how.back) origSetPipeline.call(pass, how.pipe); else setBindGroup.call(pass, how.i, how.bg);
        one();
        if (how.back) origSetPipeline.call(pass, how.back); else setBindGroup.call(pass, how.i, how.bgBack);
      }
      setScissorRect.call(pass, x, y, w, h);
    };
    P.setBindGroup = function (i, bg, off, start, len) {
      if (this === SM.pass && i === 0) {
        SM.bg = bg;
        SM.bgOff = off == null ? [] : Array.from(start === undefined ? off : off.subarray(start, start + len));   // the game reuses this array
      } else if (this === SM.pass && i === 1) {
        FX.bg1 = { bg, off: off == null ? [] : Array.from(start === undefined ? off : off.subarray(start, start + len)) };
      }
      if (start !== undefined) return setBindGroup.call(this, i, bg, off, start, len);
      return off == null ? setBindGroup.call(this, i, bg) : setBindGroup.call(this, i, bg, off);
    };
    P.setIndexBuffer = function (b, fmt, off = 0, size) {
      if (this === SM.pass) SM.ib = { b, fmt, off, size };
      return size === undefined ? setIndexBuffer.call(this, b, fmt, off) : setIndexBuffer.call(this, b, fmt, off, size);
    };
    const fxDraw = (ib, args) => {
      if (FX.note) fxCount(FX.note, args[0]);
      FX.volNow = false;
      if (FX.note?.sheet && SM.bg && FX.bg1 && volOn() && VOL.neon.length < 64) {
        if (FX.note.vol === undefined) simNeonMake(FX.gamePipe, FX.note);
        const pipe = VOL.neonPipes.get(FX.gamePipe);
        VOL.neonSeen++;
        if (pipe) VOL.neon.push({ pipe, g0: { bg: SM.bg, off: SM.bgOff }, g1: FX.bg1, ib, args });
      }
      if (FX.note?.puff && SM.bg && FX.bg1 && volIs(args[0]) && volWanted()) {
        if (FX.note.vol === undefined) volMake(FX.gamePipe, FX.note);
        const pipe = VOL.pipes.get(FX.gamePipe);
        if (pipe && VOL.cards.length < 2000) {
          VOL.cards.push({ game: FX.gamePipe, pipe, g0: { bg: SM.bg, off: SM.bgOff }, g1: FX.bg1, ib, args });
          FX.volNow = VOL.ready;
          if (FX.volNow) return;
        }
      }
      if (FX.cur && SM.bg && FX.bg1 && FX.draws.length < 2000) FX.draws.push({ pipe: FX.cur, g0: { bg: SM.bg, off: SM.bgOff }, g1: FX.bg1, ib, args });
    };
    P.drawIndexed = function (n, count = 1, first = 0, base = 0, inst = 0) {
      if (this === SM.pass && FX.note) { fxDraw(SM.ib, [n, count, first, base, inst]); if (fxPuff(this, SM.ib, [n, count, first, base, inst])) return undefined; }
      if (this === SM.pass && SM.cur && count > 1 && TUNE.ssr.debug === 29) SPK.multi = (SPK.multi ?? 0) + 1;
      if (this === SM.pass && SM.cur && SM.bg && SM.ib && count === 1 && SM.draws.length < 1500) {
        SM.draws.push({ game: FX.gamePipe, pipe: SM.cur, bg: SM.bg, off: SM.bgOff, tex: FX.texOf.get(FX.bg1?.bg), ib: SM.ib.b, fmt: SM.ib.fmt, io: SM.ib.off, is: SM.ib.size, n, first, base, inst });
      }
      if (CMP.cur && this === CMP.pass) return splitDraw(this, CMP.cur, () => drawIndexed.call(this, n, count, first, base, inst));
      return drawIndexed.call(this, n, count, first, base, inst);
    };
    P.draw = function (n, count = 1, first = 0, inst = 0) {
      if (this === SM.pass && FX.note) { fxDraw(null, [n, count, first, inst]); if (fxPuff(this, null, [n, count, first, inst])) return undefined; }
      if (this === SM.pass && SM.cur && SM.bg && count === 1 && SM.draws.length < 1500) SM.draws.push({ pipe: SM.cur, bg: SM.bg, off: SM.bgOff, ib: null, n, first, inst });
      if (CMP.cur && this === CMP.pass) return splitDraw(this, CMP.cur, () => draw.call(this, n, count, first, inst));
      return draw.call(this, n, count, first, inst);
    };
    P.end = function () {
      if (this === CMP.pass) CMP.cur = CMP.pass = null;
      const r = end.call(this);
      if (this === SM.pass) {
        SM.pass = null;
        try { spkFind(SM.enc, SM.draws); } catch (err) { spkFail(err?.message ?? err); }
        try { smFlush(SM.enc); } catch (err) { smFail(err?.message ?? err); }
        try { fxFlush(SM.enc); } catch (err) { fxFail(err?.message ?? err); }
        try { volFlush(SM.enc); } catch (err) { volFail(err?.message ?? err); }
      }
      return r;
    };
  }

  // ---- hook: our bind groups, whenever one of the patched pipelines is set --------
  const origSetPipeline = globalThis.GPURenderPassEncoder?.prototype.setPipeline;
  if (origSetPipeline) {
    GPURenderPassEncoder.prototype.setPipeline = function (pipe) {
      const rec = CMP.recs.get(pipe);
      if (this === CMP.pass) CMP.cur = null;
      if (this === SM.pass) {
        SM.cur = null;
        FX.gamePipe = pipe;
        const info = FX.note = FX.info.get(pipe) ?? null;
        FX.cur = info?.smoke ? FX.pipes.get(pipe) ?? null : null;
        if (info?.smoke && !info.state) fxMake(pipe, info);
      }
      if (rec?.late?.state === 0) lateWant(rec);
      const real = rec?.late ? rec.late.pipe : pipe;       // null: ours is still being prepared, so this is the game's own
      if (SM.compPipes.has(pipe)) SPEED.pictures++;        // for the tuner's fps, also while the original is showing
      if (rec?.orig && CMP.whole('original')) return origSetPipeline.call(this, rec.orig);     // everything off
      origSetPipeline.call(this, real ?? pipe);
      if (this === SM.pass) SM.cur = SM.pipes.get(pipe)?.pipe ?? null;
      if (!rec) return;
      const at = passInfo.get(this);
      const set = CMP.side(1) ? 1 : 0;
      let slot = 0;
      let group = null;                                    // (which settings) -> our bind group
      if (SM.compPipes.has(pipe)) {
        if (at) at.final = true;
        if (real) { slot = 2; group = (n) => SM.readBg[n]; }
        SM.log.pictures++;
        SM.mine = !!real;                                  // our 3D smoke is drawn by our final picture: without it the game keeps its own smoke (hamilton-junior)
        if (SPEED.on) speedTick();
        if (SM.fresh && SM.trust) SM.log.missed++;         // a picture without a new map: the last one is used
        SM.fresh = true;
        VOL.empty = VOL.fresh = true;
        VOL.lastFlushes = Math.max(VOL.flushes, 1); VOL.flushes = 0;
        VOL.waitFor = VOL.puffedAt; VOL.puffedAt = VOL.listed = VOL.listPuffs = VOL.cardAt = 0; VOL.stepped = false; VOL.neon = []; VOL.neonAge++;
        FX.fresh = FX.empty = true;            // the smoke picture may span several passes; it starts clean at the first one that has some
        SSR.fresh = true;
      }
      const kind = SSR.carPipes.get(pipe);
      if (kind) {
        loadMark('car');
        try {
          if (at && !at.seen) {                            // first car in this pass
            at.seen = true;
            ssrNoteSize(at.w, at.h);
            at.main = !!SSR.hist && at.w === SSR.hist.w && at.h === SSR.hist.h;
            if (at.main && SSR.fresh) { SSR.fresh = false; SSR.cutAt = SSR.cuts; gameFrame(); }
            at.again = SSR.cuts !== SSR.cutAt;             // another view in the same picture: what's noted per pixel is from the first one
          }
        } catch (err) { console.error('[u2fx] frame setup failed', err); }
        if (kind !== 'plain' && real) { slot = 3; group = (n) => ssrBindGroup(pipe, kind, !SSR.histOff && !!at?.main && !at.again && !at.final, n); }
      }
      try {
        if (group) this.setBindGroup(slot, group(set));
        const how = real && cmpOther(rec, real, at, slot, group);
        if (how) { CMP.cur = how; CMP.pass = this; }
      } catch (err) { console.error('[u2fx] setBindGroup failed', err); }
    };
  }

  // Live tuning
  function ssrPush() {
    CMP.now = null;
    smPush();
    if (SSR.dev) {
      CMP.sets().forEach((t, i) => {
        if (!t) return;
        const v = ssrParamData(t);
        SSR.dev.queue.writeBuffer(SSR.params[i], 0, v);
        v[0] = -1;                    // the stand-in for places without screen-space reflections
        SSR.dev.queue.writeBuffer(SSR.paramsOff[i], 0, v);
      });
    }
  }
  function ssrSave() {
    const diff = {};
    for (const k of Object.keys(SSR_DEFAULTS)) if (TUNE.ssr[k] !== SSR_DEFAULTS[k]) diff[k] = TUNE.ssr[k];
    try { localStorage.setItem(SSR_SAVE_KEY, JSON.stringify(diff)); } catch { /* ignore */ }
  }
  // ---- per-car lamp profiles: lamp/bulb/groove/lens settings follow the car you drive ----
  const LAMP_KEY = /^(head(?!Shadows)|lamp(?!Hold|Fade|Reach|Shadows|Light|Tint)|tailLevel|brakeLevel|bulb(?!Scope)|groove|lens)/;
  const PROFILE_KEY = 'u2fx.lampProfiles';
  let profiles = {};
  try { profiles = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}'); } catch { profiles = {}; }
  const car = { model: null, name: null, isNew: false };
  const lampKeys = () => Object.keys(SSR_DEFAULTS).filter((k) => LAMP_KEY.test(k));
  // Were the bulbs ever placed for this car? The standard ones were measured on a 240SX. Profiles from before v0.76 don't say, so compare them
  const BULB_KEY = /^bulb(Count|\d[yzr])$/;
  function bulbsPlaced() {
    if (!car.model || /240\s?SX/i.test(car.name ?? '')) return true;
    const pr = profiles[car.model];
    return pr?._placed ?? lampKeys().some((k) => BULB_KEY.test(k) && pr && k in pr && pr[k] !== SSR_DEFAULTS[k]);
  }
  function profileSave(placed) {
    if (!car.model) return;
    const pr = { _name: car.name, _placed: placed ?? bulbsPlaced() };
    for (const k of lampKeys()) pr[k] = TUNE.ssr[k];
    profiles[car.model] = pr;
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profiles)); } catch { /* ignore */ }
  }
  function carChanged(model, name) {
    if (model == null || model === '') return false;
    model = String(model);
    if (model === car.model) { if (name) car.name = name; return false; }
    car.model = model;
    try { if (SPK.buf) SSR.dev.queue.writeBuffer(SPK.buf, 256, new Uint32Array(4)); } catch { /* ignore */ }      // another car: forget its speakers
    car.name = name || model;
    const pr = profiles[model];
    if (pr) {
      const own = ssrClean(pr);
      for (const k of lampKeys()) TUNE.ssr[k] = own[k] ?? SSR_DEFAULTS[k];      // a setting newer than the profile starts at its default, not at the last car's value
      car.isNew = false;
      console.log(`[u2fx] lamp profile loaded for ${car.name}`);
    } else {
      car.isNew = true;                       // start from the defaults. The very first car keeps what was set before any car was known
      if (Object.keys(profiles).length) for (const k of lampKeys()) TUNE.ssr[k] = SSR_DEFAULTS[k];
      profileSave(false);
      console.log(`[u2fx] new lamp profile for ${car.name}`);
    }
    ssrPush();
    ssrSave();
    return true;
  }
  fx.lampProfiles = () => console.table(Object.fromEntries(Object.entries(profiles).map(([k, v]) => [k, { car: v._name, bulbs: v.bulbCount, mode: v.lampMode }])));
  fx.lampProfileDelete = (model) => { delete profiles[String(model)]; localStorage.setItem(PROFILE_KEY, JSON.stringify(profiles)); };
  fx.car = car;

  fx.ssrSet = (o, quiet) => {
    if (SPEED.on) return;              // the speed test is changing them itself
    const clean = ssrClean(o);
    Object.assign(TUNE.ssr, clean);
    ssrPush();
    ssrSave();
    if (Object.keys(clean).some((k) => LAMP_KEY.test(k))) { profileSave(Object.keys(clean).some((k) => BULB_KEY.test(k)) || undefined); car.isNew = false; }
    if (!quiet) console.log('[u2fx] ssr', { ...TUNE.ssr });
  };
  fx.ssrReset = () => { if (SPEED.on) return; Object.assign(TUNE.ssr, SSR_DEFAULTS); ssrPush(); ssrSave(); profileSave(false); console.log('[u2fx] settings reset to script defaults (current car profile too)'); };
  fx.ssrExport = () => {
    const txt = '    ssr: ' + JSON.stringify(TUNE.ssr, null, 6).replace(/"(\w+)":/g, '$1:').replace(/\n}/, ',\n    },');
    console.log('[u2fx] paste this over the ssr: { ... } block in the script to make these the defaults:\n' + txt);
    return txt;
  };
  // The same as a file, for tools/apply-settings.js. Your car's taillights are in ssr, those of the other cars in lampProfiles
  fx.settingsSave = () => {
    const ssr = { ...(SPEED.mine ?? TUNE.ssr), debug: 0 };
    const changed = Object.fromEntries(Object.keys(SSR_DEFAULTS).filter((k) => ssr[k] !== SSR_DEFAULTS[k]).map((k) => [k, { from: SSR_DEFAULTS[k], to: ssr[k] }]));
    saveJson('u2fx-settings.json', { kind: 'u2fx settings', version: GM_VERSION, car: car.name, changed, ssr, lampProfiles: profiles });
    const n = Object.keys(changed).length;
    return `Settings saved, ${n} changed`;
  };

  // ---- bridge for the in-game tuner widget (dock widget posts messages to this page) ----
  window.addEventListener('message', (ev) => {
    const m = ev.data;
    if (!BOOT.ok || !m || typeof m !== 'object' || typeof m.__u2fx !== 'string') return;
    const reply = (msg) => { try { ev.source?.postMessage({ __u2fx: 'state', ...msg }, '*'); } catch { /* ignore */ } };
    const state = () => reply({
      version: GM_VERSION,
      ssr: { ...(SPEED.mine ?? TUNE.ssr) },
      switches: SWITCHES, cost: SPEED.cost, testing: SPEED.on, pictures: SPEED.pictures, at: performance.now(),
      defaults: SSR_DEFAULTS,
      compare: { mode: CMP.mode, with: CMP.with, at: CMP.at, preparing: CMP.waiting, failed: CMP.failed, id: CMP.pick, preset: CMP.list.length > 0 },
      presets: { used: CMP.used, back: !!CMP.before, list: CMP.list.map((p) => ({ id: p.id, name: p.name, at: p.at, carName: p.carName, theirs: p.theirs, fits: CMP.fits(p), changed: CMP.changed(p) })) },
      patches: PATCHES.map((p) => ({ id: p.id, desc: p.desc, on: !fx.disabled.has(p.id) })),
      live: !!ssrCurrentRes(),
      shaders: fx.shaders.size,
      prep: { wanted: LATE.wanted, ready: LATE.ready, failed: LATE.failed },
      paint: { ...PAINT }, smoke: { state: VOL.state, error: VOL.error, puffs: VOL.puffs ?? 0, ...VOL.log },
      cube: CUBE.err !== null ? { err: CUBE.err, n: CUBE.n } : null,
      car: car.model ? { model: car.model, name: car.name, isNew: car.isNew, placed: bulbsPlaced(), profiles: Object.keys(profiles).length } : null,
    });
    const tell = (said) => { state(); try { ev.source?.postMessage({ __u2fx: 'presetText', text: said }, '*'); } catch { /* ignore */ } };
    switch (m.__u2fx) {
      case 'hello': state(); break;
      case 'light': try { ev.source?.postMessage({ __u2fx: 'light', version: GM_VERSION, light: lightForWidgets() }, '*'); } catch { /* ignore */ } break;
      case 'car': if (carChanged(m.model, typeof m.name === 'string' ? m.name : null) && ev.source) state(); break;
      case 'set': fx.ssrSet(m.values, true); break;
      case 'wash': fx.wash(); break;
      case 'compare': cmpSet(m); state(); break;
      case 'presetSave': tell(presetSave(m.name, m.id)); break;
      case 'presetLoad': tell(presetUse(m.id)); break;
      case 'presetBack': tell(presetBack()); break;
      case 'presetRename': tell(presetRename(m.id, m.name)); break;
      case 'presetDelete': tell(presetDelete(m.id)); break;
      case 'presetShare': tell(presetShare(m.id)); break;
      case 'presetImport': tell(presetImport(m.text)); break;
      case 'reset': if (!SPEED.on) CMP.before = { ...presetNow(), placed: true, used: CMP.used }; fx.ssrReset(); state(); break;
      case 'export': {
        const text = fx.settingsSave();
        try { ev.source?.postMessage({ __u2fx: 'exportText', text }, '*'); } catch { /* ignore */ }
        break;
      }
      case 'lightlog': {
        try { ev.source?.postMessage({ __u2fx: 'logText', text: lightLog() }, '*'); } catch { /* ignore */ }
        break;
      }
      case 'speed': {
        const say = (text) => { try { ev.source?.postMessage({ __u2fx: 'speedText', text }, '*'); } catch { /* ignore */ } };
        if (SPEED.on) break;
        say('Testing...');
        speedTest((k) => say(`Testing ${Math.round(k * 100)}%`)).then(say, (e) => say(`Test failed: ${e}`));
        break;
      }
      case 'report': {
        if (CUBE.shot) break;      // one at a time (the tuner may reach this page twice)
        const say = (text) => { try { ev.source?.postMessage({ __u2fx: 'reportText', text }, '*'); } catch { /* ignore */ } };
        say('Capturing...');
        saveReport((k) => say(`Capturing ${Math.round(k * 100)}%`)).then(say, (e) => say(`Report failed: ${e}`));
        break;
      }
      case 'toggle': if (PATCHES.some((p) => p.id === m.id)) fx.toggle(m.id); state(); break;
      case 'reload': location.reload(); break;
      default: break;
    }
  });
  // For reports: the measured matrix, how well it fits and some of the samples behind it
  fx.version = GM_VERSION;
  fx.cubeShot = cubeShot;
  fx.saveReport = saveReport;
  fx.speedTest = speedTest;
  fx.compare = cmpSet;             // __u2fx.compare({ mode: 0 | 1 | 2, with: 'original' | 'preset', at: 0.5 })
  fx.presetSave = presetSave;      // (name)
  fx.presetLoad = presetUse;
  fx.lightLog = lightLog;
  fx.cubeInfo = () => {
    const k = Math.max(1, Math.ceil(CUBE.pool.length / 200));
    return { err: CUBE.err, n: CUBE.n, samples: CUBE.pool.filter((_, i) => i % k === 0).map((s) => s.map((v) => +v.toFixed(4)).join(' ')) };
  };
  fx.wash = () => { dirtStart = performance.now(); ssrPush(); console.log('[u2fx] car washed'); };
  setInterval(() => { if (TUNE.ssr.dirtBuild > 0) ssrPush(); }, 5000);   // keep the dirt level ticking up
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
  // If our edit broke compilation, say so loudly; the game will likely lose that material.
  function checkCompiled(mod, tag) {
    mod.getCompilationInfo?.().then((info) => {
      for (const m of info.messages) if (m.type === 'error') console.error(`[u2fx] COMPILE ERROR (${tag}) line ${m.lineNum}: ${m.message}`);
    });
  }
  // In Firefox the game writes a shader's settings into its code and adds them to the label: "vis composite 4x HAS_AO=1 HAS_WET=1"
  const baseLabel = (label) => (typeof label === 'string' ? label.replace(/( [A-Z][A-Z0-9_]*=\S+)+$/, '') : label);
  const carLabel = (label, code) => {
    const base = baseLabel(label);
    if (typeof base !== 'string') return base;
    if (/^ps_\d+_vis(_centroid|_cover|_c|_cov|_ft|_gb)*$/.test(base) && code.includes('ibl_coat')) return 'ps_274_vis';
    if (/^vis composite (mw )?(pm )?[14]x$/.test(base)) return 'vis composite';      // pm = photo mode
    if (/^vis (ssr trace|cube ibl) cs$/.test(base)) return base === 'vis ssr trace cs' ? 'vis ssr trace' : 'vis cube ibl mrt6';     // the same, as compute shaders
    return base;
  };
  GPUDevice.prototype.createShaderModule = function (desc) {
    let newDesc = desc;
    let tag = null;
    try {
      const code = desc?.code ?? '';
      const rawLabel = desc?.label ?? null;
      // The car shader's number and MSAA "_centroid" / "_cover" suffix can change between game builds.
      const label = carLabel(rawLabel, code);
      const hash = fnv1a(code);
      if (!fx.shaders.has(hash)) fx.shaders.set(hash, { code, label: rawLabel, count: 0 });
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

    const kind = carLabel(desc?.label, desc?.code ?? '');
    const late = newDesc !== desc && (LATE.on || kind === 'ps_274_vis');
    const mod = origCreateShaderModule.call(this, late ? desc : newDesc);
    if (late) LATE.text.set(mod, { desc: newDesc, tag, mod: null });
    loadMark('shader');
    if (newDesc !== desc) CMP.code.set(mod, { label: String(desc.label ?? ''), code: desc.code });
    if (/^vs_\d+/.test(desc?.label ?? '')) SM.vsCode.set(mod, desc.code);
    if (/^(ps_|ff)/.test(desc?.label ?? '')) FX.code.set(mod, oneTarget(desc.code));
    if (/^(ps_|ff|vs_|tvert)/.test(desc?.label ?? '')) SM.names.set(mod, `${desc.label} ${fnv1a(desc.code)}`);
    if (newDesc !== desc && newDesc.code.includes('var<storage, read> U2S: U2fxTiles') && kind === 'vis composite') SM.comp.add(mod);
    // Remember which modules the car-SSR plumbing must follow.
    try {
      const binds = ssrScanModule(desc?.code ?? '', desc?.label);
      if (binds.length && kind !== 'ps_274_vis') {
        SSR.modInfo.set(mod, { label: desc?.label ?? '?', binds });
        SSR.declared[desc?.label ?? '?'] = [...new Set(binds.map((x) => x.kind))].join(',');
      }
    } catch { /* ignore */ }
    if (kind === 'ps_274_vis' && newDesc !== desc && newDesc.code.includes('@group(3) @binding(0) var<uniform> U2V')) SSR.carModules.add(mod);
    else if (kind === 'ps_274_vis') SSR.plainModules.add(mod);
    if (tag) {
      console.log(`[u2fx] patched ${tag}`);
      if (!late) checkCompiled(mod, tag);
    }
    return mod;
  };

  console.log('[u2fx] v0.88 hooks installed. __u2fx.list() / .status() / .toggle(id) / .ssrSet({...}) / .ssrStatus()');
  BOOT.ok = true;
  };
  try { start(); } catch (err) {
    BOOT.why = `it stopped while starting: ${String(err?.message ?? err).slice(0, 200)}${/user\.js[^:]*:(\d+)|:(\d+):\d+/.exec(String(err?.stack ?? ''))?.[0] ? ` (${/:(\d+):\d+/.exec(String(err.stack))?.[0] ?? ''})` : ''}`;
    console.error('[u2fx]', err);
  }
})();
