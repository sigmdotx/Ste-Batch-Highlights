import { readdir } from "node:fs/promises";
import { join, basename, dirname } from "node:path";
import type { RecordingTimeline } from "../models/RecordingTimeline.js";
import { parseRecordingFileName } from "../utils/parseRecordingFileName.js";

export async function discoverGameTimelines(recordingPaths: string[]): Promise<RecordingTimeline[]> {
    const results: RecordingTimeline[] = [];

    for (const recordingPath of recordingPaths) {

        const accountId = basename(dirname(recordingPath));
        const timelinesPath = join(recordingPath, "timelines");

        try {

            const entries = await readdir(timelinesPath, { withFileTypes: true });
            for (const entry of entries) {
                if (!entry.isFile()) {
                    continue;
                }
                const parsed = parseRecordingFileName(entry.name);

                if (!parsed) {
                    continue;
                }

                results.push({
                    accountId,
                    ...parsed,
                    filePath: join(timelinesPath, entry.name)
                });

            }

        } catch (error) {

            const nodeError = error as NodeJS.ErrnoException;
            if (nodeError.code === "ENOENT") {continue;}

            throw error;

        }

    }

    return results;
}