// 그림이랑 글꼴 다 받으면 ready 붙임
const fontsReady = Promise.all([
  document.fonts.load("16px 'Cafe24Surround'"),
  document.fonts.load("16px 'LevelUp'"),
]);
window.addEventListener('load', () => {
  fontsReady.then(() => document.body.classList.add('ready'));
});
// 글꼴 서버 느리면 8초 뒤엔 그냥 띄움
setTimeout(() => document.body.classList.add('ready'), 8000);
