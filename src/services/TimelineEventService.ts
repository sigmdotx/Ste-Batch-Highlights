import type { RecordingTimeline } from "../models/RecordingTimeline.js";

import type { RawTimeline, RawTimelineEntry } from "../schemas/RawTimelineSchema.js";

type GameEventType =
    | "kill"
    | "death"
    | "assist"
    | "respawn"
    | "objective"
    | "round_start"
    | "marker"
    | "achievement"
    | "screenshot"
    | "metadata"
    | "unknown";

export interface TimelineEvent {
    timeline: RecordingTimeline;
    entry: RawTimelineEntry;
    kind: GameEventType;
    timeMs: number | null;
}
const cs2Kills = new Set([
    "cs2_gun_kill",
    "cs2_knife_kill",
    "cs2_grenade_kill",
    "cs2_inferno_kill",
    "cs2_taser_kill"
]);

function classifyDeadlock( entry: RawTimelineEntry ): GameEventType {

    if (entry.icon === "death") {
        return "death";
    }

    if (entry.icon === "respawn") {
        return "respawn";
    }

    if (
        typeof entry.icon === "string" &&
        /^(objective_t[1-4]|patron_t[12])$/.test(entry.icon)
    ) {
        return "objective";
    }

    const prefix = "Has eliminado a ";

    const description = entry.description;

    if (
        typeof description === "string" &&
        description.startsWith(prefix) &&
        description.slice(prefix.length).trim().length > 0
    ) {
        return "kill";
    }

    return "unknown";
}



function classifyCS2( entry: RawTimelineEntry ): GameEventType {

    const icon = entry.icon;

    if (typeof icon !== "string") {
        return "unknown";
    }

    if (cs2Kills.has(icon)) {
        return "kill";
    }

    if (icon === "cs2_death") {
        return "death";
    }

    if (/^cs2_(round_start|[1-9]\d*)$/.test(icon)) {
        return "round_start";
    }

    if (
        /^cs2_bomb_(plant|planted|exploded|defused)$/.test(icon)
    ) {
        return "objective";
    }

    return "unknown";
}

export function classifyEvent(
    appId: string,
    entry: RawTimelineEntry
): GameEventType {

    switch (entry.type) {

        case "usermarker":
            return "marker";

        case "achievement":
            return "achievement";

        case "screenshot":
            return "screenshot";

        case "gamemode":
        case "state_description":
            return "metadata";

        case "event":

            if (appId === "1422450") {
                return classifyDeadlock(entry);
            }

            if (appId === "730") {
                return classifyCS2(entry);
            }
    }

    return "unknown";
}

export function isKill( appId: string, entry: RawTimelineEntry ): boolean {

    return classifyEvent(appId, entry) === "kill";
}

export function isDeath( appId: string, entry: RawTimelineEntry): boolean {

    return classifyEvent(appId, entry) === "death";
}

export function isAssist( appId: string, entry: RawTimelineEntry ): boolean {

    return classifyEvent(appId, entry) === "assist";
}

export function classifyTimeline( timeline: RecordingTimeline, raw: RawTimeline ): TimelineEvent[] {

    const events = (raw.entries ?? []).map(entry => {

        const ms = Number(entry.time);

        const timeMs =
            /^\d+$/.test(entry.time) &&
            Number.isSafeInteger(ms)
                ? ms
                : null;

        return {
            timeline,
            entry,
            kind: classifyEvent(timeline.appId, entry),
            timeMs
        };
    });

    return events.sort(
        (a, b) =>
            (a.timeMs ?? Infinity) -
            (b.timeMs ?? Infinity)
    );
}