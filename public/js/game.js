const $ = (id) => document.getElementById(id);
const world = $('world');
let INIT = null;
let MAP = null;
let me = null;
let warpSeq = 0;
let warping = false;
const keys = {};
let others = {};
let mons = {};
let nodeEls = {};
let npcs = [];
let ringEl = null;
let lookEls = [];
let exitEls = [];
let dotEls = [];
let hintEl = null;
let drops = '';
let emptyNodes = [];
let bag = [];
let questJson = '';
let picked = null;
let goals = [];
let looked = [];
let guide = null;
let openExits = [];
let energyFull = true;
let fish = null;
let pose = null;
let action = null;
let actionUntil = 0;
let lastEnergy = null;
let dialog = null;
let afterDialog = null;
let escortAfter = false;
let lastChat = 0;
let chatReady = false;
let reelStart = 0;
let reelGreen = 0;
let lastFrame = 0;
let lastPathAt = 0;
let talkLockUntil = 0;
let safeX = 0;
let safeY = 0;

function make(tag, cls, parent) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  (parent || world).appendChild(e);
  return e;
}

async function api(url, body, method) {
  if (!method) method = body ? 'POST' : 'GET';
  const res = await fetch(url, { method: method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (res.redirected) {
    alert('다른 곳에서 접속했거나 로그인이 풀렸어요');
    location.href = res.url;
    return {};
  }
  return res.json();
}

function toast(text) {
  const e = make('div', '', $('toasts'));
  e.textContent = text;
  setTimeout(() => e.remove(), 2500);
}

function floatText(text, x, y) {
  const e = make('div', 'float');
  e.textContent = text;
  e.style.left = x + 'px';
  e.style.top = y - 70 + 'px';
  setTimeout(() => e.remove(), 800);
}

function isWall(x, y) {
  const row = MAP.walls[Math.floor(y / 25)];
  return !row || row[Math.floor(x / 25)] !== '0';
}

function placeImg(img, src, w, h, x, y, flat) {
  img.src = src;
  img.style.cssText = `left:${x - w / 2}px;top:${y - h}px;width:${w}px;height:${h}px;z-index:${flat ? 0 : Math.round(y)}`;
}

function drawProp(id, x, y, s, flip, z) {
  const info = INIT.props[id];
  if (!info) return null;
  const img = make('img', 'prop');
  placeImg(img, `${ASSETS}${info.dir || 'props'}/${id}.png`, info.w * s, info.h * s, x, y, info.flat);
  if (!info.flat) img.style.zIndex = Math.round(z || y);
  if (flip) img.style.transform = 'scaleX(-1)';
  return img;
}

//! 그림 다 받기 전엔 화면 안띄움 맵 옮길때도
function preload(urls) {
  document.body.classList.remove('ready');
  let done = 0;
  $('loadBar').style.width = '0%';
  return Promise.all(urls.map((url) => new Promise((resolve) => {
    const img = new Image();
    img.onload = resolve;
    img.onerror = resolve;
    img.src = url;
  }).then(() => {
    done++;
    $('loadBar').style.width = (done / urls.length) * 100 + '%';
  })));
}

// TODO : 몬스터가 떨구는 아이템 아이콘도 미리 받기
function mapImages(r) {
  const urls = [];
  const add = (url) => { if (!urls.includes(url)) urls.push(url); };
  add(ASSETS + r.map.ground);
  add(ASSETS + 'preview/' + r.map.id + '.jpg');
  add(ASSETS + 'props/ringstone_on.png');
  r.map.props.forEach((p) => { if (INIT.props[p.id]) add(`${ASSETS}${INIT.props[p.id].dir || 'props'}/${p.id}.png`); });
  r.furniture.forEach((f) => add(`${ASSETS}furniture/${f.code}.png`));
  r.map.nodes.forEach((n) => {
    add(`${ASSETS}nodes/${n.type}.png`);
    if (INIT.nodes[n.type].after) add(`${ASSETS}nodes/${INIT.nodes[n.type].after}.png`);
  });
  const sheets = ['p_white', 'p_brown', 'p_cream', 'p_gray', 'p_pink'];
  r.npcs.forEach((n) => sheets.push(n.id));
  r.map.zones.forEach((z) => sheets.push(z.monster));
  if (r.map.boss) sheets.push(r.map.boss.monster);
  sheets.forEach((id) => {
    const s = INIT.sheets[id];
    add(`${ASSETS}${s.dir}/${s.id}.png`);
    if (s.shadow) add(ASSETS + s.shadow.sheet);
  });
  ['idle', 'happy', 'sad', 'surprised', 'angry'].forEach((face) => {
    add(`${ASSETS}faces/p_${me.fur}_${face}.png`);
    r.npcs.forEach((n) => add(`${ASSETS}faces/${n.id}_${face}.png`));
  });
  ['e_sparkle', 'mark_new', 'mark_done', 'arrow', 'lock', 'e_heart', 'e_music', 'e_sweat', 'e_anger', 'e_zzz'].forEach((u) => add(`${ASSETS}ui/${u}.png`));
  return urls;
}

// 캐릭터는 시트 한칸을 div 배경으로 잘라서 그림
function makeActor(sheetId, name) {
  const s = INIT.sheets[sheetId];
  const a = { s: s, x: 0, y: 0, tx: 0, ty: 0, state: '', left: false, t0: 0, wear: {}, wearEls: {} };
  a.el = make('div', 'actor');
  a.el.innerHTML = '<div class="warn"></div><div class="shadow"></div><div class="body"><div class="frame"></div></div>'
    + '<div class="name"></div><div class="hp"><div></div></div><div class="bubble"></div><img class="emote"><img class="mark">';
  const parts = a.el.children;
  a.warn = parts[0];
  a.shadow = parts[1];
  a.body = parts[2];
  a.frame = a.body.firstChild;
  a.hp = parts[4];
  a.bubble = parts[5];
  a.emote = parts[6];
  a.mark = parts[7];
  //? 시트 칸 아래쪽 반쯤에 몸이 있어서 이름표는 그 위
  a.head = -s.ay * s.scale * 0.55;
  parts[3].textContent = name || '';
  parts[3].style.top = a.head - 16 + 'px';
  a.hp.style.top = a.head - 4 + 'px';
  a.bubble.style.top = a.head - 40 + 'px';
  a.emote.style.top = a.head - 46 + 'px';
  a.mark.style.top = a.head - 50 + 'px';
  a.frame.style.cssText = `left:${-s.ax}px;top:${-s.ay}px;width:${s.cw}px;height:${s.ch}px;background-image:url(${ASSETS}${s.dir}/${s.id}.png)`;
  if (s.shadow) {
    const sh = s.shadow;
    a.shadow.style.cssText = `left:${-sh.ox}px;top:${-sh.oy}px;width:${sh.cw}px;height:${sh.ch}px;background-image:url(${ASSETS}${sh.sheet})`;
  }
  return a;
}

function setState(a, state) {
  if (!a.s.states[state]) state = Object.keys(a.s.states)[0];
  if (a.state !== state) {
    a.state = state;
    a.t0 = Date.now();
  }
}

function drawActor(a, now) {
  const s = a.s;
  const st = s.states[a.state];
  let f = Math.floor(((now - a.t0) / 1000) * st.fps);
  if (st.loop) f = f % st.frames;
  else f = Math.min(f, st.frames - 1);
  a.el.style.transform = `translate(${a.x}px,${a.y}px)`;
  a.el.style.zIndex = Math.round(a.y);
  a.frame.style.backgroundPosition = `${-f * s.cw}px ${-st.row * s.ch}px`;
  a.body.style.transform = `scale(${a.left ? -s.scale : s.scale},${s.scale})`;
  if (s.shadow) {
    //? 그림자는 안뒤집고 옆칸을 씀
    const col = a.left ? f + s.shadow.mirror_col : f;
    a.shadow.style.backgroundPosition = `${-col * s.shadow.cw}px ${-st.row * s.shadow.ch}px`;
  }
  if (s.heads) drawWear(a, st, f);
}

// 옷은 머리 위치 기준으로 얹음
function drawWear(a, st, f) {
  const s = a.s;
  const D = s.head_r * 2;
  for (const slot in a.wear) {
    if (!a.wearEls[slot]) a.wearEls[slot] = make('img', 'wear', a.body);
    const img = a.wearEls[slot];
    const w = INIT.wearables[a.wear[slot]];
    const v = w && st.view !== 'none' ? w.views[st.view] : null;
    const head = s.heads[a.state] ? s.heads[a.state][f] : null;
    if (!v || !head) {
      img.style.display = 'none';
      continue;
    }
    img.src = ASSETS + v.img;
    img.style.display = 'block';
    img.style.width = v.w * D + 'px';
    img.style.left = -s.ax + head[0] + v.x * D + 'px';
    img.style.top = -s.ay + head[1] + v.y * D + 'px';
    img.style.transform = `scaleX(${v.mirror ? -1 : 1}) translate(-50%,-50%)`;
    img.style.zIndex = v.behind ? -1 : 1;
  }
}

function setWear(a, wear) {
  const now = {};
  for (const slot in wear) if (wear[slot]) now[slot] = wear[slot];
  for (const slot in a.wearEls) {
    if (!now[slot]) {
      a.wearEls[slot].remove();
      delete a.wearEls[slot];
    }
  }
  a.wear = now;
}

function say(a, text) {
  a.bubble.innerHTML = '';
  make('span', '', a.bubble).textContent = text;
  clearTimeout(a.bubbleTimer);
  a.bubbleTimer = setTimeout(() => { a.bubble.innerHTML = ''; }, 3000);
}

function setEmote(a, emote) {
  a.emote.style.display = emote ? 'block' : 'none';
  if (emote) a.emote.src = ASSETS + 'ui/e_' + emote + '.png';
}

function setMark(a, mark) {
  a.mark.style.display = mark ? 'block' : 'none';
  if (mark === '!') a.mark.src = ASSETS + 'ui/mark_new.png';
  if (mark === '?') a.mark.src = ASSETS + 'ui/mark_done.png';
}

// 다른 토끼랑 몬스터 같이 씀
function syncGroup(group, list, create) {
  const seen = {};
  list.forEach((o) => {
    let a = group[o.id];
    if (!a) {
      a = create(o);
      a.x = o.x;
      a.y = o.y;
      group[o.id] = a;
    }
    a.tx = o.x;
    a.ty = o.y;
    a.left = o.left;
    setState(a, o.state);
    setWear(a, o.wear);
    setEmote(a, o.emote);
    if (o.max) {
      a.hp.style.display = 'block';
      a.hp.firstChild.style.width = Math.max(0, (o.hp / o.max) * 100) + '%';
    }
    const r = o.range || 0;
    a.warn.style.cssText = `display:${o.warn && r ? 'block' : 'none'};width:${r * 2}px;height:${r * 2}px;left:${-r}px;top:${-r}px`;
    if (o.warn && a.lastWarn !== o.warn) toast('보스: ' + o.warn + '!');
    a.lastWarn = o.warn;
    seen[o.id] = true;
  });
  for (const id in group) {
    if (!seen[id]) {
      group[id].el.remove();
      delete group[id];
    }
  }
}

async function loadMap() {
  const r = await api('/game/map');
  //? 맵 모양은 data 파일에 있어서 복사해서 씀. 침대 자리를 더해도 원본은 그대로 남음
  r.map = JSON.parse(JSON.stringify(INIT.maps[r.id]));
  await preload(mapImages(r));
  MAP = r.map;
  MAP.house = r.house;
  MAP.spots = MAP.spots.concat(r.beds);
  world.innerHTML = '';
  others = {};
  mons = {};
  nodeEls = {};
  ringEl = null;
  drops = '';
  emptyNodes = [];
  lastChat = 0;
  chatReady = false;
  guide = null;
  $('chatLog').innerHTML = '';
  world.style.width = MAP.w + 'px';
  world.style.height = MAP.h + 'px';
  world.style.backgroundImage = `url(${ASSETS}${MAP.ground})`;

  MAP.props.forEach((p) => {
    const img = drawProp(p.id, p.x, p.y, p.s || 1, p.flip, p.z);
    if (p.id === 'ringstone_off') ringEl = img;
  });
  r.furniture.forEach((f) => drawProp(f.code, f.x, f.y, 1, false, f.y));
  drawRing(r.lit);
  MAP.nodes.forEach((n) => {
    nodeEls[n.n] = make('img', 'prop');
    drawNode(n, true);
  });
  lookEls = MAP.looks.map((l) => {
    const img = make('img', 'look');
    img.src = ASSETS + 'ui/e_sparkle.png';
    img.style.left = l.x + 'px';
    img.style.top = l.y + 'px';
    img.style.display = 'none';
    return img;
  });
  exitEls = MAP.exits.map(makeExit);
  dotEls = [];
  for (let i = 0; i < 30; i++) dotEls.push(make('div', 'dot'));
  hintEl = make('div', 'hint');
  npcs = r.npcs.map((n) => {
    const a = makeActor(n.id, INIT.npcNames[n.id]);
    a.id = n.id;
    a.x = n.x;
    a.y = n.y;
    setState(a, 'idle_down');
    return a;
  });
  me.actor = makeActor('p_' + me.fur, me.name);
  setState(me.actor, 'idle_down');
  $('hudFace').src = `${ASSETS}faces/p_${me.fur}_idle.png`;
  $('mapImg').src = ASSETS + 'preview/' + MAP.id + '.jpg';
  const t = MAP.tint;
  $('tint').style.background = t ? `rgba(${t[0]},${t[1]},${t[2]},${t[3]})` : 'none';
  toast(MAP.name);
}

function makeExit(e) {
  const el = make('div', 'exit');
  el.innerHTML = `<img class="arrow" src="${ASSETS}ui/arrow.png"><span></span><img class="lock" src="${ASSETS}ui/lock.png">`;
  el.children[1].textContent = e.label;
  let x = e.x + e.w / 2;
  let y = e.y + e.h / 2;
  let turn = 180;
  if (e.x <= 0) {
    turn = -90;
    x = e.x + e.w + 30;
  } else if (e.x + e.w >= MAP.w) {
    turn = 90;
    x = e.x - 30;
  } else if (e.y <= 0) {
    turn = 0;
    y = e.y + e.h + 30;
  } else if (e.y + e.h >= MAP.h) {
    y = e.y - 60;
  } else {
    y = e.y - 40;
  }
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  el.children[0].style.transform = `rotate(${turn}deg)`;
  return el;
}

function drawNode(n, ready) {
  const img = nodeEls[n.n];
  const type = ready ? n.type : INIT.nodes[n.type].after;
  if (!type) {
    img.style.display = 'none';
    return;
  }
  const size = INIT.nodeSizes[type];
  placeImg(img, `${ASSETS}nodes/${type}.png`, size.w, size.h, n.x, n.y, !ready);
}

function drawRing(lit) {
  if (ringEl && MAP.ringstone && lit.includes(MAP.ringstone.n)) ringEl.src = ASSETS + 'props/ringstone_on.png';
}

// 0.2초마다 서버랑 주고받음
async function sync() {
  const a = me.actor;
  const r = await api('/game/sync', { x: Math.round(a.x), y: Math.round(a.y), state: a.state, left: a.left, warp: warpSeq, chat: lastChat, v: 2 });
  if (!r.me) return;
  const m = r.me;
  //! 서버가 자리 옮기면 맵이든 좌표든 따라감
  if (m.warp !== warpSeq) {
    warpSeq = m.warp;
    if (m.map !== MAP.id) await loadMap();
    me.actor.x = m.x;
    me.actor.y = m.y;
    document.body.classList.add('ready');
  }
  if (lastEnergy !== null && m.energy < lastEnergy && !pose && Date.now() > actionUntil) playAction('hurt', 300);
  lastEnergy = m.energy;
  energyFull = m.energy >= m.energyMax;
  if (m.fish === 'bite' && fish !== 'bite') startReel();
  fish = m.fish;
  pose = m.pose;
  //? 가방 퀘스트 옷 같은 건 바뀔때만 옴 안 오면 전에 받은 걸 그대로 씀
  if (m.goals) goals = m.goals;
  if (m.looked) looked = m.looked;
  guide = r.guide;
  openExits = r.open;
  if (m.wear) setWear(me.actor, m.wear);
  setEmote(me.actor, m.emote);
  if (m.lit) drawRing(m.lit);
  drawHud(m, r.online);
  if (m.quests) drawQuests(m.quests);
  drawLooks();
  drawPlaceHelp();
  exitEls.forEach((el, i) => el.classList.toggle('locked', !openExits[i]));
  npcs.forEach((n) => setMark(n, r.marks[n.id]));
  if (m.say && m.say.length) showDialog(m.say);
  m.msgs.forEach(toast);
  if (m.bag) {
    bag = m.bag;
    drawBag();
  }
  $('bagTitle').textContent = `가방 (${bag.length} / ${m.bagSize})`;
  syncGroup(others, r.players, (o) => makeActor('p_' + o.fur, o.name));
  syncGroup(mons, r.monsters, (o) => makeActor(o.type, ''));
  drawDrops(r.drops);
  drawChats(r.chats);
  if (JSON.stringify(r.empty) !== JSON.stringify(emptyNodes)) {
    emptyNodes = r.empty;
    MAP.nodes.forEach((n) => drawNode(n, !emptyNodes.includes(String(n.n))));
  }
}

function drawDrops(list) {
  if (JSON.stringify(list) === drops) return;
  drops = JSON.stringify(list);
  document.querySelectorAll('.drop').forEach((e) => e.remove());
  list.forEach((d) => {
    const img = make('img', 'drop');
    img.src = ASSETS + INIT.items[d.code].icon;
    img.style.left = d.x + 'px';
    img.style.top = d.y + 'px';
    img.style.zIndex = Math.round(d.y);
  });
}

function drawChats(list) {
  list.forEach((c) => {
    lastChat = c.id;
    make('div', '', $('chatLog')).textContent = c.name + ': ' + c.text;
    const a = c.pid === INIT.me.id ? me.actor : others[c.pid];
    if (a && chatReady) say(a, c.text);
  });
  chatReady = true;
  const log = $('chatLog');
  while (log.children.length > 6) log.firstChild.remove();
}

const KIND_NAMES = { main: '메인', side: '서브', friend: '우정', board: '의뢰' };
function drawQuests(list) {
  if (JSON.stringify(list) === questJson) return;
  const first = questJson === '';
  questJson = JSON.stringify(list);
  const box = $('questList');
  box.innerHTML = '';
  if (!list.length) make('div', 'q', box).textContent = '모든 퀘스트를 마쳤어요';
  list.forEach((q, i) => {
    let cls = 'q ' + q.kind;
    if (i > 0) cls += ' mini';
    if (q.ready) cls += ' ready';
    if (!first) cls += ' flash';
    const row = make('div', cls, box);
    const text = q.ready ? '완료! ' + q.text : q.text;
    if (i > 0) {
      row.title = q.title;
      row.innerHTML = `<span class="kind">${KIND_NAMES[q.kind]}</span>`;
      make('span', '', row).textContent = text;
      return;
    }
    row.innerHTML = `<b><span class="kind">${KIND_NAMES[q.kind]}</span>${q.title}</b>`;
    make('span', '', row).textContent = text;
    if (q.tip) make('small', 'tip', row).textContent = q.tip;
  });
}

let placeTold = '';
function drawPlaceHelp() {
  const here = hasGoal('place') && MAP.id === 'v_burrow' && MAP.house === INIT.me.id;
  $('bagBtn').classList.toggle('pulse', here);
  if (here && placeTold !== MAP.id + warpSeq) {
    placeTold = MAP.id + warpSeq;
    toast('가방(I)을 열고 가구를 골라 [여기 놓기]를 누르세요');
  }
}

function hasGoal(type) {
  return goals.some((g) => g.type === type && (!g.map || g.map === MAP.id));
}

function drawLooks() {
  lookEls.forEach((img, i) => {
    img.style.display = hasGoal('explore') && !looked.includes(i) ? 'block' : 'none';
  });
}

function drawHud(m, online) {
  $('lv').textContent = `${me.name}  Lv.${m.level}  (접속 ${online}명)`;
  $('expBar').style.width = Math.min(100, ((m.exp - m.expPrev) / (m.expNeed - m.expPrev)) * 100) + '%';
  $('energyBar').style.width = (m.energy / m.energyMax) * 100 + '%';
  $('energyText').textContent = `기운 ${m.energy} / ${m.energyMax}`;
  $('coins').textContent = `${m.coins} 코인`;
}

async function syncLoop() {
  try {
    await sync();
  } catch (err) {
    console.log(err);
  }
  setTimeout(syncLoop, 200);
}

// A* 길찾기 벽칸 25px 기준
function findPath(sx, sy, tx, ty) {
  const W = MAP.walls[0].length;
  const H = MAP.walls.length;
  const start = Math.floor(sy / 25) * W + Math.floor(sx / 25);
  const goal = Math.floor(ty / 25) * W + Math.floor(tx / 25);
  const gx = goal % W;
  const gy = Math.floor(goal / W);
  const open = [start];
  const g = {};
  const from = {};
  const closed = {};
  g[start] = 0;
  const guess = (k) => Math.max(Math.abs((k % W) - gx), Math.abs(Math.floor(k / W) - gy));
  const free = (x, y) => MAP.walls[y][x] === '0' || y * W + x === goal;
  while (open.length) {
    let best = 0;
    for (let i = 1; i < open.length; i++) if (g[open[i]] + guess(open[i]) < g[open[best]] + guess(open[best])) best = i;
    const cur = open.splice(best, 1)[0];
    if (cur === goal) break;
    closed[cur] = true;
    const cx = cur % W;
    const cy = Math.floor(cur / W);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        const k = ny * W + nx;
        if ((dx || dy) && nx >= 0 && ny >= 0 && nx < W && ny < H && !closed[k]) {
          //? 대각선은 양옆 비었을때만 안그러면 벽 모서리 뚫음
          const ok = free(nx, ny) && (!dx || !dy || (free(cx + dx, cy) && free(cx, cy + dy)));
          let cost = g[cur] + 1;
          if (dx && dy) cost = g[cur] + 1.4;
          if (ok && (g[k] === undefined || cost < g[k])) {
            if (g[k] === undefined) open.push(k);
            g[k] = cost;
            from[k] = cur;
          }
        }
      }
    }
  }
  if (from[goal] === undefined) return [];
  const path = [];
  for (let k = goal; k !== start; k = from[k]) path.push({ x: (k % W) * 25 + 12, y: Math.floor(k / W) * 25 + 12 });
  return path.reverse();
}

// 0.5초마다 다시 찾고 점은 3칸마다
function drawGuide(now) {
  if (now - lastPathAt < 500) return;
  lastPathAt = now;
  const a = me.actor;
  let path = [];
  if (guide && Math.hypot(guide.x - a.x, guide.y - a.y) > 50) path = findPath(a.x, a.y, guide.x, guide.y);
  dotEls.forEach((dot, i) => {
    const p = path[i * 3 + 2];
    dot.style.display = p ? 'block' : 'none';
    if (p) {
      dot.style.left = p.x + 'px';
      dot.style.top = p.y + 'px';
    }
  });
}

function playAction(name, ms) {
  action = name;
  actionUntil = Date.now() + ms;
}

function busy() {
  return dialog || pose || !$('bag').hidden || !$('mapView').hidden || document.activeElement === $('chatInput');
}

function moveMe(dt, now) {
  const a = me.actor;
  let dx = 0;
  let dy = 0;
  if (!busy()) {
    if (keys.ArrowLeft || keys.KeyA) dx--;
    if (keys.ArrowRight || keys.KeyD) dx++;
    if (keys.ArrowUp || keys.KeyW) dy--;
    if (keys.ArrowDown || keys.KeyS) dy++;
  }
  if (dx || dy) {
    const len = Math.hypot(dx, dy);
    const step = INIT.rules.move_speed * dt;
    const nx = a.x + (dx / len) * step;
    const ny = a.y + (dy / len) * step;
    if (!isWall(nx, a.y)) a.x = nx;
    if (!isWall(a.x, ny)) a.y = ny;
    if (dx) me.dir = 'side';
    else if (dy < 0) me.dir = 'up';
    else me.dir = 'down';
    if (dx) a.left = dx < 0;
    action = null;
    checkExit();
  }
  if (pose) setState(a, pose);
  else if (action && now < actionUntil) setState(a, action);
  else setState(a, (dx || dy ? 'walk_' : 'idle_') + me.dir);
}

// 잠긴 출구면 들어오기 전 자리로 돌려놓음
function checkExit() {
  const a = me.actor;
  const ex = MAP.exits.find((e) => a.x >= e.x && a.x <= e.x + e.w && a.y >= e.y && a.y <= e.y + e.h);
  if (!ex) {
    safeX = a.x;
    safeY = a.y;
    return;
  }
  if (warping) return;
  warping = true;
  api('/game/warp', { to: ex.to, x: Math.round(a.x), y: Math.round(a.y) }).then((r) => {
    if (!r.ok) {
      if (r.msg) toast(r.msg);
      a.x = safeX;
      a.y = safeY;
    }
    setTimeout(() => { warping = false; }, 1000);
  });
}

//? 막대 속도 초록 칸 넓이 입질 시간은 rules 의 fishing 값을 씀
function startReel() {
  const f = INIT.rules.fishing;
  reelStart = Date.now();
  reelGreen = 10 + Math.random() * (80 - f.green_pct);
  $('reelGreen').style.left = reelGreen + '%';
  $('reelGreen').style.width = f.green_pct + '%';
}

//! 막대는 입질을 본 순간부터 정해진 시간만 보여줌 서버는 지연만큼 더 기다려 주니까 보이는 동안 누르면 인정됨
function reeling(now) {
  return fish === 'bite' && now - reelStart < INIT.rules.fishing.bite_window_ms;
}

function reelPos(now) {
  const t = ((now - reelStart) / INIT.rules.fishing.reel_sweep_ms) % 2;
  if (t < 1) return t * 100;
  return (2 - t) * 100;
}

function drawHint() {
  const t = nearest();
  if (!t || pose || dialog) {
    hintEl.style.display = 'none';
    return;
  }
  let top = t.obj.y - 34;
  if (t.kind === 'talk') top = t.obj.y + t.obj.head - 40;
  hintEl.style.display = 'block';
  hintEl.textContent = 'E  ' + t.label;
  hintEl.style.left = t.obj.x + 'px';
  hintEl.style.top = top + 'px';
}

function frame() {
  const now = Date.now();
  const dt = Math.min(0.05, (now - (lastFrame || now)) / 1000);
  lastFrame = now;
  if (MAP) {
    moveMe(dt, now);
    const k = Math.min(1, dt * 10);
    [others, mons].forEach((group) => {
      for (const id in group) {
        const a = group[id];
        a.x += (a.tx - a.x) * k;
        a.y += (a.ty - a.y) * k;
        drawActor(a, now);
      }
    });
    npcs.forEach((a) => drawActor(a, now));
    drawActor(me.actor, now);
    const cx = Math.max(0, Math.min(MAP.w - 800, me.actor.x - 400));
    const cy = Math.max(0, Math.min(MAP.h - 450, me.actor.y - 225));
    world.style.transform = `translate(${-cx}px,${-cy}px)`;
    drawHint();
    drawGuide(now);
    const show = reeling(now);
    if ($('reel').hidden === show) $('reel').hidden = !show;
    if (show) $('reelMark').style.left = reelPos(now) + '%';
  }
}

const SPOT_LABELS = { seat: '쉬기 (20코인)', sleep: '잠자기', hop: '폴짝 넘기', board: '의뢰 보기', books: '책 읽기', guestbook: '방명록', cook: '만들기' };
const WORK_LABELS = { weed: '뽑기', mine: '캐기', gather: '모으기' };

//? 살피기 폴짝 고리석은 퀘스트 목표 있을때만 뜸
function nearest() {
  const a = me.actor;
  const R = INIT.rules;
  let best = null;
  let bestD = 1e9;
  const check = (kind, obj, range, label) => {
    const d = Math.hypot(a.x - obj.x, a.y - obj.y);
    if (d < range && d < bestD) {
      bestD = d;
      best = { kind, obj, label };
    }
  };
  npcs.forEach((n) => check('talk', n, R.talk_range, INIT.npcNames[n.id] + ' 말 걸기'));
  MAP.nodes.forEach((n) => {
    if (!emptyNodes.includes(String(n.n))) check('gather', n, R.work_range, WORK_LABELS[INIT.nodes[n.type].action]);
  });
  if (hasGoal('explore')) {
    MAP.looks.forEach((l, i) => { if (!looked.includes(i)) check('look', { x: l.x, y: l.y, i: i }, R.spot_range, '살피기'); });
  }
  MAP.spots.forEach((s) => {
    if (!SPOT_LABELS[s.kind]) return;
    if (s.kind === 'hop' && !hasGoal('hop')) return;
    if ((s.kind === 'seat' || s.kind === 'sleep') && energyFull && !hasGoal('rest')) return;
    check(s.kind, s, R.spot_range, SPOT_LABELS[s.kind]);
  });
  if (MAP.ringstone && goals.some((g) => g.type === 'light' && g.stone === MAP.ringstone.n)) {
    check('light', MAP.ringstone, R.spot_range + 30, '고리석에 기운 나누기 (30)');
  }
  if (!fish) MAP.fishing.forEach((f) => check('fish', f, R.spot_range, '낚시하기'));
  return best;
}

async function interact() {
  const t = nearest();
  if (!t) return;
  const a = me.actor;
  const pages = { board: '/board', books: '/books', cook: '/cook', guestbook: '/houses/' + (MAP.house || INIT.me.id) + '/guestbook' };
  if (pages[t.kind]) {
    location.href = pages[t.kind];
  } else if (t.kind === 'talk') {
    a.left = t.obj.x < a.x;
    me.dir = 'side';
    const r = await api('/game/talk', { npc: t.obj.id });
    afterDialog = r.page;
    escortAfter = r.escort;
    showDialog(r.lines);
  } else if (t.kind === 'gather') {
    a.left = t.obj.x < a.x;
    playAction(INIT.nodes[t.obj.type].action === 'mine' ? 'mine' : 'gather', INIT.rules.work.gather_ms);
    const r = await api('/game/gather', { n: t.obj.n });
    if (r.msg) toast(r.msg);
  } else if (t.kind === 'fish') {
    const r = await api('/game/fish', { act: 'cast' });
    if (r.ok) {
      a.x = r.x;
      a.y = r.y;
      a.left = r.left;
      toast('찌를 던졌어요. 막대가 뜨면 초록 칸에서 Space!');
    } else if (r.msg) toast(r.msg);
  } else {
    const r = await api('/game/spot', { kind: t.kind, i: t.obj.i });
    if (r.x) {
      a.x = r.x;
      a.y = r.y;
    }
    if (r.ok && t.kind === 'hop') playAction('dance', 1500);
    if (r.msg) toast(r.msg);
  }
}

async function spaceKey() {
  if (fish === 'wait' || fish === 'bite') {
    const now = Date.now();
    const pos = reelPos(now);
    const f = INIT.rules.fishing;
    //? 막대가 16ms 마다 그려져서 보이는 위치랑 조금 차이 나니 초록 칸 양쪽에 여유를 줌
    const good = reeling(now) && pos >= reelGreen - f.reel_slack_pct && pos <= reelGreen + f.green_pct + f.reel_slack_pct;
    const r = await api('/game/fish', { act: 'reel', good: good });
    if (r.msg) toast(r.msg);
    return;
  }
  if (pose) return;
  me.dir = 'side';
  playAction('attack', 400);
  const r = await api('/game/attack', {});
  if (r.ok && mons[r.id]) floatText(r.dmg ? '-' + r.dmg : '막혔다!', mons[r.id].x, mons[r.id].y);
}

function showDialog(lines) {
  if (!lines || !lines.length) return;
  dialog = { lines: lines, i: 0 };
  drawDialog();
}

function drawDialog() {
  if (!dialog || dialog.i >= dialog.lines.length) {
    dialog = null;
    $('dialog').hidden = true;
    // 대화 끝나자마자 E 연타로 또 말거는거 막음
    talkLockUntil = Date.now() + 800;
    afterDialog = null;
    $('dlgShop').hidden = true;
    if (escortAfter) api('/game/escort', {});
    escortAfter = false;
    return;
  }
  const line = dialog.lines[dialog.i];
  const who = line[0];
  $('dialog').hidden = false;
  $('dlgText').textContent = line[2];
  $('dlgShop').hidden = !(afterDialog && dialog.i === dialog.lines.length - 1);
  if (afterDialog) $('dlgShop').href = afterDialog;
  $('dlgShop').textContent = afterDialog === '/smith' ? '대장간 보기' : '가게 보기';
  if (who === 'narration') {
    $('dialog').className = 'narration';
    $('dlgName').textContent = '';
  } else if (who === 'player') {
    $('dialog').className = 'player';
    $('dlgName').textContent = me.name;
    $('dlgFace').src = `${ASSETS}faces/p_${me.fur}_${line[1]}.png`;
  } else {
    $('dialog').className = 'npc';
    $('dlgName').textContent = INIT.npcNames[who];
    $('dlgFace').src = `${ASSETS}faces/${who}_${line[1]}.png`;
  }
}

function nextLine() {
  dialog.i++;
  drawDialog();
}

function drawBag() {
  const list = $('bagList');
  list.innerHTML = '';
  bag.forEach((b) => {
    const slot = make('div', b.code === picked ? 'slot on' : 'slot', list);
    slot.innerHTML = `<img src="${ASSETS}${INIT.items[b.code].icon}"><span>${b.qty}</span>`;
    slot.onclick = () => {
      picked = b.code;
      drawBag();
    };
  });
  const it = INIT.items[picked];
  const info = $('bagInfo');
  if (!it || !bag.find((b) => b.code === picked)) {
    info.textContent = bag.length ? '물건을 눌러 보세요' : '가방이 비었어요';
    return;
  }
  info.innerHTML = it.desc ? `<b>${it.name}</b> · ${it.desc}<br>` : `<b>${it.name}</b><br>`;
  if (it.energy) {
    const eat = make('button', '', info);
    eat.textContent = `먹기 (기운 +${it.energy})`;
    eat.onclick = () => bagAction(`/game/bag/${picked}/use`, 'POST');
  }
  if (it.kind === 'furniture' && MAP.id === 'v_burrow' && MAP.house === INIT.me.id) {
    const put = make('button', '', info);
    put.textContent = '여기 놓기';
    put.onclick = placeHere;
  }
  if (['key', 'tool', 'token'].includes(it.kind)) {
    make('small', 'keep', info).textContent = '꼭 필요한 물건이라 버릴 수 없어요';
    return;
  }
  const drop = make('button', 'ghost', info);
  drop.textContent = '버리기';
  drop.onclick = () => bagAction(`/game/bag/${picked}`, 'DELETE');
}

//? 답이 오기 전에 또 누르면 무시함 두번 눌러서 같은 요청이 겹치지 않게
let bagBusy = false;

async function placeHere() {
  if (bagBusy) return;
  bagBusy = true;
  let r = {};
  try {
    r = await api('/game/place/' + picked, {});
  } catch (err) {
    console.log(err);
  }
  bagBusy = false;
  if (r.msg) toast(r.msg);
  if (!r.ok) return;
  const x = me.actor.x;
  const y = me.actor.y;
  toggleBag();
  await loadMap();
  me.actor.x = x;
  me.actor.y = y;
  document.body.classList.add('ready');
}

async function bagAction(url, method) {
  if (bagBusy) return;
  bagBusy = true;
  let r = {};
  try {
    r = await api(url, {}, method);
  } catch (err) {
    console.log(err);
  }
  bagBusy = false;
  if (r.msg) toast(r.msg);
}

function toggleBag() {
  $('bag').hidden = !$('bag').hidden;
  const furniture = bag.find((b) => INIT.items[b.code].kind === 'furniture');
  if (hasGoal('place') && furniture && (!picked || INIT.items[picked].kind !== 'furniture')) picked = furniture.code;
  drawBag();
}

function toggleMap() {
  $('mapView').hidden = !$('mapView').hidden;
  $('mapName').textContent = MAP.name;
  $('mapDot').style.left = (me.actor.x / MAP.w) * 100 + '%';
  $('mapDot').style.top = (me.actor.y / MAP.h) * 100 + '%';
}

const EMOTES = ['heart', 'music', 'sparkle', 'sweat', 'anger', 'zzz'];

document.addEventListener('keydown', (e) => {
  if (document.activeElement === $('chatInput')) {
    //! 한글 조합중 엔터 무시 안하면 마지막 글자 두번 감
    if (e.isComposing) return;
    if (e.code === 'Enter') {
      const text = $('chatInput').value.trim();
      if (text) api('/game/chat', { text: text });
      $('chatInput').value = '';
      $('chatInput').blur();
    }
    if (e.code === 'Escape') $('chatInput').blur();
    return;
  }
  keys[e.code] = true;
  if (e.repeat) return;
  if (dialog) {
    if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') nextLine();
    return;
  }
  if (e.code === 'KeyI' || (e.code === 'Escape' && !$('bag').hidden)) toggleBag();
  if (e.code === 'KeyM' || (e.code === 'Escape' && !$('mapView').hidden)) toggleMap();
  if (!$('bag').hidden || !$('mapView').hidden) return;
  if (e.code === 'Enter') {
    e.preventDefault();
    $('chatInput').focus();
  }
  const emote = EMOTES[Number(e.key) - 1];
  if (e.code.startsWith('Digit') && emote) api('/game/emote', { e: emote });
  if (e.code === 'KeyE' && !pose && Date.now() > talkLockUntil) interact();
  if (e.code === 'Space') spaceKey();
});
document.addEventListener('keyup', (e) => { keys[e.code] = false; });
$('dialog').onclick = (e) => { if (e.target.id !== 'dlgShop') nextLine(); };
$('bagBtn').onclick = toggleBag;
$('mapBtn').onclick = toggleMap;
$('bagClose').onclick = toggleBag;
$('mapClose').onclick = toggleMap;

function fitScreen() {
  const k = Math.min(innerWidth / 800, innerHeight / 450);
  $('screen').style.transform = `translate(-50%,-50%) scale(${k})`;
}
addEventListener('resize', fitScreen);

async function start() {
  fitScreen();
  //? 안 바뀌는 데이터는 data 파일로 이미 받았고 내 토끼 정보만 서버에 물어봄
  INIT = DATA;
  INIT.me = (await api('/game/init')).me;
  me = { name: INIT.me.name, fur: INIT.me.fur, dir: 'down' };
  await Promise.all([
    document.fonts.load("16px 'Cafe24Surround'"),
    document.fonts.load("16px 'LevelUp'"),
    document.fonts.load("16px 'Hippie'"),
    document.fonts.load("16px 'IsYun'"),
  ]);
  await loadMap();
  await syncLoop();
  setInterval(frame, 16);
}
start();
