import { z } from "zod";

export const RawTimelineEntrySchema = z.object({
    id: z.string(),
    time: z.string(),
    type: z.string()
}).catchall(z.unknown());

export const RawTimelineSchema = z.object({
    daterecorded: z.string(),
    starttime: z.string(),
    endtime: z.string(),

    entries: z.array(RawTimelineEntrySchema).optional()
});

export type RawTimelineEntry = z.infer<typeof RawTimelineEntrySchema>;

export type RawTimeline = z.infer<typeof RawTimelineSchema>;