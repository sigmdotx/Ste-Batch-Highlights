import test from "node:test";
import assert from "node:assert/strict";

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { createManifest } from "./fixtures/manifest.fixture.js";
import { writeTemporaryManifest } from "../src/utils/writeTemporaryManifest.js";
import { adaptManifest } from "../src/services/ManifestAdapterService.js";
import { serializeMpdDocument } from "../src/utils/serializeMpdDocument.js";
import { readMpdDocument } from "../src/utils/readMpdDocument.js";

test("writes the adapted MPD beside the original without overwriting it", async (t) => {

    const original = `
        <MPD mediaPresentationDuration="PT30S">
            <Period id="0"/>
        </MPD>
    `;

    const adapted = `
        <MPD mediaPresentationDuration="PT30S">
            <Period id="0" duration="PT30S"/>
        </MPD>
    `;

    const manifestPath = await createManifest(t, original);

    const temporaryPath = await writeTemporaryManifest(
        manifestPath,
        adapted
    );

    assert.notEqual(temporaryPath, manifestPath);

    assert.equal(
        dirname(temporaryPath),
        dirname(manifestPath)
    );

    assert.equal(
        await readFile(temporaryPath, "utf8"),
        adapted
    );

    assert.equal(
        await readFile(manifestPath, "utf8"),
        original
    );

});

test("generates unique temporary paths for consecutive calls", async (t) => {
    const original = `
        <MPD mediaPresentationDuration="PT30S">
            <Period id="0"/>
        </MPD>
    `;
    const manifestPath = await createManifest(t, original);

    const firstTemporaryPath = await writeTemporaryManifest(
        manifestPath,
        original
    );

    const secondTemporaryPath = await writeTemporaryManifest(
        manifestPath,
        original
    );
    assert.notEqual(firstTemporaryPath, secondTemporaryPath);
    assert.equal(
        await readFile(firstTemporaryPath, "utf8"),
        original
    );
    assert.equal(
        await readFile(secondTemporaryPath, "utf8"),
        original
    );

});

test("generates unique temporary paths for concurrent calls", async (t) => {
    const firstXml = '<MPD><Period id="1"/></MPD>';

    const secondXml = '<MPD><Period id="2"/></MPD>';
    const original = `
        <MPD mediaPresentationDuration="PT30S">
            <Period id="0"/>
        </MPD>
    `;
    const manifestPath = await createManifest(t, original);


    const [firstTemporaryPath, secondTemporaryPath] =
        await Promise.all([
            // First call
            writeTemporaryManifest(manifestPath, firstXml),
            writeTemporaryManifest(manifestPath,secondXml)
        ]);
    assert.notEqual(firstTemporaryPath, secondTemporaryPath);
    assert.equal(
        await readFile(firstTemporaryPath, "utf8"),
        firstXml
    );
    assert.equal(
        await readFile(secondTemporaryPath, "utf8"),
        secondXml
    );

});

test("preserves UTF-8 characters in temporary manifests", async (t) => {

    const original = `
        <MPD mediaPresentationDuration="PT30S">
            <Period id="0">
                <Label>Eliminación múltiple — 日本語 🎮</Label>
            </Period>
        </MPD>
    `;

    const manifestPath = await createManifest(t, original);

    const temporaryPath = await writeTemporaryManifest(
        manifestPath,
        original
    );

    assert.equal(
        await readFile(temporaryPath, "utf8"),
        original
    );

});

test("propagates ENOENT when the target directory does not exist", async (t) => {

    const manifestPath = await createManifest(t);

    const missingPath = join(
        dirname(manifestPath),
        "missing",
        "session.mpd"
    );

    await assert.rejects(
        () => writeTemporaryManifest(missingPath, "<MPD/>"),
        {
            code: "ENOENT"
        }
    );

});

test("writes and rereads an adapted MPD for a partial recording", async (t) => {

    const original = `
        <MPD mediaPresentationDuration="PT57M29.019S">
            <Period id="0" start="PT27M27.0S">
                <AdaptationSet contentType="video">
                    <Representation id="0">
                        <SegmentTemplate
                            startNumber="550"
                            timescale="1000000"
                            duration="3000000"
                            initialization="init-stream$RepresentationID$.m4s"
                            media="chunk-stream$RepresentationID$-$Number%05d$.m4s"/>
                    </Representation>
                </AdaptationSet>
            </Period>
        </MPD>
    `;

    const manifestPath = await createManifest(t, original);

    const before = await readMpdDocument(manifestPath);

    const adapted = await adaptManifest(manifestPath);

    const xml = serializeMpdDocument(adapted);

    const temporaryPath = await writeTemporaryManifest(
        manifestPath,
        xml
    );

    const result = await readMpdDocument(temporaryPath);

    assert.deepEqual(result.period, {
        ...before.period,
        "@_duration": "PT57M29.019S"
    });

    assert.deepEqual(result.document, adapted);

    assert.equal(
        await readFile(manifestPath, "utf8"),
        original
    );

});