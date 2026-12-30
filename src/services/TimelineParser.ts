import { readFile } from "node:fs/promises";

import type { RawTimeline } from "../models/RawTimeline.js";
import { RawTimelineSchema } from "../schemas/RawTimelineSchema.js";

export async function parseTimeline(filePath: string): Promise<RawTimeline> {
    // Read the JSON file.
    const content = await readFile(filePath, "utf8");
    const parsedJson: unknown = JSON.parse(content);
    const validation = RawTimelineSchema.safeParse(parsedJson);

    if (!validation.success){
        throw new Error(`Invalid timeline JSON: ${filePath}`, { cause: validation.error });
    }

    return validation.data;
}