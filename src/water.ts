import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { RIVER_W, WATER_Y, riverX } from "./scene";

const MAX_ROCKS = 8, MAX_RIPPLES = 6;

const vert = /* glsl */ `
varying vec3 vWorld;
varying vec4 vClip;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vClip = projectionMatrix * viewMatrix * w;
  gl_Position = vClip;
}`;

const frag = /* glsl */ `
precision highp float;
uniform float uTime;
uniform sampler2D uReflect;
uniform sampler2D uBed;
uniform mat4 uReflectMatrix;
uniform vec3 uCam;
uniform vec3 uDeep, uShallow, uSkyCol, uSunDir, uSunCol, uFogCol;
uniform float uFogNear, uFogFar, uSunGlint, uRain, uNight, uFlowSpeed;
uniform vec4 uRocks[${MAX_ROCKS}];
uniform vec4 uRipples[${MAX_RIPPLES}];
varying vec3 vWorld;
varying vec4 vClip;

float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p*=2.03; a*=.5; } return s; }

// flow field: along +z, parted around rocks
vec2 flowAt(vec2 p, out float wake, out float foam){
  vec2 v = vec2(0.0, uFlowSpeed);
  wake = 0.0; foam = 0.0;
  for(int i=0;i<${MAX_ROCKS};i++){
    vec4 r = uRocks[i]; if(r.w < 0.5) continue;
    vec2 d = p - r.xy; float R = r.z; float L = length(d);
    // potential-flow-like deflection around a cylinder (flow along +z)
    float k = R*R / max(L*L, R*R*0.5);
    vec2 dn = d / max(L, 1e-3);
    vec2 side = vec2(dn.x, 0.0) * k * 1.4 * smoothstep(R*3.5, R, L);
    v += side * uFlowSpeed;
    v.y *= 1.0 - 0.9 * exp(-pow(L/R, 2.0));
    // wake: downstream (+z) of the rock
    float dz = d.y, dx = d.x;
    float down = smoothstep(-R*0.2, R*0.8, dz) * exp(-dz/(R*4.5));
    float lat = exp(-pow(dx/(R*(0.9 + dz*0.18)), 2.0));
    wake += down * lat;
    foam += exp(-pow((L-R*1.05)/(R*0.28), 2.0)) * 0.8 + down * lat * smoothstep(0.35, 0.9, noise(p*7.0 + vec2(0, -uTime*1.4))) * 0.9;
  }
  return v;
}

void main(){
  vec2 p = vWorld.xz;
  vec3 V = normalize(uCam - vWorld);

  float wake, foam; vec2 fl = flowAt(p, wake, foam);

  // advected normal map (two layers scrolling with the local flow)
  float t = uTime;
  vec2 uv1 = p*1.6 - fl*t*0.9;
  vec2 uv2 = p*3.4 - fl*t*1.5 + 4.7;
  vec2 g1 = vec2(noise(uv1+vec2(.1,0))-noise(uv1-vec2(.1,0)), noise(uv1+vec2(0,.1))-noise(uv1-vec2(0,.1)));
  vec2 g2 = vec2(noise(uv2+vec2(.1,0))-noise(uv2-vec2(.1,0)), noise(uv2+vec2(0,.1))-noise(uv2-vec2(0,.1)));
  vec2 sw = vec2(0.0);
  // eddies in the wake
  sw += wake * 0.55 * vec2(sin(p.y*9.0 - t*5.0 + p.x*3.0), cos(p.y*8.0 - t*4.2 - p.x*3.0));

  // ripples from taps
  float rip = 0.0; vec2 rg = vec2(0.0);
  for(int i=0;i<${MAX_RIPPLES};i++){
    vec4 q = uRipples[i]; if(q.w < 0.0) continue;
    float age = uTime - q.w; if(age < 0.0 || age > 4.0) continue;
    vec2 d = p - q.xy; float L = length(d);
    float front = age * 1.7;
    float env = exp(-pow((L-front)*2.2, 2.0)) * exp(-age*0.95);
    float wv = sin((L-front)*17.0) * env;
    rip += wv; rg += normalize(d + 1e-4) * cos((L-front)*17.0) * env * 0.9;
  }
  float amp = 0.5 + uRain*0.4;
  vec2 slope = (g1*0.9 + g2*0.55)*amp*1.2 + sw*0.35 + rg*0.45;
  // rain pits
  if(uRain > 0.01){
    vec2 cell = floor(p*5.0); vec2 f = fract(p*5.0) - 0.5;
    float ph = fract(hash(cell)*7.0 + uTime*1.3); float rr = length(f);
    float ring = sin((rr - ph*0.5)*40.0) * exp(-pow((rr-ph*0.5)*8.0,2.0)) * (1.0-ph) * step(0.55, hash(cell+3.3));
    slope += normalize(f+1e-4) * ring * 0.4 * uRain;
  }
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));

  // reflection (planar, distorted by slope)
  vec4 rc = uReflectMatrix * vec4(vWorld, 1.0);
  vec2 ruv = rc.xy / rc.w + slope * 0.035;
  vec3 refl = texture2D(uReflect, ruv).rgb;

  // refraction: sample riverbed texture along refracted ray
  float fres = 0.02 + 0.98*pow(1.0 - max(dot(N, V), 0.0), 4.2);
  float dist = length(uCam - vWorld);
  vec3 R = refract(-V, N, 0.75);
  vec2 bedp = p + R.xz / max(-R.y, 0.2) * 0.65;
  vec3 bed = texture2D(uBed, bedp / 4.0).rgb;
  float cx = sin(p.y * 0.11) * 1.1;
  float edge = abs(p.x - cx) / ${(RIVER_W / 2).toFixed(2)};
  float depth = clamp(1.0 - edge*edge, 0.0, 1.0);
  vec3 wcol = mix(uShallow, uDeep, smoothstep(0.0, 1.0, depth));
  float clarity = mix(0.82, 0.35, smoothstep(0.1, 1.0, depth));
  vec3 under = mix(wcol, bed * mix(vec3(1.0), wcol*1.5, 0.35), clarity);
  // moving caustic light on the bed
  float c1 = noise(bedp*3.2 + vec2(t*0.35, -t*0.6)), c2 = noise(bedp*4.4 - vec2(t*0.5, t*0.3));
  float caus = pow(smoothstep(0.45, 0.95, c1*c2*2.4), 2.0);
  under += uSunCol * caus * 0.5 * (1.0 - uNight*0.8) * (1.0 - uRain*0.5) * (0.35 + 0.65*(1.0-depth));
  under *= 0.9;

  vec3 col = mix(under, refl, clamp(fres*0.95 + 0.04, 0.0, 1.0));

  // sun glints
  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(N, H), 0.0), 220.0) * uSunGlint;
  float sparkle = smoothstep(0.55, 1.0, noise(p*14.0 + vec2(0.0, -t*2.2) + slope*5.0));
  col += uSunCol * (spec * 2.2 + spec * sparkle * 2.5);

  // foam & bubbles, drifting downstream
  float fn = fbm(p*9.0 + vec2(0.0, -t*1.3));
  float fm = clamp(foam, 0.0, 1.0) * smoothstep(0.32, 0.72, fn);
  vec2 bc = p*16.0 + vec2(0.0, -t*2.4); vec2 bi = floor(bc), bf = fract(bc) - 0.5;
  float bub = step(0.78, hash(bi)) * smoothstep(0.22, 0.12, length(bf)) * smoothstep(0.1, 0.6, wake + foam*0.6);
  float ring = step(0.78, hash(bi)) * smoothstep(0.03, 0.0, abs(length(bf)-0.17)) * smoothstep(0.05, 0.6, wake + foam*0.6);
  vec3 foamCol = mix(vec3(0.86, 0.9, 0.88), uSkyCol, 0.25);
  col = mix(col, foamCol, clamp(fm*0.85 + bub*0.5 + ring*0.4, 0.0, 1.0) * (1.0 - uNight*0.35));

  // banks fade into the shore
  float shoreFade = smoothstep(1.0, 0.86, edge);
  // fog
  float fog = smoothstep(uFogNear, uFogFar, dist);
  col = mix(col, uFogCol, fog);
  gl_FragColor = vec4(col, shoreFade);
}`;

export type Water = {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  reflector: Reflector;
  ripples: THREE.Vector4[];
  addRipple: (x: number, z: number, t: number) => void;
  setRocks: (rocks: { x: number; z: number; r: number }[]) => void;
};

function pebbleTexture(): THREE.CanvasTexture {
  const S = 512, c = document.createElement("canvas"); c.width = c.height = S;
  const g = c.getContext("2d")!;
  g.fillStyle = "#8f9486"; g.fillRect(0, 0, S, S);
  let s = 5; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const tones = ["#a9a893", "#7d8479", "#b8b5a0", "#6d766f", "#9b9d8c", "#c4bfa8"];
  for (let i = 0; i < 520; i++) {
    const x = r() * S, y = r() * S, rad = 6 + r() * 15;
    for (const [dx, dy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
      g.save(); g.translate(x + dx, y + dy); g.rotate(r() * 6); g.scale(1.25, 0.85);
      g.fillStyle = tones[(r() * tones.length) | 0]; g.beginPath(); g.arc(0, 0, rad, 0, 7); g.fill();
      g.strokeStyle = "rgba(40,48,44,.45)"; g.lineWidth = 2; g.stroke(); g.restore();
    }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function buildWater(): Water {
  const geo = new THREE.PlaneGeometry(RIVER_W + 2.4, 80, 24, 60);
  geo.rotateX(-Math.PI / 2);
  const bedTex = pebbleTexture();
  const mat = new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, transparent: true,
    uniforms: {
      uTime: { value: 0 }, uReflect: { value: null }, uBed: { value: bedTex }, uReflectMatrix: { value: new THREE.Matrix4() },
      uCam: { value: new THREE.Vector3() }, uDeep: { value: new THREE.Color("#3f5a58") }, uShallow: { value: new THREE.Color("#7f9f95") },
      uSkyCol: { value: new THREE.Color("#c8d4d0") }, uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() }, uSunCol: { value: new THREE.Color("#fff2d6") },
      uFogCol: { value: new THREE.Color("#cdd8d3") }, uFogNear: { value: 20 }, uFogFar: { value: 80 }, uSunGlint: { value: 1 }, uRain: { value: 0 }, uNight: { value: 0 },
      uFlowSpeed: { value: 0.9 }, uRocks: { value: Array.from({ length: MAX_ROCKS }, () => new THREE.Vector4(0, 0, 1, 0)) },
      uRipples: { value: Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, 0, -1)) },
    },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, WATER_Y, -2); mesh.renderOrder = 2; mesh.name = "water";
  const reflector = new Reflector(new THREE.PlaneGeometry(1, 1), { textureWidth: 1024, textureHeight: 1024, clipBias: 0.003, color: 0xffffff });
  reflector.position.copy(mesh.position); reflector.rotation.x = -Math.PI / 2; reflector.scale.set(120, 120, 1);
  const rm = reflector.material as THREE.ShaderMaterial; rm.colorWrite = false; rm.depthWrite = false;
  const ripples = mat.uniforms.uRipples.value as THREE.Vector4[];
  let next = 0;
  return {
    mesh, mat, reflector, ripples,
    addRipple: (x, z, t) => { ripples[next].set(x, z, 0, t); next = (next + 1) % MAX_RIPPLES; },
    setRocks: (rocks) => { const u = mat.uniforms.uRocks.value as THREE.Vector4[]; u.forEach((v, i) => (rocks[i] ? v.set(rocks[i].x, rocks[i].z, rocks[i].r, 1) : v.set(0, 0, 1, 0))); },
  };
}
