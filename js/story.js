// Story mode: scripted reels (e.g. the Day 1 "Lantern Keeper" intro) for tools/make_story.py.
// Deterministic like film.js: frame(t) always draws the same picture for the same plan and time.
//
//   await story.init(plan)   -> { duration }
//   story.frame(t, quality)  -> JPEG data URL
//
// plan = {
//   data,                 the real island (validated data.json)
//   glimpse?,             a future island for "a glimpse of what may come" shots
//   wish?,                landmark kind that rises in a shot with rise: "wish" (glimpse island)
//   plazaLit?,            plaza lanterns lit on the real island (default 2)
//   shots: [{ dur, scene: "real"|"glimpse", from?, to, light?: [a, b], subtitle?, label?,
//             title?, rise?: "houses"|"wish", fadeOut? }]
// }
// Camera spec: { at: "lantern"|"center"|"wish", z?, fit? } (fit = multiple of the whole-island zoom).
import { iso, ISO_K } from "./geo.js";
import { buildScene, drawObject, LANDMARK_SCALE } from "./scene.js";
import { drawGlow } from "./sprites.js";
import { CLOCK_TOWER_FACE } from "./city.js";
import { validateData } from "./data.js";
import { paintSea, paintMist, drawPill } from "./render.js";

const canvas = document.getElementById("film");
const ctx = canvas.getContext("2d");
const W = canvas.width, H = canvas.height;
const CENTER = (() => { const [x, y] = iso(0, 0); return { x, y: y + 10 }; })();
const POP_TIME = 0.5;
const SUB_Y = H * 0.63, SUB_SIZE = 46, LABEL_Y = 300, TITLE_Y = H * 0.3;
const FADE_IN = 0.2, FADE_OUT = 1.6; // a slow fade from black wastes the hook

const LIGHTS = {            // multiply tints over the island
  dawn: { color: "#ffc9a3", a: 0.42, glow: 0.35 },
  day: { color: "#ffffff", a: 0, glow: 0 },
  dusk: { color: "#ff9a66", a: 0.5, glow: 0.6 },
  night: { color: "#141a40", a: 0.84, glow: 1 },
};

const clamp01 = v => Math.max(0, Math.min(1, v));
const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = t => { const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const lerp = (a, b, t) => a + (b - a) * t;
const lerpCam = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: Math.exp(lerp(Math.log(a.z), Math.log(b.z), t)) });

let scenes = {}, shots = [], reveal = new Map(), duration = 0, lanternTarget = null;
const wishTargets = {};         // scene name -> the landmark that rises in a "wish" shot

// ------------------------------------------------------------------ camera
function fitZ(sceneData) {
  const r = (sceneData.mist_radius + 2) * ISO_K;
  return Math.min(W / (2.05 * r), (H * 0.62) / (1.05 * r));
}

function resolveCam(spec, sceneName) {
  const sc = scenes[sceneName] || scenes.real;
  if (spec.at === "lantern" && lanternTarget) {
    return { x: lanternTarget.sx, y: lanternTarget.sy - 14 - (lanternTarget.glowLift || 0), z: spec.z ?? 3.5 };
  }
  const wish = wishTargets[sceneName];
  if (spec.at === "wish" && wish) return { x: wish.sx, y: wish.sy - 45, z: spec.z ?? 3 };
  if (spec.at === "house") {
    const o = sc.view.houses.get(spec.handle);
    if (o) return { x: o.sx, y: o.sy - 20, z: spec.z ?? 3.5 };
  }
  if (spec.at === "foundation") {
    const f = foundationAt(sc, spec.handle);
    if (f) return { x: f.sx, y: f.sy - 10, z: spec.z ?? 5 };
  }
  if (spec.at === "clock") {          // City Hall's clock tower (city theme)
    const [sx, sy] = iso(-2.5, -3.05);
    return { x: sx, y: sy - 62, z: spec.z ?? 4 };
  }
  if (spec.at === "sea") {            // out past the far shore, where the horizon is
    const k = (sc.data.island_radius + (spec.out ?? 6)) / Math.SQRT2;
    const [sx, sy] = iso(-k, -k);
    return { x: sx, y: sy, z: spec.z ?? fitZ(sc.data) * (spec.fit ?? 1.2) };
  }
  if (spec.at === "landmark") {       // any building, by kind
    const o = sc.view.landmarkList.find(l => l.type === spec.kind);
    if (o) return { x: o.sx, y: o.sy - (spec.lift ?? 14), z: spec.z ?? 5 };
  }
  if (spec.at === "symbol") {
    const [sx, sy] = iso(SYMBOL_CELL[0], SYMBOL_CELL[1]);
    return { x: sx, y: sy - 10, z: spec.z ?? 4.5 };
  }
  if (spec.at === "group") {
    const hs = (spec.handles || []).map(h => sc.view.houses.get(h)).filter(Boolean);
    if (hs.length) {
      const x = hs.reduce((a, o) => a + o.sx, 0) / hs.length, y = hs.reduce((a, o) => a + o.sy, 0) / hs.length;
      return { x, y: y - 20, z: spec.z ?? 2.5 };
    }
  }
  return { ...CENTER, z: spec.z ?? fitZ(sc.data) * (spec.fit ?? 1.3) };
}

function planShots(raw) {
  let t = 0, prev = null;
  return raw.map(s => {
    const from = s.from ? resolveCam(s.from, s.scene) : prev || resolveCam(s.to, s.scene);
    const to = resolveCam(s.to, s.scene);
    const shot = { ...s, start: t, end: t + s.dur, from, to };
    t = shot.end;
    prev = to;
    return shot;
  });
}

const lotKey = o => "l:" + o.gx + "," + o.gy;

function planReveals() {
  const out = new Map();
  for (const shot of shots) {
    const sc = scenes[shot.scene];
    if (!sc) continue;
    if (shot.rise === "houses") {
      const houses = [...sc.view.houseList].sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
      houses.forEach((o, i) => {
        if (!out.has("h:" + o.handle)) out.set("h:" + o.handle, shot.start + shot.dur * (0.06 + (0.78 * i) / houses.length));
      });
    }
    if (shot.rise === "new") {
      const list = (shot.handles || []).filter(h => sc.view.houses.has(h));
      // rise once the camera has mostly arrived, one after another
      list.forEach((h, i) => out.set("h:" + h, shot.start + shot.dur * (0.42 + (0.4 * i) / Math.max(1, list.length))));
    }
    const wish = wishTargets[shot.scene];
    if (shot.rise === "wish" && wish) out.set(lotKey(wish), shot.start + shot.dur * 0.3);
  }
  // Houses on a scene that has a "houses" shot stay hidden until it; the wish stays hidden until its shot.
  return out;
}

// ------------------------------------------------------------------ drawing
function screenOf(cam, sx, sy) { return [(sx - cam.x) * cam.z + W / 2, (sy - cam.y) * cam.z + H / 2]; }

function inView(cam, o) {
  const [x, y] = screenOf(cam, o.sx, o.sy);
  return x > -260 && x < W + 260 && y > -120 && y < H + 500;
}

function drawRising(o, p) {
  ctx.save();
  ctx.translate(o.sx, o.sy);
  ctx.scale(1, Math.max(0.01, easeOutBack(p)));
  drawObject(ctx, o, 0, 0);
  ctx.restore();
}

function revealKey(o) {
  if (o.kind === "house") return "h:" + o.handle;
  if (o.kind === "landmark") return lotKey(o);
  return null;
}

// ---- mystery props (Day 4): stones nobody laid beside a house, and the same mark under the shrine
const SYMBOL_CELL = [-0.9, -0.9];   // plaza ground in front of the shrine

/** The foundation sits on the ground just in front of a settler's house. */
function foundationAt(sc, handle) {
  const o = handle && sc.view.houses.get(handle);
  if (!o) return null;
  const [sx, sy] = iso(o.gx + 1.05, o.gy + 0.15);
  return { sx, sy };
}

const riseOf = (shot, t, flag, start = 0.1, len = 0.35) =>
  shot[flag] ? clamp01((t - shot.start - shot.dur * start) / (shot.dur * len)) : 1;

/** Draw the carved mark as a flat iso ellipse rune at (x, y). */
function runePath(x, y, r) {
  const k = 0.5; // iso squash
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * k, 0, 0, 6.283);
  ctx.moveTo(x, y - r * k * 0.75); ctx.lineTo(x, y + r * k * 0.75);           // spine
  ctx.moveTo(x - r * 0.55, y - r * k * 0.1); ctx.lineTo(x, y - r * k * 0.45); ctx.lineTo(x + r * 0.55, y - r * k * 0.1);
  ctx.moveTo(x - r * 0.55, y + r * k * 0.35); ctx.lineTo(x, y); ctx.lineTo(x + r * 0.55, y + r * k * 0.35);
}

function drawFoundationBase(sc, shot, t) {
  const f = foundationAt(sc, shot.foundation);
  if (!f) return;
  const p = easeOutBack(riseOf(shot, t, "foundationRise"));
  if (p <= 0) return;
  ctx.save();
  ctx.translate(f.sx, f.sy); ctx.scale(p, p);
  const hw = 22, hh = 11, h = 7;                                  // a low stone slab, one cell wide
  ctx.fillStyle = "#8f897e";
  ctx.beginPath(); ctx.moveTo(-hw, 0); ctx.lineTo(0, hh); ctx.lineTo(0, hh - h); ctx.lineTo(-hw, -h); ctx.fill();
  ctx.fillStyle = "#77716a";
  ctx.beginPath(); ctx.moveTo(hw, 0); ctx.lineTo(0, hh); ctx.lineTo(0, hh - h); ctx.lineTo(hw, -h); ctx.fill();
  ctx.fillStyle = "#b9b4a8";
  ctx.beginPath(); ctx.moveTo(0, -hh - h); ctx.lineTo(hw, -h); ctx.lineTo(0, hh - h); ctx.lineTo(-hw, -h); ctx.fill();
  ctx.strokeStyle = "rgba(90,84,76,.7)"; ctx.lineWidth = 0.6;     // block joints
  ctx.beginPath(); ctx.moveTo(-hw / 2, -hh / 2 - h); ctx.lineTo(hw / 2, hh / 2 - h);
  ctx.moveTo(hw / 2, -hh / 2 - h); ctx.lineTo(-hw / 2, hh / 2 - h); ctx.stroke();
  for (const [dx, dy] of [[-hw - 4, 2], [hw + 3, 3], [-4, hh + 3]]) {  // loose stones
    ctx.fillStyle = "#9a958a"; ctx.beginPath(); ctx.ellipse(dx, dy, 2.6, 1.6, 0, 0, 6.283); ctx.fill();
  }
  ctx.strokeStyle = "#5c4a2e"; ctx.lineWidth = 1.1;               // the carved mark
  runePath(0, -h, 11); ctx.stroke();
  ctx.restore();
}

const CRUMBS = 46;

/** Bread crumbs on the ground from a building (shot.crumbs = its kind) to the mark; crumbsRise lays them one by one. */
function drawCrumbs(sc, shot, t) {
  const o = sc.view.landmarkList.find(l => l.type === shot.crumbs);
  if (!o) return;
  const [ex, ey] = SYMBOL_CELL, sx = o.gx + 0.9, sy = o.gy - 0.2;   // starts by the door
  const shown = CRUMBS * riseOf(shot, t, "crumbsRise", 0.05, 0.75);
  for (let i = 0; i < CRUMBS && i < shown; i++) {
    const k = i / (CRUMBS - 1), bend = Math.sin(k * Math.PI * 2.5) * 0.45 * Math.sin(k * Math.PI);
    const [x, y] = iso(lerp(sx, ex, k) + bend + Math.sin(i * 12.9) * 0.1, lerp(sy, ey, k) - bend + Math.sin(i * 7.7) * 0.1);
    const r = 1.1 + 0.8 * Math.abs(Math.sin(i * 5.3));
    ctx.fillStyle = "rgba(60,35,15,.5)"; ctx.beginPath(); ctx.ellipse(x + 0.4, y + 0.6, r * 1.2, r * 0.75, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = i % 3 ? "#e8b566" : "#fbe3b0"; ctx.beginPath(); ctx.ellipse(x, y, r * 1.15, r * 0.8, i, 0, 6.283); ctx.fill();
  }
}

/** Glowing marks, drawn after the light so they shine at night. */
function drawRuneGlow(sc, cam, shot, t) {
  const marks = [];
  const f = shot.foundation && foundationAt(sc, shot.foundation);
  if (f) marks.push({ x: f.sx, y: f.sy - 7, r: 11, a: riseOf(shot, t, "foundationRise") });
  if (shot.symbol) {
    const [sx, sy] = iso(SYMBOL_CELL[0], SYMBOL_CELL[1]);
    marks.push({ x: sx, y: sy, r: 14, a: riseOf(shot, t, "symbolRise", 0.3, 0.3) });
  }
  if (!marks.length) return;
  const pulse = 0.75 + 0.25 * Math.sin(t * 3.2);
  ctx.save();
  ctx.setTransform(cam.z, 0, 0, cam.z, W / 2 - cam.x * cam.z, H / 2 - cam.y * cam.z);
  ctx.globalCompositeOperation = "lighter";
  for (const m of marks) {
    if (m.a <= 0) continue;
    ctx.globalAlpha = m.a * pulse;
    const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 2.6);
    g.addColorStop(0, "rgba(120,220,255,.55)"); g.addColorStop(1, "rgba(120,220,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(m.x - m.r * 2.6, m.y - m.r * 2.6, m.r * 5.2, m.r * 5.2);
    ctx.globalCompositeOperation = "source-over";   // a saturated core reads on bright daytime ground too
    ctx.strokeStyle = "#1fb8ff"; ctx.lineWidth = 2.2; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.shadowColor = "rgba(60,200,255,1)"; ctx.shadowBlur = 10;
    runePath(m.x, m.y, m.r); ctx.stroke();
    ctx.strokeStyle = "#e8fbff"; ctx.lineWidth = 0.9; ctx.shadowBlur = 0;
    runePath(m.x, m.y, m.r); ctx.stroke();
    ctx.globalCompositeOperation = "lighter";
  }
  ctx.restore();
}

/** shot.lampsOut: every lamp is dark during the middle of the shot. */
const lampsAreOut = (shot, t) => Boolean(shot.lampsOut) && t > shot.start + shot.dur * 0.2 && t < shot.end - 0.3;

/** A dying lamp: mostly on, with quick stutters. */
function flickerAt(t) {
  const s = Math.sin(t * 23) + Math.sin(t * 37.3) + Math.sin(t * 7.1);
  return s > 1.4 ? 0.15 : s > 0.9 ? 0.55 : 1;
}

/**
 * Level-1 hint (PLAN.md 13.2): a faint row of lights on the horizon for a moment in the middle of the shot.
 * Never narrated. hintColor: the other world's colour ("#ff9a80" warm red for the island seen from the city).
 */
function drawHint(shot, t) {
  if (shot.hint !== "horizon") return;
  const mid = shot.start + shot.dur * 0.5, half = Math.min(0.6, shot.dur * 0.2);
  const a = clamp01(1 - Math.abs(t - mid) / half) * 0.85;
  if (a <= 0) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = a;
  ctx.fillStyle = shot.hintColor || "#ffd27a";
  ctx.shadowColor = shot.hintColor || "#ffd27a"; ctx.shadowBlur = 9;
  const y = H * 0.215;
  for (let i = 0; i < 7; i++) {
    const x = W * 0.36 + i * 34 + (i % 3) * 6, r = i % 2 ? 2.4 : 3.1;
    ctx.beginPath(); ctx.arc(x, y + (i % 2) * 2, r, 0, 6.283); ctx.fill();
  }
  ctx.restore();
}

/** A follow button that pulses near the bottom: Instagram blue on the island, a red Subscribe in the city. */
function drawFollow(shot, t) {
  if (!shot.follow) return;
  const a = fade(shot, t, 0.4, 0.3);
  const pop = easeOutBack(clamp01((t - shot.start - 0.3) / 0.5)) * (1 + 0.04 * Math.sin(t * 6));
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = a;
  ctx.font = `900 50px "Nunito", system-ui, sans-serif`;
  const w = ctx.measureText(shot.follow).width + 120, h = 104, y = H * 0.74;
  ctx.translate(W / 2, y); ctx.scale(pop, pop);
  ctx.fillStyle = scenes.real && scenes.real.data.theme === "city" ? "#cc0000" : "#0095f6";
  ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
  ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 26); ctx.fill();
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(shot.follow, 0, 3);
  ctx.restore();
}

function mistData(sc, shot, t) {
  if (!shot.creep) return sc.data;
  const k = easeInOut(clamp01((t - shot.start) / shot.dur));
  return { ...sc.data, mist_radius: sc.data.mist_radius - shot.creep * k };
}

/** shot.clock = [from, to] hours on the second clock tower: it turns, then holds (to < from runs backwards). */
function clockHour(shot, t) {
  const [from, to] = shot.clock;
  return lerp(from, to, easeInOut(clamp01((t - shot.start - shot.dur * 0.08) / (shot.dur * 0.74))));
}

function drawIsland(sc, cam, t, shot) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  paintSea(ctx, W, H, sc.data.theme);
  ctx.setTransform(cam.z, 0, 0, cam.z, W / 2 - cam.x * cam.z, H / 2 - cam.y * cam.z);
  ctx.drawImage(sc.view.terrain, -sc.view.halfW, -sc.view.halfH, sc.view.halfW * 2, sc.view.halfH * 2);
  if (shot.foundation) drawFoundationBase(sc, shot, t);
  if (shot.crumbs) drawCrumbs(sc, shot, t);
  for (const obj of sc.view.objects) {
    if (!inView(cam, obj)) continue;
    const o = shot.clock && obj.type === "clock_tower" ? { ...obj, hour: clockHour(shot, t) }
      : obj.kind === "lantern" && lampsAreOut(shot, t) ? { ...obj, lit: false } : obj;
    const key = revealKey(o), at = key && sc.hidden.has(key) ? reveal.get(key) : undefined;
    if (key && sc.hidden.has(key) && (at === undefined || t < at)) continue;
    if (at !== undefined) drawRising(o, clamp01((t - at) / POP_TIME));
    else drawObject(ctx, o, o.sx, o.sy);
  }
  paintMist(ctx, mistData(sc, shot, t), t * 3000, (W + H) / cam.z);
}

const tagText = o => "@" + o.handle + (o.partner ? " +1" : "");

/** Glowing name tags: new homes as they rise, the wish's owner, or one named house (shot.tag). */
function drawTags(sc, cam, shot, t) {
  const placed = [];
  const put = (text, sx, sy, at) => {
    const [x, y] = screenOf(cam, sx, sy);
    if (x < 80 || x > W - 80 || y < 470 || y > H - 330) return;
    if (placed.some(q => Math.abs(q.x - x) < 300 && Math.abs(q.y - y) < 60)) return;
    placed.push({ x, y });
    drawPill(ctx, text, x, y, "glow", clamp01((t - at) / 0.3));
  };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (shot.rise === "new") {
    for (const h of shot.handles || []) {
      const o = sc.view.houses.get(h), at = reveal.get("h:" + h);
      if (o && at !== undefined && t >= at) put(tagText(o), o.sx, o.sy - 34, at);
    }
  }
  const wish = wishTargets[shot.scene];
  if ((shot.rise === "wish" || shot.wishTag) && wish && wish.by) {
    const at = reveal.get(lotKey(wish)) ?? shot.start;
    if (t >= at) put("@" + wish.by, wish.sx, wish.sy - 100, at + 0.25);
  }
  if (shot.tag) {
    const o = sc.view.houses.get(shot.tag);
    if (o) put(tagText(o), o.sx, o.sy - 34, shot.start + 0.4);
  }
}

/** Pairs of eyes blinking just inside the Mist (night shots), a fixed size on screen so they read. */
function drawEyes(sc, cam, shot, t) {
  if (!shot.eyes) return;
  const r = mistData(sc, shot, t).mist_radius + 0.9;
  const appear = clamp01((t - shot.start - shot.dur * 0.25) / 1.0);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < shot.eyes; i++) {
    const a = 0.6 + i * 2.39996;                       // golden-angle spread, same every frame
    const blink = Math.sin(t * 2.1 + i * 1.7) > -0.9 ? 1 : 0.05;
    const rr = r + (i % 3) * 0.8;
    const [ix, iy] = iso(Math.cos(a) * rr, Math.sin(a) * rr);
    const [x, y] = screenOf(cam, ix, iy - 8);
    if (x < -40 || x > W + 40 || y < -40 || y > H + 40) continue;
    ctx.globalAlpha = appear * blink;
    for (const dx of [-15, 15]) {
      const g = ctx.createRadialGradient(x + dx, y, 0, x + dx, y, 22);
      g.addColorStop(0, "rgba(255,245,190,1)"); g.addColorStop(0.25, "rgba(255,200,70,.95)"); g.addColorStop(1, "rgba(255,140,30,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x + dx - 22, y - 22, 44, 44);
    }
  }
  ctx.restore();
}

function centerText(text, y, size, weight, color, glow, alpha) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.font = `${weight} ${size}px "Nunito", system-ui, sans-serif`;
  ctx.fillStyle = color; ctx.textAlign = "center";
  ctx.shadowColor = glow; ctx.shadowBlur = 26; ctx.shadowOffsetY = 3;
  wrapLines(text, W - 130).forEach((line, i) => ctx.fillText(line, W / 2, y + i * size * 1.15));
  ctx.restore();
}

function drawHeadline(shot, t) {
  if (shot.headline) centerText(shot.headline, 330, 82, 900, "#ffffff", "rgba(10,12,20,.75)", fade(shot, t, 0.25, 0.3));
}

function drawCard(shot, t) {
  if (!shot.card) return;
  const a = fade(shot, t, 0.5, 0.3);
  centerText(shot.card, H * 0.4, 120, 900, "#fff1d6", "rgba(255,150,60,.95)", a);
  if (shot.cardSub) centerText(shot.cardSub, H * 0.4 + 90, 46, 800, "#fff8ec", "rgba(10,12,20,.8)", a);
}

/** "You decide" card with two choices. */
function drawVote(shot, t) {
  if (!shot.vote) return;
  const a = fade(shot, t, 0.4, 0.3);
  const pop = easeOutBack(clamp01((t - shot.start) / 0.5));
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = a;
  const w = W - 140, h = 470, x = 70, y = H * 0.3;
  ctx.translate(W / 2, y + h / 2); ctx.scale(pop, pop); ctx.translate(-W / 2, -(y + h / 2));
  ctx.fillStyle = "rgba(24,20,16,.78)";
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 36); ctx.fill();
  ctx.strokeStyle = "rgba(255,206,120,.9)"; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = "#ffd27a"; ctx.textAlign = "center";
  ctx.font = `900 46px "Nunito", system-ui, sans-serif`;
  ctx.fillText("YOU DECIDE", W / 2, y + 80);
  ctx.fillStyle = "#fff8ec"; ctx.font = `800 54px "Nunito", system-ui, sans-serif`;
  wrapLines(shot.vote.q, w - 80).forEach((l, i) => ctx.fillText(l, W / 2, y + 160 + i * 64));
  const bw = (w - 90) / 2;
  [[shot.vote.a, "#c8352f"], [shot.vote.b, "#3d5166"]].forEach(([label, color], i) => {
    const bx = x + 30 + i * (bw + 30), by = y + h - 150;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(bx, by, bw, 110, 26); ctx.fill();
    ctx.fillStyle = "#fff8ec"; ctx.font = `900 44px "Nunito", system-ui, sans-serif`;
    ctx.fillText(label, bx + bw / 2, by + 70);
  });
  ctx.restore();
}

/**
 * Seal ring: five seals, each "?" until the page reaches its follower count (tools/seals.py).
 * shot.seals = the card; shot.sealReveal = number of the seal identified during this shot;
 * shot.sealPulse = the seals glow one after another and the bar counts to the last seal (the goal);
 * shot.sealDelay = share of the shot (0-1) before the ring appears (the counter waits for the next shot).
 */
function drawSeals(shot, t) {
  const card = shot.seals;
  if (!card) return;
  const n = card.seals.length, gap = 220, top = H * 0.29;
  const flip = shot.sealReveal ? clamp01((t - shot.start - shot.dur * 0.3) / 0.6) : 1;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const since = t - shot.start - shot.dur * (shot.sealDelay || 0);
  if (since <= 0) { ctx.restore(); return; }
  ctx.globalAlpha = Math.min(fade(shot, t, 0.4, 0.3), clamp01(since / 0.5));
  const pop = shot.sealDelay ? 0.85 + 0.15 * easeOutBack(clamp01(since / 0.6)) : 1;
  ctx.translate(W / 2, top + 135); ctx.scale(pop, pop); ctx.translate(-W / 2, -(top + 135));
  ctx.fillStyle = "rgba(10,16,34,.72)";
  ctx.beginPath(); ctx.roundRect(60, top - 190, W - 120, 650, 40); ctx.fill();
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#bfeaff"; ctx.font = `900 46px "Nunito", system-ui, sans-serif`;
  const openNow = flip > 0.5 ? card.open : card.open - 1;
  ctx.fillText(`${openNow} OF ${n} SEALS OPEN`, W / 2, top - 130);
  card.seals.forEach((seal, i) => {
    const fresh = shot.sealReveal === i + 1, open = seal && (!fresh || flip > 0.5);
    const x = W / 2 + (i < 3 ? i - 1 : i - 3.5) * gap, y = top + (i < 3 ? 0 : 186);
    ctx.save();
    ctx.translate(x, y);
    if (fresh) ctx.scale(Math.max(0.02, Math.abs(1 - 2 * flip)), 1); // turns over like a coin
    const beat = shot.sealPulse ? Math.max(0, 1 - Math.abs((t - shot.start) / shot.dur * (n + 1.5) - 1 - i)) : 0;
    drawSeal(open ? seal : null, fresh, beat);
    ctx.restore();
  });
  drawSealFooter(shot, card, flip, t, top + 340);
  ctx.restore();
}

/** shot.flash: the mark flares cold blue-white over the whole picture, then drops to near black and recovers. */
function drawFlash(shot, t) {
  if (!shot.flash) return;
  const s = t - shot.start - 0.25;
  const white = s < 0 ? 0 : s < 0.12 ? s / 0.12 : clamp01(1 - (s - 0.12) / 0.45);
  const dark = s < 0.12 ? 0 : 0.55 * clamp01(1 - (s - 0.5) / 1.6) * clamp01((s - 0.12) / 0.3);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = `rgba(4,8,20,${dark})`; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = `rgba(214,244,255,${white * 0.95})`; ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function drawSeal(seal, fresh, beat = 0) {
  ctx.lineWidth = 5; ctx.strokeStyle = seal || beat > 0.3 ? "#58d0ff" : "#56627c"; ctx.fillStyle = seal ? "#0d3a58" : "#1b2236";
  if (beat) { ctx.scale(1 + 0.1 * beat, 1 + 0.1 * beat); ctx.shadowColor = "#37c2ff"; ctx.shadowBlur = 60 * beat; }
  if (seal) { ctx.shadowColor = "#37c2ff"; ctx.shadowBlur = fresh ? 60 : 24; }
  ctx.beginPath(); ctx.arc(0, 0, 78, 0, 6.283); ctx.fill(); ctx.stroke();
  ctx.shadowBlur = 0;
  if (!seal) {
    ctx.fillStyle = beat > 0.3 ? "#e8fbff" : "#7c89a6"; ctx.font = `900 76px "Nunito", system-ui, sans-serif`;
    ctx.fillText("?", 0, 5);
    return;
  }
  ctx.scale(4, 4); ctx.translate(-12, -12);
  ctx.strokeStyle = "#e8fbff"; ctx.lineWidth = 1.7; ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.stroke(new Path2D(seal.icon));
}

function drawSealFooter(shot, card, flip, t, y) {
  const named = shot.sealReveal && flip >= 1 ? card.seals[shot.sealReveal - 1] : null;
  ctx.fillStyle = "#ffffff";
  if (named) {
    ctx.font = `900 76px "Nunito", system-ui, sans-serif`;
    ctx.fillText(named.name, W / 2, y + 28);
  } else if (card.next && !shot.sealReveal && !shot.sealDelay) {
    const target = shot.sealPulse ? card.goal : card.next;
    const w = W - 280, done = Math.min(1, card.count / target) * clamp01((t - shot.start) / 1.1);
    ctx.fillStyle = "#1b2236"; ctx.beginPath(); ctx.roundRect(140, y - 18, w, 30, 15); ctx.fill();
    ctx.fillStyle = "#58d0ff"; ctx.beginPath(); ctx.roundRect(140, y - 18, Math.max(30, w * done), 30, 15); ctx.fill();
    ctx.fillStyle = "#ffffff"; ctx.font = `900 48px "Nunito", system-ui, sans-serif`;
    ctx.fillText(`${card.count} of ${target} ${card.word}`, W / 2, y + 62);
  }
}

function lightAt(shot, t) {
  const [a, b] = shot.light || ["day", "day"];
  return { a: LIGHTS[a] || LIGHTS.day, b: LIGHTS[b] || LIGHTS.day, k: easeInOut(clamp01((t - shot.start) / shot.dur)) };
}

function drawLight(sc, cam, shot, t) {
  const { a, b, k } = lightAt(shot, t);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  for (const [l, w] of [[a, 1 - k], [b, k]]) {
    if (!l.a || !w) continue;
    ctx.globalAlpha = l.a * w;
    ctx.fillStyle = l.color;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
  const glow = lampsAreOut(shot, t) ? 0 : lerp(a.glow, b.glow, k);
  if (glow <= 0) return;
  ctx.save(); // lit lanterns shine through the dark
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = glow;
  ctx.setTransform(cam.z, 0, 0, cam.z, W / 2 - cam.x * cam.z, H / 2 - cam.y * cam.z);
  for (const o of sc.view.objects) {
    if (o.kind === "lantern" && o.lit && inView(cam, o)) {
      ctx.globalAlpha = glow * (shot.flicker && o === lanternTarget ? flickerAt(t) : 1);
      drawGlow(ctx, o.sx, o.sy - (o.glowLift || 0), o.glowLift ? 24 : 40);
      ctx.globalAlpha = glow;
    }
    if (o.kind === "landmark" && o.type === "bonfire" && inView(cam, o)) drawGlow(ctx, o.sx, o.sy, 70);
    const built = reveal.get(revealKey(o));
    if (o.type === "clock_tower" && inView(cam, o) && (built === undefined || t >= built)) {
      for (const dx of [-6, 6]) drawGlow(ctx, o.sx + dx * LANDMARK_SCALE, o.sy + (3 - CLOCK_TOWER_FACE) * LANDMARK_SCALE, 26); // lit dials
    }
    if (o.kind === "cityhall" && inView(cam, o)) drawGlow(ctx, o.sx - 1.6, o.sy - 45, 22); // lit clock face
  }
  ctx.restore();
}

function fade(shot, t, inDur = 0.4, outDur = 0.3) {
  const last = shot === shots.at(-1);
  return Math.min(clamp01((t - shot.start) / inDur), last ? 1 : clamp01((shot.end - t) / outDur));
}

function wrapLines(text, maxWidth) {
  const lines = [];
  for (const para of String(text).split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      const next = line ? line + " " + word : word;
      if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

function drawSubtitle(shot, t) {
  if (!shot.subtitle) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = fade(shot, t, 0.35, 0.25);
  ctx.font = `700 ${SUB_SIZE}px "Nunito", system-ui, sans-serif`;
  const lines = wrapLines(shot.subtitle, W - 220);
  const lh = SUB_SIZE * 1.28, h = lines.length * lh + 34;
  const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + 60;
  ctx.fillStyle = "rgba(24,20,16,.52)";
  ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, SUB_Y - h / 2, w, h, 20); ctx.fill();
  ctx.fillStyle = "#fff8ec"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  lines.forEach((l, i) => ctx.fillText(l, W / 2, SUB_Y - h / 2 + 17 + lh * (i + 0.5)));
  ctx.restore();
}

function drawLabel(shot, t) {
  if (!shot.label) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = fade(shot, t, 0.6, 0.3);
  ctx.font = `italic 700 44px "Nunito", system-ui, sans-serif`;
  const w = ctx.measureText(shot.label).width + 56;
  ctx.fillStyle = "rgba(24,20,16,.45)";
  ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, LABEL_Y - 44, w, 64, 32); ctx.fill();
  ctx.fillStyle = "#fff8ec"; ctx.textAlign = "center";
  ctx.fillText(shot.label, W / 2, LABEL_Y);
  ctx.restore();
}

function drawTitleCard(shot, t) {
  if (!shot.title) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = clamp01((t - shot.start - 0.3) / 1.0);
  ctx.font = `900 112px "Nunito", system-ui, sans-serif`;
  ctx.fillStyle = "#fff3dc"; ctx.textAlign = "center";
  ctx.shadowColor = "rgba(255,190,100,.85)"; ctx.shadowBlur = 40;
  ctx.fillText(shot.title, W / 2, TITLE_Y);
  ctx.restore();
}

function render(t) {
  const shot = shots.find(s => t < s.end) || shots.at(-1);
  const sc = scenes[shot.scene] || scenes.real;
  const cam = lerpCam(shot.from, shot.to, easeInOut(clamp01((t - shot.start) / shot.dur)));
  drawIsland(sc, cam, t, shot);
  drawLight(sc, cam, shot, t);
  drawHint(shot, t);
  drawFlash(shot, t);
  drawRuneGlow(sc, cam, shot, t);
  drawEyes(sc, cam, shot, t);
  drawTags(sc, cam, shot, t);
  drawHeadline(shot, t);
  drawCard(shot, t);
  drawVote(shot, t);
  drawSeals(shot, t);
  drawFollow(shot, t);
  drawLabel(shot, t);
  drawTitleCard(shot, t);
  drawSubtitle(shot, t);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const black = Math.max(t < FADE_IN ? 1 - t / FADE_IN : 0,
    shot.fadeOut ? clamp01((t - (shot.end - FADE_OUT)) / FADE_OUT) : 0);
  if (black > 0) { ctx.fillStyle = `rgba(6,8,14,${black})`; ctx.fillRect(0, 0, W, H); }
}

// ------------------------------------------------------------------ setup
function makeScene(raw, opts, risingShots, newHandles = []) {
  const data = validateData(raw);
  const view = buildScene(data, opts);
  const hidden = new Set();
  if (risingShots.includes("houses")) view.houseList.forEach(o => hidden.add("h:" + o.handle));
  newHandles.forEach(h => hidden.add("h:" + h));
  return { data, view, hidden };
}

async function init(plan) {
  await document.fonts.load(`700 ${SUB_SIZE}px Nunito`);
  await document.fonts.load("900 112px Nunito");
  await document.fonts.load("italic 700 44px Nunito");
  await document.fonts.load("900 82px Nunito");
  const rises = name => plan.shots.filter(s => s.scene === name && s.rise).map(s => s.rise);

  const newOnReal = plan.shots.filter(s => s.scene === "real" && s.rise === "new").flatMap(s => s.handles || []);
  scenes = { real: makeScene(plan.data, { plazaLit: plan.plazaLit ?? 2, terrainScale: 6 }, rises("real"), newOnReal) };
  if (plan.newLandmark) { // today's wish on the real island rises in its "wish" shot
    wishTargets.real = scenes.real.view.landmarkList.find(o => o.gx === plan.newLandmark.gx && o.gy === plan.newLandmark.gy) || null;
    if (wishTargets.real && rises("real").includes("wish")) scenes.real.hidden.add(lotKey(wishTargets.real));
  }
  if (plan.glimpse) {
    const g = validateData(plan.glimpse);
    const keepWish = g.landmarks.filter(l => l.kind === plan.wish).slice(0, 1);
    const glimpseRaw = { ...plan.glimpse, landmarks: keepWish.map(l => [l.kind, l.gx, l.gy, l.by, l.day]) };
    scenes.glimpse = makeScene(glimpseRaw, { terrainScale: 4 }, rises("glimpse"));
    wishTargets.glimpse = scenes.glimpse.view.landmarkList[0] || null;
    if (wishTargets.glimpse && rises("glimpse").includes("wish")) scenes.glimpse.hidden.add(lotKey(wishTargets.glimpse));
  }
  lanternTarget = scenes.real.view.objects.find(o => o.kind === "lantern" && o.lit && Math.hypot(o.x, o.y) < 7) || null;

  if (!plan.shots || !plan.shots.length) throw new Error("story has no shots");
  const missing = [];
  for (const [i, s] of plan.shots.entries()) {
    const sc = scenes[s.scene] || scenes.real;
    const need = [s.from, s.to].filter(Boolean);
    if (need.some(c => c.at === "wish") && !wishTargets[s.scene]) missing.push(`shot ${i + 1}: no wish building to show`);
    for (const kind of [...need.filter(c => c.at === "landmark").map(c => c.kind), ...(s.crumbs ? [s.crumbs] : [])]) {
      if (!sc.view.landmarkList.some(l => l.type === kind)) missing.push(`shot ${i + 1}: no ${kind} to show`);
    }
    if (need.some(c => c.at === "lantern") && !lanternTarget) missing.push(`shot ${i + 1}: no lit lantern`);
    const handles = [...need.flatMap(c => c.handle ? [c.handle] : c.handles || []), ...(s.tag ? [s.tag] : []),
      ...(s.handles || []), ...(s.foundation ? [s.foundation] : [])];
    for (const h of handles) if (!sc.view.houses.has(h)) missing.push(`shot ${i + 1}: @${h} has no house`);
  }
  if (missing.length) throw new Error("story can't be filmed: " + missing.join("; "));
  shots = planShots(plan.shots);
  reveal = planReveals();
  duration = shots.at(-1).end;
  return { duration, hasWish: Boolean(wishTargets.real || wishTargets.glimpse), hasLantern: Boolean(lanternTarget) };
}

window.story = {
  init,
  frame(t, quality = 0.9) {
    render(t);
    return canvas.toDataURL("image/jpeg", quality);
  },
};
window.storyReady = true;
