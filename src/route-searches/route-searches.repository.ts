import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type { Candidate } from './pick-routes.js';
import type { RouteSearch } from './route-searches.schemas.js';

const WALK_METERS_PER_SECOND = 4000 / 3600; // 시속 4km

type LineString = { type: 'LineString'; coordinates: [number, number][] };
type Segment = {
  segmentId: string;
  distanceM: number;
  score: number;
  geometry: LineString;
};

export type FoundRoute = Candidate & {
  lambda: number;
  geometry: LineString;
  segments: Segment[];
};

export type RouteQuery = {
  from: string;
  to: string;
  lambdas: number[];
  scoreModelVersion: string;
  marginM: number;
  avoidEdgeIds?: string[];
};

// λ마다 길 하나를 찾아, 구간을 순서대로 이어 붙인다
const FIND_ROUTES = `
  SELECT l.lambda,
         array_agg(r.edge_id::text ORDER BY r.step) AS edge_ids,
         sum(r.length_m) AS distance_m,
         100 * sum(r.length_m * r.score) / sum(r.length_m) AS score,
         ST_AsGeoJSON(ST_Transform(ST_MakeLine(r.geom ORDER BY r.step), 4326), 6)::json AS geometry,
         json_agg(json_build_object(
           'segmentId', r.edge_id::text,
           'distanceM', round(r.length_m::numeric, 1),
           'score', round((100 * r.score)::numeric, 1),
           'geometry', ST_AsGeoJSON(ST_Transform(r.geom, 4326), 6)::json) ORDER BY r.step) AS segments
  FROM unnest($1::float8[]) AS l (lambda),
       LATERAL find_route($2, $3, l.lambda, $4, $5, $6) AS r
  GROUP BY l.lambda
  ORDER BY l.lambda`;

@Injectable()
export class RouteSearchesRepository {
  constructor(private readonly db: DatabaseService) {}

  /** 지금 쓰는 데이터 번호와 점수 공식 번호 */
  async findVersions() {
    const [row] = await this.db.query<{ dataset: string; score_model: string }>(
      `SELECT (SELECT version FROM dataset_version WHERE is_active) AS dataset,
              (SELECT version FROM score_model WHERE is_active) AS score_model`,
    );
    return { datasetVersion: row.dataset, scoreModelVersion: row.score_model };
  }

  /** 출발지와 도착지에서 가장 가까운 교차점. 500m 안에 없으면 null */
  async findNearestNodes({
    origin,
    destination,
  }: Pick<RouteSearch, 'origin' | 'destination'>) {
    const [row] = await this.db.query<{
      from: string | null;
      to: string | null;
    }>('SELECT nearest_node($1, $2) AS "from", nearest_node($3, $4) AS "to"', [
      origin.lng,
      origin.lat,
      destination.lng,
      destination.lat,
    ]);
    return row;
  }

  /** λ마다 길을 하나씩 찾는다. 잇는 길이 없으면 빈 목록 */
  async findRoutes(query: RouteQuery): Promise<FoundRoute[]> {
    const rows = await this.db.query<{
      lambda: number;
      edge_ids: string[];
      distance_m: number;
      score: number;
      geometry: LineString;
      segments: Segment[];
    }>(FIND_ROUTES, [
      query.lambdas,
      query.from,
      query.to,
      query.scoreModelVersion,
      query.marginM,
      query.avoidEdgeIds ?? [],
    ]);

    // 화면에 보이는 값으로 반올림한 뒤에 비교한다. 그래야 "40점인데 목표 미달" 같은 일이 없다.
    return rows.map((row) => ({
      lambda: row.lambda,
      edgeIds: row.edge_ids,
      distanceM: Math.round(row.distance_m),
      durationSeconds: Math.round(row.distance_m / WALK_METERS_PER_SECOND),
      score: Math.round(row.score * 10) / 10,
      geometry: row.geometry,
      segments: row.segments,
    }));
  }
}
