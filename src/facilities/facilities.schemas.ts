import { z } from 'zod';

export const FACILITY_TYPES = [
  'CCTV',
  'EMERGENCY_BELL',
  'POLICE',
  'FIRE',
] as const;
const MAX_DEGREES = 0.2; // 약 20km. 이보다 넓은 지도에서는 시설을 하나씩 보여 줄 수 없다

const bbox = z
  .string({ error: '지도 범위(bbox)가 필요합니다' })
  .transform((text) =>
    text.split(',').map((part) => (part.trim() === '' ? NaN : Number(part))),
  )
  .refine((n) => n.length === 4 && n.every(Number.isFinite), {
    error: '"최소경도,최소위도,최대경도,최대위도" 모양이어야 합니다',
    abort: true,
  })
  .transform(([minLng, minLat, maxLng, maxLat]) => ({
    minLng,
    minLat,
    maxLng,
    maxLat,
  }))
  .refine(
    (b) =>
      b.minLng >= 124 && b.maxLng <= 132 && b.minLat >= 33 && b.maxLat <= 39,
    { error: '우리나라 밖입니다' },
  )
  .refine((b) => b.minLng < b.maxLng && b.minLat < b.maxLat, {
    error: '최솟값이 최댓값보다 작아야 합니다',
  })
  .refine(
    (b) =>
      b.maxLng - b.minLng <= MAX_DEGREES && b.maxLat - b.minLat <= MAX_DEGREES,
    {
      error: '범위가 너무 넓습니다. 지도를 확대해 주세요',
    },
  );

/** GET /facilities 의 요청 */
export const facilityQuerySchema = z.strictObject({
  bbox,
  types: z
    .string()
    .transform((text) => text.split(','))
    .pipe(z.array(z.enum(FACILITY_TYPES)))
    .default([...FACILITY_TYPES]),
  limit: z.coerce.number().int().min(1).max(1000).default(500),
});
export type FacilityQuery = z.output<typeof facilityQuerySchema>;
