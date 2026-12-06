import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { buildWorld, WATER_Y, RIVER_W } from "./scene";
import { buildWater } from "./water";
import { initGame } from "./game";

const canvas = document.getElementById("gl") as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog("#d3ddd5", 20, 90);
const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 400);

const world = buildWorld();
scene.add(world.root);
const water = buildWater();
water.setRocks(world.rocks);
scene.add(water.mesh, water.reflector);
{
  const orig = water.reflector.onBeforeRender;
  water.reflector.scale.set(RIVER_W + 8, 90, 1);
  water.reflector.onBeforeRender = (...a: Parameters<typeof orig>) => { water.mesh.visible = false; orig.apply(water.reflector, a); water.mesh.visible = true; };
}

// sky dome
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, glow: { value: 0.3 }, stars: { value: 0 }, moon: { value: new THREE.Vector3(0.3, 0.6, -0.6) } },
  vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} ",
  fragmentShader: `uniform vec3 top,bot,sunDir,sunCol,moon; uniform float glow,stars; varying vec3 d;
    float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
    void main(){
      float y = clamp(d.y, 0.0, 1.0);
      vec3 c = mix(bot, top, pow(y, 0.55));
      float s = max(dot(d, normalize(sunDir)), 0.0);
      c += sunCol * (pow(s, 6.0) * 0.35 + pow(s, 64.0) * 0.6) * glow;
      vec3 q = floor(d * 150.0); float st = step(0.9975, h(q)) * smoothstep(0.1, 0.5, d.y);
      c += vec3(0.85, 0.9, 1.0) * st * stars;
      float m = smoothstep(0.9985, 0.9993, dot(d, normalize(moon)));
      c += vec3(0.85, 0.9, 0.95) * m * stars + vec3(0.25, 0.32, 0.4) * pow(max(dot(d, normalize(moon)), 0.0), 40.0) * stars * 0.5;
      gl_FragColor = vec4(c, 1.0);
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(250, 32, 16), skyMat); sky.renderOrder = -1; scene.add(sky);

const hemi = new THREE.HemisphereLight("#cfe0dc", "#8a9a86", 1);
const sun = new THREE.DirectionalLight("#fff0d0", 2.5);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.12; sun.shadow.radius = 3;
Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 30, bottom: -30, near: 1, far: 120 });
scene.add(hemi, sun, sun.target);

// rain streaks
const RN = 2600;
const rg = new THREE.BufferGeometry();
{
  const p = new Float32Array(RN * 2 * 3), e = new Float32Array(RN * 2), sd = new Float32Array(RN * 2 * 3);
  for (let i = 0; i < RN; i++) { const a = Math.random() * 18 - 9, b = Math.random(), c = Math.random() * 18 - 9; for (let k = 0; k < 2; k++) { sd.set([a, b, c], (i * 2 + k) * 3); e[i * 2 + k] = k; } }
  rg.setAttribute("position", new THREE.BufferAttribute(p, 3)); rg.setAttribute("aSeed", new THREE.BufferAttribute(sd, 3)); rg.setAttribute("aEnd", new THREE.BufferAttribute(e, 1));
}
const rainMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, fog: false,
  uniforms: { uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uA: { value: 0 } },
  vertexShader: `attribute vec3 aSeed; attribute float aEnd; uniform float uT; uniform vec3 uCam; varying float vA;
    void main(){ float H = 16.0; float y = mod(aSeed.y*H - uT*(11.0 + aSeed.x*0.12), H);
      vec3 p = vec3(uCam.x + aSeed.x, uCam.y - 4.0 + y, uCam.z + aSeed.z) + vec3(0.35, aEnd*0.85, 0.0)*aEnd;
      p.x += aEnd * 0.06; vA = (1.0 - aEnd*0.7) * smoothstep(0.0, 2.0, y) * smoothstep(H, H-3.0, y);
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
  fragmentShader: "uniform float uA; varying float vA; void main(){ gl_FragColor = vec4(0.82, 0.88, 0.88, vA * uA * 0.5); }",
});
const rain = new THREE.LineSegments(rg, rainMat); rain.frustumCulled = false; rain.renderOrder = 5; scene.add(rain);

// weather presets
type W = { top: string; bot: string; fog: string; fogNear: number; fogFar: number; sunCol: string; sunInt: number; sunDir: [number, number, number]; hemiSky: string; hemiGnd: string; hemiInt: number; deep: string; shallow: string; win: number; lamp: number; rain: number; glint: number; night: number; stars: number; glow: number; exposure: number; leaf: string };
const PRESETS: W[] = [
  { top: "#8fb2b8", bot: "#dfe5d8", fog: "#d3ddd5", fogNear: 22, fogFar: 95, sunCol: "#fff0d0", sunInt: 2.7, sunDir: [-0.38, 0.72, -0.55], hemiSky: "#cfe0dc", hemiGnd: "#8a9a86", hemiInt: 1.45, deep: "#40605d", shallow: "#8aa89d", win: 0, lamp: 0, rain: 0, glint: 1, night: 0, stars: 0, glow: 0.55, exposure: 1.0, leaf: "#ffffff" },
  { top: "#a98a82", bot: "#f0c9a2", fog: "#e1c3a2", fogNear: 14, fogFar: 78, sunCol: "#ffbd7c", sunInt: 2.6, sunDir: [-0.92, 0.2, -0.22], hemiSky: "#e9cfb4", hemiGnd: "#7f7a70", hemiInt: 1.25, deep: "#4d5655", shallow: "#a3927a", win: 0.6, lamp: 3, rain: 0, glint: 1.3, night: 0.15, stars: 0, glow: 1.0, exposure: 1.02, leaf: "#ffe0b8" },
  { top: "#0e1a28", bot: "#26424b", fog: "#1d3139", fogNear: 8, fogFar: 62, sunCol: "#a3bcdc", sunInt: 0.6, sunDir: [0.3, 0.62, -0.62], hemiSky: "#35516a", hemiGnd: "#1a2b31", hemiInt: 0.6, deep: "#11252d", shallow: "#2b4c54", win: 1.7, lamp: 9, rain: 0, glint: 0.65, night: 1, stars: 1, glow: 0.0, exposure: 1.15, leaf: "#8aa3b8" },
  { top: "#7a8b88", bot: "#acb8b1", fog: "#9eaca5", fogNear: 5, fogFar: 44, sunCol: "#cfd9d1", sunInt: 0.55, sunDir: [-0.3, 0.8, -0.3], hemiSky: "#b6c6c0", hemiGnd: "#6f7f76", hemiInt: 1.0, deep: "#3d4f4d", shallow: "#70857f", win: 1.0, lamp: 6, rain: 1, glint: 0, night: 0.1, stars: 0, glow: 0, exposure: 0.95, leaf: "#c9d8cd" },
];
const cur = { top: new THREE.Color(), bot: new THREE.Color(), fog: new THREE.Color(), sunCol: new THREE.Color(), hemiSky: new THREE.Color(), hemiGnd: new THREE.Color(), deep: new THREE.Color(), shallow: new THREE.Color(), leaf: new THREE.Color(), fogNear: 22, fogFar: 95, sunInt: 2.7, sunDir: new THREE.Vector3(), hemiInt: 1, win: 0, lamp: 0, rain: 0, glint: 1, night: 0, stars: 0, glow: 0.5, exposure: 1 };
let target = PRESETS[0], curW = 0;
const tc = new THREE.Color(), tv = new THREE.Vector3();
const snap = (w: W) => { for (const k of ["top", "bot", "fog", "sunCol", "hemiSky", "hemiGnd", "deep", "shallow", "leaf"] as const) cur[k].set(w[k]); for (const k of ["fogNear", "fogFar", "sunInt", "hemiInt", "win", "lamp", "rain", "glint", "night", "stars", "glow", "exposure"] as const) cur[k] = w[k]; cur.sunDir.set(...w.sunDir).normalize(); };
snap(target);
const baseLeaf = world.leafMats.map((m) => m.color.clone());
function blend(dt: number) {
  const k = 1 - Math.exp(-dt * 0.9);
  for (const c of ["top", "bot", "fog", "sunCol", "hemiSky", "hemiGnd", "deep", "shallow", "leaf"] as const) cur[c].lerp(tc.set(target[c]), k);
  for (const n of ["fogNear", "fogFar", "sunInt", "hemiInt", "win", "lamp", "rain", "glint", "night", "stars", "glow", "exposure"] as const) cur[n] += (target[n] - cur[n]) * k;
  cur.sunDir.lerp(tv.set(...target.sunDir).normalize(), k).normalize();
}
function applyLook(t: number) {
  skyMat.uniforms.top.value.copy(cur.top); skyMat.uniforms.bot.value.copy(cur.bot); skyMat.uniforms.sunDir.value.copy(cur.sunDir);
  skyMat.uniforms.sunCol.value.copy(cur.sunCol); skyMat.uniforms.glow.value = cur.glow; skyMat.uniforms.stars.value = cur.stars;
  (scene.fog as THREE.Fog).color.copy(cur.fog); (scene.fog as THREE.Fog).near = cur.fogNear; (scene.fog as THREE.Fog).far = cur.fogFar;
  sun.color.copy(cur.sunCol); sun.intensity = cur.sunInt; sun.position.copy(cur.sunDir).multiplyScalar(60); sun.target.position.set(0, 0, 0);
  hemi.color.copy(cur.hemiSky); hemi.groundColor.copy(cur.hemiGnd); hemi.intensity = cur.hemiInt;
  renderer.toneMappingExposure = cur.exposure;
  const flick = 1 + Math.sin(t * 9.1) * 0.03 + Math.sin(t * 5.3) * 0.02;
  world.windowMats.forEach((m) => (m.emissiveIntensity = cur.win * flick));
  world.lanternMat.emissiveIntensity = cur.win * 1.1 * flick; world.windowLight.intensity = cur.lamp * flick; world.roomLight.intensity = cur.lamp * 0.9 * flick;
  world.leafMats.forEach((m, i) => m.color.copy(baseLeaf[i]).multiply(cur.leaf));
  const u = water.mat.uniforms;
  u.uDeep.value.copy(cur.deep); u.uShallow.value.copy(cur.shallow); u.uSkyCol.value.copy(cur.bot); u.uSunDir.value.copy(cur.sunDir); u.uSunCol.value.copy(cur.sunCol);
  u.uFogCol.value.copy(cur.fog); u.uFogNear.value = cur.fogNear; u.uFogFar.value = cur.fogFar; u.uSunGlint.value = cur.glint * (1 - cur.rain * 0.9); u.uRain.value = cur.rain; u.uNight.value = cur.night;
  rainMat.uniforms.uA.value = cur.rain;
}

// cameras
const SHOTS = [
  { p: new THREE.Vector3(0.6, 0.75, 17), t: new THREE.Vector3(0.2, 1.5, -2) },
  { p: new THREE.Vector3(2.8, 10.5, 10), t: new THREE.Vector3(0, -0.4, 3) },
  { p: new THREE.Vector3(-7.4, 2.4, 3.5), t: new THREE.Vector3(3.5, 1.8, -3.5) },
  { p: new THREE.Vector3(-1.5, 2.6, 8), t: new THREE.Vector3(8.2, 2.4, -4.2) },
  { p: new THREE.Vector3(7.0, 1.9, 4.6), t: new THREE.Vector3(8.0, 1.3, -4.2) },
];
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.07; controls.enablePan = false;
controls.minDistance = 2.2; controls.maxDistance = 46; controls.rotateSpeed = 0.6; controls.zoomSpeed = 0.8; controls.maxPolarAngle = Math.PI * 0.495;
camera.position.copy(SHOTS[0].p); controls.target.copy(SHOTS[0].t);
let tween: { t: number; fp: THREE.Vector3; ft: THREE.Vector3; tp: THREE.Vector3; tt: THREE.Vector3 } | null = null;
const ease = (x: number) => x * x * (3 - 2 * x);
function goShot(i: number) {
  tween = { t: 0, fp: camera.position.clone(), ft: controls.target.clone(), tp: SHOTS[i].p, tt: SHOTS[i].t };
  document.querySelectorAll<HTMLButtonElement>("#cams button").forEach((b, j) => b.classList.toggle("on", j === i));
}

// composer + DOF
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bokeh = new BokehPass(scene, camera, { focus: 12, aperture: 0.00022, maxblur: 0.012 });
bokeh.enabled = false; composer.addPass(bokeh); composer.addPass(new OutputPass());
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); composer.setSize(w, h);
  camera.aspect = w / h; camera.fov = w / h < 0.85 ? 70 : 48; camera.updateProjectionMatrix();
}
addEventListener("resize", resize); resize();

// audio: synthesized stream, off by default
let actx: AudioContext | null = null, streamGain: GainNode | null = null, rainGain: GainNode | null = null, soundOn = false;
function initAudio() {
  actx = new AudioContext();
  const len = actx.sampleRate * 4, buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.05; d[i] = (b0 + b1 + b2 + w * 0.18) * 0.12; }
  const src = (r = 1) => { const s = actx!.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = r; s.start(); return s; };
  streamGain = actx.createGain(); streamGain.gain.value = 0; streamGain.connect(actx.destination);
  const lp = actx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900; src(1).connect(lp).connect(streamGain);
  const bp = actx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 2400; bp.Q.value = 1.2;
  const bg = actx.createGain(); bg.gain.value = 0.35; src(1.7).connect(bp).connect(bg).connect(streamGain);
  const lfo = actx.createOscillator(), lg = actx.createGain(); lfo.frequency.value = 0.31; lg.gain.value = 0.18; lfo.connect(lg).connect(bg.gain); lfo.start();
  rainGain = actx.createGain(); rainGain.gain.value = 0; rainGain.connect(actx.destination);
  const hp = actx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 3200; src(2.4).connect(hp).connect(rainGain);
}
function setSound(on: boolean) {
  soundOn = on;
  if (on && !actx) initAudio();
  if (actx) { void actx.resume(); const t = actx.currentTime; streamGain!.gain.setTargetAtTime(on ? 0.5 : 0, t, 0.6); }
  const b = document.getElementById("snd")!; b.classList.toggle("on", on); b.textContent = on ? "静水" : "听水";
}

// UI
const $ = (id: string) => document.getElementById(id)!;
let paused = false, immersed = false;
document.querySelectorAll<HTMLButtonElement>("#weather button").forEach((b) => (b.onclick = () => {
  target = PRESETS[+b.dataset.w!]; curW = +b.dataset.w!;
  document.querySelectorAll("#weather button").forEach((x) => x.classList.toggle("on", x === b));
}));
document.querySelectorAll<HTMLButtonElement>("#cams button").forEach((b) => (b.onclick = () => goShot(+b.dataset.c!)));
$("dof").onclick = () => { bokeh.enabled = !bokeh.enabled; $("dof").classList.toggle("on", bokeh.enabled); };
$("snd").onclick = () => setSound(!soundOn);
$("pause").onclick = () => { paused = !paused; $("pause").classList.toggle("on", paused); $("pause").textContent = paused ? "继续" : "暂停"; };
$("fs").onclick = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.(); };
let hintT = 0;
function setImmersed(v: boolean) {
  immersed = v; document.body.classList.toggle("immersed", v);
  const h = $("hint"); h.classList.toggle("show", v); clearTimeout(hintT); if (v) hintT = window.setTimeout(() => h.classList.remove("show"), 2800);
}
$("immerse").onclick = () => setImmersed(true);
addEventListener("keydown", (e) => { if (e.key === "Escape") setImmersed(false); });

const game = initGame({ scene, camera, addRipple: water.addRipple, goShot, rocks: world.rocks });
// tap water -> ripple
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_Y);
let down = { x: 0, y: 0, t: 0 }, simT = 0;
canvas.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
canvas.addEventListener("pointerup", (e) => {
  if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 7 || performance.now() - down.t > 450) return;
  ptr.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ptr, camera);
  if (game.pick(ray, camera, e.clientX, e.clientY)) return;
  const hit = new THREE.Vector3(); if (!ray.ray.intersectPlane(plane, hit)) return;
  if (Math.abs(hit.x) < RIVER_W / 2 + 1 && Math.abs(hit.z) < 40) { water.addRipple(hit.x, hit.z, simT); game.onWaterTap(hit.x, hit.z); }
});

// optional preview: #w=weather&c=camera
{
  const q = new URLSearchParams(location.hash.slice(1)), w = q.get("w"), c = q.get("c");
  if (w !== null && PRESETS[+w]) { target = PRESETS[+w]; curW = +w; snap(target); document.querySelectorAll("#weather button").forEach((x, i) => x.classList.toggle("on", i === +w)); }
  const pp = q.get("p"), tt = q.get("t");
  if (pp) { const v = pp.split(",").map(Number); camera.position.set(v[0], v[1], v[2]); if (tt) { const u = tt.split(",").map(Number); controls.target.set(u[0], u[1], u[2]); } }
  const gd = q.get("g"); if (gd) setTimeout(() => game.debug(gd), 0);
  if (c !== null && SHOTS[+c]) { camera.position.copy(SHOTS[+c].p); controls.target.copy(SHOTS[+c].t); document.querySelectorAll("#cams button").forEach((x, i) => x.classList.toggle("on", i === +c)); }
}

// loop
const clock = new THREE.Clock();
let frames = 0;
const invRefl = new THREE.Matrix4();
const ReflM =(water.reflector.material as THREE.ShaderMaterial).uniforms;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!paused) simT += dt;
  blend(dt); applyLook(simT); game.update(dt, simT, curW, paused);
  if (tween) {
    tween.t = Math.min(1, tween.t + dt / 2.6); const e = ease(tween.t);
    camera.position.lerpVectors(tween.fp, tween.tp, e); controls.target.lerpVectors(tween.ft, tween.tt, e);
    if (tween.t >= 1) tween = null;
  }
  controls.update();
  if (camera.position.y < WATER_Y + 0.35) camera.position.y = WATER_Y + 0.35;
  world.treeGroups.forEach((g, i) => { if (!paused) g.rotation.z = Math.sin(simT * 0.7 + i * 1.3) * 0.012; });
  water.mat.uniforms.uTime.value = simT; water.mat.uniforms.uCam.value.copy(camera.position);
  rainMat.uniforms.uT.value = simT; rainMat.uniforms.uCam.value.copy(camera.position);
  if (ReflM.tDiffuse?.value) water.mat.uniforms.uReflect.value = ReflM.tDiffuse.value;
  water.reflector.updateMatrixWorld();
  water.mat.uniforms.uReflectMatrix.value.copy(ReflM.textureMatrix.value).multiply(invRefl.copy(water.reflector.matrixWorld).invert());
  (bokeh.uniforms as unknown as { focus: { value: number } }).focus.value = camera.position.distanceTo(controls.target);
  if (rainGain && actx) rainGain.gain.setTargetAtTime(soundOn ? cur.rain * 0.22 : 0, actx.currentTime, 0.6);
  composer.render();
  if (++frames === 4) { const l = $("load"); l.classList.add("gone"); setTimeout(() => l.remove(), 1600); }
});
