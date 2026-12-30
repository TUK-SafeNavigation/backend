import {
  isSameRoute,
  pickFastest,
  pickRecommended,
  withinDetour,
  type Candidate,
} from './pick-routes.js';

const route = (
  durationSeconds: number,
  score: number,
  edgeIds = [`${durationSeconds}-${score}`],
): Candidate => ({
  edgeIds,
  distanceM: durationSeconds, // 시험에서는 1초에 1m
  durationSeconds,
  score,
});
const limits = { targetScore: 40, maxExtraTimeSeconds: 300 };

describe('추천 길 고르기', () => {
  it('목표를 넘는 길 중에서 가장 빠른 길을 고른다', () => {
    const picked = pickRecommended(
      [route(1000, 20), route(1100, 45), route(1200, 60)],
      limits,
    );
    expect(picked.durationSeconds).toBe(1100);
  });

  it('목표 점수와 같으면 넘은 것으로 본다', () => {
    expect(
      pickRecommended(
        [route(1000, 39.9), route(1100, 40), route(1200, 60)],
        limits,
      ).score,
    ).toBe(40);
  });

  it('우회 한도를 넘는 길은 점수가 높아도 고르지 않는다', () => {
    expect(
      pickRecommended(
        [route(1000, 20), route(1300, 30), route(1301, 90)],
        limits,
      ).score,
    ).toBe(30);
  });

  it('목표를 넘는 길이 없으면 점수가 가장 높은 길을 고른다', () => {
    expect(
      pickRecommended(
        [route(1000, 20), route(1100, 35), route(1200, 30)],
        limits,
      ).score,
    ).toBe(35);
  });

  it('빠른 길이 이미 목표를 넘으면 그 길을 고른다', () => {
    expect(
      pickRecommended([route(1000, 50), route(1100, 80)], limits)
        .durationSeconds,
    ).toBe(1000);
  });
});

it('빠른 길은 점수와 상관없이 가장 짧은 길이다', () => {
  expect(pickFastest([route(1100, 90), route(1000, 5)]).durationSeconds).toBe(
    1000,
  );
});

it('우회 한도는 빠른 길을 기준으로 잰다', () => {
  expect(
    withinDetour([route(1000, 0), route(1300, 0), route(1301, 0)], limits),
  ).toHaveLength(2);
});

it('지나가는 구간이 모두 같아야 같은 길이다', () => {
  expect(isSameRoute(route(1, 1, ['1', '2']), route(2, 2, ['1', '2']))).toBe(
    true,
  );
  expect(isSameRoute(route(1, 1, ['1', '2']), route(1, 1, ['1', '3']))).toBe(
    false,
  );
});
