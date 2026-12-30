import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createThumbnailCache } from "../src/services/ThumbnailCacheService.js";
import { checkExecutableAvailability, runProcess } from "../src/services/MediaProcessService.js";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
async function folder(t: TestContext) {
    const dir = await mkdtemp(join(tmpdir(), "Steam thumbnails "));
    t.after(() => rm(dir, { recursive: true, force: true }));
    return dir;
}

test("deduplicates generation across concurrent callers, reuses the file and refreshes changed bytes", async t => {
    const root = await folder(t);
    const widths: number[] = [];
    const resize = (_source: Buffer, width: number) => { widths.push(width); return png; };
    const cache = createThumbnailCache(resize, root);
    const first = Buffer.from("first");
    const images = await Promise.all(Array.from({length: 8}, () => cache.image("card", "730", first)));
    for (const result of images) assert.deepEqual(result, png);
    const later = createThumbnailCache(resize, root);
    assert.deepEqual(await later.image("card", "730", first), png);
    assert.deepEqual(widths, [480]);
    await later.image("card", "730", Buffer.from("replacement"));
    await later.image("avatar", "730", first);
    assert.deepEqual(widths, [480, 480, 128]);
    assert.equal((await readdir(root)).length, 2);
});

test("rejects damaged PNG data and regenerates it even when its signature and size still match", async t => {
    const root = await folder(t);
    let attempts = 0;
    const cache = createThumbnailCache(() => { attempts++; return png; }, root);
    await cache.image("card", "id", png);
    const file = join(root, (await readdir(root))[0]!);
    const bytes = await readFile(file);
    bytes[bytes.length - 20] = bytes[bytes.length - 20]! ^ 1;
    await writeFile(file, bytes);
    assert.deepEqual(await cache.image("card", "id", png), png);
    assert.equal(attempts, 2);
});

test("a non-writable cache can still return the generated thumbnail", async t => {
    const path = join(await folder(t), "file");
    await writeFile(path, "untouched");
    const cache = createThumbnailCache(() => png, path);
    assert.deepEqual(await cache.image("avatar", "id", png), png);
    assert.equal(await readFile(path, "utf8"), "untouched");
});

test("extracts a bounded PNG from a local MP4, replaces stale frames and rejects missing clips", async t => {
    if (!await checkExecutableAvailability("ffmpeg") || !await checkExecutableAvailability("ffprobe")) {
        return t.skip("Requires FFmpeg and FFprobe");
    }
    const root = await folder(t);
    const path = join(root, "video test.mp4");
    const cache = createThumbnailCache(() => null, join(root, "cache"));
    async function render(color: string) {
        await runProcess("ffmpeg", ["-nostdin", "-y", "-v", "error", "-f", "lavfi", "-i",
            "color=c=" + color + ":size=640x360:duration=1", "-c:v", "mpeg4", "-threads", "1", path], 8000);
        return cache.clip(path);
    }
    const red = await render("red");
    assert.equal(red?.readUInt32BE(16), 480);
    assert.equal(red?.readUInt32BE(20), 270);
    assert.deepEqual(await cache.clip(path), red);
    assert.notDeepEqual(await render("blue"), red);
    await rm(path);
    await assert.rejects(cache.clip(path));
});
