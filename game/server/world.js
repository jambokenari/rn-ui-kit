/* Tiny Realms — world: map, zones, resources, persistence */
const fs = require("fs");
const path = require("path");

const COLS = 48, ROWS = 32;
const SPAWN = { x: 6, y: 16 };   // meadow village
const LAIR  = { x: 44, y: 16 };  // dragon lair

const ZONES = [
  { key: "meadow", name: "🏡 Meadow",           x0: 0,  x1: 12, safe: true },
  { key: "forest", name: "🌲 Whisperwood",      x0: 12, x1: 24 },
  { key: "desert", name: "🏜️ Sunscorch Desert", x0: 24, x1: 36 },
  { key: "frost",  name: "❄️ Frostpeak",        x0: 36, x1: 48 },
];

const RESOURCES = {
  tree:    { e: "🌲", gold: 2 },
  apple:   { e: "🍎", gold: 3 },
  gem:     { e: "💎", gold: 8 },
  crystal: { e: "🔮", gold: 15 },
};
const ZONE_RES = {
  meadow: ["apple", "apple", "tree"],
  forest: ["tree", "tree", "apple", "gem"],
  desert: ["gem", "gem", "tree"],
  frost:  ["crystal", "crystal", "gem"],
};
const RES_PER_ZONE = 8;

function hash(x, y) { let h = (x * 374761393 + y * 668265263) ^ (x << 7); h = (h ^ (h >> 13)) * 1274126177; return (h ^ (h >> 16)) >>> 0; }
const cheb = (ax, ay, bx, by) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
function isWater(x, y) {
  if (cheb(x, y, SPAWN.x, SPAWN.y) <= 3 || cheb(x, y, LAIR.x, LAIR.y) <= 2) return false;
  return hash(x, y) % 19 === 0;
}
const zoneAt = x => ZONES.find(z => x >= z.x0 && x < z.x1) || ZONES[0];
const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;

/* ---------- persisted state ---------- */
const SAVE_FILE = path.join(__dirname, "..", "world.json");
const world = { builds: {}, chat: [], records: {} }; // records: name -> {emoji, cls, level, xp, gold, x, y, quest}
try { Object.assign(world, JSON.parse(fs.readFileSync(SAVE_FILE, "utf8"))); } catch (e) { /* first run */ }
function save() { fs.writeFile(SAVE_FILE, JSON.stringify(world), () => {}); }

/* ---------- resources (regenerated each boot) ---------- */
const resources = []; // {x, y, t}
const resourceAt = (x, y) => resources.find(r => r.x === x && r.y === y);

function tileFree(x, y) {
  return inBounds(x, y) && !isWater(x, y) && !world.builds[x + "," + y] && !resourceAt(x, y);
}
function respawnResources(io) {
  for (const z of ZONES) {
    let have = resources.filter(r => zoneAt(r.x).key === z.key).length;
    let guard = 0;
    while (have < RES_PER_ZONE && guard++ < 120) {
      const x = z.x0 + ((Math.random() * (z.x1 - z.x0)) | 0), y = (Math.random() * ROWS) | 0;
      if (!tileFree(x, y)) continue;
      if (cheb(x, y, SPAWN.x, SPAWN.y) <= 1) continue;
      const pool = ZONE_RES[z.key];
      const r = { x, y, t: pool[(Math.random() * pool.length) | 0] };
      resources.push(r); have++;
      if (io) io.emit("res:add", r);
    }
  }
}

module.exports = {
  COLS, ROWS, SPAWN, LAIR, ZONES, RESOURCES,
  hash, cheb, isWater, zoneAt, inBounds,
  world, save, resources, resourceAt, tileFree, respawnResources,
};
