const asyncHandler = require('express-async-handler');
const Rabbit = require('../models/Rabbit');
const User = require('../models/User');
const House = require('../models/House');
const Guestbook = require('../models/Guestbook');
const store = require('../store/hopstore');
const warn = require('../store/warn');
const data = require('../config/data');

const FURS = { white: '하양', brown: '갈색', cream: '크림', gray: '회색', pink: '분홍' };

function checkInput(body) {
  if (!body.fur) return '털 색을 골라 주세요';
  //! 고르는 칸에 없는 털 색은 일부러 바꿔 보낸 것 constructor 같은 이름도 여기서 걸러짐
  if (!Object.keys(FURS).includes(body.fur)) return warn.BLACK_HAT;
  const name = (body.name || '').trim();
  if (name.length < 2 || name.length > 10) return '이름은 2~10자로 지어 주세요';
  return null;
}

// 끝낸 우정 이야기 수가 그대로 단계
function friendsOf(rabbit) {
  const list = [];
  ['mongsil', 'choco', 'somi', 'mocha', 'berry', 'kkamang'].forEach((id) => {
    const step = data.friends.filter((f) => f.friend === id && rabbit.done.includes(f.id)).length;
    if (step > 0) list.push({ id: id, name: data.npcs[id].name, stage: data.levels.friend_stages[step] });
  });
  return list;
}

const newPage = asyncHandler(async (req, res) => {
  if (await Rabbit.findOne({ userId: req.userId })) return res.redirect('/game');
  res.render('rabbit_new', { furs: FURS, error: null, name: '', fur: 'white' });
});

const create = asyncHandler(async (req, res) => {
  if (await Rabbit.findOne({ userId: req.userId })) return res.redirect('/game');
  const error = checkInput(req.body);
  if (error) return res.render('rabbit_new', { furs: FURS, error, name: req.body.name, fur: req.body.fur });
  await Rabbit.create({ userId: req.userId, name: req.body.name.trim(), fur: req.body.fur });
  res.redirect('/game');
});

const show = asyncHandler(async (req, res) => {
  const p = store.players[req.userId];
  if (p) await store.save(p);
  const rabbit = await Rabbit.findOne({ userId: req.userId });
  if (!rabbit) return res.redirect('/rabbits/new');
  res.render('rabbit_me', { rabbit, furs: FURS, error: null, friends: friendsOf(rabbit), name: rabbit.name, fur: rabbit.fur });
});

const update = asyncHandler(async (req, res) => {
  const rabbit = await Rabbit.findOne({ userId: req.userId });
  const error = checkInput(req.body);
  if (error) return res.render('rabbit_me', { rabbit, furs: FURS, error, friends: friendsOf(rabbit), name: req.body.name, fur: req.body.fur });
  await Rabbit.updateOne({ userId: req.userId }, { name: req.body.name.trim(), fur: req.body.fur });
  const p = store.players[req.userId];
  if (p) {
    p.name = req.body.name.trim();
    p.fur = req.body.fur;
  }
  res.redirect('/rabbits/me');
});

const remove = asyncHandler(async (req, res) => {
  if (!req.body || req.body.sure !== 'yes') return res.redirect('/rabbits/me');
  //! 탈퇴하면 토끼 집 방명록까지 다 지움
  delete store.players[req.userId];
  delete store.sessions[req.userId];
  await Rabbit.deleteOne({ userId: req.userId });
  await House.deleteOne({ ownerId: req.userId });
  await Guestbook.deleteMany({ houseOwnerId: req.userId });
  await User.deleteOne({ _id: req.userId });
  res.clearCookie('token');
  res.redirect('/signup');
});

module.exports = { newPage, create, show, update, remove };
