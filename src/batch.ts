import { report } from "./services/RuntimeLog.js";
import { parseArgs } from "node:util";

import {
    listTimelineEvents,
    exportBatch
} from "./services/BatchExportService.js";

try {

    const str = { type: "string" } as const;

    const { values: v } = parseArgs({
        options: {
            timeline: str,
            events: str,
            output: str
        }
    });

    if (!v.timeline) {
        throw new Error("Falta --timeline.");
    }

    if (v.events === undefined && v.output === undefined) {

        console.table((await listTimelineEvents(v.timeline)).map(row => ({
            ...row, id: /^\d+$/.test(row.id) ? row.id : "invalid_id"
        })));

    } else {

        if (!v.events || !v.output) {
            throw new Error("Usa --events y --output juntos.");
        }

        const results = await exportBatch(
            v.timeline,
            v.events.split(",").map(id => id.trim()),
            v.output,
            (item, done, total) => {
                console.log(`[${done}/${total}]`, item.id, item.status);
            }
        );

        if (results.some(result => result.status === "failed")) {
            process.exitCode = 1;
        }
    }

} catch (error) {

    report("error", "batch", error);
    process.exitCode = 1;
}
