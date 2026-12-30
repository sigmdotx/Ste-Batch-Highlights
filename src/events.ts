import { report } from "./services/RuntimeLog.js";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { detectSteamInstallPath, discoverRecordingPaths } from "./services/SteamPathResolver.js";
import { discoverGameTimelines } from "./services/GameRecordingDiscovery.js";
import { parseTimeline } from "./services/TimelineParser.js";
import { classifyTimeline } from "./services/TimelineEventService.js";
import { buildKillSequences } from "./services/KillSequenceService.js";
import { readRecordingIndex } from "./services/RecordingIndexService.js";
import { discoverRecordingMediaSources } from "./services/RecordingCatalogService.js";
import { createEventSynchronizer, type IndexState, type SynchronizationResult } from "./services/EventSynchronizationService.js";
import { buildClipWindow, type ClipPadding } from "./services/ClipWindowService.js";

function parseMargin(value: string, flag: string): number {

    if (
        !/^\d+$/.test(value) ||
        !Number.isSafeInteger(Number(value))
    ) {

        throw new RangeError(
            `--${flag} expects non-negative integer milliseconds`
        );
    }

    return Number(value);
}

function describeSync(result: SynchronizationResult, padding?: ClipPadding) {

    if (!result.ok) {
        return {
            status: result.reason
        };
    }

    if (padding) {

        const clip = buildClipWindow(
            result,
            padding
        );

        if (!clip) {
            return {
                status: "insufficient_duration"
            };
        }

        return {
            status: "matched",

            startMs: clip.startMs,
            endMs: clip.endMs,
            durationMs: clip.durationMs,

            offsetInPeriodMs: clip.offsetInPeriodMs,

            trimmedBefore: clip.trimmedBefore,
            trimmedAfter: clip.trimmedAfter
        };
    }

    return {
        status: "matched",

        mediaStartMs: result.mediaStartMs,
        mediaEndMs: result.mediaEndMs,

        offsetInPeriodMs: result.offsetInPeriodMs,

        video: [
            result.video.firstSegment,
            result.video.lastSegment
        ].join("-"),

        audio: [
            result.audio.firstSegment,
            result.audio.lastSegment
        ].join("-")
    };
}

function countStatuses(rows: readonly { status: string }[]) {
    const counts = new Map<string, number>();
    for (const { status } of rows) counts.set(status, (counts.get(status) ?? 0) + 1);
    return Object.fromEntries(counts);
}

async function main(): Promise<void> {
    const eventId = (id: string) => /^\d+$/.test(id) ? id : "invalid_id";
    const { values } = parseArgs({
        options: {
            steam: { type: "string", multiple: true },
            account: { type: "string" },
            "include-account-id": { type: "boolean" },
            app: { type: "string" },
            list: { type: "boolean" },
            sync: { type: "boolean" },
            windows: { type: "boolean" },
            "before-ms": { type: "string" },
            "after-ms": { type: "string" }
        }
    });
    for (const id of [values.account, values.app]) {
        if (id !== undefined && !/^[1-9]\d*$/.test(id)) {
            throw new Error("Use positive numeric identifiers for --account and --app.");
        }
    }
    const before = values["before-ms"];
    const after = values["after-ms"];

    const showWindows =
        values.windows ||
        before !== undefined ||
        after !== undefined;

    let padding: ClipPadding | undefined;

    if (showWindows) {

        values.sync = true;

        padding = {};

        if (before !== undefined) {
            padding.beforeMs = parseMargin(
                before,
                "before-ms"
            );
        }

        if (after !== undefined) {
            padding.afterMs = parseMargin(
                after,
                "after-ms"
            );
        }
    }
    const paths = values.steam ?? [];
    if (!paths.length) {
        const steam = await detectSteamInstallPath();
        if (!steam) throw new Error("Specify the Steam folder using --steam.");
        paths.push(steam);
    }

    let processed = 0;
    const profiles = new Map<string, number>();
    for (const steam of new Set(paths.map(path => resolve(path)))) {
        const roots = await discoverRecordingPaths(steam, values.account);
        const timelines = await discoverGameTimelines(roots);
        const indexes = new Map<string, IndexState>(); const sources = values.sync ? await discoverRecordingMediaSources(roots) : [];
        if (values.sync) {

            for (const root of roots) {

                try {

                    const index = await readRecordingIndex(root);

                    if (index) {
                        indexes.set(root, index);
                    }

                } catch (error) {

                    indexes.set(root, "unreadable_index");

                    report("warn", "indexRead", error);

                    process.exitCode = 1;
                }
            }
        }
        for (const timeline of timelines) {
            if (values.app && timeline.appId !== values.app) continue;
            try {
                const raw = await parseTimeline(timeline.filePath);
                const events = classifyTimeline(timeline, raw);
                const { multikills, streaks } =
                    buildKillSequences(events);

                if (multikills.length > 0) {

                    console.log(
                        "Multikills:",
                        processed + 1
                    );

                    console.table(
                        multikills.map(sequence => ({
                            appId: sequence.timeline.appId,
                            kills: sequence.count,
                            startSeconds: sequence.startTimeMs / 1000,
                            endSeconds: sequence.endTimeMs / 1000,
                            durationSeconds:
                                (sequence.endTimeMs -
                                    sequence.startTimeMs) / 1000,
                            eventIds: sequence.eventIds.map(eventId).join(", ")
                        }))
                    );
                }

                if (streaks.length > 0) {

                    console.log(
                        "Kill streaks:",
                        processed + 1
                    );

                    console.table(
                        streaks.map(sequence => ({
                            appId: sequence.timeline.appId,
                            kills: sequence.count,
                            startSeconds: sequence.startTimeMs / 1000,
                            endSeconds: sequence.endTimeMs / 1000,
                            eventIds: sequence.eventIds.map(eventId).join(", ")
                        }))
                    );
                }
                const counts = new Map<string, number>();
                for (const { kind } of events) counts.set(kind, (counts.get(kind) ?? 0) + 1);

                const sync = values.sync ? createEventSynchronizer(timeline, indexes, sources) : null;
                const eventRows = sync ? events.map(event => ({
                    id: eventId(event.entry.id), kind: event.kind, timeMs: event.timeMs,
                    ...describeSync(sync(event), padding)
                })) : [];
                const sequenceRows = sync ? Object.entries({ multikills, streaks }).flatMap(
                    ([kind, sequences]) => sequences.map(sequence => ({
                        id: sequence.eventIds.map(eventId).join(","), kind, timeMs: sequence.startTimeMs,
                        ...describeSync(sync(sequence), padding)
                    }))
                ) : [];
                const key = JSON.stringify([steam, timeline.accountId]);
                if (!profiles.has(key)) profiles.set(key, profiles.size + 1);
                console.log(JSON.stringify({
                    profile: profiles.get(key),
                    ...(values["include-account-id"] && /^\d+$/.test(timeline.accountId)
                        ? { accountId: timeline.accountId } : {}),

                    appId: timeline.appId,

                    session: processed + 1,

                    entries: events.length,

                    counts: Object.fromEntries(counts),

                    ...(showWindows ? {

                        windows: [
                            ...eventRows,
                            ...sequenceRows
                        ].filter(
                            row => row.status === "matched"
                        )

                    } : {}),

                    ...(sync ? {

                        sync: {
                            events: countStatuses(eventRows),
                            sequences: countStatuses(sequenceRows)
                        }

                    } : {})

                }));
                if (sync) {
                    const rows = [...eventRows, ...sequenceRows];
                    const visible = values.list ? rows : rows.filter(row => row.status === "matched");
                    if (visible.length) console.table(visible);
                }
                if (values.list && events.length) {
                    console.table(events.map(({ entry, kind, timeMs }) => ({
                        id: eventId(entry.id), timeMs, kind
                    })));
                }
                processed++;
            } catch (error) {
                report("warn", "timeline", error);
                process.exitCode = 1;
            }
        }
    }
    if (!processed) throw new Error("No readable timelines were found for the selection.");
}

try {
    await main();
} catch (error) {
    const message = error instanceof Error ? error.message : "";
    const reason = message === "No readable timelines were found for the selection." ? "emptySelection"
        : message === "--before-ms expects non-negative integer milliseconds" ? "before"
        : message === "--after-ms expects non-negative integer milliseconds" ? "after"
        : "events";
    report("error", reason, error);
    process.exitCode = 1;
}
