import { mkdir, realpath } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

import { parseRecordingFileName } from "../utils/parseRecordingFileName.js";
import { parseTimeline } from "./TimelineParser.js";
import { classifyTimeline } from "./TimelineEventService.js";
import { readRecordingIndex } from "./RecordingIndexService.js";
import { discoverRecordingMediaSources } from "./RecordingCatalogService.js";
import { createEventSynchronizer } from "./EventSynchronizationService.js";
import { buildClipWindow, type ClipPadding } from "./ClipWindowService.js";
import { exportHighlight } from "./RecordingExportService.js";

async function prepare(path: string, padding: ClipPadding) {

    const filePath = await realpath(path);
    const dir = dirname(filePath);
    const root = dirname(dir);
    const accountId = basename(dirname(root));
    const name = parseRecordingFileName(basename(filePath));

    if (
        !name ||
        !/^[1-9]\d*$/.test(accountId) ||
        basename(dir).toLowerCase() !== "timelines" ||
        basename(root).toLowerCase() !== "gamerecordings" ||
        basename(dirname(dirname(root))).toLowerCase() !== "userdata"
    ) {
        throw new Error("Selecciona el timeline original dentro de Steam.");
    }

    const timeline = {
        ...name,
        filePath,
        accountId
    };

    const events = classifyTimeline(timeline, await parseTimeline(filePath));
    const index = await readRecordingIndex(root);

    if (!index) {
        throw new Error("Falta gamerecording.pb para esta cuenta.");
    }

    const sync = createEventSynchronizer(
        timeline,
        new Map([[root, index]]),
        await discoverRecordingMediaSources([root])
    );

    const counts = new Map<string, number>();

    for (const { entry } of events) {
        counts.set(entry.id, (counts.get(entry.id) ?? 0) + 1);
    }

    const rows = events.map(event => {

        const { entry: { id }, kind, timeMs } = event;
        const result = sync(event);

        const reason = !/^\d+$/.test(id)
            ? "invalid_id"
            : counts.get(id) !== 1
                ? "ambiguous_id"
                : result.ok ? null : result.reason;

        const clip = !reason && result.ok
            ? buildClipWindow(result, padding)
            : null;

        return {
            id,
            kind,
            timeMs,
            clip,
            durationMs: clip?.durationMs ?? null,
            reason: clip ? null : reason ?? "insufficient_duration"
        };
    });

    return {
        prefix: accountId + "_" + basename(filePath, ".json"),
        rows
    };
}

export async function listTimelineEvents(
    path: string,
    padding: ClipPadding = {}
) {

    const { rows } = await prepare(path, padding);

    return rows.map(({ clip, ...row }) => ({
        ...row,
        available: !!clip
    }));
}

export type BatchResult =
    | { id: string; status: "exported" | "exists"; file: string }
    | { id: string; status: "failed"; reason: string };

let busy = false;

export async function exportBatch(
    path: string,
    eventIds: readonly string[],
    directory: string,
    onProgress?: (item: BatchResult, done: number, total: number) => void,
    padding: ClipPadding = {}
): Promise<BatchResult[]> {

    if (busy) {
        throw new Error("Ya hay un lote en curso.");
    }

    if (
        !directory.trim() ||
        !Array.isArray(eventIds) ||
        !eventIds.length ||
        eventIds.some(id => typeof id !== "string" || !/^\d+$/.test(id))
    ) {
        throw new Error("Selecciona una carpeta y eventos con ID numérico.");
    }

    busy = true;

    try {

        const ids = new Set(eventIds);
        const output = resolve(directory);
        const { prefix, rows } = await prepare(path, padding);
        const byId = new Map(rows.map(row => [row.id, row]));

        await mkdir(output, { recursive: true });

        const results: BatchResult[] = [];

        // Wait for each encode and its verification before starting the next.
        for (const id of ids) {

            const row = byId.get(id);
            const file = join(output, `${prefix}_event_${id}.mp4`);
            let item: BatchResult;

            if (!row?.clip) {

                item = {
                    id,
                    status: "failed",
                    reason: row?.reason ?? "missing_event"
                };

            } else {

                try {

                    await exportHighlight(row.clip, file);
                    item = { id, status: "exported", file };

                } catch (error) {

                    item = (error as NodeJS.ErrnoException)?.code === "EEXIST"
                        ? { id, status: "exists", file }
                        : { id, status: "failed", reason: String(error) };
                }
            }

            results.push(item);
            onProgress?.(item, results.length, ids.size);
        }

        return results;

    } finally {
        busy = false;
    }
}
