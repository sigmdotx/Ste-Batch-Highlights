import type { RecordingTimeline } from "../models/RecordingTimeline.js";

type ParsedTimelineName = Pick<RecordingTimeline, "appId" | "date" | "time" | "fileName">;

export function parseRecordingFileName(fileName: string): ParsedTimelineName | null {

    const regex = /^timeline_(\d+)(\d{8})_(\d{6})\.json$/;
    const match = regex.exec(fileName);

    if (!match) {
        return null;
    }
    const [, appId, date, time] = match;

    if (!appId || !date || !time) {
        return null;
    }

    return {
        appId,
        date,
        time,
        fileName
    }
}