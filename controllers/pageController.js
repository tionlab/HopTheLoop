const asyncHandler = require('express-async-handler');
const data = require('../config/data');
const store = require('../store/hopstore');
const P = require('../store/player');
const warn = require('../store/warn');
const Rabbit = require('../models/Rabbit');
const House = require('../models/House');
const Guestbook = require('../models/Guestbook');

const TOOL_NAMES = { sword: '칼', sickle: '호미', rod: '낚싯대', pickaxe: '곡괭이', bag: '가방', house: '토끼굴' };

// 페이지 공통 렌더 안내문구는 한번 보여주고 지움
function show(req, res, view, values) {
  values.p = req.player;
  values.items = data.items;
  values.msg = req.player.notice;
  req.player.notice = null;
  res.render(view, values);
}

//? 거래는 바로 저장
async function back(req, res, url, msg) {
  //? 블랙 햇 문구는 화면에 한번 뜨기 전까지 다른 안내로 덮지 않음
  if (req.player.notice !== warn.BLACK_HAT) req.player.notice = msg;
  await store.save(req.player);
  res.redirect(url);
}

const shop = (req, res) => {
  const list = data.shops[req.params.npc];
  if (!list) return res.status(404).render('error', { code: 404, msg: '없는 가게예요' });
  const goods = list.filter((g) => g.chapter <= P.chapter(req.player));
  show(req, res, 'shop', { icon: 'shop', title: data.npcs[req.params.npc].name + '의 가게', npc: req.params.npc, goods });
};

const buy = asyncHandler(async (req, res) => {
  const p = req.player;
  const url = '/shop/' + req.params.npc;
  const good = (data.shops[req.params.npc] || []).find((g) => g.item === req.params.item && g.chapter <= P.chapter(p));
  if (!good) return back(req, res, url, '없는 물건이에요');
  if (p.coins < good.price) return back(req, res, url, '코인이 모자라요');
  if (!P.addItem(p, good.item, 1)) return back(req, res, url, '가방이 가득 찼어요');
  p.coins -= good.price;
  let msg = data.items[good.item].name + '을(를) 샀어요';
  if (data.items[good.item].energy) msg += '. 게임에서 가방(I)을 열고 먹으면 기운 +' + data.items[good.item].energy;
  return back(req, res, url, msg);
});

const sell = asyncHandler(async (req, res) => {
  const p = req.player;
  const url = '/shop/' + req.params.npc;
  const item = data.items[req.params.item];
  const qty = Math.floor(Number(req.body.qty));
  if (!item || !item.sell) return back(req, res, url, '팔 수 없는 물건이에요');
  if (!(qty >= 1) || !P.removeItem(p, req.params.item, qty)) return back(req, res, url, '개수를 다시 확인해 주세요');
  p.coins += item.sell * qty;
  P.addCount(p, 'sell', null, item.sell * qty);
  return back(req, res, url, item.name + ' ' + qty + '개를 ' + item.sell * qty + '코인에 팔았어요');
});

//? 칼은 plus 도구는 tier 집은 stage 로 단계가 적혀있음
function nextStep(p, tool) {
  return data.tools[tool].find((s) => (s.plus || s.tier || s.stage || 0) === p.tools[tool] + 1);
}

const smith = (req, res) => {
  const rows = [];
  for (const t in TOOL_NAMES) rows.push({ tool: t, name: TOOL_NAMES[t], now: req.player.tools[t], next: nextStep(req.player, t) });
  show(req, res, 'smith', { icon: 'craft', title: '대장간', rows });
};

const upgrade = asyncHandler(async (req, res) => {
  const p = req.player;
  const tool = req.params.tool;
  const next = TOOL_NAMES[tool] ? nextStep(p, tool) : null;
  if (!next) return back(req, res, '/smith', '더 강화할 수 없어요');
  const materials = next.materials || [];
  if (p.coins < next.coins || materials.some((m) => P.bagCount(p, m.item) < m.count)) return back(req, res, '/smith', '코인이나 재료가 모자라요');
  p.coins -= next.coins;
  materials.forEach((m) => P.removeItem(p, m.item, m.count));
  p.tools[tool]++;
  P.checkAll(p);
  return back(req, res, '/smith', TOOL_NAMES[tool] + ' ' + p.tools[tool] + '단계가 되었어요!');
});

function haveCount(p, item) {
  if (item !== '@fish') return P.bagCount(p, item);
  let total = 0;
  p.bag.forEach((b) => { if (data.items[b.code].kind === 'fish') total += b.qty; });
  return total;
}

// @fish 는 아무 물고기나
function useUp(p, item, count) {
  if (item !== '@fish') return P.removeItem(p, item, count);
  p.bag.slice().forEach((b) => {
    if (count > 0 && data.items[b.code].kind === 'fish') {
      const n = Math.min(count, b.qty);
      P.removeItem(p, b.code, n);
      count -= n;
    }
  });
}

const cook = (req, res) => {
  const rows = [];
  for (const code in data.recipes) {
    let need = '';
    let ok = true;
    data.recipes[code].forEach((r) => {
      const name = r.item === '@fish' ? '물고기' : data.items[r.item].name;
      const have = haveCount(req.player, r.item);
      need += `${name} ${have}/${r.count}  `;
      if (have < r.count) ok = false;
    });
    rows.push({ code, need, ok });
  }
  show(req, res, 'cook', { icon: 'cook', title: '요리 · 만들기', rows });
};

const doCook = asyncHandler(async (req, res) => {
  const p = req.player;
  const recipe = data.recipes[req.params.code];
  if (!recipe || recipe.some((r) => haveCount(p, r.item) < r.count)) return back(req, res, '/cook', '재료가 모자라요');
  recipe.forEach((r) => useUp(p, r.item, r.count));
  P.addItem(p, req.params.code, 1, true);
  p.stats.cook++;
  P.addCount(p, 'cook', req.params.code);
  return back(req, res, '/cook', data.items[req.params.code].name + '을(를) 만들었어요!');
});

const closet = (req, res) => {
  const clothes = req.player.bag.filter((b) => data.wearables[b.code]).map((b) => b.code);
  show(req, res, 'closet', { icon: 'closet', title: '옷장', clothes, wearables: data.wearables });
};

const equip = asyncHandler(async (req, res) => {
  const p = req.player;
  const w = data.wearables[req.params.code];
  if (!w || !P.bagCount(p, req.params.code)) return back(req, res, '/closet', '가진 옷이 아니에요');
  if (p.wear[w.slot] === req.params.code) p.wear[w.slot] = null;
  else p.wear[w.slot] = req.params.code;
  p.changed = true;
  return back(req, res, '/closet', w.name + (p.wear[w.slot] ? '을(를) 입었어요' : '을(를) 벗었어요'));
});

async function myHouse(p) {
  let house = await House.findOne({ ownerId: p.id });
  if (!house) house = await House.create({ ownerId: p.id, furniture: [] });
  return house;
}

function clampPos(body) {
  return { x: Math.min(740, Math.max(60, Number(body.x) || 400)), y: Math.min(420, Math.max(150, Number(body.y) || 300)) };
}

const house = asyncHandler(async (req, res) => {
  const h = await myHouse(req.player);
  const slots = data.tools.house[req.player.tools.house].slots;
  const owned = req.player.bag.filter((b) => data.items[b.code].kind === 'furniture');
  show(req, res, 'house', { icon: 'home', title: `집 꾸미기 (${h.furniture.length} / ${slots})`, house: h, owned });
});

const placeFurniture = asyncHandler(async (req, res) => {
  const p = req.player;
  const h = await myHouse(p);
  const item = data.items[req.params.code];
  if (!item || item.kind !== 'furniture' || !P.bagCount(p, req.params.code)) return back(req, res, '/house', '가진 가구가 아니에요');
  if (h.furniture.length >= data.tools.house[p.tools.house].slots) return back(req, res, '/house', '가구 자리가 꽉 찼어요. 대장간에서 집을 넓혀요');
  P.removeItem(p, req.params.code, 1);
  const pos = clampPos(req.body);
  h.furniture.push({ code: req.params.code, x: pos.x, y: pos.y });
  await h.save();
  P.addCount(p, 'place');
  return back(req, res, '/house', item.name + '을(를) 놓았어요');
});

const moveFurniture = asyncHandler(async (req, res) => {
  const h = await myHouse(req.player);
  const f = h.furniture.find((x) => x._id.toString() === req.params.id);
  if (!f) return back(req, res, '/house', '없는 가구예요');
  const pos = clampPos(req.body);
  f.x = pos.x;
  f.y = pos.y;
  await h.save();
  return back(req, res, '/house', '가구를 옮겼어요');
});

const removeFurniture = asyncHandler(async (req, res) => {
  const h = await myHouse(req.player);
  const i = h.furniture.findIndex((x) => x._id.toString() === req.params.id);
  if (i < 0) return back(req, res, '/house', '없는 가구예요');
  const code = h.furniture[i].code;
  h.furniture.splice(i, 1);
  //! 저장이 된 다음에 가방에 넣음 같은 가구를 동시에 여러번 치우면 늦은 쪽은 VersionError 로 실패
  try {
    await h.save();
  } catch (err) {
    if (err.name === 'VersionError') return back(req, res, '/house', warn.BLACK_HAT);
    throw err;
  }
  P.addItem(req.player, code, 1, true);
  return back(req, res, '/house', '가구를 가방에 넣었어요');
});

const visit = asyncHandler(async (req, res) => {
  if (!P.unlocked(req.player, 'm107')) return back(req, res, '/ranking', '목수에게 토끼굴을 받은 뒤에 놀러 갈 수 있어요');
  if (!(await Rabbit.findOne({ userId: req.params.owner }))) return back(req, res, '/ranking', '없는 토끼굴이에요');
  store.moveTo(req.player, 'v_burrow', 400, 340, req.params.owner);
  res.redirect('/game');
});

const guestbook = asyncHandler(async (req, res) => {
  const owner = await Rabbit.findOne({ userId: req.params.owner });
  if (!owner) return res.status(404).render('error', { code: 404, msg: '없는 토끼굴이에요' });
  const notes = await Guestbook.find({ houseOwnerId: req.params.owner }).sort({ createdAt: -1 }).limit(data.rules.guestbook.keep);
  show(req, res, 'guestbook', { icon: 'chat', title: owner.name + '의 방명록', notes, ownerId: req.params.owner });
});

const writeNote = asyncHandler(async (req, res) => {
  const url = '/houses/' + req.params.owner + '/guestbook';
  const text = (req.body.text || '').trim();
  if (!(await Rabbit.findOne({ userId: req.params.owner }))) return back(req, res, '/ranking', '없는 토끼굴이에요');
  if (!text || text.length > data.rules.guestbook.max_len) return back(req, res, url, '글은 1~60자로 써 주세요');
  await Guestbook.create({ houseOwnerId: req.params.owner, authorId: req.player.id, authorName: req.player.name, text });
  //? 막지는 않고 짧은 사이에 계속 쓰면 문구만 띄움
  const w = warn.message('guestbook', req.player.id);
  if (w) req.player.notice = w;
  res.redirect(url);
});

const editNote = asyncHandler(async (req, res) => {
  const note = await Guestbook.findById(req.params.id);
  if (!note) return res.status(404).render('error', { code: 404, msg: '없는 글이에요' });
  const text = (req.body.text || '').trim();
  if (note.authorId === req.player.id && text && text.length <= data.rules.guestbook.max_len) {
    note.text = text;
    await note.save();
  }
  res.redirect('/houses/' + note.houseOwnerId + '/guestbook');
});

const deleteNote = asyncHandler(async (req, res) => {
  const note = await Guestbook.findById(req.params.id);
  if (!note) return res.status(404).render('error', { code: 404, msg: '없는 글이에요' });
  if (note.authorId === req.player.id || note.houseOwnerId === req.player.id) await note.deleteOne();
  res.redirect('/houses/' + note.houseOwnerId + '/guestbook');
});

// TODO : 의뢰 보상 공식 board.json 에 있는거 그대로 쓰게
function makeRequest(p, n) {
  const kind = store.pick(data.board.kinds);
  const o = { type: kind.kind, count: Math.floor(store.rand(kind.count[0], kind.count[1] + 1)) };
  let target = '';
  if (kind.kind === 'kill') {
    o.monster = store.pick(Object.keys(data.monsters).filter((id) => !data.monsters[id].boss && data.monsters[id].level <= p.level + 2));
    target = data.monsters[o.monster].name;
  }
  if (kind.kind === 'gather' || kind.kind === 'deliver') {
    o.item = data.nodes[store.pick(Object.keys(data.nodes))].item;
    target = data.items[o.item].name;
  }
  if (kind.kind === 'deliver') o.npc = store.pick(['grocer', 'cafeowner', 'mongsil', 'choco']);
  if (kind.kind === 'cook') {
    o.item = store.pick(Object.keys(data.recipes));
    o.count = Math.min(o.count, 2);
    target = data.items[o.item].name;
  }
  const L = p.level;
  let title = kind.text.split('{target}').join(target).split('{n}').join(o.count);
  if (o.npc) title = title.split('{npc}').join(data.npcs[o.npc].name);
  return {
    id: 'b' + Date.now() + n, kind: 'board', giver: 'board', done_at: 'board', title: title, objectives: [o],
    reward: {
      exp: Math.round((12 + 7 * L) * 2.08 * kind.minutes * data.rules.board.exp_bonus),
      coins: Math.round((3 + 2.3 * L) * 2.08 * kind.minutes),
      items: [],
    },
  };
}

const board = (req, res) => {
  const p = req.player;
  const count = data.rules.board.count_by_rank[p.rank];
  if (Date.now() > p.boardAt) {
    p.board = p.board.filter((b) => p.active.find((r) => r.id === b.id));
    p.boardAt = Date.now() + data.rules.board.refill_minutes * 60000;
  }
  for (let n = p.board.length; n < count; n++) p.board.push(makeRequest(p, n));
  p.changed = true;
  const rows = p.board.map((b) => {
    const rec = p.active.find((r) => r.id === b.id);
    return { b, rec, done: rec && rec.step >= b.objectives.length };
  });
  show(req, res, 'board', { icon: 'pin', title: '의뢰 게시판', rows });
};

const acceptRequest = asyncHandler(async (req, res) => {
  const p = req.player;
  const b = p.board.find((x) => x.id === req.params.id);
  if (!b || p.active.find((r) => r.id === b.id)) return back(req, res, '/board', '받을 수 없는 의뢰예요');
  P.startQuest(p, b);
  return back(req, res, '/board', '의뢰를 받았어요');
});

const reportRequest = asyncHandler(async (req, res) => {
  const p = req.player;
  const rec = p.active.find((r) => r.id === req.params.id);
  const b = rec ? P.getQuest(p, rec.id) : null;
  if (!b || b.kind !== 'board' || rec.step < b.objectives.length) return back(req, res, '/board', '아직 다 하지 않았어요');
  P.finishQuest(p, rec);
  p.say = null;
  return back(req, res, '/board', '의뢰 완료! 경험치 +' + b.reward.exp + ' · 코인 +' + b.reward.coins);
});

const ranking = asyncHandler(async (req, res) => {
  await store.saveAll();
  const top = await Rabbit.find().sort({ coins: -1 }).limit(10);
  show(req, res, 'ranking', { icon: 'rank', title: '코인 랭킹', top });
});

const fishbook = (req, res) => {
  const fish = Object.keys(data.items).filter((code) => data.items[code].kind === 'fish');
  show(req, res, 'fishbook', { icon: 'fishbook', title: `물고기 도감 (${req.player.fishbook.length} / ${fish.length})`, fish });
};

function readable(p, list) {
  return list.filter((x) => P.mainDone(p, x.after)).map((x) => {
    return { title: x.title.split('{name}').join(p.name), from: x.from ? data.npcs[x.from].name : '', lines: P.lines(p, x.id) };
  });
}

const mail = (req, res) => show(req, res, 'reading', { icon: 'mail', title: '편지함', list: readable(req.player, data.letters) });

const books = (req, res) => show(req, res, 'reading', { icon: 'quest', title: '회관 책장', list: readable(req.player, data.books) });

module.exports = {
  shop, buy, sell, smith, upgrade, cook, doCook, closet, equip, house, placeFurniture, moveFurniture,
  removeFurniture, visit, guestbook, writeNote, editNote, deleteNote, board, acceptRequest, reportRequest,
  ranking, fishbook, mail, books,
};
