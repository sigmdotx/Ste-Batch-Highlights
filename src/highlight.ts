import { report } from "./services/RuntimeLog.js";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

import {
    detectSteamInstallPath,
    discoverRecordingPaths
} from "./services/SteamPathResolver.js";

import {
    discoverGameTimelines
} from "./services/GameRecordingDiscovery.js";

import {
    parseTimeline
} from "./services/TimelineParser.js";

import {
    classifyTimeline
} from "./services/TimelineEventService.js";

import {
    buildKillSequences
} from "./services/KillSequenceService.js";

import {
    readRecordingIndex
} from "./services/RecordingIndexService.js";

import {
    discoverRecordingMediaSources
} from "./services/RecordingCatalogService.js";

import {
    createEventSynchronizer
} from "./services/EventSynchronizationService.js";

import {
    buildClipWindow,
    type ClipPadding
} from "./services/ClipWindowService.js";

import {
    exportHighlight
} from "./services/RecordingExportService.js";

async function main(): Promise<void> {

    const str = {
        type: "string"
    } as const;

    const { values: v } = parseArgs({

        options: {

            steam: str,
            account: str,
            app: str,
            timeline: str,
            output: str,

            event: str,
            streak: str,
            multikill: str,

            "before-ms": str,
            "after-ms": str
        }
    });

    const ids = [
        v.event,
        v.streak,
        v.multikill
    ].filter(id => id !== undefined);

    if (
        !/^[1-9]\d*$/.test(v.account ?? "") ||
        !/^[1-9]\d*$/.test(v.app ?? "") ||
        !v.timeline ||
        !v.output ||
        ids.length !== 1 ||
        !ids[0]
    ) {

        throw new Error(
            "Use --account --app --timeline --output " +
            "and one of --event, --streak, --multikill"
        );
    }

    const steam =
        v.steam ??
        await detectSteamInstallPath();

    if (!steam) {
        throw new Error("Specify --steam");
    }

    const [root] = await discoverRecordingPaths(
        resolve(steam),
        v.account
    );

    if (!root) {
        throw new Error("Steam account not found");
    }

    const name =
        v.timeline.replace(/\.json$/i, "") +
        ".json";

    const timelines = await discoverGameTimelines(
        [root]
    );

    const timeline = timelines.find(t =>
        t.appId === v.app &&
        t.accountId === v.account &&
        t.fileName === name
    );

    if (!timeline) {
        throw new Error("Timeline not found");
    }

    const raw = await parseTimeline(
        timeline.filePath
    );

    const events = classifyTimeline(
        timeline,
        raw
    );

    const {
        streaks,
        multikills
    } = buildKillSequences(events);

    const matches = v.event

        ? events.filter(
            e => e.entry.id === v.event
        )

        : (v.streak ? streaks : multikills)
            .filter(
                s => s.eventIds.join(",") === ids[0]
            );

    const target = matches[0];

    if (!target || matches.length !== 1) {
        throw new Error(
            "Missing or ambiguous event"
        );
    }

    const index = await readRecordingIndex(root);

    if (!index) {
        throw new Error("Missing Steam index");
    }

    const sources =
        await discoverRecordingMediaSources(
            [root]
        );

    const synchronize = createEventSynchronizer(
        timeline,
        new Map([[root, index]]),
        sources
    );

    const result = synchronize(target);

    if (!result.ok) {
        throw new Error(result.reason);
    }

    const padding: ClipPadding = {};

    for (
        const key of [
            "before-ms",
            "after-ms"
        ] as const
    ) {

        const value = v[key];

        if (value === undefined) {
            continue;
        }

        if (!/^\d+$/.test(value)) {
            throw new Error(`Invalid --${key}`);
        }

        padding[
            key === "before-ms"
                ? "beforeMs"
                : "afterMs"
        ] = Number(value);
    }

    const clip = buildClipWindow(
        result,
        padding
    );

    if (!clip) {
        throw new Error(
            "Insufficient clip duration"
        );
    }

    console.log(
        "Exportando",
        clip.durationMs, "ms"
    );

    const mp4 = await exportHighlight(
        clip,
        v.output
    );

    console.log(
        "MP4 verificado",
        mp4.format.duration
    );
}

main().catch(error => {

    report("error", "highlight", error);

    process.exitCode = 1;
});