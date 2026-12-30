const asyncHandler = require('express-async-handler');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const store = require('../store/hopstore');
const warn = require('../store/warn');

//? cloudflared 터널로 오면 주소가 전부 127.0.0.1 이라 클라우드플레어가 붙여준 진짜 주소를 씀
function ipOf(req) {
  const addr = req.socket.remoteAddress;
  const local = addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
  if (local && req.headers['cf-connecting-ip']) return req.headers['cf-connecting-ip'];
  return addr;
}

//! 폼은 늘 글자로 보냄 객체나 배열이면 몽고DB 연산자를 끼워 넣으려는 것
function notText(body) {
  return typeof body.username !== 'string' || typeof body.password !== 'string';
}

const loginPage = (req, res) => {
  let notice = null;
  if (req.query.warn === '1') notice = warn.WORDS.signup[0];
  if (req.query.warn === '2') notice = warn.WORDS.signup[1];
  res.render('login', { error: null, notice });
};
const signupPage = (req, res) => res.render('signup', { error: null, notice: null });

const signup = asyncHandler(async (req, res) => {
  if (notText(req.body)) return res.render('signup', { error: null, notice: warn.BLACK_HAT });
  const { username, password } = req.body;
  if (username.length < 3 || username.length > 16 || username.includes(' ') || password.length < 4) {
    return res.render('signup', { error: '아이디는 띄어쓰기 없이 3~16자, 비밀번호는 4자 이상이에요', notice: null });
  }
  if (await User.findOne({ username })) return res.render('signup', { error: '이미 있는 아이디예요', notice: null });
  const passwordHash = await bcrypt.hash(password, 10);
  await User.create({ username, passwordHash });
  //? 막지는 않고 한 IP 에서 가입이 이어지면 로그인 화면에 문구만 띄움
  const n = warn.level('signup', ipOf(req));
  if (n > 0) return res.redirect('/login?warn=' + n);
  res.redirect('/login');
});

const login = asyncHandler(async (req, res) => {
  if (notText(req.body)) return res.render('login', { error: null, notice: warn.BLACK_HAT });
  const { username, password } = req.body;
  const user = await User.findOne({ username });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    //? 막지는 않고 한 IP 에서 틀린 로그인이 이어지면 문구만 띄움
    return res.render('login', { error: '아이디 또는 비밀번호가 맞지 않아요', notice: warn.message('login', ipOf(req)) });
  }
  const id = user._id.toString();
  //! 새로 로그인하면 sid 바꿔서 예전 탭 끊음
  const sid = Date.now().toString();
  store.sessions[id] = sid;
  const token = jwt.sign({ id, sid }, process.env.JWT_SECRET, { expiresIn: '30m' });
  res.cookie('token', token, { httpOnly: true });
  res.redirect('/');
});

const logout = asyncHandler(async (req, res) => {
  const p = store.players[req.userId];
  if (p) {
    await store.save(p);
    delete store.players[req.userId];
  }
  delete store.sessions[req.userId];
  res.clearCookie('token');
  res.redirect('/login');
});

module.exports = { loginPage, signupPage, signup, login, logout };
