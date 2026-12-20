import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseChart } from "./chart.mjs";

const make = ({ mode = "", timing = "0,500,4,0,0,100,1,0", objects = "64,192,20,5,8", difficulty = "" } = {}) =>
  ["osu file format v14", "[General]", mode, "[Metadata]", "Title:Latin", "TitleUnicode:中文 曲名", "Artist:A: B",
   "Creator:C", "Version:D", "[Difficulty]", difficulty, "[TimingPoints]", timing, "[HitObjects]", objects].join("\n");

test("handles line endings/BOM, Unicode metadata, and default mode", () => {
  const chart = parseChart("\ufeff" + make().replaceAll("\n", "\r\n"));
  assert.deepEqual([chart.title,chart.artist,chart.creator,chart.version], ["中文 曲名","A: B","C","D"]);
  assert.equal(chart.mode, 0);
  assert.equal(chart.formatVersion, 14);
  assert.equal(chart.hitObjects[0].type, 5);
  assert.equal(chart.hitObjects[0].kind, "circle");
  assert.equal(chart.hitObjects[0].hitSound, 8);
  assert.equal(chart.hitObjects[0].sample, "0:0:0:0:");
  assert.equal(chart.duration, 20);
  assert.equal(parseChart(make().replaceAll("\n", "\r")).duration, 20);
});

test("all four game modes and ordered hit objects are retained", () => {
  for (const mode of [0,1,2,3]) {
    const chart = parseChart(make({mode: "Mode:" + mode, objects: "64,192,40,1,2\n191,192,20,1,4"}));
    assert.equal(chart.mode, mode);
    assert.deepEqual(chart.hitObjects.map(object => object.time), [20,40]);
  }
});

test("inherits velocity, resets at red lines, and preserves slider anchors", () => {
  const objects = [
    "64,192,3000,2,0,L|200:192,1,100",
    "64,192,1000,2,0,B|200:192|L|250:200,2,100,,,:",
  ].join("\n");
  const timing = ["0,500,4,0,0,100,1,0","800,-50,4,0,0,100,0,1","2500,400,3,0,0,100,1,0"].join("\n");
  const chart = parseChart(make({ objects, timing, difficulty: "SliderMultiplier:1" }));
  assert.deepEqual(chart.timingPoints.map(p => p.inherited), [false,true,false]);
  assert.deepEqual(chart.hitObjects.map(o => o.endTime), [1500,3400]);
  assert.deepEqual(chart.hitObjects[0].slider.points, [{x:200,y:192,curve:"B"}, {x:250,y:200,curve:"L"}]);
  assert.equal(chart.duration, 3400);
});

test("preserves mania hold end time, spinner time, and custom sample names", async () => {
  const file = await readFile(new URL("./fixtures/sample.osu", import.meta.url), "utf8");
  const parsed = parseChart(file);
  assert.equal(parsed.keys, 4);
  assert.equal(parsed.hitObjects.filter(object => object.kind === "hold").length, 2);
  assert.equal(parsed.hitObjects.find(object => object.kind === "hold").endTime, 1750);
  const [spinner] = parseChart(make({objects:"256,192,100,12,4,900,0:0:0:0:custom,file.wav"})).hitObjects;
  assert.deepEqual([spinner.kind,spinner.endTime,spinner.sample], ["spinner",900,"0:0:0:0:custom,file.wav"]);
});

test("rejects malformed chart fields, unsupported modes, and over-limit anchors", () => {
  function invalid(input, code = "INVALID_CHART") {
    assert.throws(() => parseChart(input), { code });
  }
  invalid("\x00\n" + make());
  invalid(make({mode: "Mode:4"}), "UNSUPPORTED_CHART");
  invalid(make({objects:"64,192,NaN,1,0"}));
  invalid(make({objects:"64,192,50,129,0,100:0:0:0:0:"}));
  invalid(make({objects:"64,192,50,128,0,40:0:0:0:0:"}));
  invalid(make({objects:"64,192,50,2,0,L" + "|1:2".repeat(257) + ",1,100"}));
  invalid(make({objects:"64,192,50,2,0,L|1:2,999,99999"}));
  invalid(make({objects:""}));
});


test("accepts the inherited osu! tick suppression sentinel as unit velocity", () => {
  const chart = parseChart(make({
    timing: "0,500,0,0,0,100,1,0\n10,NaN,0,0,0,100,0,0",
    objects: "64,192,100,2,0,L|164:192,1,140",
  }));
  assert.equal(chart.timingPoints[0].meter, 4);
  assert.equal(chart.timingPoints[1].generateTicks, false);
  assert.equal(chart.hitObjects[0].endTime, 600);
  assert.throws(() => parseChart(make({timing:"10,NaN,4,0,0,100,1,0"})), {code:"INVALID_CHART"});
});

test("accepts dense charts within the source-size budget and bounds chart time", () => {
  const dense = parseChart(make({objects: ("64,192,50,1,0\n").repeat(20_001)}));
  assert.equal(dense.hitObjects.length, 20_001);
  assert.equal(parseChart(make({objects:"64,192,3600000,1,0"})).duration, 3600000);
  assert.throws(() => parseChart(make({objects:"64,192,3600001,1,0"})), {code:"INVALID_CHART"});
});
