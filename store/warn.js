//! 막지는 않고 같은 일이 짧은 사이에 이어지면 문구만 띄움
// count 번이 window_s 초 안에 모이면 첫 문구, 그 뒤로는 할때마다 두번째 문구
// 마지막으로 한 뒤 reset_s 초 동안 조용하면 기록을 지우고 처음부터
const RULES = {
  signup: { count: 3, window_s: 3600, reset_s: 3600 },
  login: { count: 5, window_s: 600, reset_s: 1800 },
  chat: { count: 5, window_s: 5, reset_s: 60 },
  guestbook: { count: 3, window_s: 60, reset_s: 600 },
};

const WORDS = {
  signup: ['정말로 계정이 그렇게까지 필요했나요?', '너무 지루한 방식 아닌가요?'],
  login: ['정말로 비밀번호를 그렇게까지 잊어버리셨나요?', '하나씩 넣어 보는 건 너무 지루한 방식 아닌가요?'],
  chat: ['정말로 할 말이 그렇게까지 많았나요?', '도배는 너무 지루한 방식 아닌가요?'],
  guestbook: ['정말로 방명록을 그렇게까지 채우고 싶었나요?', '도배는 너무 지루한 방식 아닌가요?'],
};

//? 일부러 이상한 값을 보내거나 동시에 여러번 보내서 허점을 노린 요청에 띄움
const BLACK_HAT = '좋아요. 블랙 햇이 되고 싶으신거군요. 응원합니다!';

const records = { signup: {}, login: {}, chat: {}, guestbook: {} };

// 0 은 문구 없음, 1 은 첫 문구, 2 는 첫 문구 본 뒤로 할때마다
function level(kind, who) {
  const rule = RULES[kind];
  const list = records[kind];
  const now = Date.now();
  for (const k in list) if (now - list[k].last > rule.reset_s * 1000) delete list[k];
  //? __proto__ 같은 값이 들어와도 안 꼬이게 앞에 글자를 붙임
  const key = 'k ' + who;
  if (!list[key]) list[key] = { times: [], last: now, warned: false };
  const rec = list[key];
  rec.times = rec.times.filter((t) => now - t < rule.window_s * 1000);
  rec.times.push(now);
  rec.last = now;
  if (rec.warned) return 2;
  if (rec.times.length >= rule.count) {
    rec.warned = true;
    return 1;
  }
  return 0;
}

// 띄울 문구가 없으면 null
function message(kind, who) {
  const n = level(kind, who);
  if (n === 0) return null;
  return WORDS[kind][n - 1];
}

module.exports = { WORDS, BLACK_HAT, level, message };
