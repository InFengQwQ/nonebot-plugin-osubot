import { parseChart } from "./chart.mjs";
import { Raster } from "./png.mjs";
import { maniaConnections } from "./mania-pattern.mjs";

const PALETTE = [
  "#10141D", "#1A2230", "#344153", "#E7EDF7", "#93A7BE",
  "#75CCFF", "#FF7998", "#A0E8AF", "#FFD374", "#B9A0F7",
];
const MODES = ["STANDARD", "TAIKO", "CATCH", "MANIA"];
export const MAX_CHART_BYTES = 128 * 1024;
const MAX_OBJECTS = 2500;
const MAX_PREVIEW_ANCHORS = 1200;
const INK = [5, 6, 7, 8, 9];

function label(image, x, y, value, color = 3, scale = 1, chars = 100) {
  image.text(x, y, String(value).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toUpperCase().slice(0, chars), color, scale);
}

function header(chart, kind, height, overlay = false) {
  const palette = overlay ? [...PALETTE, '#FF5555', '#B14CFF'] : PALETTE;
  const image = new Raster(640, height, palette);
  image.rect(0, 0, 640, 4, 5);
  label(image, 20, 18, "OSU! " + MODES[chart.mode] + " / " + kind, 5, 1);
  label(image, 20, 38, chart.title || "UNTITLED", 3, 2, 50);
  label(image, 20, 59, [chart.artist, chart.version].filter(Boolean).join(" / "), 4, 1, 100);
  return image;
}

function domain(notes) {
  let first = notes[0].time;
  let last = notes[0].time;
  for (const note of notes) {
    first = Math.min(first, note.time);
    last = Math.max(last, note.endTime ?? note.time);
  }
  return { first, last: Math.max(first + 1, last) };
}
function clock(ms) {
  const secs = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0");
}
function laneOf(note, keys) {
  return Math.max(0, Math.min(keys - 1, Math.floor(note.x * keys / 512)));
}

function standard(image, chart, span) {
  const columns = 3, rows = 2;
  const segment = (span.last - span.first + 1) / (columns * rows);
  for (let i = 0; i < columns * rows; i++) {
    const x = 20 + (i % columns) * 201, y = 83 + Math.floor(i / columns) * 179;
    image.rect(x, y, 198, 157, 1);
    image.rect(x + 4, y + 4, 190, 149, 2);
    label(image, x + 7, y + 162, clock(span.first + segment * i) + "-" + clock(Math.min(span.last, span.first + segment * (i + 1))), 4);
  }
  for (const note of chart.hitObjects) {
    const frame = Math.min(columns * rows - 1, Math.floor((note.time - span.first) / segment));
    const ox = 27 + (frame % columns) * 201, oy = 91 + Math.floor(frame / columns) * 179;
    const x = v => ox + Math.max(0, Math.min(512, v)) * 184 / 512;
    const y = v => oy + Math.max(0, Math.min(384, v)) * 141 / 384;
    const ink = INK[frame % 5];
    if (note.slider) {
      let px = x(note.x), py = y(note.y);
      for (const p of note.slider.points) {
        const nx = x(p.x), ny = y(p.y);
        image.line(px, py, nx, ny, ink);
        px = nx; py = ny;
      }
    }
    image.circle(x(note.x), y(note.y), note.kind === "spinner" ? 6 : 3, ink);
  }
}

function rows(image, chart, span, full = false) {
  const rowHeight = 78, rowCount = 4;
  const ms = (span.last - span.first + 1) / rowCount;
  const rowY = i => 83 + i * rowHeight;
  const xAt = (i, t) => 88 + Math.min(526, Math.max(0, 526 * (t - span.first - i * ms) / ms));
  for (let i = 0; i < rowCount; i++) {
    const y = rowY(i);
    image.rect(83, y, 537, 66, 1);
    label(image, 20, y + 8, clock(span.first + i * ms), 4);
    if (chart.mode === 3) {
      for (let j = 1; j < chart.keys; j++) image.line(84, y + 66 * j / chart.keys, 618, y + 66 * j / chart.keys, 2);
    } else {
      image.line(84, y + 33, 618, y + 33, 2);
    }
  }
  if (full) {
    const lines = maniaConnections(chart.hitObjects, note => laneOf(note, chart.keys));
    for (const [style, ink] of [["red", 10], ["purple", 11]]) {
      for (const [from, to] of lines[style]) {
        const elapsed = Math.abs(to.time - from.time);
        if (elapsed >= 300) continue; // The reference fades to transparent here.
        const start = Math.min(rowCount - 1, Math.floor((Math.min(from.time, to.time) - span.first) / ms));
        const end = Math.min(rowCount - 1, Math.floor((Math.max(from.time, to.time) - span.first) / ms));
        const left = from.time <= to.time ? from : to;
        const right = from.time <= to.time ? to : from;
        const laneAt = time => left.lane + (right.lane - left.lane) * ((time - left.time) / (elapsed || 1));
        const width = Math.max(1, Math.floor(1 + 4 * (1 - Math.max(0, elapsed - 50) / 250)
          * (1 - Math.abs(to.lane - from.lane) / Math.max(1, chart.keys - 1))));
        for (let i = start; i <= end; i++) {
          const a = Math.max(left.time, span.first + i * ms);
          const b = Math.min(right.time, span.first + (i + 1) * ms);
          const laneEnd = elapsed ? laneAt(b) : right.lane;
          const y = lane => rowY(i) + 66 * (lane + 0.5) / chart.keys;
          image.line(xAt(i, a), y(laneAt(a)), xAt(i, b), y(laneEnd), ink, width);
        }
      }
    }
  }
  for (const note of chart.hitObjects) {
    const start = Math.min(rowCount - 1, Math.floor((note.time - span.first) / ms));
    const end = Math.min(rowCount - 1, Math.floor(((note.endTime ?? note.time) - span.first) / ms));
    const lane = laneOf(note, chart.mode === 3 ? chart.keys : 4);
    const alt = (note.hitSound & 10) !== 0;
    const color = chart.mode === 3 ? INK[lane % 5] : chart.mode === 1 ? (alt ? 5 : 6) : INK[lane];
    const deltaY = chart.mode === 3 ? 66 * (lane + 0.5) / chart.keys
      : chart.mode === 1 ? (alt ? 47 : 19) : 7 + Math.max(0, Math.min(512, note.x)) * 52 / 512;
    for (let i = start; i <= end; i++) {
      const y = rowY(i) + deltaY;
      const x = xAt(i, note.time);
      if (note.endTime > note.time) image.line(x, y, xAt(i, note.endTime), y, color);
      if (i === start) image.circle(x, y, chart.mode === 1 && (note.hitSound & 4) ? 4 : 2, color);
    }
  }
}

export async function renderChart({ chart: text, mode }) {
  if (mode !== "preview" && mode !== "preview-full") {
    throw Object.assign(new Error("Unknown preview mode."), { code: "UNSUPPORTED_CHART" });
  }
  if (text.length > MAX_CHART_BYTES) {
    throw Object.assign(new Error("Chart exceeds the native renderer limit."), { code: "CHART_LIMIT" });
  }
  const chart = parseChart(text);
  if (chart.hitObjects.length > MAX_OBJECTS) throw Object.assign(new Error("Too many hit objects."), { code: "CHART_LIMIT" });
  if (mode === "preview" && chart.mode === 0 && chart.hitObjects.reduce((n, note) => n + (note.slider?.points.length ?? 0), 0) > MAX_PREVIEW_ANCHORS) {
    throw Object.assign(new Error("Chart geometry exceeds the preview limit."), { code: "CHART_LIMIT" });
  }
  const full = mode === "preview-full";
  if (full && chart.mode !== 3) {
    throw Object.assign(new Error("Full preview currently supports only osu!mania."), { code: "UNSUPPORTED_CHART" });
  }
  const span = domain(chart.hitObjects);
  const image = header(chart, full ? "FULL PREVIEW" : "PREVIEW", chart.mode === 0 ? 441 : 403, full);
  if (chart.mode === 0) standard(image, chart, span);
  else rows(image, chart, span, full);
  return { body: await image.toPNG(), mime: "image/png" };
}
