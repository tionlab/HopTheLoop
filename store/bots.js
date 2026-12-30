const data = require('../config/data');
const store = require('./hopstore');
const P = require('./player');
const game = require('../controllers/gameController');

//! 가짜 플레이어 서버 메모리에만 있고 DB 에는 저장 안함
// 진짜 플레이어랑 같은 퀘스트 엔진으로 퀘스트를 깨고 다 깨면 잠깐 나갔다가 처음부터 다시
// early 봇은 1장 퀘스트만 계속 반복
const ON = true;
const R = data.rules;
const EARLY_END = data.quests.filter((q) => q.chapter === 1).length;
//? 이 시간 동안 퀘스트가 하나도 안 나가면 막힌 걸로 보고 한 칸 넘겨줌
const STUCK_MS = 5 * 60 * 1000;

const BOTS = [
  { id: 'bot1', name: '폴짝이', fur: 'white', early: false },
  { id: 'bot2', name: '당근좋아', fur: 'brown', early: false },
  { id: 'bot3', name: '보송보송', fur: 'cream', early: false },
  { id: 'bot4', name: '토실이', fur: 'gray', early: false },
  { id: 'bot5', name: '깡총대장', fur: 'pink', early: false },
  { id: 'bot6', name: '몽글몽글', fur: 'white', early: false },
  { id: 'bot7', name: '하얀귀', fur: 'gray', early: false },
  { id: 'bot8', name: '콩떡이', fur: 'brown', early: true },
  { id: 'bot9', name: '꼬미', fur: 'pink', early: true },
  { id: 'bot10', name: '솜사탕', fur: 'cream', early: true },
];

// 봇마다 머릿속 상태 길 목록 다음 할일 쉬는 시간
const brains = {};
// 막혀서 억지로 넘긴 횟수 봇 동작 점검용
const forced = {};
const joinAt = {};
const startAt = {};

function randomWear() {
  const wear = {};
  ['head', 'neck', 'back', 'face'].forEach((slot) => {
    const list = Object.keys(data.wearables).filter((code) => data.wearables[code].slot === slot);
    if (list.length && Math.random() < 0.4) wear[slot] = store.pick(list);
  });
  return wear;
}

function freshPlayer(info) {
  return {
    id: info.id, bot: true, name: info.name, fur: info.fur,
    level: 1, exp: 0, coins: 0, energy: 100, rank: 0, map: 'v_plaza', x: 800, y: 770, main: 0,
    active: [], done: [], board: [], boardAt: 0, lit: [], fishbook: [], bag: [],
    tools: { sword: 0, sickle: 0, rod: 0, pickaxe: 0, bag: 0, house: 0 },
    wear: randomWear(),
    stats: { weed: 0, kill: 0, fish: 0, gather: 0, mine: 0, cook: 0 },
    seen: Date.now(), warp: 1, msgs: [], say: null, notice: null, fish: null, rest: null,
    looked: [], state: 'idle_down', left: false, house: null,
  };
}

function passRank(p, rank) {
  const need = data.levels.ranks[rank].need_counts;
  for (const k in need) p.stats[k] = Math.max(p.stats[k] || 0, need[k]);
  p.rank = Math.max(p.rank, rank);
}

//? 처음 켤때 다들 같은 자리에 있지 않게 중간 퀘스트부터 시작 그 앞 보상이랑 도구는 다 받은걸로
function skipTo(p, k) {
  for (let i = 0; i < k; i++) {
    const q = data.quests[i];
    q.objectives.forEach((o) => {
      if (o.type === 'upgrade') p.tools[o.tool] = Math.max(p.tools[o.tool], o.level);
      if (o.type === 'light' && !p.lit.includes(o.stone)) p.lit.push(o.stone);
      if (o.type === 'rank') passRank(p, o.rank);
      if (o.count && p.stats[o.type] !== undefined) p.stats[o.type] += o.count;
    });
    P.gain(p, q.reward.exp, q.reward.coins);
  }
  p.main = k;
  if (data.quests[k] && data.quests[k].by_letter) P.startQuest(p, data.quests[k]);
  p.msgs = [];
}

function newBrain(now) {
  return {
    path: [], after: null, busyUntil: now + store.rand(500, 2000), stateUntil: 0, dir: 'down', warp: 0,
    speed: R.move_speed * store.rand(0.7, 0.95), nextWander: now + store.rand(10000, 40000),
    key: '', keyAt: now, objKey: '', fishTries: 0, reelAt: 0,
  };
}

function join(info, now) {
  const p = freshPlayer(info);
  const start = startAt[info.id] || 0;
  startAt[info.id] = 0;
  if (start > 0) skipTo(p, start);
  store.players[info.id] = p;
  let map = 'v_plaza';
  const t = start > 0 ? game.targetOf(p) : null;
  if (t && t.map !== 'v_burrow') map = t.map;
  const m = data.maps[map];
  store.moveTo(p, map, m.spawn[0], m.spawn[1]);
  brains[info.id] = newBrain(now);
  brains[info.id].warp = p.warp;
}

// 다 깼으면 잠깐 나갔다가 처음부터 다시 들어옴
function leave(info, now) {
  delete store.players[info.id];
  brains[info.id] = null;
  joinAt[info.id] = now + store.rand(20000, 60000);
  startAt[info.id] = 0;
}

function open(m, c, r) {
  const row = m.walls[r];
  return !!row && row[c] === '0';
}

// 목표에서 range 안에 드는 칸까지 벽을 피해 가는 칸 목록 너비우선탐색
function findPath(m, sx, sy, tx, ty, range) {
  const W = m.walls[0].length;
  const H = m.walls.length;
  const start = Math.floor(sy / 25) * W + Math.floor(sx / 25);
  const prev = {};
  prev[start] = -1;
  const queue = [start];
  let best = start;
  let bestD = Infinity;
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    const c = cur % W;
    const r = Math.floor(cur / W);
    const d = Math.hypot(c * 25 + 12 - tx, r * 25 + 12 - ty);
    if (d < bestD) {
      best = cur;
      bestD = d;
    }
    if (d <= range) break;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const nc = c + dc;
        const nr = r + dr;
        const k = nr * W + nc;
        if ((dc === 0 && dr === 0) || nc < 0 || nr < 0 || nc >= W || nr >= H || prev[k] !== undefined) continue;
        //? 대각선은 옆 두칸이 다 비어야 감 벽 모서리를 뚫고 지나가지 않게
        if (!open(m, nc, nr) || (dc !== 0 && dr !== 0 && (!open(m, c, nr) || !open(m, nc, r)))) continue;
        prev[k] = cur;
        queue.push(k);
      }
    }
  }
  const points = [];
  for (let k = best; k !== start && k !== -1; k = prev[k]) points.unshift({ x: (k % W) * 25 + 12, y: Math.floor(k / W) * 25 + 12 });
  return points;
}

function clear(m, a, b) {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8);
  for (let s = 1; s <= steps; s++) {
    const x = a.x + ((b.x - a.x) * s) / steps;
    const y = a.y + ((b.y - a.y) * s) / steps;
    if (!open(m, Math.floor(x / 25), Math.floor(y / 25))) return false;
  }
  return true;
}

//? 칸마다 꺾으면 로봇처럼 보여서 벽 없이 곧게 갈 수 있는 점은 건너뜀
function smooth(m, from, points) {
  const out = [];
  let cur = from;
  let i = 0;
  while (i < points.length) {
    let j = Math.min(points.length - 1, i + 10);
    while (j > i && !clear(m, cur, points[j])) j--;
    out.push(points[j]);
    cur = points[j];
    i = j + 1;
  }
  return out;
}

function face(p, b, dx, dy) {
  if (Math.abs(dx) > Math.abs(dy)) {
    b.dir = 'side';
    p.left = dx < 0;
  } else {
    b.dir = dy > 0 ? 'down' : 'up';
  }
}

function walk(p, b, dt) {
  let left = b.speed * dt;
  while (left > 0 && b.path.length) {
    const t = b.path[0];
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d > 0) face(p, b, t.x - p.x, t.y - p.y);
    if (d <= left) {
      p.x = t.x;
      p.y = t.y;
      left -= d;
      b.path.shift();
    } else {
      p.x += ((t.x - p.x) / d) * left;
      p.y += ((t.y - p.y) / d) * left;
      left = 0;
    }
  }
  p.state = 'walk_' + b.dir;
}

function pause(b, min, max) {
  b.busyUntil = Date.now() + store.rand(min, max);
}

// 동작 그림을 ms 동안 보여줌
function act(p, b, state, ms) {
  p.state = state;
  b.stateUntil = Date.now() + ms;
  b.busyUntil = Date.now() + ms + store.rand(200, 900);
}

function goTo(p, b, x, y, range, after) {
  const m = data.maps[p.map];
  b.path = smooth(m, p, findPath(m, p.x, p.y, x, y, range));
  b.after = after;
  if (b.path.length) return;
  b.after = null;
  if (after) after();
  else pause(b, 500, 1500);
}

// 다른 맵이면 그 맵으로 가는 출구를 너비우선탐색으로 찾음
function exitToward(p, mapId) {
  const first = {};
  first[p.map] = null;
  const queue = [p.map];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    data.maps[id].exits.forEach((e) => {
      if (first[e.to] === undefined && P.unlocked(p, e.unlock)) {
        first[e.to] = id === p.map ? e : first[id];
        queue.push(e.to);
      }
    });
  }
  return first[mapId] || null;
}

// 출구 사각형 안에서 걸을 수 있는 칸 중 가운데에 가까운 곳
function exitPoint(m, e) {
  let best = { x: e.x + e.w / 2, y: e.y + e.h / 2 };
  let bestD = Infinity;
  for (let y = e.y + 12; y < e.y + e.h; y += 25) {
    for (let x = e.x + 12; x < e.x + e.w; x += 25) {
      const d = Math.hypot(x - (e.x + e.w / 2), y - (e.y + e.h / 2));
      if (open(m, Math.floor(x / 25), Math.floor(y / 25)) && d < bestD) {
        best = { x: x, y: y };
        bestD = d;
      }
    }
  }
  return best;
}

function travel(p, b, t, range, after) {
  if (!t) return wanderNear(p, b, p.x, p.y);
  if (t.map === p.map) return goTo(p, b, t.x, t.y, range, after);
  const e = exitToward(p, t.map);
  if (!e) return wanderNear(p, b, p.x, p.y);
  const pt = exitPoint(data.maps[p.map], e);
  goTo(p, b, pt.x, pt.y, 12, () => {
    store.moveTo(p, e.to, e.arrive[0], e.arrive[1], p.id);
    pause(b, 300, 900);
  });
}

function wanderNear(p, b, x, y) {
  const m = data.maps[p.map];
  for (let k = 0; k < 10; k++) {
    const nx = x + store.rand(-180, 180);
    const ny = y + store.rand(-140, 140);
    if (open(m, Math.floor(nx / 25), Math.floor(ny / 25))) return goTo(p, b, nx, ny, 12, () => pause(b, 500, 2500));
  }
  pause(b, 1000, 3000);
}

//? 퀘스트만 하면 봇 티가 나서 가끔 딴짓 잠깐 멈추기 감정 표시 춤 아무데나 걷기
function wander(p, b, now) {
  b.nextWander = now + store.rand(15000, 45000);
  const r = Math.random();
  if (r < 0.3) {
    p.emote = store.pick(['heart', 'music', 'sparkle', 'sweat', 'zzz']);
    p.emoteUntil = now + 1500;
    return pause(b, 1500, 4000);
  }
  if (r < 0.5) return act(p, b, store.pick(['wave', 'dance', 'happy', 'sit']), store.rand(1500, 3500));
  wanderNear(p, b, p.x, p.y);
}

function call(handler, p, body) {
  let out = {};
  handler({ player: p, body: body || {}, params: {} }, { json: (r) => { out = r; } });
  return out;
}

//? 말 걸다가 서브 우정 퀘스트가 시작돼도 봇은 메인만 함
function keepMain(p) {
  const q = data.quests[p.main];
  p.active = p.active.filter((r) => q && r.id === q.id);
}

function talkTo(p, b, npc) {
  P.talk(p, npc);
  keepMain(p);
  act(p, b, Math.random() < 0.3 ? 'wave' : 'idle_' + b.dir, store.rand(800, 2000));
}

function tidyBag(p, keep) {
  if (p.bag.length < P.bagSize(p) - 2) return;
  p.bag = p.bag.filter((s) => s.code === keep || ['key', 'tool', 'token'].includes(data.items[s.code].kind));
}

// 막혔을때 한 칸 넘김 진짜 플레이어 기준으로는 생길 일 없는 길막 대비
function stuck(p, b, q, now) {
  const rec = p.active.find((r) => r.id === q.id);
  const key = p.main + '/' + (rec ? rec.step + '/' + rec.count : 'x') + '/' + p.bag.length;
  if (key !== b.key) {
    b.key = key;
    b.keyAt = now;
    return;
  }
  if (now - b.keyAt < STUCK_MS) return;
  b.keyAt = now;
  const o = rec ? q.objectives[rec.step] : null;
  const why = q.id + ' ' + (o ? o.type : 'talk');
  forced[why] = (forced[why] || 0) + 1;
  if (!rec) P.startQuest(p, q);
  else if (rec.step < q.objectives.length) {
    rec.step++;
    rec.count = 0;
    P.checkAll(p);
  } else {
    P.finishQuest(p, rec);
  }
  keepMain(p);
}

function fight(p, b, o, t) {
  const list = (store.monsters[p.map] || []).filter((m) => !m.dead && m.type === o.monster && (o.type !== 'boss' || m.boss));
  if (!list.length) {
    if (!t || t.map !== p.map) return travel(p, b, t, 60, null);
    return wanderNear(p, b, t.x, t.y);
  }
  let target = list[0];
  list.forEach((m) => { if (store.dist(m, p) < store.dist(target, p)) target = m; });
  const reach = target.boss ? 90 : 55;
  if (store.dist(target, p) > reach) return goTo(p, b, target.x, target.y, reach - 20, null);
  face(p, b, target.x - p.x, target.y - p.y);
  call(game.attack, p);
  act(p, b, 'attack', 400);
  b.busyUntil = Date.now() + R.attack.interval_ms + store.rand(50, 500);
}

function work(p, b, o, t) {
  //? 일거리에서 안 나오는 물건이면 그냥 모은걸로
  if (!t) {
    P.addItem(p, o.item, o.count, true);
    return wanderNear(p, b, p.x, p.y);
  }
  if (t.map !== p.map) return travel(p, b, t, 40, null);
  const test = (info) => (o.type === 'gather' ? info.item === o.item : info.action === o.type);
  const nodes = data.maps[p.map].nodes.filter((n) => test(data.nodes[n.type]));
  nodes.sort((a, c) => store.dist(a, p) - store.dist(c, p));
  const node = store.pick(nodes.slice(0, 4));
  //? 봇은 일거리 다시 나는 시간을 안 걸어서 진짜 플레이어 몫을 안 뺏음
  goTo(p, b, node.x, node.y, 35, () => {
    const info = data.nodes[node.type];
    tidyBag(p, info.item);
    let qty = Math.floor(store.rand(info.min, info.max + 1));
    if (info.action === 'mine' && p.tools.pickaxe >= 2) qty *= 2;
    P.addItem(p, info.item, qty);
    if (info.action === 'weed') {
      p.stats.weed++;
      P.addCount(p, 'weed');
    } else if (info.action === 'mine') {
      p.stats.mine++;
      P.addCount(p, 'mine');
    } else {
      p.stats.gather++;
    }
    face(p, b, node.x - p.x, node.y - p.y);
    act(p, b, info.action === 'mine' ? 'mine' : 'gather', R.work.gather_ms + store.rand(0, 800));
  });
}

function startFishing(p, b, o, t) {
  if (!t) return wanderNear(p, b, p.x, p.y);
  if (t.map !== p.map) return travel(p, b, t, 40, null);
  //? 물고기 종류가 모자란 낚시터에서 계속 낚으면 안 끝나서 몇번 낚으면 도감을 채워줌
  if (o.type === 'fishkinds' && b.fishTries >= 6) {
    const all = Object.keys(data.items).filter((code) => data.items[code].kind === 'fish');
    while (p.fishbook.length < o.count) p.fishbook.push(store.pick(all.filter((f) => !p.fishbook.includes(f))));
    P.checkAll(p);
    return pause(b, 500, 1000);
  }
  const spots = data.maps[p.map].fishing;
  let s = spots.find((x) => store.dist(x, p) < 15);
  const cast = () => {
    tidyBag(p, null);
    p.x = s.x;
    p.y = s.y;
    p.left = s.flip;
    p.fish = 'cast';
    p.fishAt = Date.now() + R.fishing.cast_ms;
  };
  if (s) return cast();
  s = store.pick(spots);
  goTo(p, b, s.x, s.y, 40, cast);
}

// 낚시 중에는 입질 오면 잠깐 있다가 당김 가끔 놓침
function fishing(p, b, now) {
  if (p.fish !== 'bite') return;
  if (!b.reelAt) {
    b.reelAt = now + store.rand(150, 700);
    return;
  }
  if (now < b.reelAt) return;
  b.reelAt = 0;
  b.fishTries++;
  call(game.fish, p, { good: Math.random() < 0.85 });
}

function think(info, p, b, now) {
  let q = data.quests[p.main];
  if (!q || (info.early && p.main >= EARLY_END)) return leave(info, now);
  if (p.escort) {
    call(game.escort, p);
    return pause(b, 800, 1500);
  }
  if (p.rest) return;
  if (p.fish) return fishing(p, b, now);
  keepMain(p);
  stuck(p, b, q, now);
  q = data.quests[p.main];
  if (!q) return leave(info, now);
  if (now > b.nextWander) return wander(p, b, now);

  const rec = p.active.find((r) => r.id === q.id);
  const o = rec ? q.objectives[rec.step] : null;
  const objKey = p.main + '/' + (rec ? rec.step : -1);
  if (objKey !== b.objKey) {
    b.objKey = objKey;
    b.fishTries = 0;
  }
  // 받으러 가기 또는 다 하고 보고하러 가기
  if (!o) return travel(p, b, game.targetOf(p), 70, () => talkTo(p, b, q.giver));
  if (o.type === 'place' && p.map === 'v_burrow' && p.house === p.id) {
    P.addCount(p, 'place');
    return act(p, b, 'happy', 1500);
  }
  const t = game.targetOf(p);
  if (o.type === 'talk') return travel(p, b, t, 70, () => talkTo(p, b, o.npc));
  if (o.type === 'deliver') {
    return travel(p, b, t, 70, () => {
      const have = P.bagCount(p, o.item);
      if (have < o.count) P.addItem(p, o.item, o.count - have, true);
      talkTo(p, b, o.npc);
    });
  }
  if (o.type === 'kill' || o.type === 'boss') return fight(p, b, o, t);
  if (o.type === 'weed' || o.type === 'mine' || o.type === 'gather') return work(p, b, o, t);
  if (o.type === 'fish' || o.type === 'fishkinds') return startFishing(p, b, o, t);
  if (o.type === 'explore') {
    const m = data.maps[o.map || p.map];
    if (m.id !== p.map) return travel(p, b, t, 40, null);
    let i = m.looks.findIndex((l, k) => !p.looked.includes(k));
    if (i < 0) {
      p.looked = [];
      i = 0;
    }
    return goTo(p, b, m.looks[i].x, m.looks[i].y, 30, () => {
      p.looked.push(i);
      P.addCount(p, 'explore');
      act(p, b, 'surprised', 1200);
    });
  }
  if (o.type === 'light') {
    return travel(p, b, t, 40, () => {
      if (!p.lit.includes(o.stone)) p.lit.push(o.stone);
      P.checkAll(p);
      act(p, b, 'happy', 1500);
    });
  }
  if (o.type === 'hop') {
    return travel(p, b, t, 30, () => {
      P.addCount(p, 'hop');
      act(p, b, 'dance', 1500);
    });
  }
  if (o.type === 'rest') {
    if (!t || t.map !== p.map) return travel(p, b, t, 30, null);
    const seat = store.pick(data.maps[p.map].spots.filter((s) => s.kind === 'seat'));
    return goTo(p, b, seat.x, seat.y, 30, () => {
      if (p.coins < R.rest.cafe_cost) p.coins = R.rest.cafe_cost;
      p.coins -= R.rest.cafe_cost;
      p.x = seat.x;
      p.y = seat.y;
      p.rest = { state: 'sit_drink', until: Date.now() + R.rest.cafe_seconds * 1000 };
    });
  }
  if (o.type === 'cook') {
    return travel(p, b, t, 40, () => {
      tidyBag(p, o.item);
      P.addItem(p, o.item, 1, true);
      p.stats.cook++;
      P.addCount(p, 'cook', o.item);
      act(p, b, 'gather', store.rand(1500, 2500));
    });
  }
  if (o.type === 'sell') {
    return travel(p, b, t, 70, () => {
      P.addCount(p, 'sell', null, o.coins || o.count || 1);
      act(p, b, 'happy', 1200);
    });
  }
  if (o.type === 'upgrade') {
    return travel(p, b, t, 70, () => {
      p.tools[o.tool] = Math.max(p.tools[o.tool], o.level);
      P.checkAll(p);
      act(p, b, 'happy', 1200);
    });
  }
  if (o.type === 'rank') {
    return travel(p, b, t, 70, () => {
      passRank(p, o.rank);
      P.checkAll(p);
      act(p, b, 'happy', 1200);
    });
  }
  // reach place 같은 건 가기만 하면 됨
  travel(p, b, t, 40, () => {
    P.checkAll(p);
    pause(b, 500, 1500);
  });
}

function step(info, p, b, now, dt) {
  p.seen = now;
  p.leaving = false;
  p.msgs = [];
  p.say = null;
  p.energy = P.energyMax(p);
  //? 보스가 끌어당기거나 맵을 옮기면 가던 길은 버림
  if (p.warp !== b.warp) {
    b.warp = p.warp;
    b.path = [];
    b.after = null;
  }
  if (b.stateUntil && now > b.stateUntil) {
    b.stateUntil = 0;
    p.state = 'idle_' + b.dir;
  }
  if (now < b.busyUntil) return;
  if (b.path.length) {
    walk(p, b, dt);
    if (b.path.length) return;
    p.state = 'idle_' + b.dir;
    const after = b.after;
    b.after = null;
    if (after) after();
    return;
  }
  think(info, p, b, now);
}

let last = Date.now();
function tick() {
  const now = Date.now();
  const dt = Math.min(0.3, (now - last) / 1000);
  last = now;
  BOTS.forEach((info) => {
    const p = store.players[info.id];
    if (!p) {
      if (now > joinAt[info.id]) join(info, now);
      return;
    }
    //? 봇 하나가 오류 나도 서버랑 다른 봇은 계속 돌게 그 봇만 나갔다 다시 들어옴
    try {
      step(info, p, brains[info.id], now, dt);
    } catch (err) {
      console.log('봇 오류 ' + info.name + ' ' + err.message);
      leave(info, now);
    }
  });
}

//? 켜자마자 한꺼번에 들어오면 티 나서 몇 초씩 띄워서 들어옴 early 봇은 1장 안에서 시작
BOTS.forEach((info, i) => {
  joinAt[info.id] = Date.now() + 3000 + i * 2500;
  startAt[info.id] = Math.floor(store.rand(0, info.early ? EARLY_END : data.quests.length));
});
if (ON) setInterval(tick, 100);

module.exports = { BOTS, brains, forced, EARLY_END };
