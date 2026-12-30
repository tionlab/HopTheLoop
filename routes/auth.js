const express = require('express');
const c = require('../controllers/authController');
const { checkLogin } = require('../middlewares/auth');
const router = express.Router();

router.get('/login', c.loginPage);
router.get('/signup', c.signupPage);
router.post('/auth/login', c.login);
router.post('/auth/signup', c.signup);
router.post('/auth/logout', checkLogin, c.logout);

module.exports = router;
