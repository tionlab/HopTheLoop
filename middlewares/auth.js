const asyncHandler = require('express-async-handler');
const jwt = require('jsonwebtoken');
const store = require('../store/hopstore');

const checkLogin = (req, res, next) => {
  try {
    const decoded = jwt.verify(req.cookies.token, process.env.JWT_SECRET);
    //! 다른 탭에서 새로 로그인하면 sid 가 바뀌어서 여기서 걸림
    if (store.sessions[decoded.id] !== decoded.sid) return res.redirect('/login');
    req.userId = decoded.id;
    // 30분 안쓰면 풀리게 쓰는 동안은 다시 발급
    //? 요청마다 새로 주면 0.2초마다 쿠키 헤더가 붙어서 받은 지 5분 지난 것만 새로 줌
    if (Date.now() / 1000 - decoded.iat > 300) {
      res.cookie('token', jwt.sign({ id: decoded.id, sid: decoded.sid }, process.env.JWT_SECRET, { expiresIn: '30m' }), { httpOnly: true });
    }
    next();
  } catch (err) {
    res.redirect('/login');
  }
};

const loadPlayer = asyncHandler(async (req, res, next) => {
  req.player = await store.load(req.userId);
  if (!req.player) return res.redirect('/rabbits/new');
  req.player.seen = Date.now();
  req.player.leaving = false;
  next();
});

module.exports = { checkLogin, loadPlayer };
