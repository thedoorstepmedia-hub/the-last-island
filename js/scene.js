// Builds the island once from data.json: a cached bitmap (terrain + every object)
// plus a depth-sorted object list for crisp live drawing when zoomed in.
import { iso, ISO_K, TW, TH, CLAN_COLORS, cellHash, noise, shoreAt, isRoad, isCourtyard, isWishLot, strHash } from "./geo.js";
import { HOUSES, drawSakura, drawPine, drawLantern, drawGlow, drawShrine, drawTorii } from "./sprites.js";
import { LANDMARK_SPRITES, drawWishSign } from "./landmarks.js";
import { CITY_HOUSES, drawStreetlamp, STREETLAMP_GLOW_LIFT, drawOak, drawRock, drawCityHall, drawFlagpole,
  drawFountain, drawFerry } from "./city.js";

export const LANDMARK_SCALE = 2; // wish buildings fill their whole 3x3 lot

const GRASS = ["#8fbd70", "#97c277", "#a0c87f", "#a9cd86"];
const WILD = ["#7aa564", "#80aa68", "#86af6d"];
const MAX_CACHE_PX = 4096;

const ISLAND_PLAZA = [
  { kind: "shrine", x: -2.5, y: -2.5 },
  { kind: "sakura", x: -4.5, y: 2.5, s: 1.5 },
  { kind: "sakura", x: 2.5, y: -4.5, s: 1.5 },
  { kind: "lantern", x: 3, y: 5, lit: true },
  { kind: "lantern", x: 5, y: 3, lit: true },
  { kind: "torii", x: 4.6, y: 4.6 },
];

const CITY_PLAZA = [
  { kind: "cityhall", x: -2.5, y: -2.5 },   // same spot as the shrine, so story props line up
  { kind: "oak", x: -4.5, y: 2.5, s: 1.4 },
  { kind: "oak", x: 2.5, y: -4.5, s: 1.4 },
  { kind: "lantern", x: 3, y: 5, lit: true },
  { kind: "lantern", x: 5, y: 3, lit: true },
  { kind: "fountain", x: 2.2, y: 2.2 },
  { kind: "flagpole", x: 4.6, y: 4.6 },
];

/** Per-world look. "island" = The Last Island (IG), "city" = Lamplight City (youtube). */
export const THEMES = {
  island: {
    houses: HOUSES, plaza: ISLAND_PLAZA, grass: GRASS, wild: WILD,
    plazaTile: ["#d9d2c3", "#d2cab9"], road: "#d8c08f", lot: ["#dcc79c", "#d6c093"], garden: "#b5d58e",
    shallows: "#86cdcc", beach: "#ecd9a6", treeOdds: { inside: 0.16, outside: 0.5 },
    tree: (x, y, garden, inside) => (cellHash(x, y, 6) < (garden ? 0.7 : inside ? 0.45 : 0.15) ? "sakura" : "pine"),
  },
  city: {
    houses: CITY_HOUSES, plaza: CITY_PLAZA, grass: ["#a9a7a0", "#b1afa8", "#a3a19a", "#aeaca4"],
    wild: ["#5f6b62", "#66725f", "#6b7566"],
    plazaTile: ["#cfc9bb", "#c5bfb0"], road: "#55585e", lot: ["#a8977c", "#9f8f75"], garden: "#7fae6a",
    shallows: "#4f8496", beach: "#8f8c85", treeOdds: { inside: 0.04, outside: 0.3 },
    tree: (x, y, garden, inside) => (garden || inside || cellHash(x, y, 6) < 0.35 ? "oak" : "rock"),
  },
};
let theme = THEMES.island; // set by buildScene; one world per page
const themeOf = data => THEMES[data.theme] || THEMES.island;

function landColor(x, y, r, mist, data) {
  const T = theme;
  if (r <= data.plaza_radius) return T.plazaTile[(x + y) % 2 ? 0 : 1];
  if (r <= mist + 1 && isRoad(x, y, data.block)) return T.road;
  if (r <= mist && isWishLot(x, y, data.block, data.plaza_radius)) return T.lot[(x + y) % 2 ? 0 : 1];
  if (r <= mist && isCourtyard(x, y, data.block)) return T.garden;
  const n = noise(x / 6, y / 6, 3);
  return r <= mist ? T.grass[Math.min(3, Math.floor(n * 4))] : T.wild[Math.min(2, Math.floor(n * 3))];
}

/** City only: a wooden ferry pier running out to sea along +x (towards the bottom right of the screen). */
function pierShore(data) { return shoreAt(0, data.island_radius); }
function isPier(x, y, data) {
  if (theme !== THEMES.city || (y !== 0 && y !== 1)) return false;
  const s = pierShore(data);
  return x > s - 2 && x <= s + 6;
}

function cellColor(x, y, data) {
  const r = Math.hypot(x, y), shore = shoreAt(Math.atan2(y, x), data.island_radius);
  if (isPier(x, y, data)) return (x % 2) ? "#8a6a48" : "#7d5f40";
  if (r > shore + 3) return null;
  if (r > shore) return theme.shallows;
  if (r > shore - 1.5) return theme.beach;
  return landColor(x, y, r, data.mist_radius, data);
}

function diamond(ctx, x, y, color) {
  const [sx, sy] = iso(x, y);
  ctx.beginPath();
  ctx.moveTo(sx, sy - TH / 2); ctx.lineTo(sx + TW / 2, sy);
  ctx.lineTo(sx, sy + TH / 2); ctx.lineTo(sx - TW / 2, sy);
  ctx.closePath();
  ctx.fillStyle = color; ctx.strokeStyle = color;
  ctx.fill(); ctx.stroke(); // stroke hides hairline seams between cells
}

/** Cells just in front of a home or building stay clear, so trees never hide it. */
const IN_FRONT = [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2], [2, 2]];
const hidesBuilding = (x, y, occupied) => IN_FRONT.some(([dx, dy]) => occupied.has((x - dx) + "," + (y - dy)));

function scatter(data, occupied, extent) {
  const objects = [], lanternSpots = [];
  for (let x = -extent; x <= extent; x++) {
    for (let y = -extent; y <= extent; y++) {
      const r = Math.hypot(x, y);
      if (r <= data.plaza_radius + 0.5 || occupied.has(x + "," + y)) continue;
      const shore = shoreAt(Math.atan2(y, x), data.island_radius);
      if (r > shore - 2) continue;
      const inside = r <= data.mist_radius;
      if (inside && isRoad(x, y, data.block)) {
        if (cellHash(x, y, 9) < 0.3) lanternSpots.push({ x, y, r });
        continue;
      }
      if (inside && isWishLot(x, y, data.block, data.plaza_radius)) {
        if (isCourtyard(x, y, data.block)) objects.push({ kind: "sign", x, y });
        continue; // wish lots stay clear: no trees
      }
      const h = cellHash(x, y, 5);
      const garden = inside && isCourtyard(x, y, data.block);
      if (isPier(x, y, data) || (inside && hidesBuilding(x, y, occupied))) continue;
      if (garden || h < (inside ? theme.treeOdds.inside : theme.treeOdds.outside)) {
        const kind = theme.tree(x, y, garden, inside);
        objects.push({ kind, x: x + (h - 0.25) * 0.6, y, s: 0.8 + cellHash(x, y, 7) * 0.4 });
      }
    }
  }
  lanternSpots.sort((a, b) => a.r - b.r)
    .forEach((p, i) => objects.push({ kind: "lantern", x: p.x, y: p.y, lit: i < data.lanterns_lit }));
  return objects;
}

export function drawObject(ctx, o, bx, by) {
  switch (o.kind) {
    case "house": return theme.houses[o.tier](ctx, bx, by, CLAN_COLORS[o.clan]);
    case "sakura": return drawSakura(ctx, bx, by, o.s);
    case "pine": return drawPine(ctx, bx, by, o.s);
    case "lantern":
      if (theme === THEMES.city) {
        if (o.lit) drawGlow(ctx, bx, by - STREETLAMP_GLOW_LIFT);
        return drawStreetlamp(ctx, bx, by, o.lit);
      }
      if (o.lit) drawGlow(ctx, bx, by);
      return drawLantern(ctx, bx, by, o.lit);
    case "oak": return drawOak(ctx, bx, by, o.s);
    case "rock": return drawRock(ctx, bx, by, o.s);
    case "cityhall": return drawCityHall(ctx, bx, by);
    case "flagpole": return drawFlagpole(ctx, bx, by);
    case "fountain": return drawFountain(ctx, bx, by);
    case "ferry": return drawFerry(ctx, bx, by);
    case "shrine": return drawShrine(ctx, bx, by);
    case "torii": return drawTorii(ctx, bx, by);
    case "sign": return drawWishSign(ctx, bx, by);
    case "landmark":
      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(LANDMARK_SCALE, LANDMARK_SCALE);
      LANDMARK_SPRITES[o.type](ctx, 0, 0, o.hour); // hour: clock towers only
      ctx.restore();
      return undefined;
    default: return undefined;
  }
}

/**
 * @param {object} data validated data.json
 * @param {{ occupied?: Iterable<string>, plazaLit?: number }} [opts]
 *   occupied: extra "gx,gy" cells to keep free of trees
 *   plazaLit: how many of the two plaza lanterns are lit (default 2; the Day 1 story lights one)
 *   terrainScale: ground bitmap resolution for close-up video shots (default: half the cache scale)
 *   (the video's "before" scene passes the cells of houses that will rise later)
 */
export function buildScene(data, opts = {}) {
  theme = themeOf(data);
  const landmarks = data.landmarks || [];
  const occupied = new Set([
    ...data.residents.map(([, gx, gy]) => gx + "," + gy),
    ...landmarks.map(l => l.gx + "," + l.gy),
  ]);
  for (const cell of opts.occupied || []) occupied.add(cell);
  const landmarkObjects = landmarks.map(l => ({
    kind: "landmark", type: l.kind, x: l.gx, y: l.gy, gx: l.gx, gy: l.gy, by: l.by, day: l.day,
  }));
  const houseObjects = data.residents.map(([handle, gx, gy, tier, job, clan, partner]) => ({
    kind: "house", handle, x: gx + (strHash(handle) - 0.5) * 0.12, y: gy, gx, gy, tier, job, clan, partner: partner || "",
  }));

  const extent = Math.ceil(data.island_radius + 7);
  let plazaLanterns = 0;
  const plaza = theme.plaza.map(o => (o.kind === "lantern" ? { ...o, lit: plazaLanterns++ < (opts.plazaLit ?? 2) } : o));
  const extras = theme === THEMES.city ? [{ kind: "ferry", x: pierShore(data) + 4.5, y: 2.6 }] : [];
  const glowLift = theme === THEMES.city ? STREETLAMP_GLOW_LIFT : 0;
  const objects = [...houseObjects, ...landmarkObjects, ...plaza, ...extras, ...scatter(data, occupied, extent)]
    .map(o => {
      const [sx, sy] = iso(o.x, o.y);
      return { ...o, sx, sy, depth: o.x + o.y, ...(o.kind === "lantern" ? { glowLift } : {}) };
    })
    .sort((a, b) => a.depth - b.depth);

  const halfW = extent * ISO_K + 40, halfH = extent * ISO_K / 2 + 70;
  const scale = Math.min(2, MAX_CACHE_PX / (2 * halfW), MAX_CACHE_PX / (2 * halfH));
  const drawTerrain = ctx => {
    ctx.lineWidth = 0.8;
    for (let x = -extent; x <= extent; x++) {
      for (let y = -extent; y <= extent; y++) {
        const color = cellColor(x, y, data);
        if (color) diamond(ctx, x, y, color);
      }
    }
  };
  // Full bitmap (terrain + objects) for zoomed-out views.
  const cache = makeLayer(halfW, halfH, scale, ctx => {
    drawTerrain(ctx);
    for (const o of objects) drawObject(ctx, o, o.sx, o.sy);
  });
  // Terrain-only bitmap for zoomed-in views, where objects are drawn live (no blurry double copy).
  // Sharper ground for close-ups in videos (opts.terrainScale); the phone map keeps it light.
  const terrainScale = opts.terrainScale ? Math.min(opts.terrainScale, 8192 / (2 * halfW)) : scale / 2;
  const terrain = makeLayer(halfW, halfH, terrainScale, drawTerrain);

  // Lookups point at the final objects (with screen positions), not the pre-map copies.
  const houseList = objects.filter(o => o.kind === "house");
  const houses = new Map(houseList.map(o => [o.handle, o]));
  const landmarkList = objects.filter(o => o.kind === "landmark");
  return { cache, terrain, scale, terrainScale, halfW, halfH, objects, houseList, houses, landmarkList };
}

function makeLayer(halfW, halfH, scale, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(2 * halfW * scale);
  canvas.height = Math.ceil(2 * halfH * scale);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(scale, 0, 0, scale, halfW * scale, halfH * scale);
  paint(ctx);
  return canvas;
}
