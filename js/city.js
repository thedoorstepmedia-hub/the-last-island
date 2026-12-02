// Lamplight City sprites (the "city" theme). Same conventions as sprites.js: (bx, by) is the centre of
// the object's ground cell in iso px at zoom 1; P(dx, dy, up) with up > 0 going up the screen.
import { P, poly, box } from "./sprites.js";

const BRICK = ["#5b5f66", "#a5553f", "#84402f"];        // [flat roof, left face, right face]
const RED_BRICK = ["#5b5f66", "#b8443a", "#913329"];
const BROWNSTONE = ["#4f535a", "#7a5240", "#5e3d2f"];
const LIMESTONE = ["#d9d3c4", "#ece6d8", "#cbc3b2"];
const IRON = "#2b2f36";
const GLASS = "#39485a";
const WARM = "#f6c56b";

/** Rows of windows on the two visible faces of a w×d box, from height z0 to z1 (px). */
function windows(ctx, bx, by, w, d, z0, z1, rows, perSide, seed = 0) {
  const step = (z1 - z0) / rows, ww = 0.09, wh = step * 0.55;
  for (let r = 0; r < rows; r++) {
    const z = z0 + r * step + step * 0.25;
    for (let i = 0; i < perSide; i++) {
      const lit = ((seed + r * 7 + i * 3) % 5) === 0;
      const c = lit ? WARM : GLASS;
      const a = -w / 2 + (w * (i + 0.5)) / perSide - ww / 2;          // left face (y = +d/2)
      poly(ctx, bx, by, [P(a, d / 2, z), P(a + ww, d / 2, z), P(a + ww, d / 2, z + wh), P(a, d / 2, z + wh)], c);
      const b = -d / 2 + (d * (i + 0.5)) / perSide - ww / 2;          // right face (x = +w/2)
      poly(ctx, bx, by, [P(w / 2, b, z), P(w / 2, b + ww, z), P(w / 2, b + ww, z + wh), P(w / 2, b, z + wh)],
        lit ? "#e9b65e" : "#2f3c4b");
    }
  }
}

/** Front door on the left face, in the neighbourhood colour, with an optional awning. */
function door(ctx, bx, by, w, d, color, awning = false, at = 0.12) {
  poly(ctx, bx, by, [P(at, d / 2, 0), P(at + 0.13, d / 2, 0), P(at + 0.13, d / 2, 8), P(at, d / 2, 8)], color);
  if (awning) {
    poly(ctx, bx, by, [P(at - 0.04, d / 2, 10), P(at + 0.17, d / 2, 10), P(at + 0.17, d / 2 + 0.1, 7.5),
      P(at - 0.04, d / 2 + 0.1, 7.5)], color, "rgba(0,0,0,.25)");
  }
}

/** A projecting cornice band at the top of a w×d×h building. */
function cornice(ctx, bx, by, w, d, h, color = "#3d3a38") {
  box(ctx, bx, by, w + 0.06, d + 0.06, 2.5, [color, color, "#2a2826"], h);
}

function stoop(ctx, bx, by, d, at = 0.12) {
  for (let i = 0; i < 3; i++) {
    const [x, y] = P(at + 0.065, d / 2 + 0.08 + (2 - i) * 0.04);
    box(ctx, bx + x, by + y, 0.15, 0.05, 1.6 + i * 1.6, LIMESTONE);
  }
}

export function drawRoom(ctx, bx, by, hood) {
  const w = 0.6, d = 0.56, h = 11;
  box(ctx, bx, by, w, d, h, BRICK);
  box(ctx, bx, by, w, d, 1.5, ["#6b6f76", "#8f4a37", "#723a2b"], h);
  windows(ctx, bx, by, w, d, 2, 10, 1, 1, Math.round(bx));
  door(ctx, bx, by, w, d, hood);
  const [cx, cy] = P(0.12, -0.1, h + 1.5); // stovepipe
  ctx.fillStyle = IRON; ctx.fillRect(bx + cx - 1, by + cy - 5, 2, 5);
}

export function drawWalkup(ctx, bx, by, hood) {
  const w = 0.7, d = 0.66, h = 22;
  box(ctx, bx, by, w, d, h, BRICK);
  windows(ctx, bx, by, w, d, 2, h - 1, 2, 2, Math.round(bx + by));
  door(ctx, bx, by, w, d, hood, true);
  cornice(ctx, bx, by, w, d, h);
  ctx.strokeStyle = IRON; ctx.lineWidth = 0.8; // fire escape on the right face
  for (const z of [9, 18]) {
    const [x1, y1] = P(w / 2 + 0.05, -0.22, z), [x2, y2] = P(w / 2 + 0.05, 0.18, z);
    ctx.beginPath(); ctx.moveTo(bx + x1, by + y1); ctx.lineTo(bx + x2, by + y2); ctx.stroke();
  }
  const [lx, ly] = P(w / 2 + 0.05, 0.12, 0), [tx, ty] = P(w / 2 + 0.05, -0.16, 18);
  ctx.beginPath(); ctx.moveTo(bx + lx, by + ly - 9); ctx.lineTo(bx + tx, by + ty); ctx.stroke();
}

export function drawRowhouse(ctx, bx, by, hood) {
  const w = 0.8, d = 0.72, h = 31;
  box(ctx, bx, by, w, d, h, RED_BRICK);
  box(ctx, bx, by, w + 0.01, d + 0.01, 3, ["#d9d3c4", "#ddd6c6", "#bdb5a4"], 0); // stone base
  windows(ctx, bx, by, w, d, 4, h - 1, 3, 2, Math.round(bx * 3 + by));
  stoop(ctx, bx, by, d);
  door(ctx, bx, by, w, d, hood, true);
  cornice(ctx, bx, by, w, d, h, "#e2dccd");
}

export function drawBrownstone(ctx, bx, by, hood) {
  const w = 0.88, d = 0.82, h = 42;
  box(ctx, bx, by, w, d, h, BROWNSTONE);
  windows(ctx, bx, by, w, d, 5, h - 2, 4, 3, Math.round(bx + by * 3));
  stoop(ctx, bx, by, d, 0.18);
  door(ctx, bx, by, w, d, hood, true, 0.18);
  cornice(ctx, bx, by, w, d, h);
  const [fx, fy] = P(-0.3, -0.25, h + 2.5); // rooftop flag in the neighbourhood colour
  ctx.strokeStyle = IRON; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(bx + fx, by + fy); ctx.lineTo(bx + fx, by + fy - 16); ctx.stroke();
  poly(ctx, bx + fx, by + fy - 16, [[0, 0], [8, 2], [0, 5]], hood);
}

export const CITY_HOUSES = [drawRoom, drawWalkup, drawRowhouse, drawBrownstone];

/** Cast-iron gas streetlamp. The lit head sits about 21 px up (see STREETLAMP_GLOW_LIFT). */
export const STREETLAMP_GLOW_LIFT = 10;
export function drawStreetlamp(ctx, bx, by, lit) {
  ctx.fillStyle = IRON;
  ctx.fillRect(bx - 2.5, by - 3, 5, 3);
  ctx.fillRect(bx - 0.9, by - 19, 1.8, 16);
  ctx.fillStyle = lit ? "#ffe2a0" : "#6f7378";
  poly(ctx, bx, by, [[-3, -19], [3, -19], [2.2, -24.5], [-2.2, -24.5]], lit ? "#ffe2a0" : "#6f7378");
  poly(ctx, bx, by, [[-3.6, -24.5], [3.6, -24.5], [0, -28]], IRON);
  ctx.fillRect(bx - 3.4, by - 19.5, 6.8, 1.2);
}

export function drawOak(ctx, bx, by, s = 1) {
  ctx.fillStyle = "#4a3326";
  ctx.fillRect(bx - 1.4 * s, by - 10 * s, 2.8 * s, 10 * s);
  const blob = (x, y, r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(bx + x * s, by + y * s, r * s, 0, 6.283); ctx.fill(); };
  blob(-5, -14, 6.5, "#3f7a4c"); blob(5, -15, 6.5, "#3f7a4c"); blob(0, -20, 7.5, "#4d8c58"); blob(-2, -18, 3.5, "#62a46b");
}

export function drawRock(ctx, bx, by, s = 1) {
  ctx.fillStyle = "#6c6f6c";
  ctx.beginPath(); ctx.ellipse(bx, by - 2 * s, 6 * s, 3.6 * s, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#848784";
  ctx.beginPath(); ctx.ellipse(bx - 1.5 * s, by - 3.4 * s, 3.4 * s, 2 * s, 0, 0, 6.283); ctx.fill();
}

/** City Hall: limestone hall with columns, steps and a clock tower. Same footprint as the island's shrine. */
export function drawCityHall(ctx, bx, by) {
  const w = 3.2, d = 2.4, h = 22;
  box(ctx, bx, by, w + 0.3, d + 0.3, 3, LIMESTONE);                       // plinth + steps
  box(ctx, bx, by, w, d, h, LIMESTONE, 3);
  for (const t of [-1.3, -0.78, -0.26, 0.26, 0.78, 1.3]) {                // columns, front face
    poly(ctx, bx, by, [P(t - 0.12, d / 2, 4), P(t + 0.12, d / 2, 4), P(t + 0.12, d / 2, h + 1), P(t - 0.12, d / 2, h + 1)], "#9c9585");
  }
  for (let i = 0; i < 3; i++) {                                           // windows down the side
    const b = -0.8 + i * 0.7;
    poly(ctx, bx, by, [P(w / 2, b, 8), P(w / 2, b + 0.3, 8), P(w / 2, b + 0.3, 18), P(w / 2, b, 18)], GLASS);
  }
  box(ctx, bx, by, w + 0.1, d + 0.1, 3, ["#c9c1ae", "#ddd6c6", "#bdb5a4"], h + 3); // entablature
  const top = h + 6;                                                       // pediment over the front
  poly(ctx, bx, by, [P(-w / 2, d / 2 + 0.05, top), P(w / 2, d / 2 + 0.05, top), P(0, d / 2 + 0.05, top + 12)], "#e6dfcf", "rgba(0,0,0,.2)");
  poly(ctx, bx, by, [P(-w / 2, d / 2, top), P(0, d / 2, top + 12), P(0, -d / 2, top + 12), P(-w / 2, -d / 2, top)], "#b8b09d");
  poly(ctx, bx, by, [P(w / 2, d / 2, top), P(0, d / 2, top + 12), P(0, -d / 2, top + 12), P(w / 2, -d / 2, top)], "#8f8877");
  // clock tower rising from the back
  const tw = 0.8, tz = top + 6, th = 34;
  const [tx, ty] = P(0, -0.55);
  box(ctx, bx + tx, by + ty, tw, tw, th, LIMESTONE, tz);
  const [cx, cy] = P(0, -0.55 + tw / 2, tz + th - 10);
  ctx.fillStyle = "#f4ecd6"; ctx.strokeStyle = "#5a5246"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.ellipse(bx + cx - 4, by + cy, 4.4, 5.2, 0, 0, 6.283); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(bx + cx - 4, by + cy); ctx.lineTo(bx + cx - 4, by + cy - 3.6);
  ctx.moveTo(bx + cx - 4, by + cy); ctx.lineTo(bx + cx - 1.6, by + cy + 1); ctx.stroke();
  const roofZ = tz + th, [rx, ry] = P(0, -0.55, roofZ);
  poly(ctx, bx + rx, by + ry, [P(-0.5, -0.5), P(0.5, -0.5), P(0, 0, 22)], "#3d5166");
  poly(ctx, bx + rx, by + ry, [P(-0.5, 0.5), P(-0.5, -0.5), P(0, 0, 22)], "#33455a");
  poly(ctx, bx + rx, by + ry, [P(-0.5, 0.5), P(0.5, 0.5), P(0, 0, 22)], "#4a6078", "rgba(0,0,0,.2)");
  poly(ctx, bx + rx, by + ry, [P(0.5, 0.5), P(0.5, -0.5), P(0, 0, 22)], "#3d5166", "rgba(0,0,0,.2)");
  const [lx, ly] = P(0, 0, 24);                                            // beacon lamp on top
  ctx.fillStyle = "#ffe2a0"; ctx.beginPath(); ctx.arc(bx + rx + lx, by + ry + ly, 2.2, 0, 6.283); ctx.fill();
}

export function drawFlagpole(ctx, bx, by) {
  ctx.fillStyle = "#9c9585"; ctx.fillRect(bx - 4, by - 3, 8, 3);
  ctx.strokeStyle = "#c9c9c9"; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(bx, by - 3); ctx.lineTo(bx, by - 46); ctx.stroke();
  for (let i = 0; i < 5; i++) {
    poly(ctx, bx, by - 46 + i * 2.4, [[0, 0], [16, 1.5], [16, 3.9], [0, 2.4]], i % 2 ? "#f4f1ea" : "#c8352f");
  }
}

export function drawFountain(ctx, bx, by) {
  ctx.fillStyle = "#b9b4a8";
  ctx.beginPath(); ctx.ellipse(bx, by, 18, 9, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#6fb3c4";
  ctx.beginPath(); ctx.ellipse(bx, by - 1, 14.5, 7, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#b9b4a8"; ctx.fillRect(bx - 2, by - 12, 4, 11);
  ctx.strokeStyle = "rgba(225,245,250,.9)"; ctx.lineWidth = 1.4;
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(bx, by - 12); ctx.quadraticCurveTo(bx + s * 7, by - 18, bx + s * 10, by - 3); ctx.stroke();
  }
}

/** Ferry boat moored at the pier: red hull, white cabin. */
export function drawFerry(ctx, bx, by) {
  poly(ctx, bx, by, [P(-1.1, -0.38, 0), P(1.3, -0.38, 0), P(1.6, 0, 0), P(1.3, 0.38, 0), P(-1.1, 0.38, 0)], "#7a1f1a");
  poly(ctx, bx, by, [P(-1.1, 0.38, 0), P(1.3, 0.38, 0), P(1.6, 0, 0), P(1.6, 0, 7), P(1.3, 0.38, 7), P(-1.1, 0.38, 7)], "#c8352f");
  poly(ctx, bx, by, [P(1.3, 0.38, 0), P(1.6, 0, 0), P(1.6, 0, 7), P(1.3, 0.38, 7)], "#a92f29");
  poly(ctx, bx, by, [P(-1.1, -0.38, 7), P(1.3, -0.38, 7), P(1.6, 0, 7), P(1.3, 0.38, 7), P(-1.1, 0.38, 7)], "#d9cfbb");
  box(ctx, bx + P(-0.1, 0)[0], by + P(-0.1, 0)[1], 1.2, 0.5, 8, ["#e9e4da", "#f4f1ea", "#d4cfc4"], 7);
  windows(ctx, bx + P(-0.1, 0)[0], by + P(-0.1, 0)[1], 1.2, 0.5, 9, 14, 1, 3, 2);
  const [sx, sy] = P(-0.3, 0, 15);
  box(ctx, bx + sx, by + sy, 0.22, 0.22, 9, ["#2b2f36", "#c8352f", "#a92f29"]);
}

// ---- wish buildings for the city (drawn at landmark scale like landmarks.js)
export function drawDiner(ctx, bx, by) {
  const w = 0.8, d = 0.46, h = 12;
  box(ctx, bx, by, w, d, h, ["#d7dbe0", "#e8ecf0", "#b9c0c8"]);
  box(ctx, bx, by, w + 0.01, d + 0.01, 2.5, ["#c8352f", "#c8352f", "#a92f29"], 5);
  for (let i = 0; i < 4; i++) {
    const a = -0.34 + i * 0.18;
    poly(ctx, bx, by, [P(a, d / 2, 7.5), P(a + 0.13, d / 2, 7.5), P(a + 0.13, d / 2, 11), P(a, d / 2, 11)], WARM);
  }
  poly(ctx, bx, by, [P(-0.42, d / 2, 0), P(-0.3, d / 2, 0), P(-0.3, d / 2, 9), P(-0.42, d / 2, 9)], "#8a5a3a");
  const [sx, sy] = P(0.05, 0, h + 1);                                     // rooftop sign
  ctx.fillStyle = IRON; ctx.fillRect(bx + sx - 0.6, by + sy - 4, 1.2, 4);
  ctx.fillStyle = "#c8352f"; ctx.beginPath(); ctx.roundRect(bx + sx - 11, by + sy - 12, 22, 8, 2); ctx.fill();
  ctx.fillStyle = "#fff3e0"; ctx.font = "900 6px Nunito, system-ui, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("DINER", bx + sx, by + sy - 7.8);
}

export function drawWaterTower(ctx, bx, by) {
  const h = 26, s = 0.22;
  ctx.strokeStyle = "#5a3d28"; ctx.lineWidth = 1.6;
  for (const [dx, dy] of [[-s, s], [s, s], [-s, -s], [s, -s]]) {
    const [x, y] = P(dx, dy);
    ctx.beginPath(); ctx.moveTo(bx + x, by + y); ctx.lineTo(bx + x * 0.7, by + y * 0.7 - h); ctx.stroke();
  }
  const [a1, b1] = P(-s, s), [a2, b2] = P(s, s);
  ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(bx + a1, by + b1 - 4); ctx.lineTo(bx + a2 * 0.8, by + b2 - h + 6);
  ctx.moveTo(bx + a2, by + b2 - 4); ctx.lineTo(bx + a1 * 0.8, by + b1 - h + 6); ctx.stroke();
  const top = by - h - 16;                                                 // barrel tank
  ctx.fillStyle = "#8a6240"; ctx.fillRect(bx - 9, top, 18, 16);
  ctx.fillStyle = "#a8794f"; ctx.fillRect(bx - 9, top, 9, 16);
  ctx.strokeStyle = "#3f2c1f"; ctx.lineWidth = 0.8;
  for (const y of [top + 4, top + 11]) { ctx.beginPath(); ctx.moveTo(bx - 9, y); ctx.lineTo(bx + 9, y); ctx.stroke(); }
  ctx.fillStyle = "#8a6240"; ctx.beginPath(); ctx.ellipse(bx, top + 16, 9, 3, 0, 0, Math.PI); ctx.fill();
  poly(ctx, bx, top, [[-10.5, 0], [10.5, 0], [0, -9]], "#4a433d");
}

export function drawFireStation(ctx, bx, by) {
  const w = 0.78, d = 0.62, h = 20;
  box(ctx, bx, by, w, d, h, RED_BRICK);
  for (const a of [-0.32, 0.02]) {                                         // two engine doors
    poly(ctx, bx, by, [P(a, d / 2, 0), P(a + 0.28, d / 2, 0), P(a + 0.28, d / 2, 11), P(a, d / 2, 11)], "#e9e4da");
    poly(ctx, bx, by, [P(a + 0.02, d / 2, 0), P(a + 0.26, d / 2, 0), P(a + 0.26, d / 2, 10), P(a + 0.02, d / 2, 10)], "#c8352f");
  }
  windows(ctx, bx, by, w, d, 13, h - 1, 1, 3, 1);
  cornice(ctx, bx, by, w, d, h, "#e2dccd");
  const [tx, ty] = P(-0.24, -0.18);                                        // hose tower
  box(ctx, bx + tx, by + ty, 0.22, 0.22, 34, RED_BRICK);
  poly(ctx, bx + tx, by + ty - 34, [P(-0.14, -0.14), P(0.14, -0.14), P(0.14, 0.14), P(-0.14, 0.14)], "#3d3a38");
  const [bxx, byy] = P(0.33, 0.33, 0);                                     // hydrant
  ctx.fillStyle = "#c8352f"; ctx.fillRect(bx + bxx - 1.5, by + byy - 5, 3, 5);
}

export function drawNewsstand(ctx, bx, by) {
  box(ctx, bx, by, 0.4, 0.3, 10, ["#2f5d3a", "#3f7a4c", "#2f5d3a"]);
  poly(ctx, bx, by, [P(-0.24, 0.15, 11), P(0.24, 0.15, 11), P(0.24, 0.3, 8), P(-0.24, 0.3, 8)], "#f4f1ea", "rgba(0,0,0,.2)");
  for (let i = 0; i < 3; i++) {
    poly(ctx, bx, by, [P(-0.15 + i * 0.1, 0.15, 3), P(-0.08 + i * 0.1, 0.15, 3), P(-0.08 + i * 0.1, 0.15, 7), P(-0.15 + i * 0.1, 0.15, 7)],
      ["#f4f1ea", "#e6c35a", "#d98b3a"][i]);
  }
  drawStreetlamp(ctx, bx + P(0.36, -0.2)[0], by + P(0.36, -0.2)[1], true);
}

export function drawTheater(ctx, bx, by) {
  const w = 0.8, d = 0.6, h = 26;
  box(ctx, bx, by, w, d, h, ["#5b5f66", "#7a4a6a", "#5e3852"]);
  box(ctx, bx, by, w + 0.1, 0.18, 4, ["#f4f1ea", "#f4f1ea", "#d4cfc4"], 9);   // marquee
  for (let i = 0; i < 9; i++) {
    const [x, y] = P(-0.42 + i * 0.105, 0.09 + d / 2, 9);
    ctx.fillStyle = i % 2 ? "#ffe2a0" : "#ffd27a"; ctx.beginPath(); ctx.arc(bx + x, by + y, 0.9, 0, 6.283); ctx.fill();
  }
  const [vx, vy] = P(0.36, d / 2 + 0.02, 14);                              // vertical sign
  ctx.fillStyle = "#c8352f"; ctx.fillRect(bx + vx - 2.5, by + vy - 20, 5, 22);
  ctx.fillStyle = "#ffe2a0";
  for (let i = 0; i < 4; i++) ctx.fillRect(bx + vx - 1, by + vy - 18 + i * 5, 2, 3);
  poly(ctx, bx, by, [P(-0.2, d / 2, 0), P(0.1, d / 2, 0), P(0.1, d / 2, 8), P(-0.2, d / 2, 8)], "#3a2230");
  cornice(ctx, bx, by, w, d, h);
}

export function drawTrolleyStop(ctx, bx, by) {
  ctx.strokeStyle = "#8a8f96"; ctx.lineWidth = 1.2;                       // rails across the lot
  for (const off of [-0.12, 0.12]) {
    const [x1, y1] = P(-0.5, off), [x2, y2] = P(0.5, off);
    ctx.beginPath(); ctx.moveTo(bx + x1, by + y1); ctx.lineTo(bx + x2, by + y2); ctx.stroke();
  }
  const [tx, ty] = P(0.05, 0);                                             // the trolley car
  box(ctx, bx + tx, by + ty, 0.7, 0.26, 11, ["#e9e4da", "#c8352f", "#a92f29"]);
  windows(ctx, bx + tx, by + ty, 0.7, 0.26, 5, 10, 1, 4, 3);
  box(ctx, bx + tx, by + ty, 0.72, 0.28, 1.5, ["#3d3a38", "#3d3a38", "#2a2826"], 11);
  ctx.strokeStyle = IRON; ctx.lineWidth = 0.8;
  const [px, py] = P(0.05, 0, 12.5);
  ctx.beginPath(); ctx.moveTo(bx + px, by + py); ctx.lineTo(bx + px + 9, by + py - 9); ctx.stroke();
  const [sx, sy] = P(-0.2, 0.38);                                          // shelter
  box(ctx, bx + sx, by + sy, 0.32, 0.12, 1.5, ["#3f7a4c", "#3f7a4c", "#2f5d3a"], 10);
  ctx.fillStyle = IRON; ctx.fillRect(bx + sx - 5, by + sy - 10, 1, 10); ctx.fillRect(bx + sx + 4, by + sy - 10, 1, 10);
}

/** Points of a circle lying on the left (y = +d/2) or right (x = +w/2) face of a box, so the dial follows the wall. */
function dialPoint(side, half, z, r, rz, angle) {
  const a = Math.sin(angle) * r, up = z + Math.cos(angle) * rz;
  return side === "left" ? P(a, half, up) : P(half, -a, up);
}

function clockDial(ctx, bx, by, side, half, z, hour) {
  const r = 0.22, rz = 5.6;
  const ring = k => Array.from({ length: 32 }, (_, i) => dialPoint(side, half, z, r * k, rz * k, (i / 32) * 6.2832));
  poly(ctx, bx, by, ring(1.16), IRON);
  poly(ctx, bx, by, ring(1), side === "left" ? "#fff4d6" : "#efe0b8");
  ctx.strokeStyle = IRON; ctx.lineCap = "round";
  const hand = (from, to, angle, width) => {
    const [x1, y1] = dialPoint(side, half, z, r * from, rz * from, angle);
    const [x2, y2] = dialPoint(side, half, z, r * to, rz * to, angle);
    ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(bx + x1, by + y1); ctx.lineTo(bx + x2, by + y2); ctx.stroke();
  };
  for (let i = 0; i < 12; i++) hand(0.8, 0.93, (i / 12) * 6.2832, i % 3 ? 0.35 : 0.7);
  ctx.strokeStyle = "#a3201b";
  hand(0, 0.55, (hour / 12) * 6.2832, 1.1);
  hand(0, 0.8, hour * 6.2832, 0.6);
}

export const CLOCK_TOWER_HOUR = 3;         // Day 2: 5, Day 3: 4, Day 4: 3; one hour less every night
export const CLOCK_TOWER_FACE = 39;        // height of the dial, in sprite px

/** The second clock tower (Day 2 wish): red brick, two dials. `hour` may be fractional. */
export function drawClockTower(ctx, bx, by, hour = CLOCK_TOWER_HOUR) {
  const w = 0.56, h = 48, z = CLOCK_TOWER_FACE;
  box(ctx, bx, by, w + 0.16, w + 0.16, 4, LIMESTONE);
  box(ctx, bx, by, w, w, h - 4, RED_BRICK, 4);
  windows(ctx, bx, by, w, w, 11, 29, 2, 1, 2);
  poly(ctx, bx, by, [P(-0.08, w / 2, 4), P(0.08, w / 2, 4), P(0.08, w / 2, 11), P(-0.08, w / 2, 11)], "#4a3326");
  box(ctx, bx, by, w + 0.05, w + 0.05, 2, LIMESTONE, 30);
  cornice(ctx, bx, by, w, w, h, "#e2dccd");
  clockDial(ctx, bx, by, "left", w / 2, z, hour);
  clockDial(ctx, bx, by, "right", w / 2, z, hour);
  const top = h + 2.5, e = w / 2 + 0.04;                                   // slate spire
  poly(ctx, bx, by, [P(-e, -e, top), P(e, -e, top), P(0, 0, top + 20)], "#3d5166");
  poly(ctx, bx, by, [P(-e, e, top), P(e, e, top), P(0, 0, top + 20)], "#4a6078", "rgba(0,0,0,.2)");
  poly(ctx, bx, by, [P(e, e, top), P(e, -e, top), P(0, 0, top + 20)], "#33455a", "rgba(0,0,0,.2)");
  const [fx, fy] = P(0, 0, top + 20);
  ctx.strokeStyle = "#c9a04a"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(bx + fx, by + fy); ctx.lineTo(bx + fx, by + fy - 6); ctx.stroke();
}

export const CITY_LANDMARK_SPRITES = {
  diner: drawDiner,
  water_tower: drawWaterTower,
  fire_station: drawFireStation,
  newsstand: drawNewsstand,
  theater: drawTheater,
  trolley_stop: drawTrolleyStop,
  clock_tower: drawClockTower,
};

export const CITY_LANDMARK_NAMES = {
  diner: "a diner",
  water_tower: "a water tower",
  fire_station: "a fire station",
  newsstand: "a newsstand",
  theater: "a theater",
  trolley_stop: "a trolley stop",
  clock_tower: "a clock tower",
};
