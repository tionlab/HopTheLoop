# 🐰 HopTheLoop

> 고리섬에서 여러 명이 함께 노는 브라우저 토끼 RPG. 웹소켓 없이 fetch 와 서버 메모리만으로 만든 실시간 멀티플레이 게임입니다.

<p>
  <img src="https://img.shields.io/badge/Node.js-339933?logo=node.js&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/Express-5-000000?logo=express" alt="Express" />
  <img src="https://img.shields.io/badge/EJS-B4CA65?logo=ejs&logoColor=black" alt="EJS" />
  <img src="https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white" alt="MongoDB" />
  <img src="https://img.shields.io/badge/License-MIT-orange" alt="License" />
</p>

---

![마을 광장](docs/images/plaza.png)

## 📖 프로젝트 소개

-   2026년 2학기 고급웹프로그래밍 기말 프로젝트 (개인)
-   주제: 「게임, 상태값 저장 및 실시간 활용」
-   수업에서 배운 기술만 사용: Node.js, Express, EJS, MongoDB(Mongoose), dotenv, bcrypt, method-override
-   웹소켓이나 Redis 같은 도구 없이, 기초적인 방식만으로 실시간 멀티플레이를 어디까지 완성도 있게 만들 수 있는지 확인해 보고자 함.

배경은 「고리섬」입니다. 토끼를 만들어 섬에 들어가면 다른 플레이어와 같은 맵에서 걷고, 채팅과 감정 표시를 주고받고, 퀘스트를 따라 이야기를 진행합니다.

게임의 큰 흐름은 다음과 같습니다.

-   모험: 몬스터와 싸우거나 채집하며 기운을 소모
-   상점: 얻은 아이템을 팔아 코인으로 바꿈
-   여가: 코인을 써서 카페 등에서 기운을 회복
-   꾸미기: 옷과 집 가구를 사는 코인 소비처

## 🖼️ 화면

| | |
|---|---|
| ![로그인](docs/images/login.png) | ![토끼 만들기](docs/images/new-rabbit.png) |
| **로그인 / 가입**: 고리섬 일러스트와 함께 보이는 로그인 화면 | **토끼 만들기**: 이름을 짓고 다섯 가지 털 색 중 하나를 고름 |
| ![대사](docs/images/dialog.png) | ![길 안내](docs/images/guide.png) |
| **이야기와 퀘스트**: 하단 대사창, 우측 상단 퀘스트 카드 | **길 안내**: 퀘스트 목적지까지 바닥에 점으로 길을 표시 |
| ![지도](docs/images/map.png) | ![카페](docs/images/cafe.png) |
| **지도**: 현재 맵의 건물과 출구, 내 위치(빨간 점) | **카페**: 음료를 마시며 쉬고 기운을 회복, 다른 토끼와 같은 방에서 만남 |
| ![토끼굴](docs/images/burrow.png) | ![상점](docs/images/shop.png) |
| **내 토끼굴**: 가구를 사서 원하는 자리에 배치 | **상점**: 코인으로 사고, 모은 물건을 팖 |
| ![랭킹](docs/images/ranking.png) | |
| **코인 랭킹**: 다른 토끼의 방명록과 집 방문으로 연결 | |

## ✨ 주요 기능

-   **회원가입 · 로그인**: bcrypt 로 비밀번호를 해시하고 JWT 를 쿠키에 담아 인증
-   **토끼 관리(CRUD)**: 토끼 만들기 · 수정 · 삭제
-   **실시간 맵 이동**: 같은 맵의 다른 플레이어가 움직이는 모습, 채팅 말풍선, 감정 표시(1~6 키)
-   **퀘스트와 이야기**: 메인 퀘스트, 서브 퀘스트, NPC 우정, 대사창
-   **전투와 채집**: 몬스터 사냥, 채집 지점, 보스
-   **낚시와 도감**: 낚시 미니게임과 물고기 도감
-   **생활 콘텐츠**: 가방, 상점, 옷장, 카페, 요리, 대장간
-   **집 꾸미기**: 토끼굴에 가구 배치, 다른 토끼 집 방문, 방명록
-   **소통**: 게시판 의뢰, 편지, 책 읽기, 코인 랭킹

### 콘텐츠 규모

| 항목 | 수 | 항목 | 수 |
|------|----|------|----|
| 맵 | 25 | 아이템 | 190 |
| 메인 퀘스트 | 101 | 옷 | 30 |
| 서브 퀘스트 | 112 | 요리법 | 23 |
| 우정 퀘스트 | 36 | NPC | 32 |
| 몬스터 | 31 | 책 / 편지 | 20 / 20 |
| 물고기 | 6 | 대사 파일 | 18 |

## 🛠️ 구현 방식

-   **실시간 동기화**: 클라이언트(`public/js/game.js` 의 `sync`)가 0.2초마다 `fetch` 로 `/game/sync` 를 호출해 내 상태를 보내고 같은 맵의 상태를 받습니다. 서버 쪽은 `controllers/gameController.js` 에서 처리합니다.
-   **접속 중 상태는 서버 메모리**: 접속한 플레이어의 위치와 상태는 DB 가 아니라 `store/hopstore.js` 에 두고 0.1초마다 tick 을 돌립니다. 바뀐 것만 5초마다 MongoDB 에 저장하고, 서버를 끌 때(SIGINT) 전부 저장합니다.
-   **벽 판정**: 맵마다 25px 칸 문자열 배열을 두고 `isWall` 로 검사합니다.
-   **맵 이동**: 출구 사각형에 닿으면 서버 `/game/warp` 가 퀘스트 잠금을 확인한 뒤 이동시킵니다.
-   **카메라와 그리기**: 카메라는 `world` div 를 반대 방향으로 밀어서 구현하고, 겹침 순서는 y 좌표를 `zIndex` 로 씁니다. 캐릭터 애니메이션은 스프라이트 시트를 `backgroundPosition` 으로 넘깁니다.
-   **길 안내**: 같은 맵 안에서는 클라이언트의 A* (`findPath`)로 점을 찍고, 다른 맵의 목적지는 서버가 맵 사이를 너비우선탐색(`findMap`, `guideOf`)해서 다음 출구를 알려 줍니다.
-   **가짜 플레이어**: `store/bots.js` 의 가짜 플레이어는 서버 메모리에만 있고(DB 저장 없음), 진짜 플레이어와 같은 퀘스트 엔진으로 퀘스트를 깹니다. `ON` 상수로 끌 수 있습니다.
-   **그 밖에**: 휴대폰 접속은 안내 화면(`mobile.ejs`)으로 막고, `app.js` 에서 보안 헤더(CSP, X-Frame-Options 등)를 설정합니다.

## 📁 프로젝트 구조

```
HopTheLoop/
├── app.js               # 서버 진입점, 보안 헤더, 종료 시 저장
├── config/              # DB 연결, 데이터 로드
├── controllers/         # auth, game, page, rabbit 컨트롤러
├── data/                # 맵, 퀘스트, 아이템, 몬스터, NPC, 대사 등 JSON
├── middlewares/         # 로그인 확인
├── models/              # User, Rabbit, House, Guestbook
├── public/
│   ├── assets/          # 캐릭터, 맵, 아이템, UI 이미지
│   ├── css/
│   └── js/              # game.js(클라이언트 게임), form.js, loading.js
├── routes/              # auth, game, pages, rabbits
├── store/               # hopstore(접속 상태), bots, boss, player, warn
└── views/               # EJS 화면 (game, shop, closet, house, ...)
```

## 🚀 시작하기

### 요구 사항

-   Node.js
-   MongoDB (로컬 mongod 또는 MongoDB Atlas)

### 설치

```bash
npm install
```

### 환경 변수

`.env.example` 을 `.env` 로 복사해 값을 채웁니다.

```bash
cp .env.example .env
```

| 이름 | 설명 |
|------|------|
| `MONGO_URI` | MongoDB 접속 주소 (예: `mongodb://127.0.0.1:27017/hoptheloop`) |
| `JWT_SECRET` | 로그인 토큰 서명용 비밀 값 (길고 무작위한 문자열) |
| `PORT` | 서버 포트 (비우면 3000) |

### 실행

```bash
npm start      # 일반 실행
npm run dev    # nodemon 으로 개발 실행
```

기본 주소는 http://localhost:3000 입니다.

## ⚠️ 유의사항

-   데스크톱 브라우저용입니다. 휴대폰으로 접속하면 안내 화면이 나옵니다.
-   발표용으로 운영하던 데모 서버는 운영을 마쳐 접속할 수 없습니다.
-   서버를 끌 때는 Ctrl+C(SIGINT)로 종료해야 접속 중이던 상태가 모두 저장됩니다.

## 👤 기여자

개인 프로젝트로, 기획 · 개발 · 구현 · 문서화 모두 **Tation** 이 단독으로 진행했습니다.

## 📄 라이선스

MIT License. 자세한 내용은 [LICENSE](LICENSE) 파일을 참고하세요.
