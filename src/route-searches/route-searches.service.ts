import { randomUUID } from 'node:crypto';
import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import {
  isSameRoute,
  pickFastest,
  pickRecommended,
  withinDetour,
} from './pick-routes.js';
import {
  RouteSearchesRepository,
  type FoundRoute,
  type RouteQuery,
} from './route-searches.repository.js';
import type { RouteSearch } from './route-searches.schemas.js';

const LAMBDAS = [0, 0.5, 1, 2, 4, 8, 16]; // 0은 빠른 길, 클수록 안전을 더 따진다
const MARGINS_M = [500, 3000]; // 출발과 도착을 감싼 네모에서 이만큼 넓혀 찾는다. 못 찾으면 더 넓힌다

@Injectable()
export class RouteSearchesService {
  constructor(private readonly repository: RouteSearchesRepository) {}

  async search(search: RouteSearch) {
    const { from, to } = await this.findEnds(search);
    const { datasetVersion, scoreModelVersion } =
      await this.repository.findVersions();
    const { candidates, query } = await this.findCandidates({
      from,
      to,
      lambdas: LAMBDAS,
      scoreModelVersion,
    });

    // 추천 길이 지나는 구간을 비싸게 하고 한 번 더 찾아 다른 길을 얻는다
    const first = pickRecommended(candidates, search);
    const [detour] = await this.repository.findRoutes({
      ...query,
      lambdas: [first.lambda],
      avoidEdgeIds: first.edgeIds,
    });

    // 새로 찾은 길이 더 나을 수도 있어서, 후보에 넣고 다시 고른다
    const all = [...candidates, detour];
    const fastest = pickFastest(all);
    const recommended = pickRecommended(all, search);
    const alternative = withinDetour([detour, first, fastest], search).find(
      (route) =>
        !isSameRoute(route, recommended) && !isSameRoute(route, fastest),
    );

    const toResponse = (kind: string, route: FoundRoute) => ({
      routeId: randomUUID(),
      kind,
      distanceM: route.distanceM,
      durationSeconds: route.durationSeconds,
      extraTimeSeconds: route.durationSeconds - fastest.durationSeconds,
      score: route.score,
      scoreModelVersion,
      targetMet: route.score >= search.targetScore,
      geometry: route.geometry,
      segments: route.segments,
    });
    return {
      searchId: randomUUID(),
      datasetVersion,
      routes: [
        toResponse('RECOMMENDED', recommended),
        // 추천 길이 빠른 길과 같으면 한 번만 준다 (이때 추천 길의 extraTimeSeconds는 0)
        ...(isSameRoute(recommended, fastest)
          ? []
          : [toResponse('FASTEST', fastest)]),
        ...(alternative ? [toResponse('ALTERNATIVE', alternative)] : []),
      ],
    };
  }

  private async findEnds(search: RouteSearch) {
    const { from, to } = await this.repository.findNearestNodes(search);
    if (!from || !to) {
      throw new UnprocessableEntityException({
        code: 'NO_ROAD_NEARBY',
        message: `${from ? '도착지' : '출발지'} 근처에 길 데이터가 없습니다.`,
      });
    }
    if (from === to) {
      throw new UnprocessableEntityException({
        code: 'SAME_LOCATION',
        message: '출발지와 도착지가 너무 가깝습니다.',
      });
    }
    return { from, to };
  }

  private async findCandidates(base: Omit<RouteQuery, 'marginM'>) {
    for (const marginM of MARGINS_M) {
      const query = { ...base, marginM };
      const candidates = await this.repository.findRoutes(query);
      if (candidates.length > 0) return { candidates, query };
    }
    throw new UnprocessableEntityException({
      code: 'ROUTE_NOT_FOUND',
      message: '두 곳을 잇는 길을 찾지 못했습니다.',
    });
  }
}
