const crypto = require('crypto');
const asyncHandler = require('express-async-handler');
const data = require('../config/data');
const store = require('../store/hopstore');
const P = require('../store/player');
const warn = require('../store/warn');
const House = require('../models/House');

const R = data.rules;

//! 안 바뀌는 게임 데이터와 맵 모양은 서버 켤 때 js 파일 하나로 만들어 두고 브라우저와 클라우드플레어에 저장시킴
//? 내용으로 만든 짧은 글자를 주소 뒤에 붙여서 데이터나 그림이 바뀔 때만 새로 받음
const npcNames = {};
for (const id in data.npcs) npcNames[id] = data.npcs[id].name;
const gameData = {
  rules: R, items: data.items, nodes: data.nodes, sheets: data.sheets, npcNames, wearables: data.wearables,
  props: data.manifest.props, nodeSizes: data.manifest.nodes, maps: data.maps,
};
const dataText = 'const ASSETS = ' + JSON.stringify('/assets/' + data.assetVer + '/') + ';\nconst DATA = ' + JSON.stringify(gameData) + ';\n';
const dataVer = crypto.createHash('md5').update(dataText).digest('hex').slice(0, 10);

const dataFile = (req, res) => {
  res.type('js');
  if (req.query.v === dataVer) res.set('Cache-Control', 'public, max-age=31536000, immutable');
  else res.set('Cache-Control', 'no-cache');
  res.send(dataText);
};

const page = (req, res) => res.render('game', { layout: false, dataVer: dataVer });

const init = (req, res) => {
  //? 새로 연 화면은 아무것도 모르니까 바뀔때만 보내는 값도 다시 다 보냄
  req.player.sent = {};
  res.json({ me: { id: req.player.id, name: req.player.name, fur: req.player.fur } });
};

function npcsOf(p, mapId) {
  const m = data.maps[mapId];
  const q = data.quests[p.main];
  const where = (q && q.where) || {};
  const list = m.npcs.filter((n) => !where[n.id] || where[n.id] === mapId);
  let g = 0;
  for (const id in where) {
    if (where[id] === mapId && !list.find((n) => n.id === id) && m.guests[g]) {
      list.push({ id: id, x: m.guests[g][0], y: m.guests[g][1] });
      g++;
    }
  }
  return list;
}

const map = asyncHandler(async (req, res) => {
  const p = req.player;
  const house = p.house ? await House.findOne({ ownerId: p.house }) : null;
  const furniture = house ? house.furniture : [];
  p.beds = furniture.filter((f) => f.code === 'bed').map((f) => ({ kind: 'sleep', x: f.x, y: f.y }));
  //? 맵을 다시 그리면 내 캐릭터도 새로 만들어져서 옷 같은 것도 다시 보냄
  p.sent = {};
  //? 맵 모양은 data 파일에 있어서 어느 맵인지만 알려줌
  res.json({ id: p.map, npcs: npcsOf(p, p.map), furniture: furniture, beds: p.beds, lit: p.lit, house: p.house });
});

//? 지금 맵에서 열린 길로 가까운 맵부터 찾음
function findMap(p, test) {
  const seen = {};
  const queue = [p.map];
  seen[p.map] = true;
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    if (test(data.maps[id])) return id;
    data.maps[id].exits.forEach((e) => {
      if (!seen[e.to] && P.unlocked(p, e.unlock)) {
        seen[e.to] = true;
        queue.push(e.to);
      }
    });
  }
  return Object.keys(data.maps).find((id) => test(data.maps[id]));
}

function npcPlace(p, npc) {
  const q = data.quests[p.main];
  const map = (q && q.where && q.where[npc]) || data.npcs[npc].home;
  const n = npcsOf(p, map).find((x) => x.id === npc);
  return n ? { map: map, x: n.x, y: n.y } : null;
}

function spotPlace(p, kind) {
  const map = findMap(p, (m) => m.spots.some((s) => s.kind === kind));
  const s = data.maps[map].spots.find((x) => x.kind === kind);
  return { map: map, x: s.x, y: s.y };
}

function nodePlace(p, test) {
  const map = findMap(p, (m) => m.nodes.some((n) => test(data.nodes[n.type])));
  if (!map) return null;
  const n = data.maps[map].nodes.find((x) => test(data.nodes[x.type]));
  return { map: map, x: n.x, y: n.y };
}

// 퀘스트 목적지 목표 종류별로
function targetOf(p) {
  let rec = p.active.find((r) => r.id === (data.quests[p.main] || {}).id) || p.active[0];
  if (!rec && data.quests[p.main]) return npcPlace(p, data.quests[p.main].giver);
  if (!rec) return null;
  const q = P.getQuest(p, rec.id);
  const o = q.objectives[rec.step];
  if (!o) return q.giver === 'board' ? spotPlace(p, 'board') : npcPlace(p, q.giver);
  if (o.type === 'talk' || o.type === 'deliver') return npcPlace(p, o.npc);
  if (o.type === 'sell') return npcPlace(p, 'grocer');
  if (o.type === 'upgrade') return npcPlace(p, 'smith');
  if (o.type === 'rank') return npcPlace(p, q.giver);
  if (o.type === 'place' && p.map === 'v_burrow' && p.house === p.id) return null;
  if (o.type === 'reach' || o.type === 'place') {
    const m = data.maps[o.map || 'v_burrow'];
    return { map: m.id, x: m.spawn[0], y: m.spawn[1] };
  }
  if (o.type === 'explore') {
    const m = data.maps[o.map || p.map];
    const i = m.looks.findIndex((l, k) => !(p.map === m.id && p.looked.includes(k)));
    return { map: m.id, x: m.looks[Math.max(0, i)].x, y: m.looks[Math.max(0, i)].y };
  }
  if (o.type === 'kill') {
    const map = findMap(p, (m) => m.zones.some((z) => z.monster === o.monster));
    if (!map) return null;
    const z = data.maps[map].zones.find((x) => x.monster === o.monster);
    return { map: map, x: z.x + z.w / 2, y: z.y + z.h / 2 };
  }
  if (o.type === 'boss') {
    const map = findMap(p, (m) => m.boss && m.boss.monster === o.monster);
    return map ? { map: map, x: data.maps[map].boss.x, y: data.maps[map].boss.y } : null;
  }
  if (o.type === 'light') {
    const map = findMap(p, (m) => m.ringstone && m.ringstone.n === o.stone);
    return { map: map, x: data.maps[map].ringstone.x, y: data.maps[map].ringstone.y };
  }
  if (o.type === 'weed' || o.type === 'mine') return nodePlace(p, (info) => info.action === o.type);
  if (o.type === 'gather') return nodePlace(p, (info) => info.item === o.item);
  if (o.type === 'fish' || o.type === 'fishkinds') {
    const map = findMap(p, (m) => m.fishing.length > 0);
    return { map: map, x: data.maps[map].fishing[0].x, y: data.maps[map].fishing[0].y };
  }
  if (o.type === 'hop') return spotPlace(p, 'hop');
  if (o.type === 'rest') return spotPlace(p, 'seat');
  if (o.type === 'cook') return spotPlace(p, 'cook');
  return null;
}

function guideOf(p) {
  const t = targetOf(p);
  if (!t) return null;
  if (t.map === p.map) return { x: t.x, y: t.y };
  const first = {};
  const queue = [p.map];
  first[p.map] = null;
  for (let i = 0; i < queue.length && first[t.map] === undefined; i++) {
    const id = queue[i];
    data.maps[id].exits.forEach((e) => {
      if (first[e.to] === undefined && P.unlocked(p, e.unlock)) {
        first[e.to] = id === p.map ? e : first[id];
        queue.push(e.to);
      }
    });
  }
  const e = first[t.map];
  if (!e) return null;
  return { x: e.x + e.w / 2, y: e.y + e.h / 2 };
}

//! 0.2초마다 가는 값이라 짧게 좌표는 정수로 하고 기본값이면 아예 빼서 보냄 받는 쪽은 없으면 false null 로 봄
function view(o, now) {
  let state = o.state;
  if (o.fish) state = 'fish_' + o.fish;
  if (o.rest) state = o.rest.state;
  const v = { id: o.id, name: o.name, fur: o.fur, x: Math.round(o.x), y: Math.round(o.y), state: state };
  if (o.left) v.left = true;
  for (const slot in o.wear) if (o.wear[slot]) v.wear = o.wear;
  if (now < (o.emoteUntil || 0)) v.emote = o.emote;
  return v;
}

//? 화면 밖에 있는 건 안 보냄 카메라가 맵 끝에서 멈추는 것까지 계산하고 큰 그림이 걸치게 여유를 둠
function inView(o, p) {
  const m = data.maps[p.map];
  const cx = Math.max(0, Math.min(m.w - 800, p.x - 400));
  const cy = Math.max(0, Math.min(m.h - 450, p.y - 225));
  return o.x > cx - 200 && o.x < cx + 1000 && o.y > cy - 150 && o.y < cy + 700;
}

// 가방 퀘스트처럼 잘 안 바뀌는 건 바뀔때만 보냄 안 오면 받는 쪽은 전에 받은 걸 그대로 씀
//? 예전 game.js 가 브라우저에 남아 있으면 v 를 안 보내니 그때는 예전처럼 다 보냄
function ifChanged(p, key, value, full) {
  if (full) return value;
  if (!p.sent) p.sent = {};
  const json = JSON.stringify(value);
  if (p.sent[key] === json) return undefined;
  p.sent[key] = json;
  return value;
}

const sync = (req, res) => {
  const p = req.player;
  const b = req.body;
  const now = Date.now();
  //! 좌표는 숫자로 바꿔서 받음 긴 글자를 좌표로 보내 같은 방 사람들에게 퍼뜨리는걸 막음
  const to = { x: Number(b.x), y: Number(b.y) };
  const full = b.v !== 2;
  //! 한번에 너무 멀리 뛰면 서버 좌표로 되돌림
  if (b.warp === p.warp && !p.fish && !p.rest) {
    const limit = R.move_speed * ((now - (p.syncAt || now)) / 1000) * 1.5 + 40;
    if (store.dist(to, p) <= limit) {
      if (to.x !== p.x || to.y !== p.y) p.changed = true;
      p.x = to.x;
      p.y = to.y;
    } else {
      p.warp++;
    }
  }
  p.syncAt = now;
  //! 동작 이름은 그림 시트에 있는 것만 받음
  const states = Object.keys(data.sheets['p_' + p.fur].states);
  p.state = states.includes(b.state) ? b.state : 'idle_down';
  p.left = b.left === true;

  for (let i = store.drops.length - 1; i >= 0; i--) {
    const d = store.drops[i];
    const full = !P.bagCount(p, d.code) && p.bag.length >= P.bagSize(p);
    //? 내가 버린건 한번 멀어졌다 와야 다시 주움
    if (d.by === p.id && store.dist(d, p) > 60) d.by = null;
    if (store.sameRoom(d, p) && store.dist(d, p) < 40 && d.by !== p.id && !full) {
      store.drops.splice(i, 1);
      P.addItem(p, d.code, d.qty);
      p.msgs.push(data.items[d.code].name + ' +' + d.qty);
    }
  }

  const others = [];
  for (const id in store.players) {
    const o = store.players[id];
    if (o.id !== p.id && store.sameRoom(o, p) && inView(o, p)) others.push(view(o, now));
  }
  //? 보스는 화면 밖이어도 보냄 맵 전체 공격 예고가 떠야 해서
  const mons = store.monsters[p.map]
    .filter((m) => (!m.dead || now - m.deadAt < 800) && (m.boss || inView(m, p)))
    .map((m) => {
      const v = { id: m.id, type: m.type, x: Math.round(m.x), y: Math.round(m.y), hp: m.hp, max: m.max, state: store.monsterState(m, now) };
      if (m.left) v.left = true;
      if (m.warn) {
        v.warn = m.warn.name;
        v.range = m.warn.range;
      }
      return v;
    });
  const drops = store.drops.filter((d) => store.sameRoom(d, p) && inView(d, p)).map((d) => {
    return { id: d.id, code: d.code, x: Math.round(d.x), y: Math.round(d.y) };
  });
  const nodeTimes = store.nodes[p.map] || {};
  const empty = Object.keys(nodeTimes).filter((n) => nodeTimes[n] > now);
  const chats = (store.chats[store.roomKey(p)] || []).filter((c) => c.id > b.chat);
  const self = view(p, now);
  const marks = {};
  npcsOf(p, p.map).forEach((n) => {
    const m = P.mark(p, n.id);
    if (m) marks[n.id] = m;
  });

  res.json({
    me: {
      map: p.map, x: p.x, y: p.y, warp: p.warp, level: p.level, exp: p.exp, coins: p.coins, energy: p.energy,
      energyMax: P.energyMax(p), expNeed: data.levels.xp_need[p.level - 1], expPrev: p.level > 1 ? data.levels.xp_need[p.level - 2] : 0,
      bag: ifChanged(p, 'bag', p.bag, full), bagSize: P.bagSize(p), fish: p.fish, pose: (p.fish || p.rest) ? self.state : null,
      wear: ifChanged(p, 'wear', p.wear, full), emote: self.emote, quests: ifChanged(p, 'quests', P.questList(p), full),
      goals: ifChanged(p, 'goals', P.goals(p), full), looked: ifChanged(p, 'looked', p.looked, full),
      say: p.say, msgs: p.msgs, lit: ifChanged(p, 'lit', p.lit, full),
    },
    marks: marks,
    guide: guideOf(p),
    open: data.maps[p.map].exits.map((e) => P.unlocked(p, e.unlock)),
    players: others, monsters: mons, drops: drops, empty: empty, chats: chats, online: Object.keys(store.players).length,
  });
  p.msgs = [];
  p.say = null;
};

const warp = (req, res) => {
  const p = req.player;
  const b = req.body;
  const ex = data.maps[p.map].exits.find((e) => e.to === b.to);
  if (!ex || store.dist(b, p) > 80) return res.json({ ok: false });
  if (b.x < ex.x - 20 || b.x > ex.x + ex.w + 20 || b.y < ex.y - 20 || b.y > ex.y + ex.h + 20) return res.json({ ok: false });
  if (!P.unlocked(p, ex.unlock)) return res.json({ ok: false, msg: '아직 갈 수 없는 길이에요' });
  let count = 0;
  //? 가짜 플레이어는 맵 인원에 안 셈 진짜 사람이 못 들어가는 일 없게
  for (const id in store.players) if (store.players[id].map === ex.to && !store.players[id].bot) count++;
  // TODO : 맵당 20명 제한 rules 로 빼기
  if (count >= 20 && ex.to !== 'v_burrow') return res.json({ ok: false, msg: '그 맵에 사람이 너무 많아요 (최대 20명)' });
  store.moveTo(p, ex.to, ex.arrive[0], ex.arrive[1], p.id);
  res.json({ ok: true });
};

const attack = (req, res) => {
  const p = req.player;
  const now = Date.now();
  if (now - (p.attackAt || 0) < R.attack.interval_ms) return res.json({ ok: false });
  p.attackAt = now;
  let target = null;
  store.monsters[p.map].forEach((m) => {
    let range = R.attack.range;
    if (m.boss) range += 50;
    if (!m.dead && store.dist(m, p) < range && (!target || store.dist(m, p) < store.dist(target, p))) target = m;
  });
  if (!target) return res.json({ ok: false });
  target.hitters[p.id] = now;
  if (now < (target.shieldUntil || 0)) return res.json({ ok: true, dmg: 0, id: target.id });
  let dmg = 6 + p.level * 2 + p.tools.sword * 4;
  const story = data.quests[p.main] ? data.quests[p.main].id : '';
  if (target.type === 'vine_king' && story === 'm1007') dmg = Math.round(dmg / R.vine_king_second.hp_mult);
  target.hp -= dmg;
  target.hitUntil = now + 300;
  //! 넝쿨왕 첫판은 체력 절반 밑으로 안내려감
  if (target.type === 'vine_king' && story === 'm1004' && target.hp <= target.max * R.vine_king_first.hp_floor) {
    target.hp = Math.round(target.max * R.vine_king_first.hp_floor);
    P.addCount(p, 'boss', 'vine_king');
  }
  if (target.hp <= 0) store.killMonster(p.map, target, now);
  res.json({ ok: true, dmg: dmg, id: target.id });
};

const gather = (req, res) => {
  const p = req.player;
  const node = data.maps[p.map].nodes.find((n) => n.n === req.body.n);
  if (!node || store.dist(node, p) > R.work_range + 30) return res.json({ ok: false });
  const info = data.nodes[node.type];
  if (!store.nodes[p.map]) store.nodes[p.map] = {};
  const times = store.nodes[p.map];
  const now = Date.now();
  let energy = info.energy;
  if (info.action === 'weed' && p.tools.sickle > 0) energy = Math.ceil(energy / 2);
  if (times[node.n] > now) return res.json({ ok: false, msg: '아직 다시 나지 않았어요' });
  if (p.energy < energy) return res.json({ ok: false, msg: '기운이 모자라요. 마을에서 쉬어 가요' });
  let qty = Math.floor(store.rand(info.min, info.max + 1));
  if (info.action === 'mine' && p.tools.pickaxe >= 2) qty *= 2;
  if (!P.addItem(p, info.item, qty)) return res.json({ ok: false });
  p.energy -= energy;
  times[node.n] = now + info.respawn * 1000;
  if (info.action === 'weed') {
    p.stats.weed++;
    P.addCount(p, 'weed');
  } else if (info.action === 'mine') {
    p.stats.mine++;
    P.addCount(p, 'mine');
  } else {
    p.stats.gather++;
  }
  res.json({ ok: true, msg: data.items[info.item].name + ' +' + qty });
};

const fish = (req, res) => {
  const p = req.player;
  const now = Date.now();
  if (req.body.act === 'cast') {
    const spot = data.maps[p.map].fishing.find((s) => store.dist(s, p) < R.spot_range + 30);
    if (!spot || p.fish) return res.json({ ok: false });
    if (p.energy < R.fishing.energy) return res.json({ ok: false, msg: '기운이 모자라요' });
    p.energy -= R.fishing.energy;
    p.x = spot.x;
    p.y = spot.y;
    p.left = spot.flip;
    p.fish = 'cast';
    p.fishAt = now + R.fishing.cast_ms;
    return res.json({ ok: true, x: spot.x, y: spot.y, left: spot.flip });
  }
  if (p.fish !== 'wait' && p.fish !== 'bite') return res.json({ ok: false });
  const bite = p.fish === 'bite';
  p.fishAt = now + R.fishing.reel_ms;
  if (!bite || req.body.good !== true) {
    p.fish = 'miss';
    return res.json({ ok: false, msg: bite ? '타이밍을 놓쳤어요' : '너무 빨리 당겼어요' });
  }
  const list = data.fish[p.map];
  let total = 0;
  list.forEach((f) => { total += f.weight; });
  let r = Math.random() * total;
  let caught = null;
  list.forEach((f) => {
    r -= f.weight;
    if (!caught && r < 0) caught = f;
  });
  if (!p.fishbook.includes(caught.fish)) p.fishbook.push(caught.fish);
  p.stats.fish++;
  p.fish = 'catch';
  P.addItem(p, caught.fish, 1);
  P.addCount(p, 'fish');
  res.json({ ok: true, msg: data.items[caught.fish].name + '을(를) 낚았어요!' });
};

const talk = (req, res) => {
  const p = req.player;
  const npc = npcsOf(p, p.map).find((n) => n.id === req.body.npc);
  if (!npc || store.dist(npc, p) > R.talk_range + 30) return res.json({ lines: [] });
  const talk = P.talk(p, npc.id);
  // 가게 버튼은 수다일때나 팔기 강화 목표 있을때만
  const need = (type) => P.goals(p).some((g) => g.type === type);
  let page = null;
  if ((!talk.quest || need('sell')) && data.shops[npc.id]) page = '/shop/' + npc.id;
  if ((!talk.quest || need('upgrade')) && npc.id === 'smith') page = '/smith';
  res.json({ lines: talk.lines, page: page, escort: p.escort ? true : false });
};

const escort = (req, res) => {
  const p = req.player;
  const q = data.quests[p.main];
  const by = p.escort;
  p.escort = null;
  if (!by || !q) return res.json({ ok: false });
  const home = data.npcs[q.giver].home;
  const target = npcsOf(p, home).find((n) => n.id === q.giver);
  if (!target) return res.json({ ok: false });
  store.moveTo(p, home, target.x, target.y + 60, p.id);
  p.msgs.push(data.npcs[by].name + '이(가) ' + data.maps[home].name + '까지 데려다줬어요');
  res.json({ ok: true });
};

const spot = (req, res) => {
  const p = req.player;
  const m = data.maps[p.map];
  const kind = req.body.kind;
  const near = (s) => s && store.dist(s, p) < R.spot_range + 40;
  const goal = P.goals(p).find((g) => (g.type === 'explore' && (!g.map || g.map === p.map)) || (g.type === kind));
  if ((kind === 'look' || kind === 'hop' || kind === 'light') && !goal) return res.json({ ok: false });
  if (kind === 'look') {
    if (!near(m.looks[req.body.i])) return res.json({ ok: false });
    if (p.looked.includes(req.body.i)) return res.json({ ok: false, msg: '이미 살펴본 곳이에요' });
    p.looked.push(req.body.i);
    P.addCount(p, 'explore');
    return res.json({ ok: true, msg: '주변을 꼼꼼히 살폈어요' });
  }
  if (kind === 'light') {
    if (!near(m.ringstone)) return res.json({ ok: false });
    if (p.lit.includes(m.ringstone.n)) return res.json({ ok: false, msg: '이미 켠 고리석이에요' });
    if (p.energy < 30) return res.json({ ok: false, msg: '기운 30이 필요해요' });
    p.energy -= 30;
    p.lit.push(m.ringstone.n);
    P.checkAll(p);
    return res.json({ ok: true, msg: m.ringstone.n + '번째 고리석에 불이 켜졌어요!' });
  }
  let s = m.spots.find((sp) => sp.kind === kind && near(sp));
  if (!s && p.map === 'v_burrow') s = (p.beds || []).find((sp) => sp.kind === kind && near(sp));
  if (!s) return res.json({ ok: false });
  if (kind === 'hop') {
    P.addCount(p, 'hop');
    return res.json({ ok: true, msg: '폴짝! 고리를 넘었어요' });
  }
  if (p.energy >= P.energyMax(p) && !P.goals(p).some((g) => g.type === 'rest')) return res.json({ ok: false, msg: '기운이 이미 가득해요' });
  let cost = 0;
  let state = 'sleep';
  let secs = R.rest.bed_seconds;
  let msg = '쿨쿨…';
  if (kind === 'seat') {
    cost = R.rest.cafe_cost;
    state = 'sit_drink';
    secs = R.rest.cafe_seconds;
    msg = '당근 주스를 마시며 쉬어요 (-' + cost + '코인)';
  }
  if (p.coins < cost) return res.json({ ok: false, msg: '코인이 ' + cost + '개 필요해요' });
  p.coins -= cost;
  p.x = s.x;
  p.y = s.y;
  p.rest = { state: state, until: Date.now() + secs * 1000 };
  res.json({ ok: true, x: s.x, y: s.y, msg: msg });
};

const place = asyncHandler(async (req, res) => {
  const p = req.player;
  const item = data.items[req.params.code];
  if (p.map !== 'v_burrow' || p.house !== p.id) return res.json({ ok: false, msg: '내 토끼굴 안에서만 놓을 수 있어요' });
  if (!item || item.kind !== 'furniture' || !P.bagCount(p, req.params.code)) return res.json({ ok: false, msg: '가진 가구가 아니에요' });
  let house = await House.findOne({ ownerId: p.id });
  if (!house) house = await House.create({ ownerId: p.id, furniture: [] });
  if (house.furniture.length >= data.tools.house[p.tools.house].slots) return res.json({ ok: false, msg: '가구 자리가 꽉 찼어요. 대장간에서 집을 넓혀요' });
  //! 기다리는 사이 같은 가구로 또 놓기를 보냈으면 여기서 가방에 남은게 없음
  if (!P.removeItem(p, req.params.code, 1)) return res.json({ ok: false, msg: warn.BLACK_HAT });
  house.furniture.push({ code: req.params.code, x: Math.round(p.x), y: Math.round(p.y) - 10 });
  await house.save();
  P.addCount(p, 'place');
  //? 집에 놓은건 바로 저장되니까 가방도 바로 저장 로그아웃이랑 겹쳐도 가구가 둘이 되지 않게
  await store.save(p);
  res.json({ ok: true, msg: item.name + '을(를) 놓았어요. 옮기거나 치우려면 메뉴의 집으로' });
});

const chat = (req, res) => {
  const text = (req.body.text || '').trim();
  if (!text || text.length > R.chat.max_len) return res.json({ ok: false });
  store.addChat(req.player, text);
  //? 막지는 않고 짧은 사이에 계속 보내면 문구만 띄움
  const w = warn.message('chat', req.player.id);
  if (w) req.player.msgs.push(w);
  res.json({ ok: true });
};

const emote = (req, res) => {
  const list = ['heart', 'music', 'sparkle', 'sweat', 'anger', 'zzz'];
  if (list.includes(req.body.e)) {
    req.player.emote = req.body.e;
    req.player.emoteUntil = Date.now() + 1500;
  }
  res.json({ ok: true });
};

const useItem = (req, res) => {
  const p = req.player;
  const item = data.items[req.params.code];
  if (!item || !item.energy) return res.json({ ok: false, msg: '먹을 수 없는 물건이에요' });
  if (!P.removeItem(p, req.params.code, 1)) return res.json({ ok: false });
  p.energy = Math.min(P.energyMax(p), p.energy + item.energy);
  res.json({ ok: true, msg: item.name + ' 냠냠! 기운 +' + item.energy });
};

const dropItem = (req, res) => {
  const p = req.player;
  const item = data.items[req.params.code];
  if (!item || ['key', 'tool', 'token'].includes(item.kind)) return res.json({ ok: false, msg: '꼭 필요한 물건이라 버릴 수 없어요' });
  const qty = P.bagCount(p, req.params.code);
  if (!qty || !P.removeItem(p, req.params.code, qty)) return res.json({ ok: false });
  store.addDrop(req.params.code, qty, p.map, p.house, p.x, p.y + 10, p.id);
  res.json({ ok: true });
};

module.exports = { targetOf, dataFile, page, init, map, sync, warp, attack, gather, fish, talk, escort, spot, place, chat, emote, useItem, dropItem };
