// A part of one plan limit, one total for a whole dive or search.
import { z } from "zod";

export const shareSchema = z.object({ tool: z.enum(["claude", "google", "opencode"]), window: z.string().max(60), percent: z.number().positive().max(1000) });
