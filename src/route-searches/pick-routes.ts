/** DB가 찾아 준 길 하나 */
export type Candidate = {
  edgeIds: string[]; // 지나가는 도로 구간 번호. 같은 길인지 비교할 때 쓴다
  distanceM: number;
  durationSeconds: number;
  score: number; // 안심 점수 0~100
};

export type Limits = { targetScore: number; maxExtraTimeSeconds: number };

/** 안전을 따지지 않은 길. 다른 길을 비교하는 기준이다. */
export function pickFastest<T extends Candidate>(candidates: T[]): T {
  return candidates.reduce((best, c) =>
    c.distanceM < best.distanceM ? c : best,
  );
}

/**
 * 추천 길을 고른다.
 * 1. 빠른 길보다 우회 한도를 넘게 더 걸리는 길은 뺀다.
 * 2. 목표 점수를 넘는 길이 있으면 그중 가장 빠른 길.
 * 3. 하나도 없으면 점수가 가장 높은 길 (목표 미달).
 */
export function pickRecommended<T extends Candidate>(
  candidates: T[],
  limits: Limits,
): T {
  const allowed = withinDetour(candidates, limits);
  const passed = allowed.filter((c) => c.score >= limits.targetScore);
  return passed.length > 0
    ? pickFastest(passed)
    : allowed.reduce((best, c) => (c.score > best.score ? c : best));
}

/** 우회 한도 안에 드는 길만 남긴다. */
export function withinDetour<T extends Candidate>(
  candidates: T[],
  { maxExtraTimeSeconds }: Limits,
): T[] {
  const limit = pickFastest(candidates).durationSeconds + maxExtraTimeSeconds;
  return candidates.filter((c) => c.durationSeconds <= limit);
}

export function isSameRoute(a: Candidate, b: Candidate): boolean {
  return a.edgeIds.join() === b.edgeIds.join();
}
