import type { MpdDocument } from "../models/MpdDocument.js";
import { readManifest } from "./readManifest.js";
import { asArray, asNode } from "./xmlUtils.js";

export async function readMpdDocument(manifestPath: string): Promise<MpdDocument> {
    const document = asNode(await readManifest(manifestPath));

    if (!document) {
        throw new Error(`Invalid XML document: ${manifestPath}`);
    }

    const mpd = asNode(document.MPD);

    if (!mpd) {
        throw new Error(`Invalid MPD document: ${manifestPath}`);
    }

    const periods = asArray(mpd.Period);

    if (periods.length !== 1) {
        throw new Error(
            `Expected one Period, found ${periods.length}: ${manifestPath}`
        );
    }

    const period = asNode(periods[0]);

    if (!period) {
        throw new Error(`Invalid Period node: ${manifestPath}`);
    }

    return {
        document,
        mpd,
        period
    };
}