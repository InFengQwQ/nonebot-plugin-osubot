const MAX_CHARS = 2 * 1024 * 1024;
const MAX_LINE = 8192;
const MAX_CHART_TIME_MS = 60 * 60 * 1000;
const MAX_BEAT_LENGTH_MS = 15 * 60 * 1000;
const MAX_TIMING_POINTS = 10_000;
const MAX_SLIDER_POINTS = 256;
const MAX_TOTAL_SLIDER_POINTS = 32_768;
const DEFAULT_SAMPLE = "0:0:0:0:";
const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const KINDS = new Map([[1,"circle"], [2,"slider"], [8,"spinner"], [128,"hold"]]);
const POINT_CURVES = new Set(["B", "C", "L", "P"]);

function fail(message, code = "INVALID_CHART") {
  throw Object.assign(new Error(message), { code });
}

function number(text, min, max, integer = false) {
  const raw = text?.trim() ?? "";
  if (!DECIMAL.test(raw)) fail("Expected a numeric chart field.");
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    fail("Chart field is out of range.");
  }
  return value;
}

function parseTiming(line) {
  const parts = line.split(",");
  const time = number(parts[0], -MAX_CHART_TIME_MS, MAX_CHART_TIME_MS);
  const generateTicks = parts[1]?.trim() !== "NaN";
  const beatLength = generateTicks ? number(parts[1], -MAX_BEAT_LENGTH_MS, MAX_BEAT_LENGTH_MS) : -100;
  const inherited = parts[6]?.trim() ? number(parts[6], 0, 1, true) === 0 : beatLength < 0;
  if ((!generateTicks && parts[6]?.trim() !== "0") || beatLength === 0 || (beatLength < 0) !== inherited) fail("Invalid timing-point beat length.");
  const meter = parts[2]?.trim() ? number(parts[2], 0, 256, true) || 4 : 4;
  const effects = parts[7]?.trim() ? number(parts[7], 0, 255, true) : 0;
  return { time, beatLength, meter, inherited, effects, generateTicks };
}

function parseSlider(parts) {
  const [curve, ...anchors] = (parts[5] ?? "").split("|");
  if (!POINT_CURVES.has(curve) || anchors.length === 0 || anchors.length > MAX_SLIDER_POINTS) {
    fail("Invalid slider anchors.");
  }
  let segment = curve;
  const points = [];
  for (const anchor of anchors) {
    if (POINT_CURVES.has(anchor)) {
      segment = anchor;
      continue;
    }
    const xy = anchor.split(":");
    if (xy.length !== 2) fail("Invalid slider point.");
    points.push({
      x: number(xy[0], -4096, 4096),
      y: number(xy[1], -4096, 4096),
      ...(segment ? { curve: segment } : {}),
    });
    segment = null;
  }
  if (!points.length || segment) fail("Missing slider point.");
  return {
    curve, points,
    repeats: number(parts[6], 1, 1000, true),
    length: number(parts[7], 0, 131072),
  };
}

function parseObject(line) {
  const parts = line.split(",");
  const x = number(parts[0], -4096, 4096, true);
  const y = number(parts[1], -4096, 4096, true);
  const time = number(parts[2], -MAX_CHART_TIME_MS, MAX_CHART_TIME_MS);
  const type = number(parts[3], 0, 255, true);
  const kind = KINDS.get(type & 139);
  if (!kind) fail("Invalid hit object type.");
  const hitSound = number(parts[4], 0, 255, true);
  let endTime = time;
  let sample = DEFAULT_SAMPLE, slider = null;
  if (kind === "hold") {
    const body = parts[5] ?? "";
    const separator = body.indexOf(":");
    endTime = number(separator < 0 ? body : body.slice(0, separator), time, MAX_CHART_TIME_MS);
    if (separator !== -1) sample = parts.slice(5).join(",").slice(separator + 1) || DEFAULT_SAMPLE;
  } else if (kind === "spinner") {
    endTime = number(parts[5], time, MAX_CHART_TIME_MS);
    sample = parts.slice(6).join(",") || DEFAULT_SAMPLE;
  } else if (kind === "slider") {
    slider = parseSlider(parts);
    sample = parts.slice(10).join(",") || DEFAULT_SAMPLE;
  } else {
    sample = parts.slice(5).join(",") || DEFAULT_SAMPLE;
  }
  return { x, y, time, endTime, type, kind, hitSound, sample: sample.slice(0, 256), slider };
}

function sliderEnds(hitObjects, timingPoints, sliderMultiplier) {
  let index = 0;
  let beatLength = timingPoints.find(point => !point.inherited)?.beatLength ?? 500;
  let sv = 1;
  for (const object of hitObjects) {
    while (index < timingPoints.length && timingPoints[index].time <= object.time) {
      const point = timingPoints[index++];
      if (point.inherited) {
        sv = Math.min(10, Math.max(0.1, -100 / point.beatLength));
      } else {
        beatLength = point.beatLength;
        sv = 1;
      }
    }
    if (object.slider) {
      const { repeats, length } = object.slider;
      const endTime = object.time + length * repeats * beatLength / (100 * sliderMultiplier * sv);
      if (endTime > MAX_CHART_TIME_MS) fail("Slider duration exceeds the chart time limit.");
      object.endTime = endTime;
    }
  }
}

export function parseChart(text) {
  if (typeof text !== "string" || text.length > MAX_CHARS || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) {
    fail("Chart must be bounded plain text.");
  }
  const lines = text.matchAll(/[^\r\n]+/g);
  const header = lines.next().value;
  const match = header?.index === 0 && /^\ufeff?osu file format v(\d+)[ \t]*$/.exec(header[0]);
  if (!match) fail("Missing .osu header.");
  const formatVersion = number(match[1], 1, 1000, true);

  const metadata = new Map();
  const timingPoints = [], hitObjects = [];
  let section, mode = 0, circleSize = 5, sliderMultiplier = 1.4, totalSliderPoints = 0;
  let previewTime = -1, approachRate, overallDifficulty = 5, sliderTickRate = 1;
  for (const [raw] of lines) {
    if (raw.length > MAX_LINE) fail("Chart line is too long.");
    const line = raw.trim();
    if (!line || line.startsWith("//")) continue;
    if (line.startsWith("[") && line.endsWith("]")) {
      section = line.slice(1, -1);
      continue;
    }
    if (section === "HitObjects") {
      const object = parseObject(line);
      totalSliderPoints += object.slider?.points.length ?? 0;
      if (totalSliderPoints > MAX_TOTAL_SLIDER_POINTS) fail("Too many slider control points.");
      hitObjects.push(object);
    } else if (section === "TimingPoints") {
      if (timingPoints.length >= MAX_TIMING_POINTS) fail("Too many timing points.");
      timingPoints.push(parseTiming(line));
    } else if (section === "General" || section === "Difficulty" || section === "Metadata") {
      const separator = line.indexOf(":");
      if (separator < 0) continue;
      const key = line.slice(0, separator).trim();
      const value = line.slice(separator + 1).trim();
      if (section === "General" && key === "Mode") {
        mode = number(value, -32768, 32767, true);
      } else if (section === "General" && key === "PreviewTime") {
        if (/^-?\d+$/.test(value) && Math.abs(Number(value)) <= MAX_CHART_TIME_MS) previewTime = Number(value);
      } else if (section === "Difficulty") {
        if (key === "ApproachRate" && DECIMAL.test(value) && Number(value) >= 0 && Number(value) <= 18) approachRate = Number(value);
        if (key === "OverallDifficulty" && DECIMAL.test(value) && Number(value) >= 0 && Number(value) <= 18) overallDifficulty = Number(value);
        if (key === "CircleSize") circleSize = number(value, 0, 18);
        if (key === "SliderMultiplier") sliderMultiplier = number(value, 0.01, 100);
        if (key === "SliderTickRate") sliderTickRate = Number(value);
      } else if (section === "Metadata" && ["Title", "TitleUnicode", "Artist", "ArtistUnicode", "Creator", "Version"].includes(key)) {
        metadata.set(key, Array.from(value).slice(0, 160).join(""));
      }
    }
  }
  if (!hitObjects.length) fail("Chart has no hit objects.");
  if (mode < 0 || mode > 3) fail("Unsupported chart mode.", "UNSUPPORTED_CHART");
  if (mode === 3 && (!Number.isInteger(circleSize) || circleSize < 1)) fail("Invalid mania key count.");
  timingPoints.sort((a, b) => a.time - b.time);
  hitObjects.sort((a, b) => a.time - b.time);
  sliderEnds(hitObjects, timingPoints, sliderMultiplier);
  const duration = hitObjects.reduce((last, object) => Math.max(last, object.endTime), 0);
  if (duration - hitObjects[0].time > MAX_CHART_TIME_MS) fail("Chart exceeds one hour.", "CHART_LIMIT");
  return {
    formatVersion, mode, circleSize, keys: mode === 3 ? circleSize : null, sliderMultiplier,
    title: metadata.get("TitleUnicode") || metadata.get("Title") || "Untitled",
    artist: metadata.get("ArtistUnicode") || metadata.get("Artist") || "",
    creator: metadata.get("Creator") || "", version: metadata.get("Version") || "",
    timingPoints, hitObjects, duration, previewTime, sliderTickRate, approachRate: approachRate ?? overallDifficulty,
  };
}
