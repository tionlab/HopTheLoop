// 패턴 30개 보스마다 3개씩 랜덤으로 가짐
const PATTERNS = [
  { name: '내려찍기', kind: 'slam', range: 120, mult: 2 },
  { name: '크게 내려찍기', kind: 'slam', range: 180, mult: 2 },
  { name: '쿵쿵쿵', kind: 'slam', range: 90, mult: 3 },
  { name: '충격파', kind: 'ring', range: 200, mult: 2 },
  { name: '넓은 충격파', kind: 'ring', range: 280, mult: 2 },
  { name: '겹 충격파', kind: 'ring', range: 160, mult: 3 },
  { name: '포자 날리기', kind: 'far', range: 150, mult: 2 },
  { name: '멀리 뱉기', kind: 'far', range: 220, mult: 3 },
  { name: '가시 비', kind: 'far', range: 100, mult: 1 },
  { name: '돌진', kind: 'dash', range: 200, mult: 2 },
  { name: '긴 돌진', kind: 'dash', range: 320, mult: 2 },
  { name: '몸통 박치기', kind: 'dash', range: 140, mult: 3 },
  { name: '부하 부르기', kind: 'summon', range: 0, mult: 1, n: 2 },
  { name: '떼 부르기', kind: 'summon', range: 0, mult: 1, n: 4 },
  { name: '호위병', kind: 'summon', range: 0, mult: 1, n: 3 },
  { name: '숨 고르기', kind: 'heal', range: 0, mult: 1, n: 0.03 },
  { name: '기운 빨아들이기', kind: 'heal', range: 0, mult: 1, n: 0.05 },
  { name: '깊은 잠', kind: 'heal', range: 0, mult: 1, n: 0.08 },
  { name: '단단해지기', kind: 'shield', range: 0, mult: 1, n: 2 },
  { name: '껍질 닫기', kind: 'shield', range: 0, mult: 1, n: 3 },
  { name: '바위 갑옷', kind: 'shield', range: 0, mult: 1, n: 4 },
  { name: '땅 울리기', kind: 'quake', range: 0, mult: 1 },
  { name: '큰 지진', kind: 'quake', range: 0, mult: 2 },
  { name: '울부짖기', kind: 'quake', range: 0, mult: 1 },
  { name: '끌어당기기', kind: 'pull', range: 300, mult: 1 },
  { name: '소용돌이', kind: 'pull', range: 400, mult: 2 },
  { name: '덩굴 감기', kind: 'pull', range: 250, mult: 2 },
  { name: '밀쳐내기', kind: 'push', range: 150, mult: 1 },
  { name: '회오리 바람', kind: 'push', range: 220, mult: 2 },
  { name: '꼬리 휘두르기', kind: 'push', range: 120, mult: 2 },
];

function pickPatterns() {
  const list = [];
  while (list.length < 3) {
    const pat = PATTERNS[Math.floor(Math.random() * PATTERNS.length)];
    if (!list.includes(pat)) list.push(pat);
  }
  return list;
}

module.exports = { pickPatterns };
