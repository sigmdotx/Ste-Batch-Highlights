import { report } from "./RuntimeLog.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import protobuf from "protobufjs";
import type {
    SteamIndexedRecording, SteamIndexedTimeline, SteamRecordingIndex
} from "../models/SteamRecordingIndex.js";

interface DecodedRecording {
    recordingId?: string;
    startOffsetMs?: string;
    durationMs?: string;
    recordingZeroTimelineOffsetMs?: string;
}

interface DecodedTimeline {
    timelineId?: string;
    gameId?: string;
    recordings?: DecodedRecording[];
}

function readMilliseconds(value: string | undefined): number | null {
    if (value === undefined || !/^\d+$/.test(value)) return null;
    const ms = Number(value);
    return Number.isSafeInteger(ms) ? ms : null;
}

export async function readRecordingIndex(
    recordingRoot: string,
    warn: (message: string) => void = () => report("warn", "index")
): Promise<SteamRecordingIndex | null> {
    const filePath = join(recordingRoot, "gamerecording.pb");
    let buffer: Buffer;
    try {
        buffer = await readFile(filePath);
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
    }
    if (!buffer.length) throw new Error(`Empty recording index: ${filePath}`);

    // A schema or decoding error affects the entire file. Only isolate decoded entries.
    const protoPath = join(process.cwd(), "src", "proto", "gamerecording.proto");
    const root = await protobuf.load(protoPath);
    const indexType = root.lookupType("CGameRecordingFile");
    const decoded = indexType.decode(buffer);
    const data = indexType.toObject(decoded, { longs: String }) as { timelines?: DecodedTimeline[] };
    const timelines: SteamIndexedTimeline[] = [];

    for (const [i, timeline] of (data.timelines ?? []).entries()) {
        const { timelineId, gameId } = timeline;
        if (!timelineId || !gameId) {
            warn(`Skipping timeline ${timelineId || "#" + i} in ${filePath}: missing ${!timelineId ? "timelineId" : "gameId"}`);
            continue;
        }

        const recordings: SteamIndexedRecording[] = [];
        for (const [j, raw] of (timeline.recordings ?? []).entries()) {
            const { recordingId } = raw;
            const skip = (field: keyof DecodedRecording) => {
                const value = raw[field] || "<missing>";
                warn(`Skipping recording in ${filePath} [${timelineId} / ${recordingId || "#" + j}]: ${field}=${value}`);
            };
            if (!recordingId) {
                skip("recordingId");
                continue;
            }
            const startOffsetMs = readMilliseconds(raw.startOffsetMs);
            const durationMs = readMilliseconds(raw.durationMs);
            const recordingZeroTimelineOffsetMs = readMilliseconds(raw.recordingZeroTimelineOffsetMs);
            if (startOffsetMs === null) {
                skip("startOffsetMs");
                continue;
            }
            if (durationMs === null) {
                skip("durationMs");
                continue;
            }
            if (recordingZeroTimelineOffsetMs === null) {
                skip("recordingZeroTimelineOffsetMs");
                continue;
            }
            recordings.push({ recordingId, startOffsetMs, durationMs, recordingZeroTimelineOffsetMs });
        }
        timelines.push({ timelineId, gameId, recordings });
    }
    return { timelines };
}
