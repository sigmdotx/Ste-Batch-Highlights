import test from "node:test";
import assert from "node:assert/strict";

import { readMpdDocument } from "../src/utils/readMpdDocument.js";
import { createManifest } from "./fixtures/manifest.fixture.js";

test("returns a valid MPD document with one Period", async (t) => {

    const xml = `
        <MPD type="static">
            <Period id="0"/>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    const result = await readMpdDocument(manifestPath);

    assert.deepEqual(result, {
        document: {
            MPD: {
                "@_type": "static",
                Period: {
                    "@_id": "0"
                }
            }
        },
        mpd: {
            "@_type": "static",
            Period: {
                "@_id": "0"
            }
        },
        period: {
            "@_id": "0"
        }
    });
});


test("rejects XML without an MPD root", async (t) => {

    const xml = `<Document id="123"/>`;

    const manifestPath = await createManifest(t, xml);

    await assert.rejects(
        () => readMpdDocument(manifestPath),
        {
            message: `Invalid MPD document: ${manifestPath}`
        }
    );
});

test("rejects MPD when its value is not an object", async (t) => {

    const xml = `<MPD>invalid</MPD>`;

    const manifestPath = await createManifest(t, xml);

    await assert.rejects(
        () => readMpdDocument(manifestPath),
        {
            message: `Invalid MPD document: ${manifestPath}`
        }
    );
});

test("rejects an MPD without Period elements", async (t) => {

    const xml = `<MPD type="static"/>`;

    const manifestPath = await createManifest(t, xml);

    await assert.rejects(
        () => readMpdDocument(manifestPath),
        {
            message: `Expected one Period, found 0: ${manifestPath}`
        }
    );
});

test("rejects an MPD with multiple Period elements", async (t) => {

    const xml = `
        <MPD>
            <Period id="0"/>
            <Period id="1"/>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    await assert.rejects(
        () => readMpdDocument(manifestPath),
        {
            message: `Expected one Period, found 2: ${manifestPath}`
        }
    );
});

test("rejects Period when its value is not an object", async (t) => {

    const xml = `
        <MPD>
            <Period>invalid</Period>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    await assert.rejects(
        () => readMpdDocument(manifestPath),
        {
            message: `Invalid Period node: ${manifestPath}`
        }
    );
});

test("rejects an empty Period element", async (t) => {

    const xml = `
        <MPD>
            <Period/>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    await assert.rejects(
        () => readMpdDocument(manifestPath),
        {
            message: `Invalid Period node: ${manifestPath}`
        }
    );
});

test("rejects malformed XML", async (t) => {

    const xml = `<MPD><Period></MPD>`;

    const manifestPath = await createManifest(t, xml);

    await assert.rejects(
        () => readMpdDocument(manifestPath)
    );
});

test("propagates ENOENT when the manifest does not exist", async (t) => {

    const manifestPath = await createManifest(t);

    await assert.rejects(
        () => readMpdDocument(manifestPath),
        {
            code: "ENOENT"
        }
    );
});

test("preserves video and audio AdaptationSets", async (t) => {

    const xml = `
        <MPD>
            <Period>
                <AdaptationSet contentType="video">
                    <Representation id="0"/>
                </AdaptationSet>
                <AdaptationSet contentType="audio">
                    <Representation id="1"/>
                </AdaptationSet>
            </Period>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    const result = await readMpdDocument(manifestPath);

    assert.deepEqual(result.period, {
        AdaptationSet: [
            {
                "@_contentType": "video",
                Representation: {
                    "@_id": "0"
                }
            },
            {
                "@_contentType": "audio",
                Representation: {
                    "@_id": "1"
                }
            }
        ]
    });
});

test("preserves MPD and Period timing attributes", async (t) => {

    const xml = `
        <MPD mediaPresentationDuration="PT120S">
            <Period id="0" start="PT30S"/>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    const result = await readMpdDocument(manifestPath);

    assert.equal(
        result.mpd["@_mediaPresentationDuration"],
        "PT120S"
    );

    assert.equal(
        result.period["@_start"],
        "PT30S"
    );
});