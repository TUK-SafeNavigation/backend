import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';

type Point = { type: 'Point'; coordinates: [number, number] };
type ItemRow = {
  model_version: string;
  type: string;
  weight: number;
  radius_m: number;
};
type SegmentRow = { id: string; coverage: Record<string, number> };
type PointRow = {
  segment_id: string;
  location: Point;
  facility_ids: string[];
};
type FacilityRow = {
  id: string;
  type: string;
  location: Point;
  range_m: number;
  value: number;
};

// 지금 쓰는 공식에 들어가는 시설
const FIND_ITEMS = `
  SELECT t.*
  FROM score_item t JOIN score_model m ON m.version = t.model_version
  WHERE m.is_active
  ORDER BY t.weight DESC`;

// 구간마다 시설이 닿는 비율 (0~1)
const FIND_SEGMENTS = `
  SELECT c.edge_id::text AS id, json_object_agg(c.type, c.ratio) AS coverage
  FROM edge_coverage c JOIN score_model m ON m.version = c.model_version
  WHERE m.is_active AND c.edge_id = ANY ($1::bigint[])
  GROUP BY c.edge_id`;

// 점수를 낼 때(03_score.sql)와 같은 점을 찍고, 점마다 닿는 시설을 찾는다
const FIND_POINTS = `
  SELECT e.edge_id::text AS segment_id, ST_AsGeoJSON(ST_Transform(p.geom, 4326), 6)::json AS location,
         ARRAY(SELECT f.facility_id
               FROM score_item t JOIN safety_facility f ON f.type = t.type AND ST_DWithin(f.geom, p.geom, t.radius_m)
               WHERE t.model_version = m.version
                 AND (f.range_m IS NULL OR ST_DWithin(f.geom, p.geom, f.range_m))) AS facility_ids
  FROM score_model m
  CROSS JOIN road_edge e
  CROSS JOIN LATERAL (SELECT greatest(1, ceil(e.length_m / 10)) AS n) k
  CROSS JOIN LATERAL generate_series(0, k.n::int) AS i
  CROSS JOIN LATERAL (SELECT ST_LineInterpolatePoint(e.geom, i / k.n) AS geom) p
  WHERE m.is_active AND e.edge_id = ANY ($1::bigint[])
  ORDER BY e.edge_id, i`;

const FIND_FACILITIES = `
  SELECT f.facility_id AS id, f.type, ST_AsGeoJSON(ST_Transform(f.geom, 4326), 6)::json AS location,
         least(f.range_m, t.radius_m) AS range_m,
         CASE WHEN f.is_partial THEN m.partial_value ELSE 1 END AS value
  FROM score_model m
  JOIN score_item t ON t.model_version = m.version
  JOIN safety_facility f ON f.type = t.type
  WHERE m.is_active AND f.facility_id = ANY ($1)`;

/** 구간 점수가 왜 그렇게 나왔는지 보여 줄 때 쓴다. 지도 화면 전용이다. */
@Injectable()
export class ScoreBasisService {
  constructor(private readonly db: DatabaseService) {}

  async find(segmentIds: string[]) {
    const [items, segments, points] = await Promise.all([
      this.db.query<ItemRow>(FIND_ITEMS),
      this.db.query<SegmentRow>(FIND_SEGMENTS, [segmentIds]),
      this.db.query<PointRow>(FIND_POINTS, [segmentIds]),
    ]);
    const facilities = await this.db.query<FacilityRow>(FIND_FACILITIES, [
      unique(points.flatMap((p) => p.facility_ids)),
    ]);

    const facilityOf = new Map(facilities.map((f) => [f.id, f]));
    const pointsOf = new Map<string, PointRow[]>(
      segments.map((s) => [s.id, []]),
    );
    for (const point of points) pointsOf.get(point.segment_id)?.push(point);

    // 점 하나에서 종류마다 얼마로 셌는지. 같은 종류가 겹치면 가장 큰 값 하나만 센다
    const valuesAt = (point: PointRow) => {
      const values: Record<string, number> = {};
      for (const id of point.facility_ids) {
        const { type, value } = facilityOf.get(id)!;
        values[type] = Math.max(values[type] ?? 0, value);
      }
      return values;
    };

    return {
      scoreModelVersion: items[0].model_version,
      items: items.map((item) => ({
        type: item.type,
        weight: item.weight,
        radiusM: item.radius_m,
      })),
      segments: segments.map((segment) => {
        const own = pointsOf.get(segment.id) ?? [];
        return {
          segmentId: segment.id,
          coverage: segment.coverage, // 점마다 센 값의 평균과 같다
          facilityIds: unique(own.flatMap((p) => p.facility_ids)),
          points: own.map((p) => ({
            location: p.location,
            values: valuesAt(p),
          })),
        };
      }),
      facilities: facilities.map((f) => ({
        facilityId: f.id,
        type: f.type,
        location: f.location,
        rangeM: f.range_m,
        value: f.value, // 1은 그대로, 0.5는 절반만 인정 (차도용이거나 방향을 모르는 CCTV)
      })),
    };
  }
}

const unique = (ids: string[]) => [...new Set(ids)];
