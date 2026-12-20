# Worker Preview core

Source-only Preview for Node 24 and Cloudflare's Web APIs, independent of NoneBot, Playwright, the filesystem, credentials, and a Container.

`render.mjs` exports `renderChart({ chart, mode })`. `chart` is normalized osu! text; `mode` is `preview` or `preview-full`. The return is `{ body: Uint8Array, mime: "image/png" }`. Full mode only accepts osu!mania. `chart.mjs` exports `parseChart`; `png.mjs` exports the indexed raster. File conversion, HTTP validation and limits, remote lookups and Rework are separate; the consumer owns them.

Run `node --test worker-core/preview/*.test.mjs` from the root. The default renderer provides native PNG previews. The Mania full-mode line overlay does not imply old visual parity for other modes. Validate resource usage on the target Worker separately.

The Preview shell, parser, raster, line overlay and fixtures were extracted from InFengQwQ/bot-tools at `80d4b8500b7921c1a5f5b9ef2331db2857cdf964`. This entry does not import or distribute the legacy browser templates or their assets.

## Optional Standard animation

`standard-gif.mjs` exports `renderStandardGif({ chart })` for osu!standard only. It emits a 320×240 animated GIF, at a 50 ms interval up to 201 frames. The inclusion and fallback rules for `PreviewTime` follow the observable old clip protocol; circles, spinner, linear/Bézier/Catmull/circular slider geometry, inherited speed, path length, and repeat reversal are derived from the [public chart format](https://osu.ppy.sh/wiki/en/Client/File_formats/osu_(file_format)). Some bounded inputs, including high-degree Bézier curves, are rejected rather than silently simplified. The implementation is not a pixel match with the old browser's palette, font/anti-aliasing, slider tessellation, stacking, tick graphics, fades, skins, or storyboard. It does not read external assets. Catch JPEG is separate.

Optional independent decode of the controlled geometry fixture (requires Python Pillow):

```sh
node --input-type=module -e 'import {sample} from "./worker-core/preview/fixtures/standard-gif.mjs"; import {renderStandardGif} from "./worker-core/preview/standard-gif.mjs"; process.stdout.write(renderStandardGif({chart:sample}).body)' | python3 worker-core/preview/fixtures/check-gif.py
```

This animation allocates substantially more compute than PNG and must not be wired as a plain Free Worker response without measuring actual CPU, memory and bounds.

## Optional Catch image

`catch-jpeg.mjs` exports `renderCatchJpeg({ chart, options })` and emits an actual quality-60 JPEG. This release candidate covers native Catch v8+ with red BPM changes, inherited slider velocity, and bounded shared slider curves (including reversal). It draws a bounded bottom-up strip with combo-independent colors, bar lines, fruit at slider endpoints, droplets at ticks and interpolated tiny droplets, plus stable-seeded banana showers. The tempo and inherited velocity at the slider head determine the interval and path traversal; existing sliders do not adopt a later timing point. As in the old strip, DT and HT change displayed timestamps without changing geometry. Exact combinations, custom speed, HR/EZ, tick suppression, and kiai are rejected, not estimated. Curves use bounded geometric subdivision; no bit-exact legacy pixel claim. It is not visually or operationally equivalent to the old browser renderer.

Placement rules and seed/draw order are adapted from the [official MIT Catch implementation](https://github.com/ppy/osu/tree/88a1332373e7a2896d0495dd98c402cdc48ddbe5/osu.Game.Rulesets.Catch), with its licence in `vendor/osu.LICENCE`. The JPEG codec is the [jpeg-js v0.4.4 encoder file](https://github.com/jpeg-js/jpeg-js/blob/v0.4.4/lib/encoder.js); its original Adobe/Ritter source notices and the distribution license are retained, and only the Node/DOM wrapper was removed for a `Uint8Array` ES module. No old osu!bot template or media is included.

```sh
node --input-type=module -e 'import {sample} from "./worker-core/preview/fixtures/catch-jpeg.mjs"; import {renderCatchJpeg} from "./worker-core/preview/catch-jpeg.mjs"; process.stdout.write(renderCatchJpeg({chart:sample}).body)' | python3 worker-core/preview/fixtures/check-catch.py
```
