const express = require('express');
const c = require('../controllers/rabbitController');
const { checkLogin } = require('../middlewares/auth');
const router = express.Router();

router.use(checkLogin);
router.get('/new', c.newPage);
router.post('/', c.create);
router.route('/me').get(c.show).put(c.update).delete(c.remove);

module.exports = router;
