import type { RawFFprobe } from "../schemas/RawFFprobeSchema.js";
import { probeMedia } from "./FFprobeService.js";
import { withTemporaryManifest } from "./ManifestAdapterService.js";

export function probeRecording(manifestPath: string): Promise<RawFFprobe> {
    return withTemporaryManifest(manifestPath, probeMedia);
}
