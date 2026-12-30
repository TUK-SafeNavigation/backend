import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type { FacilityQuery } from './facilities.schemas.js';

type FacilityRow = {
  id: string;
  type: string;
  name: string;
  address: string | null;
  operating_info: string | null;
  source: string;
  reference_date: string;
  location: { type: 'Point'; coordinates: [number, number] };
};

// 지도 한가운데에서 가까운 것부터 준다. 개수가 넘치면 먼 것이 빠진다.
const FIND_IN_BOX = `
  WITH box AS (SELECT ST_Transform(ST_MakeEnvelope($1, $2, $3, $4, 4326), 5179) AS geom),
  item AS (
    SELECT cctv_id AS id, 'CCTV' AS type, purpose AS name, address, NULL AS operating_info, source, reference_date, geom
    FROM cctv
    UNION ALL
    SELECT facility_id, type, name, address, operating_info, source, reference_date, geom
    FROM facility
  )
  SELECT i.id, i.type, i.name, i.address, i.operating_info, i.source, i.reference_date::text,
         ST_AsGeoJSON(ST_Transform(i.geom, 4326), 6)::json AS location
  FROM item i, box
  WHERE ST_Intersects(i.geom, box.geom) AND i.type = ANY ($5)
  ORDER BY i.geom <-> ST_Centroid(box.geom), i.id
  LIMIT $6`;

@Injectable()
export class FacilitiesService {
  constructor(private readonly db: DatabaseService) {}

  async find({ bbox, types, limit }: FacilityQuery) {
    const [[dataset], rows] = await Promise.all([
      this.db.query<{ version: string }>(
        'SELECT version FROM dataset_version WHERE is_active',
      ),
      // 하나 더 달라고 해서, 정말 더 있는지 확인한다
      this.db.query<FacilityRow>(FIND_IN_BOX, [
        bbox.minLng,
        bbox.minLat,
        bbox.maxLng,
        bbox.maxLat,
        types,
        limit + 1,
      ]),
    ]);
    return {
      datasetVersion: dataset.version,
      truncated: rows.length > limit,
      items: rows.slice(0, limit).map((row) => ({
        facilityId: row.id,
        type: row.type,
        name: row.name,
        address: row.address,
        location: row.location,
        operatingInfo: row.operating_info,
        source: row.source,
        referenceDate: row.reference_date,
      })),
    };
  }
}
