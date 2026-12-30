const express = require('express');
const c = require('../controllers/gameController');
const { checkLogin, loadPlayer } = require('../middlewares/auth');
const router = express.Router();

//? 게임 데이터 파일은 누구에게나 똑같아서 로그인 검사 전에 둠
router.get('/data.js', c.dataFile);
router.use(checkLogin, loadPlayer);
router.get('/', c.page);
router.get('/init', c.init);
router.get('/map', c.map);
router.post('/sync', c.sync);
router.post('/warp', c.warp);
router.post('/attack', c.attack);
router.post('/gather', c.gather);
router.post('/fish', c.fish);
router.post('/talk', c.talk);
router.post('/escort', c.escort);
router.post('/spot', c.spot);
router.post('/place/:code', c.place);
router.post('/chat', c.chat);
router.post('/emote', c.emote);
router.post('/bag/:code/use', c.useItem);
router.delete('/bag/:code', c.dropItem);

module.exports = router;
