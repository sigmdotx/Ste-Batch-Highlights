import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { discoverRecordingMediaSources } from "../src/services/RecordingCatalogService.js";

test("silently skips accounts without video and continues discovering recordings", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "steam-catalog-"));
    t.after(() => rm(root, { recursive: true, force: true }));

    const empty = join(root, "1", "gamerecordings");
    const active = join(root, "2", "gamerecordings");
    const directory = join(active, "video", "bg_1422450_20261225_221055");
    const manifest = join(directory, "session.mpd");
    await mkdir(empty, { recursive: true });
    await mkdir(directory, { recursive: true });
    await writeFile(manifest, '<MPD><Period id="0"/></MPD>');

    const warn = t.mock.method(console, "warn", () => {});
    const sources = await discoverRecordingMediaSources([empty, active]);

    assert.deepEqual(sources.map(source => source.manifestPath), [manifest]);
    assert.equal(warn.mock.callCount(), 0);
});

test("still warns when the video path is a file instead of a directory", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "steam-catalog-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const video = join(root, "video");
    await writeFile(video, "");

    const warn = t.mock.method(console, "warn", () => {});
    assert.deepEqual(await discoverRecordingMediaSources([root]), []);
    assert.equal(warn.mock.callCount(), 1);
    const message = String(warn.mock.calls[0]?.arguments[0]);
    assert.match(message, /directorio de grabaciones/);
    assert.ok(!message.includes(root));
    assert.equal(warn.mock.calls[0]?.arguments.length, 1);
});
