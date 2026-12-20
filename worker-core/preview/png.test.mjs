import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inflateSync, crc32 } from 'node:zlib';
import { Raster } from './png.mjs';

async function read(raster) {
  const png = Buffer.from(await raster.toPNG());
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const parts = {};
  for (let i = 8; i < png.length;) {
    const length = png.readUInt32BE(i);
    const type = png.toString('ascii', i + 4, i + 8);
    const end = i + 8 + length;
    assert.equal(png.readUInt32BE(end), crc32(png.subarray(i + 4, end)));
    parts[type] = png.subarray(i + 8, end);
    i = end + 4;
  }
  assert.deepEqual(Object.keys(parts), ['IHDR', 'PLTE', 'IDAT', 'IEND']);
  assert.equal(parts.IHDR.readUInt32BE(), raster.width);
  assert.equal(parts.IHDR.readUInt32BE(4), raster.height);
  assert.deepEqual([...parts.IHDR.subarray(8)], [8, 3, 0, 0, 0]);
  assert.equal(parts.IEND.length, 0);
  const raw = inflateSync(parts.IDAT);
  assert.equal(raw.length, raster.height * (raster.width + 1));
  const rows = [];
  for (let i = 0; i < raw.length; i += raster.width + 1) {
    assert.equal(raw[i], 0);
    rows.push([...raw.subarray(i + 1, i + raster.width + 1)]);
  }
  return { rows, palette: [...parts.PLTE] };
}

test('writes indexed PNG with mixed RGB palette and clipped shapes', async () => {
  const raster = new Raster(5, 5, ['#112233', [4, 5, 6], '#ffffff']);
  raster.rect(-2, -1, 4, 3, 1);
  raster.circle(4, 0, 1, 2);
  raster.line(-1e8, 3, 1e8, 3, 2);
  raster.line(-1e8, -8, 1e8, -8, 1);
  assert.deepEqual(await read(raster), {
    palette: [17, 34, 51, 4, 5, 6, 255, 255, 255],
    rows: [
      [1, 1, 0, 2, 2],
      [1, 1, 0, 0, 2],
      [0, 0, 0, 0, 0],
      [2, 2, 2, 2, 2],
      [0, 0, 0, 0, 0],
    ],
  });
});

test('renders lower-case as ASCII capitals and substitutes unsupported characters', async () => {
  const raster = new Raster(11, 7, ['#000000', '#ffffff']);
  raster.text(0, 0, 'a!', 1);
  assert.deepEqual((await read(raster)).rows.map(row => row.join('')), [
    '01110001110', '10001010001', '10001000001', '11111000010',
    '10001000100', '10001000000', '10001000100',
  ]);
});

test('rejects oversized or invalid sizes, palettes, and palette indexes', () => {
  for (const dimensions of [[4097, 1], [2048, 1024], [0, 1], [NaN, 1]]) {
    assert.throws(() => new Raster(...dimensions, ['#000000']), RangeError);
  }
  for (const palette of [[], ['white'], [[-1, 0, 0]], [[0, 0]], [, '#000000']]) {
    assert.throws(() => new Raster(1, 1, palette));
  }
  const raster = new Raster(1, 1, ['#000000']);
  assert.throws(() => raster.circle(0, 0, 0, 1), RangeError);
});

test('keeps inclusive endpoints for reversed and clipped thin lines', async () => {
  const raster = new Raster(6, 5, ['#000000', '#ffffff', '#777777']);
  raster.line(4.6, 0.2, 1.4, 0.3, 1);
  raster.line(5, 4, -3, 4, 1);
  raster.line(-2, -2, 3, 3, 2);
  raster.line(5, 3, 3, 1, 1);
  raster.line(6.1, 1.4, 6.7, 3.6, 1);
  assert.deepEqual((await read(raster)).rows.map(row => row.join('')), [
    '211111', '020100', '002010', '000201', '111111',
  ]);
});
