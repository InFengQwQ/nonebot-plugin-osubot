import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { renderChart } from "./render.mjs";

test("renders each ruleset as real indexed PNG with the expected dimensions", async () => {
  const chart = await readFile(new URL("./fixtures/sample.osu", import.meta.url), "utf8");
  for (const mode of [0, 1, 2, 3]) {
    const input = chart.replace("Mode: 3", "Mode: " + mode)
      .replace(/^.+,128,0,\d+:.+$/gm, mode === 3 ? "$&" : "");
    const { body, mime } = await renderChart({ chart: input, mode: "preview" });
    assert.equal(mime, "image/png");
    assert.deepEqual([...body.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    const header = new DataView(body.buffer, body.byteOffset);
    assert.equal(header.getUint32(16), 640);
    assert.equal(header.getUint32(20), mode === 0 ? 441 : 403);
    assert.equal(header.getUint8(25), 3);
  }
  await assert.rejects(renderChart({ chart, mode: "rework" }), { code: "UNSUPPORTED_CHART" });
});
