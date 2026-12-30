import { z } from "zod";

export const RawFFprobeStreamSchema = z.object({
    index: z.number().int().nonnegative(),
    codec_type: z.string(),
    codec_name: z.string().optional(),
    time_base: z.string().optional(),
    start_pts: z.number().optional(),
    start_time: z.string().optional(),
    duration: z.string().optional(),
    width: z.number().optional(),
    height: z.number().optional(),
    avg_frame_rate: z.string().optional(),
    sample_rate: z.string().optional(),
    channels: z.number().optional(),
    nb_read_packets: z.string().regex(/^\d+$/).optional()
});

export const RawFFprobeFormatSchema = z.object({
    filename: z.string().optional(),
    nb_streams: z.number(),
    format_name: z.string(),
    start_time: z.string().optional(),
    duration: z.string().optional(),
});

export const RawFFprobeSchema = z.object({
    streams: z.array(RawFFprobeStreamSchema),
    format: RawFFprobeFormatSchema
});

export type RawFFprobe = z.infer<typeof RawFFprobeSchema>;
