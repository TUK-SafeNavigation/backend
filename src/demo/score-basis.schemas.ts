import { z } from 'zod';

/** POST /demo/score-basis 의 요청 */
export const scoreBasisSchema = z.strictObject({
  segmentIds: z.array(z.string().regex(/^\d{1,18}$/)).max(5000),
});
export type ScoreBasisQuery = z.output<typeof scoreBasisSchema>;
