import "server-only";
import { z } from "zod";
const schema = z.object({
  DATABASE_URL: z.string().url().optional(),
  EXAROTON_API_TOKEN: z.string().min(1).optional(),
  EXAROTON_SERVER_ID: z.string().min(1).optional(),
  APP_SESSION_SECRET: z.string().min(32).optional()
});
export function getServerEnv() { return schema.parse(process.env); }
