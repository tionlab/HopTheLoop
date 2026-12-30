require('dotenv').config();
const express = require('express');
const expressLayouts = require('express-ejs-layouts');
const cookieParser = require('cookie-parser');
const methodOverride = require('method-override');
const connectDB = require('./config/db');
const data = require('./config/data');
const store = require('./store/hopstore');
const { checkLogin, loadPlayer } = require('./middlewares/auth');
//! 가짜 플레이어 10명 끄려면 bots 파일의 ON 을 false 로
require('./store/bots');

const app = express();
connectDB();
//! 클라우드플레어가 js css 를 브라우저에 4시간 저장시켜서 서버를 켤때마다 주소 뒤 숫자를 바꿔 새 파일을 받게 함
app.locals.ver = Date.now().toString(36);
//! 그림 주소에는 그림 버전을 넣음. 그림을 고쳐야만 바뀌어서 서버를 다시 켜도 그림은 다시 안 받음
app.locals.assets = '/assets/' + data.assetVer + '/';

app.set('view engine', 'ejs');
app.set('views', './views');
//! 보안 헤더 다른 사이트가 우리 화면을 틀 안에 넣거나 허락 안한 곳의 파일을 불러오지 못하게 함
//? 글꼴만 jsdelivr 에서 받아서 font-src 에 따로 넣음
app.disable('x-powered-by');
//? json 응답마다 비교값을 계산해 붙이지 않게 게임 응답은 매번 달라서 쓸모 없음
app.set('etag', false);
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  //? 0.2초마다 오가는 게임 API 응답은 화면이 아니라서 화면용 보안 헤더를 안 붙임
  if (req.path.startsWith('/game/') && req.path.length > 6) return next();
  res.set('Content-Security-Policy', "default-src 'self'; font-src 'self' https://cdn.jsdelivr.net; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'same-origin');
  res.set('Strict-Transport-Security', 'max-age=15552000');
  res.set('Cross-Origin-Opener-Policy', 'same-origin');
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(expressLayouts);
//! 버전이 들어간 그림 주소는 브라우저와 클라우드플레어에 1년 동안 저장해서 서버까지 안 옴
app.use('/assets/' + data.assetVer, express.static('./public/assets', { maxAge: '365d', immutable: true }));
//? js css 도 주소 뒤 v 가 지금 버전이면 1년 저장. 서버를 켤 때마다 버전이 바뀜
app.use(express.static('./public', {
  setHeaders: (res) => {
    if (res.req.query.v === app.locals.ver) res.set('Cache-Control', 'public, max-age=31536000, immutable');
  },
}));
//! 폰으로 들어오면 여기서 막음
app.use((req, res, next) => {
  const ua = req.headers['user-agent'] || '';
  if (ua.includes('Mobi') || ua.includes('Android') || ua.includes('iPhone') || ua.includes('iPad')) return res.render('mobile');
  next();
});
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(methodOverride('_method'));

app.get('/', checkLogin, loadPlayer, (req, res) => res.redirect('/game'));
app.use('/', require('./routes/auth'));
app.use('/rabbits', require('./routes/rabbits'));
app.use('/game', require('./routes/game'));
app.use('/', require('./routes/pages'));

app.use((req, res) => res.status(404).render('error', { code: 404, msg: '없는 페이지예요' }));
app.use((err, req, res, next) => {
  //? CastError 는 id 형식 틀렸을때 나옴
  if (err.name === 'CastError') return res.status(404).render('error', { code: 404, msg: '없는 페이지예요' });
  console.log(err);
  res.status(500).render('error', { code: 500, msg: '서버에서 문제가 생겼어요' });
});

// 끌때 한번 다 저장
process.on('SIGINT', async () => {
  for (const id in store.players) store.players[id].changed = true;
  await store.saveAll();
  process.exit(0);
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log('http://localhost:' + port));
