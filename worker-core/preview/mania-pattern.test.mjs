import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import { maniaConnections } from "./mania-pattern.mjs";
import { renderChart } from "./render.mjs";

function connect(notes) {
  const connections = maniaConnections(notes.map(([time, lane]) => ({time, lane})), note => note.lane);
  return Object.fromEntries(Object.entries(connections).map(([style, pairs]) => [
    style, pairs.map(([a, b]) => [a.time, a.lane, b.time, b.lane]),
  ]));
}

test("uses a closed 50 ms window, no repeated lane in a group, and adjacent groups", () => {
  const lines = connect([[150, 2], [151, 2], [149, 0], [100, 0]]);
  assert.deepEqual(lines.red, [[100, 0, 151, 2], [150, 2, 149, 0]]);
  assert.deepEqual(lines.purple, [[100, 0, 149, 0], [150, 2, 151, 2]]);
});

test("pinned chord membership matches either group <=3; jacks do not use that filter", () => {
  const notes = [0, 100, 200].flatMap((time, i) =>
    Array.from({ length: i === 2 ? 3 : 4 }, (_, lane) => [time, lane]));
  const lines = connect(notes);
  assert.equal(lines.red.length, 9);
  assert.ok(lines.red.every(([from, , to]) => from === 100 && to === 200));
  assert.equal(lines.purple.length, 7);
});

function pixels(bytes) {
  const png = Buffer.from(bytes);
  const chunks = [];
  for (let i = 8; i + 12 <= png.length;) {
    const size = png.readUInt32BE(i);
    if (png.toString("ascii", i + 4, i + 8) === "IDAT") chunks.push(png.subarray(i + 8, i + 8 + size));
    i += 12 + size;
  }
  return inflateSync(Buffer.concat(chunks));
}

const chart = `osu file format v14
[General]
Mode: 3
[Difficulty]
CircleSize: 4
[TimingPoints]
0,500,4,1,0,70,1,0
[HitObjects]
64,192,100,1,0,0:0:0:0:
64,192,200,128,0,275:0:0:0:0:
192,192,200,1,0,0:0:0:0:
`;

test("draws red and purple pixels only for the full Mania preview", async () => {
  const normal = await renderChart({ chart, mode: "preview" });
  const full = await renderChart({ chart, mode: "preview-full" });
  assert.equal(full.mime, "image/png");
  for (const index of [10, 11]) {
    assert.equal(pixels(normal.body).includes(index), false);
    assert.equal(pixels(full.body).includes(index), true);
  }
  await assert.rejects(renderChart({
    chart: chart.replace("Mode: 3", "Mode: 1").replace(/^.+,128,.+$/m, ""),
    mode: "preview-full",
  }), { code: "UNSUPPORTED_CHART" });
});
