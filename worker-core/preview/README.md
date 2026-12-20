# Worker Preview core

Source-only Preview for Node 24 and Cloudflare's Web APIs, independent of NoneBot, Playwright, the filesystem, credentials, and a Container.

`render.mjs` exports `renderChart({ chart, mode })`. `chart` is normalized osu! text; `mode` is `preview` or `preview-full`. The return is `{ body: Uint8Array, mime: "image/png" }`. Full mode only accepts osu!mania. `chart.mjs` exports `parseChart`; `png.mjs` exports the indexed raster. File conversion, HTTP validation and limits, remote lookups and Rework are separate; the consumer owns them.

Run `node --test worker-core/preview/*.test.mjs` from the root. The default renderer provides native PNG previews. The Mania full-mode line overlay does not imply old visual parity for other modes. Validate resource usage on the target Worker separately.

The Preview shell, parser, raster, line overlay and fixtures were extracted from InFengQwQ/bot-tools at `80d4b8500b7921c1a5f5b9ef2331db2857cdf964`. This entry does not import or distribute the legacy browser templates or their assets.

## Optional Standard animation

`standard-gif.mjs` exports `renderStandardGif({ chart })` for osu!standard only. It emits a 320×240 animated GIF, at a 50 ms interval up to 201 frames. The inclusion and fallback rules for `PreviewTime` follow the observable old clip protocol; circles, spinner, linear/Bézier/Catmull/circular slider geometry, inherited speed, path length, and repeat reversal are derived from the [public chart format](https://osu.ppy.sh/wiki/en/Client/File_formats/osu_(file_format)). Some bounded inputs, including high-degree Bézier curves, are rejected rather than silently simplified. The implementation is not a pixel match with the old browser's palette, font/anti-aliasing, slider tessellation, stacking, tick graphics, fades, skins, or storyboard. It does not read external assets. Catch JPEG is not implemented here.

Optional independent decode of the controlled geometry fixture (requires Python Pillow):

```sh
node --input-type=module -e 'import {sample} from "./worker-core/preview/fixtures/standard-gif.mjs"; import {renderStandardGif} from "./worker-core/preview/standard-gif.mjs"; process.stdout.write(renderStandardGif({chart:sample}).body)' | python3 worker-core/preview/fixtures/check-gif.py
```

This animation allocates substantially more compute than PNG and must not be wired as a plain Free Worker response without measuring actual CPU, memory and bounds.
