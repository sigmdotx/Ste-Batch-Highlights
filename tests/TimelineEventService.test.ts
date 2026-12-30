import assert from "node:assert/strict";
import test from "node:test";
import type { RecordingTimeline } from "../src/models/RecordingTimeline.js";
import type { RawTimelineEntry } from "../src/schemas/RawTimelineSchema.js";
import { classifyEvent, classifyTimeline, isKill, isDeath, isAssist } from "../src/services/TimelineEventService.js";

const timeline: RecordingTimeline = {
    accountId: "101", appId: "730", date: "20260101", time: "010203",
    fileName: "timeline_73020260101_010203.json",
    filePath: "101/gamerecordings/timelines/timeline_73020260101_010203.json"
};
const raw = { daterecorded: "10", starttime: "0", endtime: "10000" };
const event: RawTimelineEntry = { id: "1", time: "10", type: "event" };

test("recognizes a Spanish Deadlock elimination independently of the victim icon", () => {
    assert.ok(isKill("1422450", { ...event, description: "Has eliminado a Rival", icon: "hero_sm" }));
});

test("does not infer a kill from priority, a blank victim or a malformed description", () => {
    for (const description of [undefined, null, 123, {}, "Has eliminado a   ", "Rival te ha eliminado"]) {
        assert.equal(classifyEvent("1422450", { ...event, description, priority: 100, possible_clip: 1 }), "unknown");
    }
});

test("recognizes Deadlock deaths, respawns and objectives by icon", () => {
    assert.ok(isDeath("1422450", { ...event, icon: "death" }));
    assert.equal(classifyEvent("1422450", { ...event, icon: "respawn" }), "respawn");
    for (const icon of ["objective_t3", "patron_t2"]) {
        assert.equal(classifyEvent("1422450", { ...event, icon }), "objective");
    }
});

test("recognizes individual CS2 kills without language-dependent titles", () => {
    for (const weapon of ["knife", "gun", "grenade", "inferno", "taser"]) {
        assert.ok(isKill("730", { ...event, icon: `cs2_${weapon}_kill` }));
    }
});

test("counts a CS2 self-death as a death and never as a kill", () => {
    const death = { ...event, title: "Te has suicidado", icon: "cs2_death" };
    assert.ok(isDeath("730", death));
    assert.equal(isKill("730", death), false);
});

test("prevents aggregate markers, assists and unrelated icons from inflating kill counts", () => {
    for (const icon of ["cs2_double_kill", "cs2_multi_kill", "unknown_kill", "assist", 123]) {
        assert.equal(isKill("730", { ...event, icon }), false);
    }
    assert.equal(isAssist("730", { ...event, priority: 1000 }), false);
});

test("separates CS2 round starts and bomb objectives", () => {
    assert.equal(classifyEvent("730", { ...event, icon: "cs2_10" }), "round_start");
    assert.equal(classifyEvent("730", { ...event, icon: "cs2_bomb_plant" }), "objective");
});

test("never applies a game rule to another app or to Steam metadata", () => {
    const cs2 = { ...event, icon: "cs2_gun_kill" };
    for (const app of ["2357570", "1422450", "999"]) assert.equal(classifyEvent(app, cs2), "unknown");
    assert.equal(classifyEvent("730", { ...cs2, type: "gamemode" }), "metadata");
    assert.equal(classifyEvent("730", { ...cs2, type: "state_description" }), "metadata");
    assert.equal(classifyEvent("730", { ...cs2, type: "unsupported" }), "unknown");
});

test("recognizes generic Steam entries for unsupported games", () => {
    for (const [type, kind] of Object.entries({
        usermarker: "marker", achievement: "achievement", screenshot: "screenshot"
    })) assert.equal(classifyEvent("999", { ...event, type }), kind);
});

test("keeps timelines without entries empty", () => {
    assert.deepEqual(classifyTimeline({ ...timeline, appId: "2357570" }, raw), []);
});

test("orders numeric timestamps stably without altering source entries", () => {
    const entries = [event, { ...event, id: "2", time: "2" }, { ...event, id: "3", time: "2" }];
    const result = classifyTimeline(timeline, { ...raw, entries });
    assert.deepEqual(result.map(e => e.entry.id), ["2", "3", "1"]);
    assert.deepEqual(entries.map(e => e.id), ["1", "2", "3"]);
    assert.deepEqual(result.map(e => e.timeMs), [2, 2, 10]);
});

test("does not turn invalid timestamps into zero-time highlights", () => {
    const entries = ["", " ", "3e2", "9007199254740992", "-1", "0"].map(time => ({ ...event, time }));
    const result = classifyTimeline(timeline, { ...raw, entries });
    assert.deepEqual(result.map(e => e.timeMs), [0, null, null, null, null, null]);
});

test("retains source account, timeline and entry when IDs and file names collide", () => {
    const other = { ...timeline, accountId: "202", filePath: timeline.filePath.replace("101/", "202/") };
    for (const source of [timeline, other]) {
        const [result] = classifyTimeline(source, { ...raw, entries: [event] });
        assert.equal(result?.timeline, source);
        assert.equal(result?.entry, event);
    }
});
