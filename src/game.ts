import * as THREE from "three";
import { mat, riverX, WATER_Y } from "./scene";

type Ctx = {
  scene: THREE.Scene;
  camera: THREE.Camera;
  addRipple: (x: number, z: number, t: number) => void;
  goShot: (i: number) => void;
  rocks: { x: number; z: number; r: number }[];
};

const ITEMS: Record<string, { name: string; desc: string }> = {
  pebble: { name: "鹅卵石", desc: "溪底磨圆的小石,握在手里很凉。" },
  shell: { name: "溪蚌壳", desc: "半片薄壳,内里泛着珠光。" },
  leaf: { name: "红叶", desc: "不知从哪棵树上落下来的。" },
  letter: { name: "落叶信笺", desc: "叶脉间写着一句诗。" },
  feather: { name: "白羽", desc: "轻得几乎没有重量。" },
  firefly: { name: "萤火", desc: "装进玻璃小瓶,夜里自己会亮。" },
  boat: { name: "回信纸船", desc: "下游漂回来的,折得很整齐。" },
};
const BASE_POEMS = ["水流心不竞,云在意俱迟", "小桥流水人家", "明月松间照,清泉石上流", "行到水穷处,坐看云起时", "空山新雨后,天气晚来秋", "采菊东篱下,悠然见南山"];
const MORE_POEMS = ["春水碧于天,画船听雨眠", "人闲桂花落,夜静春山空", "竹喧归浣女,莲动下渔舟", "江清月近人", "一蓑烟雨任平生", "山色空蒙雨亦奇", "听雨寒更尽,开门落叶深", "溪云初起日沉阁"];
const REPLIES = ["纸船已收,水声里有你的字。", "读到此句,窗外正落桂花。", "下游一盏灯,正等这封信。", "山远水长,回你一枝白梅。", "雨声很轻,正适合读诗。", "隔岸有人,把这句念了三遍。", "舟行不远,心已同渡。", "谢君赠句,煮茶以报。"];
const WATERS: Record<string, string> = { creek: "溪水", rain: "雨水", moon: "月水" };
const TEAS: Record<string, { name: string; zone: [number, number] }> = { green: { name: "绿茶", zone: [42, 60] }, white: { name: "白茶", zone: [58, 74] }, osm: { name: "桂花茶", zone: [70, 86] } };
const HEAT_TIME = 8;

type GuestDef = { name: string; likeW?: string; likeT?: string; arrive: string; liked: string; plain: string; bitter: string; gifts: string[]; river?: boolean };
const GUESTS: Record<string, GuestDef> = {
  scholar: { name: "书生", likeW: "rain", likeT: "green", arrive: "一位书生在廊下翻书。", liked: "「雨水煮绿茶,正合我意。」他留下一页诗笺。", plain: "「好茶。」他点头致谢。", bitter: "「茶有些涩了。」他笑了笑。", gifts: ["leaf", "letter"] },
  fisher: { name: "渔人", likeW: "creek", likeT: "white", arrive: "一位渔人提着竹篓,在廊边歇脚。", liked: "「溪水煮白茶,这才叫解渴!」", plain: "「多谢,今日鱼多。」", bitter: "「火候过了些,不碍事。」", gifts: ["pebble", "shell"] },
  cat: { name: "白猫", likeW: "creek", likeT: "osm", arrive: "一只白猫跳上了廊板。", liked: "它蹭了蹭你的手,喵了一声。", plain: "它舔了舔杯沿。", bitter: "它嫌弃地偏过头。", gifts: ["leaf", "feather"] },
  egret: { name: "白鹭", arrive: "一只白鹭落在溪中的石头上。", liked: "", plain: "", bitter: "", gifts: ["feather"], river: true },
};
const WEIGHTS: Record<string, number>[] = [
  { scholar: 3, fisher: 2, cat: 2, egret: 1 },
  { fisher: 3, cat: 2, egret: 2, scholar: 1 },
  { cat: 3, scholar: 2, egret: 1 },
  { egret: 3, scholar: 2, fisher: 1, cat: 1 },
];
const EVENTS = ["晾晒书页", "放纸船", "点灯", "接雨水"];

type Save = { items: Record<string, number>; poems: string[]; replies: string[]; guests: Record<string, number>; teas: number; rain: number; moon: number; boats: number };
const KEY = "xishan-save-v1";
const blank = (): Save => ({ items: {}, poems: [...BASE_POEMS], replies: [], guests: {}, teas: 0, rain: 0, moon: 0, boats: 0 });
const loadSave = (): Save => { try { const s = localStorage.getItem(KEY); if (s) return { ...blank(), ...JSON.parse(s) }; } catch { /* storage unavailable */ } return blank(); };

const HOUSE_POS = new THREE.Vector3(8.2, 0.55, -4.2), HOUSE_ROT = -0.38;
const shade = (m: THREE.Object3D) => m.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
const mesh = (g: THREE.BufferGeometry, c: string, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(g, mat(c)); m.position.set(x, y, z); return m; };
const hitbox = (r: number, y = 0) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); m.position.y = y; return m; };

function paperBoat(): THREE.Group {
  const g = new THREE.Group();
  const hull = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.4, 3), "#f4eedc", 0, 0.05, 0); hull.rotation.x = Math.PI / 2; g.add(hull);
  const sh = new THREE.Shape(); sh.moveTo(-0.14, 0); sh.lineTo(0.14, 0); sh.lineTo(0, 0.22); sh.closePath();
  const sail = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: false }), "#e9e0c8", 0, 0.1, 0); sail.rotation.y = Math.PI / 2; g.add(sail);
  shade(g); return g;
}
function itemModel(id: string): THREE.Group {
  const g = new THREE.Group();
  if (id === "pebble") { const m = mesh(new THREE.SphereGeometry(0.09, 10, 8), "#9aa0a0"); m.scale.set(1, 0.6, 0.8); g.add(m); }
  else if (id === "shell") { const m = mesh(new THREE.SphereGeometry(0.09, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), "#eadccd"); m.scale.set(1.1, 0.7, 0.9); g.add(m); }
  else if (id === "leaf") { const m = mesh(new THREE.BoxGeometry(0.2, 0.012, 0.12), "#b8574a"); m.rotation.y = 0.5; g.add(m); }
  else if (id === "letter") { g.add(mesh(new THREE.BoxGeometry(0.16, 0.012, 0.22), "#efe3c6")); g.add(mesh(new THREE.BoxGeometry(0.02, 0.014, 0.14), "#2f3a35", 0, 0.002, 0)); }
  else if (id === "feather") { const m = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 4), "#f2f2ea"); m.rotation.z = Math.PI / 2; m.rotation.y = 0.5; g.add(m); const v = mesh(new THREE.BoxGeometry(0.28, 0.01, 0.05), "#fafaf4"); v.rotation.y = 0.5; g.add(v); }
  else if (id === "firefly") { const m = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), new THREE.MeshStandardMaterial({ color: "#d9ff9a", emissive: "#b6ff6a", emissiveIntensity: 0.8, transparent: true, opacity: 0.9 })); g.add(m); }
  else if (id === "boat") { const b = paperBoat(); b.scale.setScalar(0.6); g.add(b); }
  shade(g); return g;
}

function personModel(robe: string, hat: "cap" | "straw"): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CapsuleGeometry(0.2, 0.3, 4, 10), robe, 0, 0.4, 0));
  g.add(mesh(new THREE.SphereGeometry(0.14, 12, 10), "#e6c8a8", 0, 0.88, 0.02));
  g.add(mesh(new THREE.BoxGeometry(0.36, 0.12, 0.5), robe, 0, 0.1, 0.3));
  if (hat === "straw") {
    g.add(mesh(new THREE.ConeGeometry(0.32, 0.16, 16), "#cdb878", 0, 1.05, 0.02));
    const rod = mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.7, 4), "#6e5a48", 0.3, 0.9, 0.6); rod.rotation.x = 1.0; g.add(rod);
  } else {
    g.add(mesh(new THREE.BoxGeometry(0.26, 0.1, 0.26), "#2f3a40", 0, 1.03, 0.02));
    g.add(mesh(new THREE.BoxGeometry(0.22, 0.03, 0.28), "#efe3c6", 0, 0.56, 0.27));
  }
  shade(g); return g;
}
function catModel(): THREE.Group {
  const g = new THREE.Group();
  const body = mesh(new THREE.SphereGeometry(0.2, 12, 10), "#f1eee6", 0, 0.18, 0); body.scale.set(0.9, 0.85, 1.25); g.add(body);
  g.add(mesh(new THREE.SphereGeometry(0.13, 12, 10), "#f1eee6", 0, 0.38, 0.2));
  for (const s of [-1, 1]) { const e = mesh(new THREE.ConeGeometry(0.045, 0.1, 4), "#e3a79d", s * 0.07, 0.5, 0.2); g.add(e); }
  const tail = mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.4, 6), "#f1eee6", 0, 0.2, -0.3); tail.rotation.x = 1.0; tail.name = "tail"; g.add(tail);
  g.add(mesh(new THREE.SphereGeometry(0.1, 8, 6), "#c9a074", 0.1, 0.24, -0.05));
  shade(g); return g;
}
function egretModel(): THREE.Group {
  const g = new THREE.Group();
  for (const s of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 4), "#3a3a36", s * 0.05, 0.25, 0));
  const body = mesh(new THREE.SphereGeometry(0.17, 12, 10), "#f6f6ee", 0, 0.58, 0); body.scale.set(0.7, 0.8, 1.3); g.add(body);
  const neck = mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.4, 6), "#f6f6ee", 0, 0.88, 0.14); neck.rotation.x = 0.35; neck.name = "neck"; g.add(neck);
  g.add(mesh(new THREE.SphereGeometry(0.055, 8, 6), "#f6f6ee", 0, 1.08, 0.22));
  const beak = mesh(new THREE.ConeGeometry(0.02, 0.2, 5), "#e0b84a", 0, 1.07, 0.35); beak.rotation.x = Math.PI / 2; g.add(beak);
  shade(g); return g;
}

type Guest = { id: string; def: GuestDef; g: THREE.Group; life: number; leaving: number; served: boolean; box: THREE.Mesh; baseY: number };
type Floater = { id: string; g: THREE.Group; z: number; off: number; ph: number; age: number; box: THREE.Mesh; boat?: { poem?: string; reply?: string } };

export function initGame(ctx: Ctx) {
  const $ = (id: string) => document.getElementById(id)!;
  const save = loadSave();
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* storage unavailable */ } };
  const frame = new THREE.Group(); frame.position.copy(HOUSE_POS); frame.rotation.y = HOUSE_ROT; ctx.scene.add(frame);
  const pickables: THREE.Mesh[] = [];
  const owner = new Map<THREE.Object3D, () => void>();
  let weather = 0, glow = 0, simT = 0, cool = [0, 0, 0, 0], rainOn = 0;

  // toast
  let toastT = 0;
  const toast = (s: string) => { const t = $("toast"); t.textContent = s; t.classList.add("show"); clearTimeout(toastT); toastT = window.setTimeout(() => t.classList.remove("show"), 4200); };

  // shelf of keepsakes in the house
  const shelf: Record<string, THREE.Group> = {};
  const slots: Record<string, [number, number, number]> = { pebble: [0.35, 1.6, -1.78], shell: [0.65, 1.6, -1.78], leaf: [0.35, 2.2, -1.78], letter: [0.8, 2.2, -1.78], feather: [-1.15, 1.04, -1.5], firefly: [-1.0, 1.1, -1.7], boat: [-1.7, 1.06, -1.45] };
  for (const id of Object.keys(slots)) { const m = itemModel(id); m.position.set(...slots[id]); frame.add(m); shelf[id] = m; }
  const refreshShelf = () => { for (const id in shelf) shelf[id].visible = (save.items[id] || 0) > 0; };
  refreshShelf();

  const unlockPoem = (): string | null => {
    const left = MORE_POEMS.filter((p) => !save.poems.includes(p)); if (!left.length) return null;
    const p = left[Math.floor(Math.random() * left.length)]; save.poems.push(p); return p;
  };
  const give = (id: string, silent = false) => {
    save.items[id] = (save.items[id] || 0) + 1;
    let extra = "";
    if (id === "letter") { const p = unlockPoem(); if (p) extra = `,上面写着「${p}」`; }
    persist(); refreshShelf();
    if (!silent) toast(`获得 ${ITEMS[id].name}${extra}`);
  };

  // ---- guests ----
  let guest: Guest | null = null, nextGuest = 12;
  const spawnGuest = (id: string) => {
    if (guest) return;
    const def = GUESTS[id];
    const g = id === "scholar" ? personModel("#6f86a0", "cap") : id === "fisher" ? personModel("#7d8a6a", "straw") : id === "cat" ? catModel() : egretModel();
    let baseY = 0;
    if (def.river) { const r = ctx.rocks[0]; g.position.set(r.x, WATER_Y + 0.42, r.z); g.rotation.y = 0.6; ctx.scene.add(g); baseY = g.position.y; }
    else { const p: [number, number, number] = id === "cat" ? [-0.5, 0.84, 3.1] : [0.9, 0.9, 3.0]; g.position.set(...p); frame.add(g); baseY = p[1]; }
    const box = hitbox(0.7, 0.6); g.add(box); pickables.push(box);
    g.scale.setScalar(0.01);
    guest = { id, def, g, life: 70, leaving: 0, served: false, box, baseY };
    owner.set(box, () => onGuestClick());
    toast(def.arrive + (def.river ? "点一点它。" : "点它,煮茶相待。"));
  };
  const dismissGuest = () => { if (guest && !guest.leaving) guest.leaving = 0.001; };
  const onGuestClick = () => {
    if (!guest || guest.leaving) return;
    if (guest.def.river) { toast("白鹭抖落一片羽毛,振翅飞走了。"); give("feather", true); save.guests.egret = (save.guests.egret || 0) + 1; persist(); dismissGuest(); return; }
    openTea();
  };

  // ---- floating finds & boats ----
  const floaters: Floater[] = [];
  let tapsNoLuck = 0;
  const addFloater = (id: string, z: number, off: number, boat?: Floater["boat"]) => {
    const g = id === "boat" || id === "sent" ? paperBoat() : itemModel(id);
    if (id === "boat" || id === "sent") g.scale.setScalar(1.3);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.25, 24), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01; ring.name = "ring"; if (id !== "sent") g.add(ring);
    const box = hitbox(0.45, 0.1); g.add(box); g.scale.multiplyScalar(0.01);
    ctx.scene.add(g);
    const f: Floater = { id, g, z, off, ph: Math.random() * 6, age: 0, box, boat };
    if (id !== "sent") { pickables.push(box); owner.set(box, () => collect(f)); }
    floaters.push(f); return f;
  };
  const removeFloater = (f: Floater) => {
    ctx.scene.remove(f.g); floaters.splice(floaters.indexOf(f), 1);
    const i = pickables.indexOf(f.box); if (i >= 0) pickables.splice(i, 1); owner.delete(f.box);
  };
  const collect = (f: Floater) => {
    if (f.id === "boat") {
      const r = f.boat!.reply!; save.replies.push(r); give("boat", true); persist();
      toast(`回信:「${r}」`);
    } else give(f.id);
    removeFloater(f);
    if (panel?.type === "book") render();
  };
  const onWaterTap = (x: number, z: number) => {
    tapsNoLuck++;
    if (floaters.filter((f) => f.id !== "sent" && f.id !== "boat").length >= 3) return;
    if (Math.random() < 0.3 || tapsNoLuck >= 6) {
      tapsNoLuck = 0;
      const r = Math.random(), id = r < 0.32 ? "pebble" : r < 0.52 ? "shell" : r < 0.77 ? "leaf" : "letter";
      addFloater(id, z, x - riverX(z));
    }
  };

  let pendingReplies = 0, replyDelay = 0;
  const sendBoat = (poem: string) => {
    addFloater("sent", -9, 0.4, { poem });
    save.boats++; persist(); pendingReplies++; replyDelay = 18 + Math.random() * 14;
    ctx.goShot(1); toast(`纸船载着「${poem}」顺流而下。`);
  };

  // ---- weather events ----
  const cloth = new THREE.Group(); cloth.visible = false; frame.add(cloth);
  { const pole = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.9, 5), "#8a7a5a", 1.25, 3.0, 3.45); pole.rotation.z = Math.PI / 2; cloth.add(pole);
    ["#6f86a0", "#efe3c6", "#8aa07a"].forEach((c, i) => { const p = new THREE.Group(); p.position.set(0.95 + i * 0.3, 3.0, 3.45); const m = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.7), mat(c)); m.position.y = -0.35; (m.material as THREE.Material).side = THREE.DoubleSide; p.add(m); cloth.add(p); }); shade(cloth); }
  const FN = 36;
  const ffPos = new Float32Array(FN * 3), ffBase: THREE.Vector3[] = [], ffOff = new Float32Array(FN), ffGone = new Float32Array(FN);
  for (let i = 0; i < FN; i++) { const z = -4 + Math.random() * 14; ffBase.push(new THREE.Vector3(riverX(z) + (Math.random() < 0.5 ? -1 : 1) * (2.5 + Math.random() * 3), 0.5 + Math.random() * 1.6, z)); ffOff[i] = Math.random() * 20; }
  const ffGeo = new THREE.BufferGeometry(); ffGeo.setAttribute("position", new THREE.BufferAttribute(ffPos, 3));
  const dot = (() => { const c = document.createElement("canvas"); c.width = c.height = 32; const x = c.getContext("2d")!; const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, "#fff"); gr.addColorStop(0.3, "rgba(255,255,255,.6)"); gr.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = gr; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
  const ffMat = new THREE.PointsMaterial({ size: 0.28, map: dot, color: "#d4ff8a", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const fireflies = new THREE.Points(ffGeo, ffMat); fireflies.frustumCulled = false; fireflies.visible = false; ctx.scene.add(fireflies);
  let ffOn = false;
  const DN = 50, dripPos = new Float32Array(DN * 3), dripPh = new Float32Array(DN), dripX = new Float32Array(DN);
  for (let i = 0; i < DN; i++) { dripPh[i] = Math.random(); dripX[i] = -3.3 + (i / (DN - 1)) * 6.6; }
  const dripGeo = new THREE.BufferGeometry(); dripGeo.setAttribute("position", new THREE.BufferAttribute(dripPos, 3));
  const drips = new THREE.Points(dripGeo, new THREE.PointsMaterial({ size: 0.07, color: "#dfe9ea", transparent: true, opacity: 0, depthWrite: false })); drips.frustumCulled = false; frame.add(drips);

  const evtBtn = $("evt");
  const refreshEvt = () => {
    const wait = Math.ceil(cool[weather] - simT);
    evtBtn.textContent = EVENTS[weather] + (weather !== 1 && wait > 0 ? ` · ${wait}s` : "");
    evtBtn.classList.toggle("dis", weather !== 1 && wait > 0);
  };
  const doEvent = () => {
    if (weather === 1) { openBoat(); return; }
    if (simT < cool[weather]) return;
    cool[weather] = simT + 75;
    if (weather === 0) {
      cloth.visible = true; toast("把书页挂在廊下晾晒。");
      setTimeout(() => { if (weather === 0) { const p = unlockPoem(); toast(p ? `晒好了,书页间落出一张诗笺:「${p}」` : "书页晒得蓬松干爽。"); persist(); } }, 6000);
    } else if (weather === 2) {
      ffOn = true; save.moon += 2; persist(); toast("廊灯亮了,萤火从草间浮起。点一点它们。获得月水 ×2。");
    } else {
      save.rain += 3; persist(); rainOn = 1; toast("檐下接了一罐雨水 ×3,可以用来煮茶。");
    }
  };
  evtBtn.onclick = doEvent;

  // ---- panels ----
  type Panel = { type: "tea"; step: number; water?: string; tea?: string; heat: number; t: number; run: boolean; inZone: number; q: number } | { type: "boat"; sel: number } | { type: "book" };
  let panel: Panel | null = null, holding = false;
  const P = $("panel");
  const stars = (n: number) => "★".repeat(n) + "☆".repeat(3 - n);
  function render() {
    if (!panel) { P.classList.remove("show"); return; }
    P.classList.add("show");
    let h = `<button class="x" data-act="close">×</button>`;
    if (panel.type === "tea") {
      const gl = guest && !guest.leaving && !guest.def.river ? `<p class="sub">廊下坐着 ${guest.def.name}${guest.served ? "(已奉茶)" : ""}</p>` : `<p class="sub">暂无客人,自斟自饮亦好。</p>`;
      if (panel.step === 0) {
        h += `<h2>煮茶 · 择水</h2>${gl}<div class="row">` + Object.keys(WATERS).map((k) => {
          const n = k === "rain" ? save.rain : k === "moon" ? save.moon : -1; const ok = n !== 0;
          return `<button data-act="water" data-v="${k}" ${ok ? "" : "disabled"}>${WATERS[k]}${n >= 0 ? ` ×${n}` : ""}</button>`;
        }).join("") + `</div><p class="sub">雨水在烟雨天接取,月水在月夜点灯时获得。</p>`;
      } else if (panel.step === 1) {
        h += `<h2>煮茶 · 择茶</h2>${gl}<div class="row">` + Object.keys(TEAS).map((k) => `<button data-act="tea" data-v="${k}">${TEAS[k].name}</button>`).join("") + `</div>`;
      } else if (panel.step === 2) {
        const z = TEAS[panel.tea!].zone;
        h += `<h2>煮茶 · 火候</h2><p class="sub">按住「加火」,松开则降温。让水温停在绿色区间,共 ${HEAT_TIME} 秒。</p>
          <div class="bar"><i class="zone" style="left:${z[0]}%;width:${z[1] - z[0]}%"></i><i id="hfill"></i></div>
          <p class="sub" id="htime">按住开始</p><div class="row"><button id="hold">按住 加火</button></div>`;
      } else {
        const liked = guest && !guest.def.river && (guest.def.likeW === panel.water || guest.def.likeT === panel.tea);
        h += `<h2>一盏${WATERS[panel.water!]}${TEAS[panel.tea!].name}</h2><p class="stars">${stars(panel.q)}</p><p class="sub">${panel.q === 3 ? "火候恰好,茶香清透。" : panel.q === 2 ? "还不错,略有偏差。" : "火候差些,下次再试。"}</p><div class="row">`;
        if (guest && !guest.leaving && !guest.def.river && !guest.served) h += `<button data-act="serve">奉茶给${guest.def.name}${liked ? " ♥" : ""}</button>`;
        h += `<button data-act="drink">自己品茶</button><button data-act="again">再煮一壶</button></div>`;
      }
    } else if (panel.type === "boat") {
      h += `<h2>纸船传情</h2><p class="sub">选一句诗,折成纸船放入溪中。下游或许会漂回一封回信。</p><div class="list">` +
        save.poems.map((p, i) => `<button class="${(panel as { sel: number }).sel === i ? "on" : ""}" data-act="poem" data-v="${i}">${p}</button>`).join("") + `</div><div class="row"><button data-act="send">放入溪中</button></div>`;
    } else {
      const names = Object.keys(ITEMS).map((k) => `<li class="${save.items[k] ? "" : "lock"}">${save.items[k] ? ITEMS[k].name + " ×" + save.items[k] : "???"}<small>${save.items[k] ? ITEMS[k].desc : "尚未找到"}</small></li>`).join("");
      const gs = Object.keys(GUESTS).map((k) => `<li class="${save.guests[k] ? "" : "lock"}">${save.guests[k] ? GUESTS[k].name + " ×" + save.guests[k] : "???"}</li>`).join("");
      h += `<h2>小境图鉴</h2><h3>收藏</h3><ul>${names}</ul><h3>访客</h3><ul class="inl">${gs}</ul><h3>诗笺 ${save.poems.length}/${BASE_POEMS.length + MORE_POEMS.length}</h3><p class="sub">${save.poems.join(" · ")}</p>` +
        `<h3>回信 ${save.replies.length}</h3><p class="sub">${save.replies.length ? save.replies.slice(-6).join(" · ") : "放一只纸船试试。"}</p><p class="sub">已煮茶 ${save.teas} 盏 · 放出纸船 ${save.boats} 只</p>`;
    }
    P.innerHTML = h;
  }
  function openTea() { panel = { type: "tea", step: 0, heat: 20, t: 0, run: false, inZone: 0, q: 0 }; ctx.goShot(4); render(); }
  function openBoat() { panel = { type: "boat", sel: 0 }; render(); }
  function openBook() { panel = { type: "book" }; render(); }
  const close = () => { panel = null; holding = false; render(); };
  P.addEventListener("pointerdown", (e) => { if ((e.target as HTMLElement).closest("#hold")) holding = true; });
  addEventListener("pointerup", () => { holding = false; });
  addEventListener("keydown", (e) => { if (e.code === "Space" && panel?.type === "tea" && panel.step === 2) { holding = true; e.preventDefault(); } if (e.key === "Escape" && panel) close(); });
  addEventListener("keyup", (e) => { if (e.code === "Space") holding = false; });
  P.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button[data-act]") as HTMLButtonElement | null; if (!b || !panel) return;
    const act = b.dataset.act, v = b.dataset.v!;
    if (act === "close") return close();
    if (panel.type === "tea") {
      if (act === "water") { panel.water = v; panel.step = 1; }
      else if (act === "tea") { panel.tea = v; panel.step = 2; panel.heat = 20; panel.t = 0; panel.run = false; panel.inZone = 0; }
      else if (act === "again") { panel = { type: "tea", step: 0, heat: 20, t: 0, run: false, inZone: 0, q: 0 }; }
      else if (act === "drink") { toast("清香入喉,心里安静了一些。"); return close(); }
      else if (act === "serve" && guest) {
        const q = panel.q, liked = guest.def.likeW === panel.water || guest.def.likeT === panel.tea;
        let n = (q >= 2 ? 1 : 0) + (liked ? 1 : 0);
        const say = liked ? guest.def.liked : q === 1 ? guest.def.bitter : guest.def.plain;
        guest.served = true; guest.life = Math.min(guest.life, 8); save.guests[guest.id] = (save.guests[guest.id] || 0) + 1; persist();
        toast(say);
        if (guest.id === "scholar" && liked) { const p = unlockPoem(); if (p) setTimeout(() => toast(`诗笺:「${p}」`), 3800); persist(); }
        const gifts = guest.def.gifts; while (n-- > 0) give(gifts[Math.floor(Math.random() * gifts.length)], true);
        return close();
      }
    } else if (panel.type === "boat") {
      if (act === "poem") panel.sel = +v;
      else if (act === "send") { const p = save.poems[panel.sel]; close(); return sendBoat(p); }
    }
    render();
  });
  const finishTea = () => {
    if (panel?.type !== "tea") return;
    panel.q = panel.inZone >= 5 ? 3 : panel.inZone >= 3 ? 2 : 1; panel.step = 3; save.teas++;
    if (panel.water === "rain") save.rain = Math.max(0, save.rain - 1); else if (panel.water === "moon") save.moon = Math.max(0, save.moon - 1);
    persist(); holding = false; render();
  };

  document.querySelectorAll<HTMLButtonElement>("#gm button").forEach((b) => (b.onclick = () => { const k = b.dataset.g; if (k === "tea") openTea(); else if (k === "boat") openBoat(); else openBook(); }));

  // ---- picking ----
  const ray2 = new THREE.Vector3();
  function pick(rc: THREE.Raycaster, camera: THREE.Camera, sx: number, sy: number): boolean {
    const hits = rc.intersectObjects(pickables, false);
    if (hits.length) { const fn = owner.get(hits[0].object); if (fn) { fn(); return true; } }
    if (ffOn && weather === 2) {
      let best = -1, bd = 34;
      for (let i = 0; i < FN; i++) {
        if (ffGone[i] > simT) continue;
        ray2.set(ffPos[i * 3], ffPos[i * 3 + 1], ffPos[i * 3 + 2]).project(camera);
        if (ray2.z > 1) continue;
        const d = Math.hypot((ray2.x * 0.5 + 0.5) * innerWidth - sx, (-ray2.y * 0.5 + 0.5) * innerHeight - sy);
        if (d < bd) { bd = d; best = i; }
      }
      if (best >= 0) { ffGone[best] = simT + 25; give("firefly"); return true; }
    }
    return false;
  }

  // ---- per-frame ----
  const tmp = new THREE.Vector3();
  function update(realDt: number, t: number, w: number, paused: boolean) {
    const dt = paused ? 0 : realDt; simT = t;
    if (w !== weather) {
      weather = w; if (w !== 0) cloth.visible = false;
      if (w !== 2) ffOn = false; if (w !== 3) rainOn = 0;
      if (guest && w === 3 && guest.id === "fisher") dismissGuest();
    }
    refreshEvt();
    glow += ((ffOn && weather === 2 ? 1 : 0) - glow) * Math.min(1, dt * 1.5);

    // tea heat mini-game
    if (panel?.type === "tea" && panel.step === 2) {
      if (holding && !panel.run) panel.run = true;
      if (panel.run) {
        panel.t += realDt; panel.heat = Math.max(0, Math.min(100, panel.heat + (holding ? 32 : -20) * realDt));
        const z = TEAS[panel.tea!].zone; if (panel.heat >= z[0] && panel.heat <= z[1]) panel.inZone += realDt;
        $("htime").textContent = `剩余 ${Math.max(0, HEAT_TIME - panel.t).toFixed(1)}s · 火候 ${panel.inZone.toFixed(1)}s`;
        if (panel.t >= HEAT_TIME) finishTea();
      }
      const f = document.getElementById("hfill"); if (f) f.style.width = panel.heat + "%";
    }

    // guests
    if (!guest) { nextGuest -= dt; if (nextGuest <= 0) { const wts = WEIGHTS[weather]; let r = Math.random() * Object.values(wts).reduce((a, b) => a + b, 0); let pick2 = "cat"; for (const k in wts) { r -= wts[k]; if (r <= 0) { pick2 = k; break; } } spawnGuest(pick2); nextGuest = 30 + Math.random() * 25; } }
    else {
      const G = guest; G.life -= dt; if (G.life <= 0 && !G.leaving && panel?.type !== "tea") G.leaving = 0.001;
      if (G.leaving) { G.leaving += dt; const p = Math.min(1, G.leaving); G.g.scale.setScalar(Math.max(0.01, 1 - p)); if (G.def.river) G.g.position.y = G.baseY + p * 2; if (p >= 1) { G.g.parent?.remove(G.g); const i = pickables.indexOf(G.box); if (i >= 0) pickables.splice(i, 1); owner.delete(G.box); guest = null; } }
      else { const s = G.g.scale.x; G.g.scale.setScalar(Math.min(1, s + dt * 1.5 + 0.001)); const tail = G.g.getObjectByName("tail"); if (tail) tail.rotation.z = Math.sin(t * 2.2) * 0.4; const neck = G.g.getObjectByName("neck"); if (neck) neck.rotation.x = 0.35 + Math.sin(t * 0.9) * 0.12; if (!G.def.river) G.g.position.y = G.baseY + Math.sin(t * 1.3) * 0.004; }
    }

    // floaters
    for (const f of floaters.slice()) {
      const sent = f.id === "sent", rep = f.id === "boat";
      f.age += dt; f.z += dt * (sent || rep ? 0.55 : 0.32);
      const x = riverX(f.z) + f.off + Math.sin(f.z * 0.8 + f.ph) * (sent || rep ? 0.5 : 0.15);
      const nz = f.z + dt * 0.5, nx = riverX(nz) + f.off + Math.sin(nz * 0.8 + f.ph) * (sent || rep ? 0.5 : 0.15);
      f.g.position.set(x, WATER_Y + 0.04 + Math.sin(t * 2 + f.ph) * 0.012, f.z);
      if (sent || rep) { f.g.rotation.y = Math.atan2(nx - x, nz - f.z); f.g.rotation.z = Math.sin(t * 2 + f.ph) * 0.08; } else f.g.rotation.y += dt * 0.3;
      const base = sent || rep ? 1.3 : 1, grow = Math.min(1, f.age * 1.6); f.g.scale.setScalar(base * (0.01 + 0.99 * grow));
      const ring = f.g.getObjectByName("ring"); if (ring) { const k = (t * 0.9 + f.ph) % 1; ring.scale.setScalar(0.8 + k * 0.9); ((ring as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.4 * (1 - k); }
      if (f.z > 17 || f.age > 60) removeFloater(f);
    }
    if (pendingReplies > 0) { replyDelay -= dt; if (replyDelay <= 0 && !floaters.some((f) => f.id === "boat")) { pendingReplies--; replyDelay = 12; addFloater("boat", -12, 0.2, { reply: REPLIES[Math.floor(Math.random() * REPLIES.length)] }); toast("上游漂来一只纸船,点它看看。"); } else if (replyDelay <= 0) replyDelay = 6; }

    // cloth sway
    if (cloth.visible) cloth.children.forEach((c, i) => { if (i > 0) c.rotation.z = Math.sin(t * 1.6 + i) * 0.08; });
    // fireflies
    ffMat.opacity += ((ffOn && weather === 2 ? 0.95 : 0) - ffMat.opacity) * Math.min(1, realDt * 1.5);
    fireflies.visible = ffMat.opacity > 0.01;
    if (fireflies.visible) for (let i = 0; i < FN; i++) {
      const b = ffBase[i], o = ffOff[i], hide = ffGone[i] > t;
      tmp.set(b.x + Math.sin(t * 0.5 + o) * 0.8, b.y + Math.sin(t * 0.8 + o * 2) * 0.35, b.z + Math.cos(t * 0.4 + o) * 0.8);
      ffPos[i * 3] = hide ? 0 : tmp.x; ffPos[i * 3 + 1] = hide ? -50 : tmp.y; ffPos[i * 3 + 2] = hide ? 0 : tmp.z;
    }
    ffGeo.attributes.position.needsUpdate = true;
    // eave drips (rain)
    const dm = drips.material as THREE.PointsMaterial; dm.opacity += ((weather === 3 ? 0.8 : 0) - dm.opacity) * Math.min(1, realDt * 2);
    drips.visible = dm.opacity > 0.02;
    if (drips.visible) for (let i = 0; i < DN; i++) { const p = (dripPh[i] + t * (0.9 + (i % 5) * 0.08)) % 1; dripPos[i * 3] = dripX[i]; dripPos[i * 3 + 1] = 3.45 - p * p * 2.7; dripPos[i * 3 + 2] = 3.85; }
    dripGeo.attributes.position.needsUpdate = true;
    // keepsake jar glow
    const jar = shelf.firefly.children[0] as THREE.Mesh; (jar.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.3 + glow * 1.4;
  }

  refreshShelf();
  return {
    pick, update, onWaterTap, openTea, openBoat, openBook,
    get glow() { return glow; },
    debug: (what: string) => { if (what in GUESTS) { nextGuest = 9999; spawnGuest(what); guest?.g.scale.setScalar(1); } else if (what === "tea") openTea(); else if (what === "boat") openBoat(); else if (what === "book") openBook(); else if (what === "cloth") cloth.visible = true; else if (what === "ff") { ffOn = true; } },
  };
}
