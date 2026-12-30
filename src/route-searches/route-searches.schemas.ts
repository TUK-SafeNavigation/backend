import { z } from 'zod';

const point = z.strictObject({
  lng: z.number().min(124).max(132),
  lat: z.number().min(33).max(39),
});

/** POST /route-searches 의 요청 */
export const routeSearchSchema = z.strictObject({
  origin: point,
  destination: point,
  targetScore: z.number().min(0).max(100).default(30),
  maxExtraTimeSeconds: z.number().int().min(0).max(1800).default(300),
  profile: z.literal('WALKING').default('WALKING'),
});
export type RouteSearch = z.output<typeof routeSearchSchema>;
