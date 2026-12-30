const fs = require('fs');
const path = require('path');

const dataDir = path.join(__dirname, '..', 'data');
const assetDir = path.join(__dirname, '..', 'public', 'assets');
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

// json 다 여기서 한번에 읽어둠
const data = {
  rules: read(dataDir + '/rules.json'),
  npcs: read(dataDir + '/npcs.json'),
  monsters: read(dataDir + '/monsters.json'),
  items: read(dataDir + '/items.json'),
  nodes: read(dataDir + '/nodes.json'),
  fish: read(dataDir + '/fish.json'),
  levels: read(dataDir + '/levels.json'),
  quests: read(dataDir + '/quests_main.json').quests,
  sides: [],
  friends: read(dataDir + '/friendship.json'),
  board: read(dataDir + '/board.json'),
  shops: read(dataDir + '/shops.json'),
  tools: read(dataDir + '/tools.json'),
  recipes: read(dataDir + '/recipes.json'),
  wearables: read(dataDir + '/wearables.json'),
  books: read(dataDir + '/books.json'),
  letters: read(dataDir + '/letters.json'),
  strings: read(dataDir + '/dialogue/strings.json'),
  manifest: read(assetDir + '/manifest.json'),
  maps: {},
  dialogue: {},
  sheets: {},
  questIndex: {},
  questById: {},
};

['quests_side_1.json', 'quests_side_2.json', 'quests_side_3.json'].forEach((f) => {
  read(dataDir + '/' + f).forEach((q) => data.sides.push(q));
});

fs.readdirSync(dataDir + '/maps').forEach((f) => {
  const m = read(dataDir + '/maps/' + f);
  data.maps[m.id] = m;
});

fs.readdirSync(dataDir + '/dialogue').forEach((f) => {
  const lines = read(dataDir + '/dialogue/' + f);
  for (const key in lines) data.dialogue[key] = lines[key];
});

['chars', 'monsters'].forEach((dir) => {
  fs.readdirSync(assetDir + '/' + dir).forEach((f) => {
    if (path.extname(f) !== '.json') return;
    const s = read(assetDir + '/' + dir + '/' + f);
    if (dir === 'monsters' || data.npcs[s.id]) delete s.heads;
    s.dir = dir;
    data.sheets[s.id] = s;
  });
});

for (const id in data.manifest.furniture) {
  if (!data.manifest.props[id]) {
    data.manifest.props[id] = data.manifest.furniture[id];
    data.manifest.props[id].dir = 'furniture';
  }
}

//? 무대처럼 안쪽까지 걸어갈수 있는 소품은 벽 끝나는 줄을 겹침 기준으로
for (const id in data.maps) {
  const m = data.maps[id];
  m.props.forEach((p) => {
    const info = data.manifest.props[p.id];
    p.z = p.y;
    if (!info || info.flat) return;
    const s = p.s || 1;
    let lowest = -1;
    for (let r = Math.floor((p.y - info.h * s * 0.6) / 25); r <= Math.floor(p.y / 25); r++) {
      for (let c = Math.floor((p.x - info.w * s * 0.25) / 25); c <= Math.floor((p.x + info.w * s * 0.25) / 25); c++) {
        if (m.walls[r] && m.walls[r][c] === '1') lowest = r;
      }
    }
    if (lowest >= 0 && p.y - (lowest + 1) * 25 > 25) p.z = (lowest + 1) * 25;
  });
}

for (const code in data.items) {
  const it = data.items[code];
  // 가구랑 옷은 icon 이 없어서 sprite 로 채움
  if (!it.icon) it.icon = it.sprite;
  if (!it.desc) it.desc = '';
}

data.quests.forEach((q, i) => {
  q.kind = 'main';
  //? 데려다줄게 대사 있으면 끝나고 데려다줌
  q.escort = (data.dialogue[q.id + '.start'] || []).some((l) => l[2].includes('데려다줄게'));
  data.questIndex[q.id] = i;
  data.questById[q.id] = q;
});
data.sides.forEach((q) => {
  q.kind = 'side';
  data.questById[q.id] = q;
});
data.friends.forEach((q) => {
  q.kind = 'friend';
  q.giver = q.friend;
  data.questById[q.id] = q;
});

//! 그림 파일 중 제일 최근에 바뀐 시간을 그림 주소에 넣음. 그림을 고치면 주소가 바뀌어서 브라우저가 새로 받음
let newest = fs.statSync(assetDir).mtimeMs;
fs.readdirSync(assetDir, { recursive: true }).forEach((f) => {
  const t = fs.statSync(assetDir + '/' + f).mtimeMs;
  if (t > newest) newest = t;
});
data.assetVer = Math.floor(newest).toString(36);

module.exports = data;
