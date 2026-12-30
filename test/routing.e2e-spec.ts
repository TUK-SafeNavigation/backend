import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { setupApp } from '../src/app.setup.js';

// 진짜 DB로 시험한다. 먼저 docker compose up -d 와 npm run db:setup 을 실행해 둔다.
let app: NestExpressApplication;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>();
  setupApp(app);
  await app.init();
});
afterAll(() => app.close());

type Route = {
  kind: string;
  distanceM: number;
  durationSeconds: number;
  extraTimeSeconds: number;
  score: number;
  targetMet: boolean;
  geometry: { coordinates: number[][] };
  segments: {
    segmentId: string;
    score: number;
    geometry: { coordinates: number[][] };
  }[];
};
const search = (body: object) =>
  request(app.getHttpServer()).post('/api/v1/route-searches').send(body);
const facilities = (query: object) =>
  request(app.getHttpServer()).get('/api/v1/facilities').query(query);

const jeongwang = { lng: 126.7427, lat: 37.3516 }; // 정왕역
const university = { lng: 126.7336, lat: 37.3402 }; // 한국공학대
const park = { lng: 126.754, lat: 37.3441 }; // 큰솔공원

describe('API23 경로 검색', () => {
  // 비교용 경로. 데이터나 점수 공식을 바꾸면 이 값도 바뀐다.
  it.each([
    [
      '정왕역 → 큰솔공원',
      jeongwang,
      park,
      [1420, 1278, 19],
      [1446, 1302, 36.3],
    ],
    [
      '본오동 → 한대앞역',
      { lng: 126.872, lat: 37.295 },
      { lng: 126.8536, lat: 37.3098 },
      [2943, 2648, 27.9],
      [2954, 2659, 34.3],
    ],
  ])('%s', async (_name, origin, destination, fastest, recommended) => {
    const { body } = await search({ origin, destination }).expect(200);
    const summary = Object.fromEntries(
      (body.routes as Route[]).map((r) => [
        r.kind,
        [r.distanceM, r.durationSeconds, r.score],
      ]),
    );
    expect(summary).toMatchObject({
      FASTEST: fastest,
      RECOMMENDED: recommended,
    });
  });

  it('빠른 길이 이미 목표를 넘으면 추천 길 하나로 준다', async () => {
    const { body } = await search({
      origin: { lng: 126.8665, lat: 37.3028 }, // 상록수역
      destination: { lng: 126.8615, lat: 37.317 }, // 성호공원 근처
    }).expect(200);
    expect(body.routes[0]).toMatchObject({
      kind: 'RECOMMENDED',
      distanceM: 2215,
      extraTimeSeconds: 0,
      score: 40.4,
    });
    expect((body.routes as Route[]).map((r) => r.kind)).not.toContain(
      'FASTEST',
    );
  });

  it('목표를 넘는 길이 없으면 오류가 아니라 목표 미달로 알린다', async () => {
    const { body } = await search({
      origin: jeongwang,
      destination: university,
      targetScore: 90,
    }).expect(200);
    expect(body.routes[0]).toMatchObject({
      kind: 'RECOMMENDED',
      targetMet: false,
    });
  });

  it('구간을 순서대로 이으면 길 전체의 선과 같다', async () => {
    const { body } = await search({
      origin: jeongwang,
      destination: university,
    }).expect(200);
    for (const route of body.routes as Route[]) {
      const joined = route.segments.flatMap((s, i) =>
        s.geometry.coordinates.slice(i === 0 ? 0 : 1),
      );
      expect(joined).toEqual(route.geometry.coordinates);
    }
  });

  it.each([
    [
      '목표 점수가 100을 넘음',
      { origin: jeongwang, destination: university, targetScore: 150 },
    ],
    [
      '좌표가 글자',
      { origin: { lng: '126.7427', lat: 37.3516 }, destination: university },
    ],
    ['도착지가 없음', { origin: jeongwang }],
    ['모르는 항목', { origin: jeongwang, destination: university, target: 40 }],
  ])('400 %s', async (_name, body) => {
    const res = await search(body).expect(400);
    expect(res.body).toEqual({
      code: 'INVALID_REQUEST',
      message: expect.any(String),
      requestId: res.headers['x-request-id'],
    });
  });

  it.each([
    ['NO_ROAD_NEARBY', { lng: 126.978, lat: 37.566 }], // 서울시청
    ['SAME_LOCATION', university],
  ])('422 %s', async (code, origin) => {
    const res = await search({ origin, destination: university }).expect(422);
    expect(res.body.code).toBe(code);
  });
});

describe('API22 시설 조회', () => {
  const bbox = '126.735,37.345,126.750,37.355'; // 정왕역 근처

  it('고른 종류만 출처, 기준일과 함께 준다', async () => {
    const { body } = await facilities({ bbox, types: 'POLICE,FIRE' }).expect(
      200,
    );
    expect(body.truncated).toBe(false);
    expect(body.items).toHaveLength(2);
    expect(body.items[0]).toEqual({
      facilityId: 'P00028',
      type: 'POLICE',
      name: '정왕지구대',
      address: '경기도 시흥시 정왕신길로 216',
      location: { type: 'Point', coordinates: [126.740986, 37.348771] },
      operatingInfo: null,
      source: '경찰청_전국 지구대 파출소 주소 현황',
      referenceDate: '2025-12-31',
    });
  });

  it('개수를 넘으면 일부만 주고 알려 준다', async () => {
    const { body } = await facilities({ bbox, limit: 3 }).expect(200);
    expect(body.items).toHaveLength(3);
    expect(body.truncated).toBe(true);
  });

  it.each([
    {},
    { bbox: '1,2' },
    { bbox: '126,37,127,38' },
    { bbox, types: 'LAMP' },
  ])('400 %j', async (query) => {
    await facilities(query).expect(400);
  });
});

describe('구간 점수의 근거 (데모 화면 전용)', () => {
  type Values = Record<string, number>;
  type Basis = {
    segmentId: string;
    coverage: Values;
    points: { values: Values }[];
  };
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

  it('점의 평균이 시설별 비율이 되고, 비중대로 더하면 구간의 안심 점수가 된다', async () => {
    const { body: found } = await search({
      origin: jeongwang,
      destination: park,
    }).expect(200);
    const segments = (found.routes as Route[]).flatMap((r) => r.segments);
    const { body } = await request(app.getHttpServer())
      .post('/api/v1/demo/score-basis')
      .send({ segmentIds: segments.map((s) => s.segmentId) })
      .expect(200);

    const items = body.items as { type: string; weight: number }[];
    expect(items.map((item) => [item.type, item.weight])).toEqual([
      ['CCTV', 0.7],
      ['EMERGENCY_BELL', 0.15],
      ['POLICE', 0.1],
      ['FIRE', 0.05],
    ]);
    const basis = new Map(
      (body.segments as Basis[]).map((b) => [b.segmentId, b]),
    );
    for (const { segmentId, score } of segments) {
      const { coverage, points } = basis.get(segmentId)!;
      for (const { type } of items) {
        const counted = points.map((p) => p.values[type] ?? 0);
        expect(sum(counted) / points.length).toBeCloseTo(coverage[type], 9);
      }
      const total = 100 * sum(items.map((i) => i.weight * coverage[i.type]));
      expect(Math.abs(total - score)).toBeLessThan(0.051); // score는 소수 첫째 자리로 반올림한 값이다
    }
  });

  it('400 번호가 아닌 값', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/demo/score-basis')
      .send({ segmentIds: ['1; DROP TABLE cctv'] })
      .expect(400);
  });
});
