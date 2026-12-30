//! 버튼을 빨리 두번 누르거나 다른 버튼을 이어 눌러도 요청은 한번만 보냄
//? 같은 집 가구를 동시에 고치면 서버가 블랙 햇 문구를 띄우니까 보통 사용자는 겹치지 않게
let sent = false;
document.addEventListener('submit', (e) => {
  if (sent) {
    e.preventDefault();
    return;
  }
  sent = true;
  e.target.classList.add('sent');
});
//? 뒤로 가기로 돌아온 화면은 예전 상태 그대로라 다시 누를 수 있게 풀어줌
window.addEventListener('pageshow', () => {
  sent = false;
  document.querySelectorAll('form.sent').forEach((f) => f.classList.remove('sent'));
});
