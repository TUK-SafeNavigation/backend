# 안심길 백엔드

출발지와 도착지를 주면, 후보 길 가운데 우회 한도 안에서 목표 안심 점수를 넘는 가장 빠른 길을 추천한다.
지금은 시흥시와 안산시의 걷는 길만 다룬다.

## 준비물

- Node.js 22 이상
- Docker Desktop

## 처음 한 번

```bash
npm install
copy .env.example .env      # 맥은 cp .env.example .env
docker compose up -d        # DB 켜기
npm run db:setup            # 표 만들기, 데이터 넣기, 점수 계산 (1분 안팎)
```

## 켜기

```bash
npm run start:dev
```

브라우저에서 http://localhost:3000 을 열면 지도에서 길을 찾아볼 수 있다.

## API

| 번호 | 주소 | 하는 일 |
|---|---|---|
| API22 | `GET /api/v1/facilities?bbox=126.735,37.345,126.750,37.355&types=POLICE,FIRE` | 지도 범위 안의 시설 |
| API23 | `POST /api/v1/route-searches` | 추천 길, 빠른 길, 다른 길 |
| (데모 화면 전용) | `POST /api/v1/demo/score-basis` | 구간 점수에 들어간 시설과 그 범위 |

```json
{ "origin": { "lng": 126.7427, "lat": 37.3516 }, "destination": { "lng": 126.7540, "lat": 37.3441 }, "targetScore": 30, "maxExtraTimeSeconds": 300 }
```

## 폴더

| 폴더 | 담은 것 |
|---|---|
| `data/` | 정제 데이터. 원본 파일 목록은 `manifest.json` |
| `db/sql/` | 표, 데이터 넣기, 안심 점수, 길찾기 함수 |
| `src/facilities/` | API22 시설 조회 |
| `src/route-searches/` | API23 경로 검색. 추천 규칙은 `pick-routes.ts` |
| `src/demo/` | 지도 화면에서 점수 계산 범위를 보여 줄 때만 쓰는 API |
| `src/common/`, `src/database/` | 오류 모양, 요청 번호, DB 연결 |
| `public/` | 결과를 확인하는 지도 화면 |

## 시험

```bash
npm test              # 추천 규칙
npm run db:test       # 점수 계산, 도로 연결, A*와 다익스트라 비교 (DB가 켜져 있어야 한다)
npm run test:e2e      # API (DB가 켜져 있어야 한다)
```

## 안심 점수

도로 구간에 10m마다 점을 찍고, 시설마다 닿는 점의 비율에 만점을 곱해 더한다. 비중과 거리는 시험값이다.

| 시설 | 만점 | 닿는 거리 |
|---|---|---|
| CCTV | 70 | 30m (차도용이거나 방향을 모르면 절반만 인정) |
| 방범벨 | 15 | 50m |
| 경찰서·지구대·파출소 | 10 | 300m |
| 소방서·119안전센터 | 5 | 300m |
| 보안등 | 추후 추가 예정 | |

바꾸려면 `db/sql/03_score.sql` 아래쪽의 `score_item`을 고치고 `npm run db:setup`을 다시 실행한다. 공식을 바꾸면 이름(`version`)도 바꾼다.

### 보안등 넣기 (좌표가 있는 자료를 받은 뒤)

1. `data/facility.csv`에 `type`이 `SECURITY_LIGHT`인 줄을 넣는다. 위도와 경도가 있어야 한다.
2. `db/sql/03_score.sql`의 `score_item`에 `SECURITY_LIGHT` 줄을 더하고, 다른 비중을 줄여 합을 1로 맞춘다.
3. `src/facilities/facilities.schemas.ts`의 `FACILITY_TYPES`에 `'SECURITY_LIGHT'`를 더한다.
4. `public/map.js`에서 보안등을 `PLANNED`에서 `TYPE`으로 옮긴다.
5. `npm run db:setup`을 실행한다.

## 출처

도로: © OpenStreetMap contributors, ODbL 1.0. 시설: 공공데이터포털(파일마다 `data/manifest.json`에 적음).
