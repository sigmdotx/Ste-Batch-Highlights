import type { MediaRange } from './MediaRange.js';

export interface RecordingSession {
    id: string;
    appId: string;

    timelinePath: string;
    videoDirectory: string;

    captureOriginMs: number;

    availableRanges: MediaRange[];

    totalEvents: number;
    availableEvents: number;
}