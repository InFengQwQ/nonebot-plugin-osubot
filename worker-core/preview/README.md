# Worker Preview core

Source-only Preview for Node 24 and Cloudflare's Web APIs, independent of NoneBot, Playwright, the filesystem, credentials, and a Container.

`render.mjs` exports `renderChart({ chart, mode })`. `chart` is normalized osu! text; `mode` is `preview` or `preview-full`. The return is `{ body: Uint8Array, mime: "image/png" }`. Full mode only accepts osu!mania. `chart.mjs` exports `parseChart`; `png.mjs` exports the indexed raster. File conversion, HTTP validation and limits, remote lookups and Rework are separate; the consumer owns them.

Run `node --test worker-core/preview/*.test.mjs` from the root. These are native PNG previews, not the original Standard GIF or Catch JPEG. The Mania full-mode line overlay does not imply old visual parity for other modes. Validate resource usage on the target Worker separately.

The Preview shell, parser, raster, line overlay and fixtures were extracted from InFengQwQ/bot-tools at `80d4b8500b7921c1a5f5b9ef2331db2857cdf964`. This entry does not import or distribute the legacy browser templates or their assets.
