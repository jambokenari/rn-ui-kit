# Tiny Realms — a tiny MMO for friends

Real-time multiplayer world with WoW-flavored gameplay, kept deliberately small.
Authoritative Socket.IO server: clients only send intents (move, build, chat…);
the server validates everything, so nobody can cheat gold, XP, or kills.

## Run it

```bash
npm install
npm start        # → http://localhost:3000
```

Open two browser windows to see real-time sync. Friends on your Wi-Fi can join
at `http://<your-local-ip>:3000`.

## The game

- **World** — 48×32 tiles, four zones west → east:
  🏡 Meadow (safe spawn village) · 🌲 Whisperwood (wolves, boars) ·
  🏜️ Sunscorch Desert (scorpions, mummies) · ❄️ Frostpeak (yetis, ice spirits — and 🐉 **the Dragon**).
  The camera follows you; the minimap (top-right) shows the whole realm.
- **Combat** — walk into a monster to hit it. It hits back. Kill for XP + gold,
  level up for more HP and damage. Die and you respawn at the village minus 10% gold.
  The Dragon is a real boss (200 HP) — bring friends. It respawns 3 minutes after dying.
- **Classes** — pick at join, one Space-bar ability each:
  ⚔️ Knight (tanky, *Shield Bash* stuns adjacent) · 🏹 Ranger (*Quick Shot*, range 3) ·
  ✨ Mage (glass cannon, *Fireball* AoE).
- **Harvest** 🌲🍎💎🔮 for gold — the rarest crystals only grow in Frostpeak.
- **Daily quest** per player (slay 5 / harvest 10) for bonus gold + XP.
- **Build** 🏠🗼⛲🌸🏰 — permanent, shared, and monsters can't walk through
  buildings, so you can wall off a fort together.
- **Chat, emotes, leaderboard** — the Hall of Heroes is persistent (all-time, by level then gold).

Progress is saved by **name** in `world.json` (every 30s) — rejoin with the same
name to keep your level, gold, and quest.

## Controls

WASD / arrows / tap a tile to move (hold to keep walking) · walk into monsters
to attack · **Space** = class ability · on phones: d-pad + ability button.

## Deploy so the community can play 24/7

Any Node host works — the server reads `process.env.PORT`.

- **Railway**: `railway init && railway up`
- **Render / Fly.io**: Web Service, start command `npm start`

Give `world.json` a persistent disk (Railway/Fly volumes) so the world survives
redeploys.

## Code map

| File | Role |
|---|---|
| `server/index.js` | Sockets, players, classes, XP/levels, quests, death, chat, persistence |
| `server/world.js` | Map, zones, water, resources, save/load |
| `server/monsters.js` | Monster defs, AI tick (wander/aggro/chase/attack), combat resolution |
| `public/index.html` | The whole client — join screen, camera, HUD, minimap, FX, chat |

## Ideas for next passes

Duels (opt-in PvP), player trading, guild territory, sounds, SQLite accounts,
a Pixi/Phaser sprite client.
