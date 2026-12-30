export interface RawTimeline {
    daterecorded: string;
    starttime: string;
    endtime: string;
    entries?: RawTimelineEntry[] | undefined;
}

export interface RawTimelineEntry {
    id: string;
    time: string;
    type: string;

    // Other fields depend on the event type.
    [key: string]: unknown;
}