const MAX_PIXELS = 1_048_576;
const MAX_EDGE = 4_096;
const SIGNATURE = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let i = 0; i < 8; i++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});

const GLYPHS = {
  A:'0E11111F111111',B:'1E11111E11111E',C:'0E11101010110E',D:'1E11111111111E',
  E:'1F10101E10101F',F:'1F10101E101010',G:'0E11101711110F',H:'1111111F111111',
  I:'0E04040404040E',J:'0702020212120C',K:'11121418141211',L:'1010101010101F',
  M:'111B1515111111',N:'11191513111111',O:'0E11111111110E',P:'1E11111E101010',
  Q:'0E11111115120D',R:'1E11111E141211',S:'0F10100E01011E',T:'1F040404040404',
  U:'1111111111110E',V:'11111111110A04',W:'11111115151B11',X:'11110A040A1111',
  Y:'11110A04040404',Z:'1F01020408101F',
  '0':'0E11131519110E','1':'040C040404040E','2':'0E11010204081F','3':'1E01010601011E',
  '4':'02060A121F0202','5':'1F10101E01011E','6':'0E10101E11110E','7':'1F010204080808',
  '8':'0E11110E11110E','9':'0E11110F01010E',
  ' ':'00000000000000','.':'00000000000C0C',':':'000C0C000C0C00','-':'0000001F000000',
  '+':'0004041F040400','/':'01010204081010','(':'02040808080402',')':'08040202020408',
  '%':'19190204081313','?':'0E110102040004','_':'0000000000001F',',':'000000000C0C08',
};
const FONT = Object.fromEntries(Object.entries(GLYPHS).map(([char, rows]) =>
  [char, Uint8Array.from(rows.match(/../g), row => Number.parseInt(row, 16))]));

function chunk(type, data) {
  const output = new Uint8Array(12 + data.length);
  const view = new DataView(output.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) output[4 + i] = type.charCodeAt(i);
  output.set(data, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < output.length - 4; i++) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ output[i]) & 0xff];
  view.setUint32(output.length - 4, crc ^ 0xffffffff);
  return output;
}

function paletteBytes(palette) {
  if (!Array.isArray(palette) || !palette.length || palette.length > 256) {
    throw new RangeError('PNG palette must contain between 1 and 256 colors');
  }
  return Uint8Array.from(Array.from(palette).flatMap(color => {
    if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) {
      return [1, 3, 5].map(start => Number.parseInt(color.slice(start, start + 2), 16));
    }
    if (!Array.isArray(color) || color.length !== 3 ||
      color.some(channel => !Number.isInteger(channel) || channel < 0 || channel > 255) ||
      ![0, 1, 2].every(index => Object.hasOwn(color, index))) {
      throw new TypeError('PNG colors must be #RRGGBB or RGB triples');
    }
    return color;
  }));
}

// Crop before sampling the line so even completely out-of-view coordinates are cheap.
function clipLine(x0, y0, x1, y1, left, top, right, bottom) {
  if (x0 >= left && x0 <= right && y0 >= top && y0 <= bottom &&
      x1 >= left && x1 <= right && y1 >= top && y1 <= bottom) {
    return [Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1)];
  }
  const dx = x1 - x0;
  const dy = y1 - y0;
  let start = 0;
  let end = 1;
  for (const [p, q] of [[-dx, x0 - left], [dx, right - x0], [-dy, y0 - top], [dy, bottom - y0]]) {
    if (!p && q < 0) return null;
    if (p < 0) start = Math.max(start, q / p);
    if (p > 0) end = Math.min(end, q / p);
  }
  return start > end ? null : [
    Math.round(x0 + start * dx), Math.round(y0 + start * dy),
    Math.round(x0 + end * dx), Math.round(y0 + end * dy),
  ];
}

export class Raster {
  #width;
  #height;
  #palette;
  #pixels;

  constructor(width, height, palette) {
    if (![width, height].every(n => Number.isInteger(n) && n > 0 && n <= MAX_EDGE) ||
      width * height > MAX_PIXELS) {
      throw new RangeError('PNG raster dimensions exceed the permitted bounds');
    }
    this.#width = width;
    this.#height = height;
    this.#palette = paletteBytes(palette);
    this.#pixels = new Uint8Array(width * height);
  }

  get width() { return this.#width; }
  get height() { return this.#height; }

  copyIndices() { return this.#pixels.slice(); }

  #color(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.#palette.length / 3) {
      throw new RangeError('Invalid PNG palette index');
    }
  }

  #span(left, right, y, color) {
    if (y < 0 || y >= this.#height) return;
    const from = Math.max(0, left);
    const until = Math.min(this.#width, right);
    if (from < until) {
      const offset = y * this.#width;
      this.#pixels.fill(color, offset + from, offset + until);
    }
  }

  rect(x, y, width, height, color) {
    this.#color(color);
    if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return;
    const bottom = Math.min(this.#height, Math.ceil(y + height));
    const left = Math.floor(x);
    const right = Math.ceil(x + width);
    for (let row = Math.max(0, Math.floor(y)); row < bottom; row++) this.#span(left, right, row, color);
  }

  #disk(x, y, radius, color) {
    const top = Math.max(0, y - radius);
    const bottom = Math.min(this.#height - 1, y + radius);
    const squared = radius * radius;
    for (let row = top; row <= bottom; row++) {
      const dy = row - y;
      const half = Math.floor(Math.sqrt(squared - dy * dy));
      this.#span(x - half, x + half + 1, row, color);
    }
  }

  circle(x, y, radius, color) {
    this.#color(color);
    if (![x, y, radius].every(n => Number.isFinite(n) && Math.abs(n) <= 1e9) || radius < 0) return;
    this.#disk(Math.round(x), Math.round(y), Math.round(radius), color);
  }

  line(x0, y0, x1, y1, color, width = 1) {
    this.#color(color);
    if (![x0, y0, x1, y1, width].every(n => Number.isFinite(n) && Math.abs(n) <= 1e9) ||
      width <= 0 || width > 64) return;
    const radius = Math.floor(width / 2);
    const clipped = clipLine(x0, y0, x1, y1,
      -radius, -radius, this.#width - 1 + radius, this.#height - 1 + radius);
    if (!clipped) return;
    let [x, y, right, bottom] = clipped;
    if (!radius && y === bottom) {
      this.#span(Math.min(x, right), Math.max(x, right) + 1, y, color);
      return;
    }
    const dx = Math.abs(right - x);
    const dy = -Math.abs(bottom - y);
    const sx = x < right ? 1 : -1;
    const sy = y < bottom ? 1 : -1;
    let error = dx + dy;
    for (;;) {
      if (radius) this.#disk(x, y, radius, color);
      else this.#pixels[y * this.#width + x] = color;
      if (x === right && y === bottom) break;
      const doubled = 2 * error;
      if (doubled >= dy) { error += dy; x += sx; }
      if (doubled <= dx) { error += dx; y += sy; }
    }
  }

  text(x, y, value, color, scale = 1) {
    this.#color(color);
    if (![x, y].every(Number.isFinite) || !Number.isInteger(scale) || scale < 1 || scale > 16) return;
    const left = Math.round(x);
    const top = Math.round(y);
    if (left >= this.#width || top >= this.#height || top + 7 * scale <= 0) return;
    const first = Math.max(0, Math.floor(-left / (6 * scale)));
    const max = Math.ceil((this.#width - left) / (6 * scale));
    const text = String(value).slice(first, max).replace(/[a-z]/g, char => char.toUpperCase());
    for (let i = 0; i < text.length; i++) {
      const rows = FONT[text[i]] ?? FONT['?'];
      const origin = left + (first + i) * 6 * scale;
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 5; col++) {
          if (!(rows[row] & (16 >> col))) continue;
          const start = origin + col * scale;
          const y = top + row * scale;
          for (let offset = 0; offset < scale; offset++) this.#span(start, start + scale, y + offset, color);
        }
      }
    }
  }

  async toPNG() {
    const header = new Uint8Array(13);
    const view = new DataView(header.buffer);
    view.setUint32(0, this.#width);
    view.setUint32(4, this.#height);
    header[8] = 8;
    header[9] = 3;
    const stride = this.#width + 1;
    const raw = new Uint8Array(stride * this.#height);
    for (let y = 0; y < this.#height; y++) {
      const start = y * this.#width;
      raw.set(this.#pixels.subarray(start, start + this.#width), y * stride + 1);
    }
    const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'));
    const data = new Uint8Array(await new Response(stream).arrayBuffer());
    const parts = [SIGNATURE, chunk('IHDR', header), chunk('PLTE', this.#palette),
      chunk('IDAT', data), chunk('IEND', new Uint8Array())];
    const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
    let offset = 0;
    for (const part of parts) { output.set(part, offset); offset += part.length; }
    return output;
  }
}
