import type { TimelineEvent } from "./TimelineEventService.js";

export interface KillSequence {
    timeline: TimelineEvent["timeline"];
    count: number;
    startTimeMs: number;
    endTimeMs: number;
    eventIds: string[];
}

export function buildKillSequences( events: readonly TimelineEvent[], maxGapMs = 10_000 ) {

    if (!Number.isSafeInteger(maxGapMs) || maxGapMs <= 0) {
        throw new RangeError(
            "maxGapMs must be a positive integer"
        );
    }

    const multikills: KillSequence[] = [];
    const streaks: KillSequence[] = [];

    const groups = new Map<string, TimelineEvent[]>();


    for (const event of events) {

        const {
            accountId,
            appId,
            filePath
        } = event.timeline;

        const key = JSON.stringify([
            accountId,
            appId,
            filePath
        ]);

        const group = groups.get(key);

        if (group) {
            group.push(event);
        } else {
            groups.set(key, [event]);
        }
    }

    for (const group of groups.values()) {

        const seen = new Set<string>();

        let streak: KillSequence | undefined;
        let multi: KillSequence | undefined;

        function flush() {

            if (multi && multi.count >= 2) {
                multikills.push(multi);
            }

            if (streak && streak.count >= 2) {
                streaks.push(streak);
            }

            multi = undefined;
            streak = undefined;
        }

        group.sort(
            (a, b) =>
                (a.timeMs ?? Infinity) -
                (b.timeMs ?? Infinity)
        );

        for (const { kind, timeMs, entry, timeline } of group) {

            if (
                timeMs === null ||
                !Number.isSafeInteger(timeMs) ||
                timeMs < 0
            ) {
                continue;
            }

            if (
                kind === "death" ||
                kind === "respawn" ||
                kind === "round_start"
            ) {
                flush();
                continue;
            }

            if (kind !== "kill" || seen.has(entry.id)) {
                continue;
            }

            seen.add(entry.id);

            if (
                multi &&
                timeMs - multi.endTimeMs > maxGapMs
            ) {

                if (multi.count >= 2) {
                    multikills.push(multi);
                }

                multi = undefined;
            }

            streak ??= {
                timeline,
                count: 0,
                startTimeMs: timeMs,
                endTimeMs: timeMs,
                eventIds: []
            };

            multi ??= {
                timeline,
                count: 0,
                startTimeMs: timeMs,
                endTimeMs: timeMs,
                eventIds: []
            };

            for (const sequence of [streak, multi]) {

                sequence.count++;
                sequence.endTimeMs = timeMs;
                sequence.eventIds.push(entry.id);
            }
        }

        flush();
    }

    return {
        multikills,
        streaks
    };
}