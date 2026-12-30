const data = require('../config/data');

// 가방 경험치 퀘스트 바꾸는건 전부 여기
function bagCount(p, code) {
  const slot = p.bag.find((b) => b.code === code);
  return slot ? slot.qty : 0;
}

function bagSize(p) {
  return 20 + p.tools.bag * 10;
}

//! force 는 퀘스트 보상처럼 가방 꽉 차도 줘야할때만
function addItem(p, code, qty, force) {
  const slot = p.bag.find((b) => b.code === code);
  if (!slot && !force && p.bag.length >= bagSize(p)) {
    p.msgs.push('가방이 가득 찼어요');
    return false;
  }
  if (slot) slot.qty += qty;
  else p.bag.push({ code: code, qty: qty });
  p.changed = true;
  checkAll(p);
  return true;
}

function removeItem(p, code, qty) {
  const i = p.bag.findIndex((b) => b.code === code);
  if (i < 0 || p.bag[i].qty < qty) return false;
  p.bag[i].qty -= qty;
  if (p.bag[i].qty <= 0) {
    p.bag.splice(i, 1);
    for (const slot in p.wear) if (p.wear[slot] === code) p.wear[slot] = null;
  }
  p.changed = true;
  return true;
}

function energyMax(p) {
  return data.levels.energy_max[p.level - 1];
}

function gain(p, exp, coins) {
  p.exp += exp;
  p.coins += coins;
  p.changed = true;
  const need = data.levels.xp_need;
  while (p.level < data.levels.max && p.exp >= need[p.level - 1]) {
    p.level++;
    p.energy = energyMax(p);
    p.msgs.push('레벨 업! Lv.' + p.level);
  }
}

function getQuest(p, id) {
  return data.questById[id] || p.board.find((b) => b.id === id);
}

function mainDone(p, id) {
  return !id || p.main > data.questIndex[id];
}

function unlocked(p, questId) {
  return !questId || p.main >= data.questIndex[questId];
}

function chapter(p) {
  return data.quests[Math.min(p.main, data.quests.length - 1)].chapter;
}

function lines(p, key) {
  const list = data.dialogue[key] || [];
  return list.map((l) => [l[0], l[1], l[2].split('{name}').join(p.name)]);
}

function rankOk(p, rank) {
  const counts = data.levels.ranks[rank].need_counts;
  for (const k in counts) if ((p.stats[k] || 0) < counts[k]) return false;
  if (p.rank < rank) {
    p.rank = rank;
    p.msgs.push('등급 시험 합격! ' + data.levels.ranks[rank].name);
  }
  return true;
}

//? talk 이랑 deliver 는 말걸때 처리하니까 여기선 false
function objectiveDone(p, rec, o) {
  if (o.type === 'talk' || o.type === 'deliver') return false;
  if (o.type === 'reach') return p.map === o.map;
  if (o.type === 'gather') return bagCount(p, o.item) >= o.count;
  if (o.type === 'upgrade') return p.tools[o.tool] >= o.level;
  if (o.type === 'rank') return rankOk(p, o.rank);
  if (o.type === 'fishkinds') return p.fishbook.length >= o.count;
  if (o.type === 'light') return p.lit.includes(o.stone);
  return rec.count >= (o.count || o.coins || 1);
}

function checkRec(p, rec) {
  const q = getQuest(p, rec.id);
  while (rec.step < q.objectives.length && objectiveDone(p, rec, q.objectives[rec.step])) {
    rec.step++;
    rec.count = 0;
    p.looked = [];
  }
  p.changed = true;
  //! spot 퀘스트랑 편지 퀘스트는 그자리에서 바로 끝
  if (rec.step >= q.objectives.length && (q.done_at === 'spot' || q.by_letter)) finishQuest(p, rec);
}

//? 끝나면 active 에서 빠지니까 slice 로 복사해서 돌림
function checkAll(p) {
  p.active.slice().forEach((rec) => checkRec(p, rec));
}

function addCount(p, type, key, n) {
  p.active.slice().forEach((rec) => {
    const o = getQuest(p, rec.id).objectives[rec.step];
    if (!o || o.type !== type) return;
    const want = o.monster || o.item;
    if (want && want !== key) return;
    if (o.map && o.map !== p.map) return;
    rec.count += n || 1;
    checkRec(p, rec);
  });
}

function startQuest(p, q) {
  const rec = { id: q.id, step: 0, count: 0 };
  p.active.push(rec);
  p.looked = [];
  (q.start_items || []).forEach((it) => addItem(p, it.item, it.count, true));
  const first = q.objectives[0];
  if (first.type === 'talk' && first.npc === q.giver) rec.step = 1;
  checkRec(p, rec);
  return rec;
}

function finishQuest(p, rec) {
  const q = getQuest(p, rec.id);
  p.active.splice(p.active.findIndex((r) => r === rec), 1);
  if (q.kind === 'main') p.main++;
  if (q.escort) p.escort = q.giver;
  else if (q.kind === 'board') p.board.splice(p.board.findIndex((b) => b === q), 1);
  else p.done.push(q.id);
  p.say = lines(p, q.id + '.done');
  p.msgs.push('퀘스트 완료: ' + q.title);
  if (q.reward.stage) p.msgs.push(data.npcs[q.giver].name + '와(과) ' + q.reward.stage + '!');
  gain(p, q.reward.exp, q.reward.coins);
  (q.reward.items || []).forEach((it) => addItem(p, it.item, it.count, true));
  // 다음 메인이 편지면 바로 시작시킴
  const next = data.quests[p.main];
  if (q.kind === 'main' && next && next.by_letter) {
    const said = p.say;
    startQuest(p, next);
    said.push(['narration', 'idle', '— 편지가 도착했다 —']);
    lines(p, next.id + '.start').forEach((l) => said.push(l));
    p.say = said;
  }
}

function available(p, npc) {
  const isActive = (id) => p.active.find((r) => r.id === id);
  const main = data.quests[p.main];
  //! 메인 받으러 가야할때는 서브 우정 안줌
  if (main && !isActive(main.id)) return main.giver === npc ? main : null;
  const friend = data.friends.find((f) => f.giver === npc && !p.done.includes(f.id));
  if (friend && !isActive(friend.id) && mainDone(p, friend.after)) return friend;
  return data.sides.find((s) => s.giver === npc && !p.done.includes(s.id) && !isActive(s.id) && mainDone(p, s.after) && p.level >= s.level);
}

function ambient(p, npc) {
  let stage = 1;
  ['m211', 'm509', 'm705', 'm906', 'm1009'].forEach((id) => {
    if (mainDone(p, id)) stage++;
  });
  // TODO : 첫 일 말고도 진행이랑 안맞는 평소 대사 있는지 더 보기
  const all = lines(p, npc + '.s' + stage).filter((l) => !l[2].includes('첫 일') || mainDone(p, 'm103'));
  if (all.length === 0) return [[npc, 'idle', '안녕!']];
  return [all[Math.floor(Math.random() * all.length)]];
}

// 목표처리 다음 완료 다음 새퀘 다음 진행대사 순서 바꾸면 꼬임
function talk(p, npc) {
  p.active.slice().forEach((rec) => {
    const o = getQuest(p, rec.id).objectives[rec.step];
    if (!o || o.npc !== npc) return;
    if (o.type === 'talk' || (o.type === 'deliver' && removeItem(p, o.item, o.count))) {
      rec.step++;
      rec.count = 0;
      checkRec(p, rec);
    }
  });
  const ready = p.active.find((rec) => getQuest(p, rec.id).giver === npc && rec.step >= getQuest(p, rec.id).objectives.length);
  if (ready) finishQuest(p, ready);
  if (!p.say) {
    const q = available(p, npc);
    if (q) {
      const rec = startQuest(p, q);
      if (rec.step >= q.objectives.length && p.active.includes(rec)) finishQuest(p, rec);
      const all = lines(p, q.id + '.start');
      (p.say || []).forEach((l) => all.push(l));
      p.say = all;
    }
  }
  if (!p.say) {
    const going = p.active.find((rec) => getQuest(p, rec.id).giver === npc);
    if (going) p.say = lines(p, going.id + '.progress');
  }
  const quest = p.say && p.say.length > 0;
  const result = quest ? p.say : ambient(p, npc);
  p.say = null;
  return { lines: result, quest: quest };
}

function objectiveText(p, rec) {
  const q = getQuest(p, rec.id);
  const o = q.objectives[rec.step];
  if (!o && q.kind === 'board') return '게시판에서 보고하기';
  if (!o) return data.npcs[q.giver].name + '에게 돌아가기';
  let now = rec.count;
  if (o.type === 'gather') now = Math.min(bagCount(p, o.item), o.count);
  if (o.type === 'fishkinds') now = p.fishbook.length;
  const words = {
    npc: o.npc ? data.npcs[o.npc].name : '',
    map: o.map ? data.maps[o.map].name : '',
    monster: o.monster ? data.monsters[o.monster].name : '',
    item: o.item ? data.items[o.item].name : '',
    tool: o.tool, level: o.level, stone: o.stone, coins: o.coins, count: o.count, now: now,
  };
  let text = data.strings['obj.' + o.type] || o.type;
  for (const k in words) text = text.split('{' + k + '}').join(words[k]);
  return text;
}

// 퀘스트창에 뜨는 방법 한줄
const TIPS = {
  talk: 'E 로 말 걸기',
  deliver: '그 사람에게 E 로 말을 걸면 건네져요',
  reach: '노란 점을 따라가세요',
  explore: '반짝이는 자리에서 E 로 살피기',
  kill: '몬스터 옆에서 Space 로 휘두르기',
  boss: 'Space 로 휘두르기, 빨간 원이 뜨면 피하기',
  gather: '일거리 앞에서 E, 몬스터가 떨구기도 해요',
  weed: '덩굴풀 앞에서 E 로 뽑기',
  mine: '광맥 앞에서 E 로 캐기',
  fish: '부두에서 E 로 던지고, 막대가 초록 칸일 때 Space',
  fishkinds: '여러 낚시터에서 낚아 보세요 (메뉴 > 도감)',
  cook: '솥 앞에서 E > 만들기 화면에서 [만들기]',
  rest: '카페 빈자리나 내 침대에서 E',
  sell: '가게 주인에게 E > [가게 보기] > 팔기',
  upgrade: '가시 대장에게 E > [대장간 보기] > 강화',
  place: '내 토끼굴에서 가방(I) > 가구 고르기 > [여기 놓기]',
  light: '고리석 앞에서 E 로 기운 나누기',
  rank: '누적 기록이 기준을 넘으면 저절로 합격',
  hop: '고리 넘기 자리에서 E',
};

function tipOf(p, rec) {
  const q = getQuest(p, rec.id);
  const o = q.objectives[rec.step];
  if (!o && q.kind === 'board') return '광장 게시판에서 E > [보고하기]';
  if (!o) return 'E 로 말 걸어 보고하기';
  if (o.type === 'place' && !p.bag.some((b) => data.items[b.code].kind === 'furniture')) return '목공소의 뚝딱에게 E > [가게 보기] 에서 가구를 사요';
  return TIPS[o.type] || '';
}

function questList(p) {
  const list = [];
  const main = data.quests[p.main];
  if (main && !p.active.find((r) => r.id === main.id)) {
    list.push({ kind: 'main', title: main.title, text: data.npcs[main.giver].name + '에게 말 걸기', ready: false, tip: 'E 로 말 걸기' });
  }
  p.active.forEach((rec) => {
    const q = getQuest(p, rec.id);
    list.push({ kind: q.kind, title: q.title, text: objectiveText(p, rec), ready: rec.step >= q.objectives.length, tip: tipOf(p, rec) });
  });
  return list.slice(0, 4);
}

function goals(p) {
  const list = [];
  p.active.forEach((rec) => {
    const o = getQuest(p, rec.id).objectives[rec.step];
    if (o) list.push({ type: o.type, map: o.map || null, stone: o.stone || null });
  });
  return list;
}

function mark(p, npc) {
  const going = p.active.find((rec) => {
    const q = getQuest(p, rec.id);
    const o = q.objectives[rec.step];
    if (!o) return q.giver === npc;
    return o.npc === npc && (o.type === 'talk' || (o.type === 'deliver' && bagCount(p, o.item) >= o.count));
  });
  if (going) return '?';
  if (available(p, npc)) return '!';
  return null;
}

module.exports = {
  bagCount, bagSize, addItem, removeItem, energyMax, gain, unlocked, chapter, lines, getQuest,
  checkAll, addCount, startQuest, finishQuest, talk, questList, goals, mark, mainDone,
};
