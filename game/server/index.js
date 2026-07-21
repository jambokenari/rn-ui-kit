/* Tiny Realms — authoritative game server.
   Run: npm install && npm start  →  http://localhost:3000
   Clients only send intents; the server validates everything and broadcasts. */
const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");
const W = require("./world");
const M = require("./monsters");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static(path.join(__dirname, "..", "public")));

/* ---------- classes & stats ---------- */
const CLASSES = {
  knight: { e: "⚔️", name: "Knight", hp: 10, dmg: 0, cd: 6000, ability: "Shield Bash", blurb: "Tanky. Bash damages & stuns everything next to you." },
  ranger: { e: "🏹", name: "Ranger", hp: 0,  dmg: 1, cd: 4000, ability: "Quick Shot",  blurb: "Balanced. Shoot the nearest monster up to 3 tiles away." },
  mage:   { e: "✨", name: "Mage",   hp: -5, dmg: 3, cd: 8000, ability: "Fireball",    blurb: "Glass cannon. Blast every monster within 2 tiles." },
};
const maxHp = p => 20 + 5 * p.level + CLASSES[p.cls].hp;
const dmgOf = p => 3 + p.level + CLASSES[p.cls].dmg;
const xpNeed = lvl => 20 * lvl;
const BUILDS = { "🏠": 15, "🗼": 25, "⛲": 20, "🌸": 5, "🏰": 60 };
const MAX_CHAT = 60, ATK_CD = 400, MOVE_CD = 80;
const QUESTS = { slay: { goal: 5, text: "Slay 5 monsters" }, harvest: { goal: 10, text: "Harvest 10 resources" } };
const QUEST_GOLD = 40, QUEST_XP = 30;

const players = new Map(); // socket.id -> player
const clean = (s, n) => String(s || "").replace(/[<>]/g, "").trim().slice(0, n);
const today = () => new Date().toISOString().slice(0, 10);
const pub = p => ({ id: p.id, name: p.name, emoji: p.emoji, cls: p.cls, x: p.x, y: p.y, hp: p.hp, maxHp: maxHp(p), level: p.level, gold: p.gold });

function sysChat(t) { pushChat({ n: "", t, ts: Date.now() }); }
function pushChat(m) { W.world.chat.push(m); while (W.world.chat.length > MAX_CHAT) W.world.chat.shift(); io.emit("chat", m); }
const meUp = (p, data) => io.to(p.id).emit("me:up", data);

/* ---------- xp / quests / death ---------- */
function grantXp(p, amount) {
  p.xp += amount;
  let leveled = false;
  while (p.xp >= xpNeed(p.level)) { p.xp -= xpNeed(p.level); p.level++; leveled = true; }
  if (leveled) {
    p.hp = maxHp(p);
    io.emit("p:up", { id: p.id, level: p.level, hp: p.hp, maxHp: maxHp(p) });
    io.emit("fx", { kind: "level", x: p.x, y: p.y, text: "LEVEL " + p.level + "!" });
    if (p.level % 5 === 0) sysChat(`🌟 ${p.name} reached level ${p.level}!`);
  }
  meUp(p, { xp: p.xp, xpNeed: xpNeed(p.level), level: p.level });
}
function ensureQuest(p) {
  if (!p.quest || p.quest.date !== today()) {
    const type = Math.random() < 0.5 ? "slay" : "harvest";
    p.quest = { date: today(), type, text: QUESTS[type].text, goal: QUESTS[type].goal, count: 0, done: false };
  }
}
function questProgress(p, type) {
  ensureQuest(p);
  if (p.quest.done || p.quest.type !== type) return;
  p.quest.count++;
  if (p.quest.count >= p.quest.goal) {
    p.quest.done = true;
    p.gold += QUEST_GOLD;
    grantXp(p, QUEST_XP);
    io.emit("p:up", { id: p.id, gold: p.gold });
    sysChat(`🎉 ${p.name} finished the daily quest! +${QUEST_GOLD} 🪙`);
  }
  meUp(p, { quest: p.quest });
}
function onKill(p, def) {
  p.gold += def.gold;
  p.lastCombat = Date.now();
  io.emit("p:up", { id: p.id, gold: p.gold });
  grantXp(p, def.xp);
  questProgress(p, "slay");
}
function hurtPlayer(p, amount, byLabel) {
  if (p.hp <= 0) return;
  p.hp -= amount;
  p.lastCombat = Date.now();
  io.emit("fx", { kind: "hurt", x: p.x, y: p.y, text: "-" + amount });
  if (p.hp > 0) { io.emit("p:up", { id: p.id, hp: p.hp }); return; }
  const lost = Math.ceil(p.gold * 0.1);
  p.gold -= lost;
  p.hp = maxHp(p);
  p.x = W.SPAWN.x; p.y = W.SPAWN.y;
  io.to(p.id).emit("you:died", { lost, by: byLabel });
  io.emit("p:up", { id: p.id, x: p.x, y: p.y, hp: p.hp, gold: p.gold });
  sysChat(`💀 ${p.name} was slain by ${byLabel}`);
}

/* ---------- persistence ---------- */
function syncRecord(p) {
  W.world.records[p.name] = { emoji: p.emoji, cls: p.cls, level: p.level, xp: p.xp, gold: p.gold, x: p.x, y: p.y, quest: p.quest };
}
setInterval(() => { players.forEach(syncRecord); W.save(); }, 30000);
process.on("SIGINT", () => { players.forEach(syncRecord); W.save(); process.exit(0); });

/* ---------- leaderboard (persisted, all-time) ---------- */
function board() {
  players.forEach(syncRecord);
  const online = new Set([...players.values()].map(p => p.name));
  return Object.entries(W.world.records)
    .map(([name, r]) => ({ name, emoji: r.emoji, cls: r.cls, level: r.level, gold: r.gold, online: online.has(name) }))
    .sort((a, b) => b.level - a.level || b.gold - a.gold).slice(0, 10);
}
setInterval(() => io.emit("board", board()), 5000);

/* ---------- regen ---------- */
setInterval(() => {
  const now = Date.now();
  for (const p of players.values()) {
    if (p.hp < maxHp(p) && now - p.lastCombat > 5000) {
      p.hp = Math.min(maxHp(p), p.hp + 2);
      io.emit("p:up", { id: p.id, hp: p.hp });
    }
  }
}, 2000);

/* ---------- resources ---------- */
W.respawnResources(null);
setInterval(() => W.respawnResources(io), 8000);

/* ---------- sockets ---------- */
io.on("connection", (socket) => {
  let me = null;

  socket.on("join", ({ name, emoji, cls }) => {
    if (me) return;
    name = clean(name, 14) || "Wanderer";
    emoji = clean(emoji, 4) || "🙂";
    if (!(cls in CLASSES)) cls = "knight";
    const r = W.world.records[name];
    me = {
      id: socket.id, name, emoji, cls: r ? r.cls : cls,
      level: r ? r.level : 1, xp: r ? r.xp : 0, gold: r ? r.gold : 0,
      x: r && W.inBounds(r.x, r.y) && !W.isWater(r.x, r.y) ? r.x : W.SPAWN.x,
      y: r && W.inBounds(r.x, r.y) && !W.isWater(r.x, r.y) ? r.y : W.SPAWN.y,
      quest: r ? r.quest : null,
      hp: 0, lastCombat: 0, atkAt: 0, abilityAt: 0, lastMove: 0, lastChat: 0,
    };
    me.hp = maxHp(me);
    ensureQuest(me);
    players.set(socket.id, me);
    socket.emit("init", {
      you: { ...pub(me), xp: me.xp, xpNeed: xpNeed(me.level), quest: me.quest },
      cols: W.COLS, rows: W.ROWS, spawn: W.SPAWN, lair: W.LAIR, zones: W.ZONES,
      classes: CLASSES, buildCosts: BUILDS, resMeta: W.RESOURCES,
      players: [...players.values()].map(pub),
      monsters: [...M.monsters.values()].map(M.pub),
      builds: W.world.builds, resources: W.resources, chat: W.world.chat,
      board: board(),
    });
    socket.broadcast.emit("p:join", pub(me));
    sysChat(`${emoji} ${name} the ${CLASSES[me.cls].name} entered the realm`);
  });

  socket.on("move", ({ dx, dy }) => {
    if (!me) return;
    const now = Date.now();
    if (now - me.lastMove < MOVE_CD) return;
    me.lastMove = now;
    dx = Math.sign(dx | 0); dy = Math.sign(dy | 0);
    if (Math.abs(dx) + Math.abs(dy) !== 1) return;
    const nx = me.x + dx, ny = me.y + dy;
    if (!W.inBounds(nx, ny) || W.isWater(nx, ny)) return;

    const m = M.monsterAt(nx, ny);
    if (m) {                                   // bump = attack
      if (now - me.atkAt < ATK_CD) return;
      me.atkAt = now; me.lastCombat = now;
      M.hitMonster(m, me, dmgOf(me), "hit");
      return;
    }
    me.x = nx; me.y = ny;
    io.emit("p:up", { id: me.id, x: nx, y: ny });

    const ri = W.resources.findIndex(q => q.x === nx && q.y === ny);
    if (ri >= 0) {
      const res = W.resources.splice(ri, 1)[0];
      me.gold += W.RESOURCES[res.t].gold;
      io.emit("res:remove", { x: nx, y: ny });
      io.emit("p:up", { id: me.id, gold: me.gold });
      io.emit("fx", { kind: "gold", x: nx, y: ny, text: "+" + W.RESOURCES[res.t].gold + "🪙" });
      questProgress(me, "harvest");
    }
  });

  socket.on("ability", () => {
    if (!me || me.hp <= 0) return;
    const now = Date.now(), c = CLASSES[me.cls];
    if (now - me.abilityAt < c.cd) return;
    const dmg = dmgOf(me);
    let targets = [];
    if (me.cls === "knight") targets = M.monstersWithin(me.x, me.y, 1);
    else if (me.cls === "ranger") { const t = M.nearestMonster(me.x, me.y, 3); targets = t ? [t] : []; }
    else targets = M.monstersWithin(me.x, me.y, 2);
    if (!targets.length) { socket.emit("toast", "No monster in range"); return; }
    me.abilityAt = now; me.lastCombat = now;
    socket.emit("ab:cd", { until: now + c.cd });
    io.emit("fx", { kind: "ab-" + me.cls, x: me.x, y: me.y });
    const mult = me.cls === "mage" ? 1.3 : 1.5;
    for (const t of targets) {
      if (me.cls === "knight") M.stun(t, 2000);
      M.hitMonster(t, me, Math.round(dmg * mult), me.cls === "mage" ? "burn" : "hit");
    }
  });

  socket.on("build", ({ e }) => {
    if (!me || !(e in BUILDS)) return;
    const k = me.x + "," + me.y;
    if (W.world.builds[k] || me.gold < BUILDS[e]) return;
    me.gold -= BUILDS[e];
    W.world.builds[k] = { e, by: me.name };
    io.emit("build", { k, e, by: me.name });
    io.emit("p:up", { id: me.id, gold: me.gold });
  });

  socket.on("chat", (text) => {
    if (!me) return;
    const now = Date.now();
    if (now - me.lastChat < 800) return;
    me.lastChat = now;
    text = clean(text, 120);
    if (text) pushChat({ n: `${me.emoji} ${me.name}`, t: text, ts: now });
  });

  socket.on("emote", (e) => { if (me) io.emit("emote", { id: me.id, e: clean(e, 4) }); });

  socket.on("disconnect", () => {
    if (!me) return;
    syncRecord(me);
    players.delete(socket.id);
    io.emit("p:leave", me.id);
  });
});

M.init({ io, players, hurtPlayer, sysChat, onKill });

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Tiny Realms server → http://localhost:${PORT}`));
