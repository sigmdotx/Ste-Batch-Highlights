import type { SegmentRange } from "./SegmentRange.js";

export interface TrackAvailability {
    track: "video" | "audio";
    firstSegment: number | null;
    lastSegment: number | null;
    availableSegments: number;
    missingInternalSegments: number;
    missingBeforeFirstFromManifest: number | null;
    segmentRanges: SegmentRange[];
}