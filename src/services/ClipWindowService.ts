import type { SynchronizationResult } from "./EventSynchronizationService.js";

type SynchronizedTarget = Extract<
    SynchronizationResult,
    { ok: true }
>;

export interface ClipPadding {
    beforeMs?: number;
    afterMs?: number;
}

export interface ClipWindow {
    recordingId: string;
    manifestPath: string;

    startMs: number;
    endMs: number;
    durationMs: number;

    offsetInPeriodMs: number;

    trimmedBefore: boolean;
    trimmedAfter: boolean;
}

function paddingMs(value: number): number {

    if (!Number.isSafeInteger(value) || value < 0) {
        throw new RangeError(
            "Clip margins must be non-negative integer milliseconds"
        );
    }

    return value;
}

export function buildClipWindow(
    target: SynchronizedTarget,
    defaults: ClipPadding = {},
    overrides: ClipPadding = {}
): ClipWindow | null {

    const before = paddingMs(
        overrides.beforeMs ??
        defaults.beforeMs ??
        15_000
    );

    const after = paddingMs(
        overrides.afterMs ??
        defaults.afterMs ??
        15_000
    );

    const {
        mediaStartMs,
        mediaEndMs,
        availableStartMs,
        availableEndMs,
        offsetInPeriodMs
    } = target;

    if (
        !Number.isSafeInteger(mediaStartMs) ||
        !Number.isSafeInteger(mediaEndMs) ||
        !Number.isFinite(availableStartMs) ||
        !Number.isFinite(availableEndMs) ||
        !Number.isFinite(offsetInPeriodMs) ||
        offsetInPeriodMs < 0 ||
        offsetInPeriodMs > mediaStartMs ||
        availableStartMs < 0 ||
        mediaStartMs < availableStartMs ||
        mediaEndMs < mediaStartMs ||
        mediaEndMs >= availableEndMs ||
        mediaStartMs - offsetInPeriodMs > availableStartMs
    ) {
        throw new RangeError(
            "Invalid synchronized media interval"
        );
    }

    const availableBefore =
        mediaStartMs - Math.ceil(availableStartMs);

    const availableAfter =
        Math.floor(availableEndMs) - mediaEndMs;

    if (availableAfter < 1) {
        return null;
    }

    const lead = Math.min(
        before,
        availableBefore
    );

    const tail = Math.min(
        Math.max(1, after),
        availableAfter
    );

    const startMs = mediaStartMs - lead;

    const endMs = mediaEndMs + tail;

    if (!Number.isSafeInteger(endMs)) {
        throw new RangeError("Unsafe clip end");
    }

    return {
        recordingId: target.recordingId,
        manifestPath: target.manifestPath,

        startMs,
        endMs,

        durationMs: endMs - startMs,

        offsetInPeriodMs: offsetInPeriodMs - lead,

        trimmedBefore: lead < before,

        trimmedAfter: tail < after
    };
}