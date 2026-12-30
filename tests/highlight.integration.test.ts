import test from "node:test";

import assert from "node:assert/strict";

import { execFile } from "node:child_process";

import {
    mkdir,
    readFile,
    writeFile,
    unlink,
    readdir
} from "node:fs/promises";

import {
    dirname,
    join
} from "node:path";

import { promisify } from "node:util";

import protobuf from "protobufjs";

import {
    createManifest
} from "./fixtures/manifest.fixture.js";

import {
    probeMp4
} from "../src/services/FFprobeService.js";

import {
    buildFFmpegArgs
} from "../src/services/FFmpegService.js";

import {
    listTimelineEvents,
    exportBatch
} from "../src/services/BatchExportService.js";

const run = promisify(execFile);

test("highlight uses the media clock and validates the start", () => {

    const args = buildFFmpegArgs(
        "in.mpd",
        "out.mp4",
        30_000,
        166_974
    );

    assert.ok(
        args.includes("-copyts")
    );

    assert.ok(
        args.indexOf("-ss") >
        args.indexOf("-i")
    );

    assert.equal(
        args[args.indexOf("-ss") + 1],
        "166.974"
    );

    assert.ok(
        !args.includes("copy")
    );

    assert.throws(
        () => buildFFmpegArgs(
            "a",
            "b",
            1000,
            -1
        ),
        RangeError
    );
});

test("exports the selected CS2 event after a shifted start, not the intro", async t => {

    const steam = dirname(
        await createManifest(t)
    );

    const root = join(
        steam,
        "userdata",
        "101",
        "gamerecordings"
    );

    const timelineId =
        "timeline_73020261226_205833";

    const recordingId =
        "bg_730_20261226_205858";

    const dir = join(
        root,
        "video",
        recordingId
    );

    await mkdir(dir, {
        recursive: true
    });

    await mkdir(
        join(root, "timelines"),
        {
            recursive: true
        }
    );

    await run("ffmpeg", [

        "-nostdin",
        "-v", "error",
        "-n",

        "-f", "lavfi",
        "-i", "color=black:s=160x90:r=20",

        "-f", "lavfi",
        "-i", "sine=frequency=440:sample_rate=48000",

        "-t", "5",

        "-vf",
        "drawbox=c=white:t=fill:enable='gte(t,3.2)'",

        "-c:v", "libx264",
        "-g", "20",
        "-sc_threshold", "0",

        "-c:a", "aac",

        "-f", "dash",
        "-use_timeline", "0",
        "-seg_duration", "1",

        "session.mpd"

    ], {
        cwd: dir,
        timeout: 30_000
    });

    const mpd = join(
        dir,
        "session.mpd"
    );

    const xml = (
        await readFile(mpd, "utf8")
    )
        .replace(
            /start="PT0(\.0+)?S"/,
            'start="PT2S"'
        )
        .replaceAll(
            'startNumber="1"',
            'startNumber="3"'
        );

    await writeFile(mpd, xml);

    await unlink(
        join(
            dir,
            "chunk-stream0-00003.m4s"
        )
    );

    const files = await readdir(dir);

    const proto = await protobuf.load(
        "src/proto/gamerecording.proto"
    );

    const type = proto.lookupType(
        "CGameRecordingFile"
    );

    const item = {
        recordingId,
        startOffsetMs: 2100,
        durationMs: 3000,
        recordingZeroTimelineOffsetMs: 100
    };

    const index = type.create({

        timelines: [
            {
                timelineId,
                gameId: 730,
                recordings: [item]
            }
        ]
    });

    await writeFile(
        join(root, "gamerecording.pb"),
        type.encode(index).finish()
    );

    await writeFile(
        join(
            root,
            "timelines",
            timelineId + ".json"
        ),

        JSON.stringify({

            daterecorded: "1",
            starttime: "0",
            endtime: "5100",

            entries: [
                {
                    id: "14",
                    type: "event",
                    time: "4250",
                    icon: "cs2_gun_kill"
                },
                {
                    id: "18",
                    type: "event",
                    time: "500",
                    icon: "cs2_gun_kill"
                },
                {
                    id: "11",
                    type: "event",
                    time: "3600",
                    icon: "cs2_gun_kill"
                }
            ]
        })
    );

    const output = join(
        steam,
        "kill 11.mp4"
    );

    const args = [

        "--import", "tsx",

        "src/highlight.ts",

        "--steam", steam,
        "--account", "101",
        "--app", "730",

        "--timeline", timelineId,

        "--event", "11",

        "--before-ms", "250",
        "--after-ms", "750",

        "--output", output
    ];

    await run(
        process.execPath,
        args,
        {
            timeout: 30_000
        }
    );

    const mp4 = await probeMp4(output);

    assert.deepEqual(
        mp4.streams.map(
            s => s.codec_name
        ),
        ["h264", "aac"]
    );

    assert.ok(
        Math.abs(
            Number(mp4.format.duration) - 1
        ) < 0.1
    );

    const { stdout } = await run(
        "ffmpeg",
        [
            "-v", "error",
            "-i", output,

            "-frames:v", "1",

            "-vf", "scale=1:1",

            "-pix_fmt", "gray",

            "-f", "rawvideo",

            "pipe:1"
        ],
        {
            encoding: "buffer"
        }
    );

    assert.ok(
        (stdout[0] ?? 0) > 200
    );

    await assert.rejects(
        run(process.execPath, args),
        {
            code: 1,
            stderr: /already exists/
        }
    );

    await t.test("exports once per ID and continues after unavailable events", async () => {

        const file = join(root, "timelines", timelineId + ".json");
        const out = join(steam, "batch clips");
        const rows = await listTimelineEvents(file);

        assert.deepEqual(
            rows.filter(row => row.available).map(row => row.id),
            ["11", "14"]
        );

        const progress: string[] = [];

        const job = exportBatch(
            file,
            ["11", "11", "18", "999", "14"],
            out,
            item => progress.push(item.id)
        );

        await assert.rejects(
            exportBatch(file, ["14"], out),
            /lote en curso/
        );

        const results = await job;

        assert.deepEqual(progress, ["11", "18", "999", "14"]);
        assert.deepEqual(
            results.map(result => result.status),
            ["exported", "failed", "failed", "exported"]
        );

        assert.equal((await readdir(out)).length, 2);

        const repeated = await exportBatch(file, ["11"], out);
        assert.equal(repeated[0]?.status, "exists");

        await assert.rejects(exportBatch(file, ["../11"], out));
    });

    assert.equal(
        await readFile(mpd, "utf8"),
        xml
    );

    assert.deepEqual(
        (await readdir(dir)).sort(),
        files.sort()
    );
});