/* Tiny Realms — monsters: definitions, AI tick, combat resolution */
const W = require("./world");

const MOB_TYPES = {
  wolf:     { e: "🐺", name: "Wolf",       lvl: 1,  hp: 10,  dmg: 2,  xp: 10,  gold: 3,   zone: "forest" },
  boar:     { e: "🐗", name: "Boar",       lvl: 2,  hp: 16,  dmg: 3,  xp: 16,  gold: 5,   zone: "forest" },
  scorpion: { e: "🦂", name: "Scorpion",   lvl: 3,  hp: 24,  dmg: 5,  xp: 25,  gold: 8,   zone: "desert" },
  mummy:    { e: "🧟", name: "Mummy",      lvl: 4,  hp: 34,  dmg: 7,  xp: 35,  gold: 12,  zone: "desert" },
  yeti:     { e: "🦣", name: "Yeti",       lvl: 5,  hp: 48,  dmg: 9,  xp: 50,  gold: 18,  zone: "frost" },
  spirit:   { e: "👻", name: "Ice Spirit", lvl: 6,  hp: 40,  dmg: 11, xp: 60,  gold: 22,  zone: "frost" },
  dragon:   { e: "🐉", name: "the Dragon", lvl: 10, hp: 200, dmg: 15, xp: 300, gold: 150, zone: "frost", boss: true },
};
const ZONE_SPAWNS = { forest: ["wolf", "wolf", "boar"], desert: ["scorpion", "scorpion", "mummy"], frost: ["yeti", "spirit"] };
const ZONE_CAPS = { forest: 8, desert: 6, frost: 5 };
const AGGRO = 4, ATTACK_CD = 1400, TICK = 700;
const DRAGON_RESPAWN = 3 * 60 * 1000;
const SAFE_X = W.ZONES.find(z => z.key === "forest").x0; // monsters never enter the meadow

const monsters = new Map(); // id -> {id, t, e, x, y, hp, maxHp, lvl, stunUntil, atkAt}
let nextId = 1, dragonDiedAt = 0, ctx = null;

const monsterAt = (x, y) => [...monsters.values()].find(m => m.x === x && m.y === y);
const monstersWithin = (x, y, r) => [...monsters.values()].filter(m => W.cheb(m.x, m.y, x, y) <= r);
function nearestMonster(x, y, r) {
  let best = null, bd = r + 1;
  for (const m of monsters.values()) { const d = W.cheb(m.x, m.y, x, y); if (d <= r && d < bd) { bd = d; best = m; } }
  return best;
}

function canStep(m, x, y) {
  if (!W.inBounds(x, y) || W.isWater(x, y) || W.world.builds[x + "," + y]) return false;
  if (x < SAFE_X) return false;
  if (monsterAt(x, y)) return false;
  for (const p of ctx.players.values()) if (p.x === x && p.y === y) return false;
  if (m.boss && W.cheb(x, y, W.LAIR.x, W.LAIR.y) > 3) return false;
  return true;
}

function spawnMonster(t, x, y) {
  const def = MOB_TYPES[t];
  const m = { id: "m" + nextId++, t, e: def.e, x, y, hp: def.hp, maxHp: def.hp, lvl: def.lvl, boss: !!def.boss, stunUntil: 0, atkAt: 0 };
  monsters.set(m.id, m);
  ctx.io.emit("m:add", pub(m));
  return m;
}
const pub = m => ({ id: m.id, e: m.e, t: m.t, x: m.x, y: m.y, hp: m.hp, maxHp: m.maxHp, lvl: m.lvl, boss: m.boss });

function keepPopulated() {
  for (const zkey in ZONE_CAPS) {
    const z = W.ZONES.find(q => q.key === zkey);
    const have = [...monsters.values()].filter(m => !m.boss && MOB_TYPES[m.t].zone === zkey).length;
    let need = ZONE_CAPS[zkey] - have, guard = 0;
    while (need > 0 && guard++ < 80) {
      const x = z.x0 + ((Math.random() * (z.x1 - z.x0)) | 0), y = (Math.random() * W.ROWS) | 0;
      const pool = ZONE_SPAWNS[zkey];
      const fake = { boss: false };
      if (!canStep(fake, x, y)) continue;
      if ([...ctx.players.values()].some(p => W.cheb(p.x, p.y, x, y) <= 2)) continue; // don't spawn on top of someone
      spawnMonster(pool[(Math.random() * pool.length) | 0], x, y);
      need--;
    }
  }
  const hasDragon = [...monsters.values()].some(m => m.boss);
  if (!hasDragon && Date.now() - dragonDiedAt > DRAGON_RESPAWN) {
    spawnMonster("dragon", W.LAIR.x, W.LAIR.y);
    ctx.sysChat("🐉 The Dragon has returned to its lair in Frostpeak…");
  }
}

/* one AI step for every monster */
function tick() {
  const now = Date.now();
  for (const m of monsters.values()) {
    if (m.stunUntil > now) continue;
    // find nearest living player in aggro range
    let target = null, bd = AGGRO + 1;
    for (const p of ctx.players.values()) {
      if (p.hp <= 0) continue;
      const d = W.cheb(p.x, p.y, m.x, m.y);
      if (d < bd) { bd = d; target = p; }
    }
    if (target && bd <= 1) {                       // adjacent → attack
      if (now - m.atkAt >= ATTACK_CD) {
        m.atkAt = now;
        ctx.hurtPlayer(target, MOB_TYPES[m.t].dmg, `${m.e} ${MOB_TYPES[m.t].name}`);
      }
      continue;
    }
    let dx = 0, dy = 0;
    if (target && bd <= AGGRO) {                   // chase
      dx = Math.sign(target.x - m.x); dy = Math.sign(target.y - m.y);
      const tryX = Math.abs(target.x - m.x) >= Math.abs(target.y - m.y);
      const steps = tryX ? [[dx, 0], [0, dy]] : [[0, dy], [dx, 0]];
      let moved = false;
      for (const [sx, sy] of steps) {
        if ((sx || sy) && canStep(m, m.x + sx, m.y + sy)) { m.x += sx; m.y += sy; moved = true; break; }
      }
      if (moved) ctx.io.emit("m:up", { id: m.id, x: m.x, y: m.y });
    } else if (Math.random() < 0.4) {              // wander
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      const [sx, sy] = dirs[(Math.random() * 4) | 0];
      const zkey = MOB_TYPES[m.t].zone, z = W.ZONES.find(q => q.key === zkey);
      const nx = m.x + sx, ny = m.y + sy;
      if (nx >= z.x0 && nx < z.x1 && canStep(m, nx, ny)) {
        m.x = nx; m.y = ny;
        ctx.io.emit("m:up", { id: m.id, x: m.x, y: m.y });
      }
    }
  }
}

/* a player (or ability) damages a monster */
function hitMonster(m, attacker, amount, fxKind) {
  if (!monsters.has(m.id)) return;
  m.hp -= amount;
  ctx.io.emit("fx", { kind: fxKind || "hit", x: m.x, y: m.y, text: "-" + amount });
  if (m.hp > 0) { ctx.io.emit("m:up", { id: m.id, hp: m.hp }); return; }
  const def = MOB_TYPES[m.t];
  monsters.delete(m.id);
  if (m.boss) { dragonDiedAt = Date.now(); ctx.sysChat(`🏆 ${attacker.name} slew the Dragon! +${def.gold} 🪙`); }
  ctx.io.emit("m:die", { id: m.id, x: m.x, y: m.y, by: attacker.name });
  ctx.onKill(attacker, def);
}

function stun(m, ms) { m.stunUntil = Date.now() + ms; }

function init(c) {
  ctx = c;
  keepPopulated();
  setInterval(tick, TICK);
  setInterval(keepPopulated, 6000);
}

module.exports = { MOB_TYPES, monsters, pub, init, monsterAt, monstersWithin, nearestMonster, hitMonster, stun };
