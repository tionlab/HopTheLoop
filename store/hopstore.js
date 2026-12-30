const Rabbit = require('../models/Rabbit');
const data = require('../config/data');
const P = require('./player');
const boss = require('./boss');

const R = data.rules;
//! 여기 값들은 메모리에만 있음 서버 끄면 날아가니까 저장은 save 로
const players = {};
const drops = [];
const monsters = {};
const nodes = {};
const chats = {};
const sessions = {};
let seq = 1;

const SAVE_FIELDS = ['name', 'fur', 'level', 'exp', 'coins', 'energy', 'rank', 'map', 'x', 'y', 'main', 'active', 'done',
  'board', 'boardAt', 'lit', 'fishbook', 'bag', 'tools', 'wear', 'stats'];

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function isWall(mapId, x, y) {
  const row = data.maps[mapId].walls[Math.floor(y / 25)];
  return !row || row[Math.floor(x / 25)] !== '0';
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function sameRoom(a, b) {
  return a.map === b.map && a.house === b.house;
}

function roomKey(p) {
  return p.map + (p.house || '');
}

async function load(userId) {
  if (players[userId]) return players[userId];
  const doc = await Rabbit.findOne({ userId: userId });
  //! 기다리는 사이 다른 요청이 먼저 불러왔으면 그걸 씀 따로 만들면 가방이 두개가 되어 아이템이 복사됨
  if (players[userId]) return players[userId];
  if (!doc) return null;
  const p = doc.toObject();
  p.id = userId;
  p.wear = p.wear || {};
  p.seen = Date.now();
  p.warp = 1;
  p.msgs = [];
  p.say = null;
  p.notice = null;
  p.fish = null;
  p.rest = null;
  p.looked = [];
  p.state = 'idle_down';
  p.left = false;
  p.house = p.map === 'v_burrow' ? p.id : null;
  players[p.id] = p;
  makeMonsters(p.map);
  return p;
}

async function save(p) {
  //! 가짜 플레이어는 DB 에 없으니 저장 안함
  if (p.bot) return;
  const fields = {};
  SAVE_FIELDS.forEach((k) => { fields[k] = p[k]; });
  await Rabbit.updateOne({ _id: p._id }, fields);
  p.changed = false;
}

//? 실패하면 changed 가 안지워져서 다음 5초에 또 저장
async function saveAll() {
  for (const id in players) {
    if (players[id].changed) {
      try {
        await save(players[id]);
      } catch (err) {
        console.log('저장 실패, 다음에 다시', err.message);
      }
    }
  }
}

function moveTo(p, mapId, x, y, house) {
  p.map = mapId;
  p.house = mapId === 'v_burrow' ? house || p.id : null;
  p.x = x;
  p.y = y;
  p.warp++;
  p.fish = null;
  p.rest = null;
  p.looked = [];
  p.changed = true;
  makeMonsters(mapId);
  P.checkAll(p);
}

function newMonster(mapId, type, zone, isBoss) {
  const info = data.monsters[type];
  const m = { id: seq++, type: type, zone: zone, hp: info.hp, max: info.hp, left: false, hitters: {}, boss: isBoss };
  if (isBoss) m.patterns = boss.pickPatterns();
  placeInZone(mapId, m);
  monsters[mapId].push(m);
  return m;
}

function makeMonsters(mapId) {
  if (monsters[mapId]) return;
  monsters[mapId] = [];
  const map = data.maps[mapId];
  map.zones.forEach((z) => {
    for (let k = 0; k < z.count; k++) newMonster(mapId, z.monster, z, false);
  });
  if (map.boss) {
    const b = map.boss;
    newMonster(mapId, b.monster, { x: b.x - 250, y: b.y - 150, w: 500, h: 300 }, true);
  }
}

function placeInZone(mapId, m) {
  m.x = rand(m.zone.x, m.zone.x + m.zone.w);
  m.y = rand(m.zone.y, m.zone.y + m.zone.h);
  for (let t = 0; t < 30; t++) {
    if (isWall(mapId, m.x, m.y)) {
      m.x = rand(m.zone.x, m.zone.x + m.zone.w);
      m.y = rand(m.zone.y, m.zone.y + m.zone.h);
    }
  }
  m.tx = m.x;
  m.ty = m.y;
}

function killMonster(mapId, m, now) {
  const info = data.monsters[m.type];
  m.dead = true;
  m.deadAt = now;
  m.warn = null;
  m.respawnAt = now + (m.boss ? 60 : R.monster.respawn_s) * 1000;
  //? 가짜 플레이어만 때려서 잡은 몬스터는 아이템을 안 떨굼 맵에 쌓이면 공짜 아이템이 되고 보낼 양도 늘어서
  let byBots = true;
  for (const id in m.hitters) if (!players[id] || !players[id].bot) byBots = false;
  for (const id in m.hitters) {
    const p = players[id];
    if (p && p.map === mapId && now - m.hitters[id] < R.monster.share_window_s * 1000) {
      p.stats.kill++;
      P.gain(p, info.exp, info.coin);
      P.addCount(p, 'kill', m.type);
      if (m.boss) P.addCount(p, 'boss', m.type);
    }
  }
  m.hitters = {};
  if (byBots) return;
  info.drops.forEach((d) => {
    if (Math.random() < d.chance) addDrop(d.item, 1, mapId, null, m.x + rand(-20, 20), m.y + rand(-10, 10), null);
  });
}

function addDrop(code, qty, map, house, x, y, by) {
  drops.push({ id: seq++, code: code, qty: qty, map: map, house: house, x: x, y: y, by: by, expireAt: Date.now() + 60000 });
}

function hurt(p, dmg, m) {
  //? 가짜 플레이어는 안 다침 기절해서 카페로 가면 퀘스트가 꼬임
  if (p.bot) return;
  const story = data.quests[p.main] ? data.quests[p.main].id : '';
  if (m && m.type === 'vine_king' && story === 'm1007') dmg = Math.max(1, Math.round(dmg * R.vine_king_second.atk_mult));
  p.energy = Math.max(0, p.energy - dmg);
  p.changed = true;
  //! 넝쿨왕 첫판은 이기는 싸움 아님 기운 30퍼 밑이면 끝
  if (m && m.type === 'vine_king' && story === 'm1004' && p.energy < P.energyMax(p) * R.vine_king_first.ends_when_energy_below) {
    P.addCount(p, 'boss', 'vine_king');
    return;
  }
  if (p.energy <= 0) faint(p);
}

function moveMonster(mapId, m, now) {
  const info = data.monsters[m.type];
  if (m.dead) {
    if (now > m.respawnAt) {
      m.dead = false;
      m.hp = m.max;
      if (m.boss) m.patterns = boss.pickPatterns();
      placeInZone(mapId, m);
    }
    return;
  }
  let target = null;
  for (const id in players) {
    const p = players[id];
    //? 보통 몬스터는 자기 때린 애만 쫓아감
    const angry = m.boss || now - (m.hitters[id] || 0) < 10000;
    if (p.map === mapId && angry && now - p.seen < 2000 && dist(p, m) < R.monster.chase_range * 2) {
      if (!target || dist(p, m) < dist(target, m)) target = p;
    }
  }
  if (m.boss) bossTurn(mapId, m, target, now);
  if (target) {
    m.tx = target.x;
    m.ty = target.y;
    const hitRange = R.monster.hit_range + (m.boss ? 40 : 0);
    if (dist(target, m) < hitRange && now > (m.nextHit || 0)) {
      m.nextHit = now + (m.boss ? R.boss.hit_interval_ms : R.monster.hit_interval_ms);
      m.attackUntil = now + 400;
      hurt(target, info.atk, m);
    }
  } else if (now > (m.nextWander || 0)) {
    m.nextWander = now + rand(1, 2) * R.monster.wander_s * 1000;
    m.tx = rand(m.zone.x, m.zone.x + m.zone.w);
    m.ty = rand(m.zone.y, m.zone.y + m.zone.h);
  }
  const d = Math.hypot(m.tx - m.x, m.ty - m.y);
  m.moving = d > 30 && !m.warn;
  if (m.moving) {
    const step = R.monster.speed * 0.1;
    const nx = m.x + ((m.tx - m.x) / d) * step;
    const ny = m.y + ((m.ty - m.y) / d) * step;
    const z = m.zone;
    if (!isWall(mapId, nx, ny) && nx > z.x - 100 && nx < z.x + z.w + 100 && ny > z.y - 100 && ny < z.y + z.h + 100) {
      m.left = nx < m.x;
      m.x = nx;
      m.y = ny;
    } else {
      m.nextWander = 0;
    }
  }
}

// 1초 예고하고 패턴 하나 실행
function bossTurn(mapId, m, target, now) {
  if (!target) {
    m.warn = null;
    return;
  }
  if (!m.warn && now > (m.nextSpecial || 0)) {
    m.warn = pick(m.patterns);
    m.warnAt = now + R.boss.special_warn_ms;
  }
  if (m.warn && now > m.warnAt) {
    runPattern(mapId, m, m.warn, target, now);
    m.warn = null;
    m.nextSpecial = now + rand(5000, 8000);
  }
}

function runPattern(mapId, m, pat, target, now) {
  const dmg = data.monsters[m.type].atk * pat.mult;
  const near = [];
  for (const id in players) if (players[id].map === mapId) near.push(players[id]);
  m.attackUntil = now + 500;
  if (pat.kind === 'slam') near.forEach((p) => { if (dist(p, m) < pat.range) hurt(p, dmg, m); });
  if (pat.kind === 'ring') near.forEach((p) => { if (dist(p, m) > pat.range / 2 && dist(p, m) < pat.range) hurt(p, dmg, m); });
  if (pat.kind === 'far') near.forEach((p) => { if (dist(p, m) > pat.range) hurt(p, dmg, m); });
  if (pat.kind === 'quake') near.forEach((p) => hurt(p, dmg, m));
  if (pat.kind === 'dash') {
    const d = dist(target, m) || 1;
    const go = Math.min(pat.range, d);
    m.x += ((target.x - m.x) / d) * go;
    m.y += ((target.y - m.y) / d) * go;
    near.forEach((p) => { if (dist(p, m) < 70) hurt(p, dmg, m); });
  }
  if (pat.kind === 'summon') {
    const z = data.maps[mapId].zones[0];
    for (let k = 0; k < pat.n; k++) {
      const minion = newMonster(mapId, z ? z.monster : 'slime_g', { x: m.x - 120, y: m.y - 80, w: 240, h: 160 }, false);
      minion.minion = true;
    }
  }
  if (pat.kind === 'heal') m.hp = Math.min(m.max, m.hp + Math.round(m.max * pat.n));
  if (pat.kind === 'shield') m.shieldUntil = now + pat.n * 1000;
  if (pat.kind === 'pull' || pat.kind === 'push') {
    near.forEach((p) => {
      const d = dist(p, m) || 1;
      if (d > pat.range) return;
      let move = 120;
      if (pat.kind === 'pull') move = 50 - d;
      const nx = p.x + ((p.x - m.x) / d) * move;
      const ny = p.y + ((p.y - m.y) / d) * move;
      if (!isWall(mapId, nx, ny)) {
        p.x = nx;
        p.y = ny;
        p.warp++;
      }
      hurt(p, dmg, m);
    });
  }
}

function monsterState(m, now) {
  if (m.dead) return 'defeat';
  if (m.warn) return 'special';
  if (now < (m.hitUntil || 0)) return 'hit';
  if (now < (m.attackUntil || 0)) return 'attack';
  if (m.moving) return 'move';
  return 'idle';
}

function faint(p) {
  const lose = Math.min(Math.floor(p.coins * R.energy.faint_coin_loss), R.energy.faint_coin_loss_max);
  p.coins -= lose;
  p.energy = Math.floor(P.energyMax(p) * R.energy.faint_refill);
  const cafe = data.maps[R.energy.faint_wake_map];
  moveTo(p, cafe.id, cafe.spawn[0], cafe.spawn[1]);
  p.msgs.push('기운이 다 떨어져 카페에서 눈을 떴어요 (코인 -' + lose + ')');
}

function addChat(p, text) {
  const key = roomKey(p);
  if (!chats[key]) chats[key] = [];
  chats[key].push({ id: seq++, pid: p.id, name: p.name, text: text });
  if (chats[key].length > R.chat.keep) chats[key].splice(0, 1);
}

let lastRegen = Date.now();
function tick() {
  const now = Date.now();
  const regen = now - lastRegen > R.energy.safe_regen_every_s * 1000;
  if (regen) lastRegen = now;
  const busyMaps = {};

  for (const id in players) {
    const p = players[id];
    busyMaps[p.map] = true;
    if (p.fish && now > p.fishAt) {
      if (p.fish === 'cast') {
        p.fish = 'wait';
        // TODO : 낚싯대 대기시간 rules 의 wait_s_by_rod 값으로 바꾸기
        p.fishAt = now + rand(2000, 6000) - p.tools.rod * 400;
      } else if (p.fish === 'wait') {
        p.fish = 'bite';
        //? 화면에 막대가 뜨기까지 동기화랑 네트워크 지연이 있어서 서버는 그만큼 더 기다려 줌
        p.fishAt = now + R.fishing.bite_window_ms + R.fishing.lag_grace_ms;
      } else if (p.fish === 'bite') {
        p.fish = 'miss';
        p.fishAt = now + R.fishing.reel_ms;
        p.msgs.push('물고기가 도망갔어요');
      } else {
        p.fish = null;
      }
    }
    if (p.rest && now > p.rest.until) {
      p.rest = null;
      p.energy = P.energyMax(p);
      p.msgs.push('푹 쉬었어요. 기운이 가득!');
      P.addCount(p, 'rest');
    }
    if (regen && data.maps[p.map].safe && p.energy < P.energyMax(p)) {
      p.energy += R.energy.safe_regen;
      p.changed = true;
    }
    //? 저장 끝나고 지움 저장 실패하면 다음 tick 에 다시
    if (now - p.seen > R.offline_after_s * 1000 && !p.leaving && !p.bot) {
      p.leaving = true;
      save(p)
        .then(() => { if (p.leaving) delete players[id]; })
        .catch(() => { p.leaving = false; });
    }
  }

  for (const mapId in busyMaps) {
    monsters[mapId].forEach((m) => moveMonster(mapId, m, now));
    monsters[mapId] = monsters[mapId].filter((m) => !m.minion || !m.dead || now - m.deadAt < 800);
  }

  for (let i = drops.length - 1; i >= 0; i--) if (now > drops[i].expireAt) drops.splice(i, 1);
}

setInterval(tick, 100);
setInterval(saveAll, 5000);

module.exports = {
  players, drops, monsters, nodes, chats, sessions, dist, rand, pick, sameRoom, roomKey,
  load, save, saveAll, moveTo, killMonster, monsterState, addDrop, addChat,
};
