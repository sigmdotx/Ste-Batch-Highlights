import { rm } from "node:fs/promises";
import { resolve } from "node:path";

import { readMpdDocument } from "../utils/readMpdDocument.js";
import { serializeMpdDocument } from "../utils/serializeMpdDocument.js";
import { writeTemporaryManifest } from "../utils/writeTemporaryManifest.js";
import { asArray, asNode, attr, type XmlNode } from "../utils/xmlUtils.js";

export async function adaptManifest(manifestPath: string): Promise<XmlNode> {
    const { document, mpd, period } = await readMpdDocument(manifestPath);

    if (!attr(period, "duration")?.trim()) {
        const duration = attr(mpd, "mediaPresentationDuration");
        if (!duration?.trim()) {
            throw new Error(`Missing manifest duration: ${manifestPath}`);
        }
        period["@_duration"] = duration;
    }

    return document;
}


function limitTemplate(template: XmlNode, durationMs: number, offsetMs: number): void {
    if (!attr(template, "media")?.includes("$Number")) return;
    const scale = Number(attr(template, "timescale") ?? "1");
    if (!Number.isSafeInteger(scale) || scale <= 0) throw new Error("Invalid DASH timescale");

    const timeline = asNode(template.SegmentTimeline);
    const entries = timeline ? asArray(timeline.S) : [{ "@_d": attr(template, "duration") }];
    const limited: XmlNode[] = [];
    let remaining =
        (offsetMs + durationMs) * scale / 1000;

    if (!timeline && offsetMs > 0) {

        const ticks = Number(
            attr(template, "duration")
        );

        const first = Number(
            attr(template, "startNumber") ?? "1"
        );

        if (
            !Number.isSafeInteger(ticks) ||
            ticks <= 0 ||
            !Number.isSafeInteger(first) ||
            first < 1
        ) {
            throw new Error(
                "Invalid DASH fragment timing"
            );
        }

        const skip = Math.floor(
            offsetMs * scale / (1000 * ticks)
        );

        template["@_startNumber"] = String(
            first + skip
        );

        remaining -= skip * ticks;
    }
    for (const item of entries) {
        const entry = asNode(item);
        if (!entry) throw new Error("Invalid DASH timeline entry");
        const ticks = Number(attr(entry, "d"));
        const repetitions = Number(attr(entry, "r") ?? "0");
        if (!Number.isSafeInteger(ticks) || ticks <= 0 || !Number.isSafeInteger(repetitions)) {
            throw new Error("Invalid DASH segment timing");
        }
        // Leave open-ended runs to FFmpeg when a later timestamp defines their end.
        if (timeline && repetitions < 0) return;
        const needed = Math.ceil(remaining / ticks);
        const count = timeline ? Math.min(needed, repetitions + 1) : needed;
        limited.push({ ...entry, "@_r": String(count - 1) });
        remaining -= count * ticks;
        if (remaining <= 0) break;
    }
    delete template["@_duration"];
    template.SegmentTimeline = { S: limited };
}

function limitNumberedFragments( period: XmlNode, durationMs: number, offsetMs: number ): void {
    for (const item of asArray(period.AdaptationSet)) {
        const adaptation = asNode(item);
        if (!adaptation) continue;
        for (const node of [adaptation, ...asArray(adaptation.Representation)]) {
            const template = asNode(asNode(node)?.SegmentTemplate);
            if (template) { limitTemplate( template, durationMs, offsetMs);}
        }
    }
}

export async function withTemporaryManifest<T>( manifestPath: string, use: (path: string) => Promise<T>, durationMs?: number, offsetMs = 0 ): Promise<T> {
    const source = resolve(manifestPath);
    const document = await adaptManifest(source);
    if (durationMs !== undefined) {
        const period = asNode(asNode(document.MPD)?.Period);
        if (!period) throw new Error("Missing DASH period");
        limitNumberedFragments( period, durationMs, offsetMs);
    }

    const temporary = await writeTemporaryManifest(source, serializeMpdDocument(document));
    try {
        return await use(temporary);
    } finally {
        await rm(temporary, { force: true });
    }
}
