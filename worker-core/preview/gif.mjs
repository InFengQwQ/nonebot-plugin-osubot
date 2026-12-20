const MIN_SYMBOL_BITS = 3;
const CLEAR = 1 << MIN_SYMBOL_BITS;
const STOP = CLEAR + 1;
const MAX_CODE = 4095;
const MAX_GIF_BYTES = 4 * 1024 * 1024;

function encodedIndices(pixels) {
  const bytes = [];
  let word = 0, pending = 0;
  const keys = new Int32Array(8192), codes = new Uint16Array(8192);
  keys.fill(-1);
  let size = MIN_SYMBOL_BITS + 1, next = STOP + 1;
  const emit = code => {
    word |= code << pending;
    pending += size;
    while (pending >= 8) {
      bytes.push(word & 255);
      word >>>= 8;
      pending -= 8;
    }
  };
  emit(CLEAR);
  let prefix = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const symbol = pixels[i];
    const key = prefix * CLEAR + symbol;
    let bucket = (Math.imul(key ^ (key >>> 7), 0x9e3779b1) >>> 19);
    while (keys[bucket] !== -1 && keys[bucket] !== key) bucket = (bucket + 1) & 8191;
    if (keys[bucket] === key) {
      prefix = codes[bucket];
      continue;
    }
    emit(prefix);
    if (next > MAX_CODE) {
      emit(CLEAR);
      keys.fill(-1);
      size = MIN_SYMBOL_BITS + 1;
      next = STOP + 1;
    } else {
      if (next === 1 << size) size++;
      keys[bucket] = key;
      codes[bucket] = next++;
    }
    prefix = symbol;
  }
  emit(prefix);
  if (next === 1 << size && size < 12) size++;
  emit(STOP);
  if (pending) bytes.push(word & 255);
  return Uint8Array.from(bytes);
}

const u16 = value => [value & 255, value >>> 8];

export function encodeGif(width, height, rgb, frames, delayCentiseconds) {
  if (rgb.length !== CLEAR * 3) throw new TypeError("Expected eight RGB colors.");
  const chunks = [
    Uint8Array.of(71, 73, 70, 56, 57, 97, ...u16(width), ...u16(height), 0xf2, 0, 0, ...rgb,
      0x21,0xff,0x0b,78,69,84,83,67,65,80,69,50,46,48,3,1,0,0,0),
  ];
  let total = chunks[0].byteLength + 1;
  for (const pixels of frames) {
    if (pixels.length !== width * height) throw new TypeError("Wrong GIF frame size.");
    const lzw = encodedIndices(pixels);
    const blocks = Math.ceil(lzw.length / 255);
    const head = Uint8Array.of(0x21,0xf9,4,4,...u16(delayCentiseconds),0,0,0x2c,0,0,0,0,
      ...u16(width), ...u16(height), 0, MIN_SYMBOL_BITS);
    const length = head.byteLength + lzw.byteLength + blocks + 1;
    total += length;
    if (total > MAX_GIF_BYTES) throw Object.assign(new Error("GIF exceeds output limit."), { code: "CHART_LIMIT" });
    const chunk = new Uint8Array(length);
    chunk.set(head);
    let at = head.byteLength;
    for (let i = 0; i < lzw.length; i += 255) {
      const block = lzw.subarray(i, i + 255);
      chunk[at++] = block.length;
      chunk.set(block, at);
      at += block.length;
    }
    chunks.push(chunk);
  }
  const output = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) { output.set(chunk, at); at += chunk.byteLength; }
  output[at] = 0x3b;
  return output;
}
