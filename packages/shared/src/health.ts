import { z } from 'zod';

export const healthSchema = z.object({ ok: z.literal(true), service: z.string(), at: z.string() });
export type Health = z.infer<typeof healthSchema>;
