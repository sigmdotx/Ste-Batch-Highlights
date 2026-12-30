import test from "node:test";
import assert from "node:assert/strict";

import { adaptManifest } from "../src/services/ManifestAdapterService.js";
import { readMpdDocument } from "../src/utils/readMpdDocument.js";
import { serializeMpdDocument } from "../src/utils/serializeMpdDocument.js";
import { createManifest } from "./fixtures/manifest.fixture.js";

test("serializes the duration added by adaptManifest without mutating the document", async (t) => {

    const source = await createManifest(t, `
        <MPD mediaPresentationDuration="PT30S">
            <Period id="0"/>
        </MPD>
    `);

    const document = await adaptManifest(source);
    const before = structuredClone(document);

    const xml = serializeMpdDocument(document);

    const result = await readMpdDocument(
        await createManifest(t, xml)
    );

    assert.equal(result.period["@_duration"], "PT30S");
    assert.deepEqual(result.document, before);
    assert.deepEqual(document, before);
});

test("preserves existing duration, attributes, segment paths and audio/video sets", async (t) => {

    const source = await createManifest(t, `<?xml version="1.0" encoding="UTF-8"?>
        <MPD xmlns="urn:mpeg:dash:schema:mpd:2011" mediaPresentationDuration="PT30S">
            <Period id="0" duration="PT25S">
                <AdaptationSet contentType="video" segmentAlignment="true">
                    <SegmentTemplate
                        startNumber="0012"
                        media="video/$Number$.m4s?a=1&amp;b=2"
                        initialization="video/init.mp4"/>
                </AdaptationSet>
                <AdaptationSet contentType="audio" segmentAlignment="false">
                    <SegmentTemplate
                        media="audio/$Number$.m4s"
                        initialization="audio/init.mp4"/>
                </AdaptationSet>
            </Period>
        </MPD>`);

    const document = await adaptManifest(source);
    const xml = serializeMpdDocument(document);

    const result = await readMpdDocument(await createManifest(t, xml));

    assert.equal(result.period["@_duration"], "PT25S");
    assert.deepEqual(result.document, document);
});