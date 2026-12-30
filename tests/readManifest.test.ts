import test from "node:test";
import assert from "node:assert/strict";

import { readManifest } from "../src/utils/readManifest.js";
import { createManifest } from "./fixtures/manifest.fixture.js";

test("returns parsed object for a valid MPD", async (t) => {

    const xml = `
        <MPD>
            <Period id="0"/>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    const result = await readManifest(manifestPath);

    assert.deepEqual(result, {
        MPD: {
            Period: {
                "@_id": "0"
            }
        }
    });
});

test("preserves XML attributes with the configured prefix", async (t) => {

    const xml = `<MPD type="static"/>`;

    const manifestPath = await createManifest(t, xml);

    const result = await readManifest(manifestPath);

    assert.deepEqual(result, {
        MPD: {
            "@_type": "static"
        }
    });
});
// if parseAttributeValue true the 2 follows test must fail

test("preserves numeric attribute values as strings", async (t) => {

    const xml = `
        <SegmentTemplate
            startNumber="1171"
            timescale="1000"
            duration="2000"
        />
    `;

    const manifestPath = await createManifest(t, xml);

    const result = await readManifest(manifestPath);

    assert.deepEqual(result, {
        SegmentTemplate: {
            "@_startNumber": "1171",
            "@_timescale": "1000",
            "@_duration": "2000"
        }
    });
});

test("preserves boolean attribute values as strings", async (t) => {

    const xml = `<MPD enabled="true" disabled="false"/>`;

    const manifestPath = await createManifest(t, xml);

    const result = await readManifest(manifestPath);

    assert.deepEqual(result, {
        MPD: {
            "@_enabled": "true",
            "@_disabled": "false"
        }
    });
});

////

test("returns an array when XML elements are repeated", async (t) => {

    const xml = `
        <MPD>
            <Period>
                <AdaptationSet contentType="video"/>
                <AdaptationSet contentType="audio"/>
            </Period>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    const result = await readManifest(manifestPath);

    assert.deepEqual(result, {
        MPD: {
            Period: {
                AdaptationSet: [
                    {
                        "@_contentType": "video"
                    },
                    {
                        "@_contentType": "audio"
                    }
                ]
            }
        }
    });
});

test("preserves UTF-8 characters", async (t) => {

    const xml = `
        <MPD>
            <Title>Grabación de sesión</Title>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    const result = await readManifest(manifestPath);

    assert.deepEqual(result, {
        MPD: {
            Title: "Grabación de sesión"
        }
    });
});

test("rejects malformed XML", async (t) => {

    const xml = `
        <MPD>
            <Period>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    await assert.rejects(
        () => readManifest(manifestPath)
    );
});

test("rejects an empty manifest", async (t) => {

    const manifestPath = await createManifest(t, "");

    await assert.rejects(
        () => readManifest(manifestPath)
    );
});

test("rejects when the manifest does not exist", async (t) => {

    const manifestPath = await createManifest(t);

    await assert.rejects(
        () => readManifest(manifestPath),
        {
            code: "ENOENT"
        }
    );
});
// allowBooleanAttributes: false test 
test("rejects attributes without explicit values", async (t) => {

    const xml = `<MPD enabled/>`;

    const manifestPath = await createManifest(t, xml);

    await assert.rejects(
        () => readManifest(manifestPath)
    );
});

test("returns parsed XML even when the root is not MPD", async (t) => {

    const xml = `<Document id="123"/>`;

    const manifestPath = await createManifest(t, xml);

    const result = await readManifest(manifestPath);

    assert.deepEqual(result, {
        Document: {
            "@_id": "123"
        }
    });
});