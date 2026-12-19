# jyserai-kit

**"J'y serai"** ("I'll be there") event-poster photo frames for the browser.

An organizer ships a poster design with an empty, transparent photo zone. Each guest drops their photo into the zone, zooms and drags to frame it, and downloads the final image to share. **100% client-side** — photos never leave the device, no server, no upload, zero dependencies.

This is the photo-frame layer that runs in production behind [UBINI](https://ubini.click), a contest-voting and ticketing platform in Africa, extracted and cleaned up.

[Version française](README.fr.md)

## Install

```bash
npm install jyserai-kit
```

Or straight from a CDN in the browser:

```html
<script type="module">
  import { createJySerai, attachGestures } from "https://cdn.jsdelivr.net/npm/jyserai-kit@0.1.0/src/index.js";
</script>
```

## Quick start

Your design is a PNG (or any image) whose photo zone is **transparent**. The kit draws the guest photo clipped to that zone, then the design **over** it — the transparent window is where the photo shows through.

```js
import { createJySerai, attachGestures } from "jyserai-kit";

const canvas = document.querySelector("#poster");

const kit = createJySerai({
  design: "/poster.png", // URL, File/Blob, HTMLImageElement or ImageBitmap
  photoZone: {
    x: 0.1, y: 0.3,        // relative coordinates (0–1)
    width: 0.8, height: 0.45,
    shape: "rounded",       // "rect" | "circle" | "rounded"
    radius: 0.06,           // relative to the zone's smaller side
  },
  // width / height: output px, default = the design's natural size
});

kit.onChange(() => kit.render(canvas)); // re-render on zoom / drag
attachGestures(canvas, kit);            // drag + pinch (+ wheel)
await kit.ready();
await kit.render(canvas);

fileInput.addEventListener("change", (e) => kit.setPhoto(e.target.files[0]));
downloadButton.addEventListener("click", () => kit.download("jy-serai.png"));
```

A complete, self-contained demo (design generated in canvas, drag/pinch, download) lives in [`examples/index.html`](examples/index.html) — serve the folder over HTTP, e.g. `npx serve .`

## API

### `createJySerai(options)`

| Option | Type | Default | Notes |
| --- | --- | --- | --- |
| `design` | `string \| Blob \| HTMLImageElement \| ImageBitmap` | — | Poster with a transparent photo zone. Required. |
| `photoZone` | `{ x, y, width, height, shape?, radius? }` | — | Required. Relative 0–1 when `width` and `height` are both `<= 1`, pixels otherwise. `shape`: `"rect"` (default), `"circle"`, `"rounded"`. `radius`: relative to the zone's smaller side when `<= 1`, pixels otherwise. |
| `width` / `height` | `number` | design's natural size | Output size in px. One omitted side follows the design ratio. |
| `background` | `string \| null` | `"#ffffff"` | Fill behind everything. `null` keeps transparency. |
| `maxZoom` | `number` | `4` | Zoom `1` = photo covers the zone exactly. |
| `crossOrigin` | `string \| null` | `"anonymous"` | For URL sources. See CORS below. |

### Kit methods

- `await kit.ready()` — design loaded, output size known.
- `await kit.setPhoto(source)` — File/Blob, URL, `HTMLImageElement` or `ImageBitmap`. Resets zoom/offset. Phone-photo EXIF orientation is respected when the browser supports it.
- `kit.setZoom(scale)` / `kit.zoomBy(factor)` — zoom, clamped to `[1, maxZoom]`, zone center kept framed.
- `kit.move(dx, dy)` — drag by output pixels. **Bounded**: the photo always covers the whole zone, never a hole.
- `kit.setOffset({x, y} | null)` — direct offset (photo top-left relative to the zone), clamped. `null` = centered.
- `kit.reset()` — zoom 1, centered.
- `kit.getState()` — `{ ready, width, height, hasPhoto, zoom, maxZoom, offset, photoZone, photoRect }` (pixel values).
- `kit.onChange(cb)` — subscribe to photo/zoom/move changes; returns an unsubscribe function.
- `await kit.render(canvas?)` — draw into your canvas (its size is set to the output size; scale with CSS) or get a new one.
- `await kit.toBlob({ type, quality })` / `await kit.toDataURL({ type, quality })` — PNG by default.
- `await kit.download(filename?)` — trigger a browser download, `"jy-serai.png"` by default.
- `kit.destroy()` — release object URLs and listeners.

### `attachGestures(canvas, kit, { wheel = true })`

Drag-to-move and pinch-to-zoom via Pointer Events, coordinates converted from CSS pixels to output pixels so the canvas can be displayed at any size. Returns a `detach()` function that removes every listener and restores `touch-action`.

### Pure helpers

Exported for testing and custom UIs, no DOM needed: `computeCover`, `clampOffset`, `clampZoom`, `resolvePhotoZone`, `photoRect`.

### Errors

Failures throw `JySeraiError` with a stable `code`: `INVALID_OPTIONS`, `INVALID_ZONE`, `INVALID_SOURCE`, `DESIGN_LOAD_FAILED`, `PHOTO_LOAD_FAILED`, `DESIGN_NOT_READY`, `TAINTED_CANVAS`, `EXPORT_FAILED`, `UNSUPPORTED_ENVIRONMENT`, `DESTROYED`.

## CORS — read this before shipping

If the design (or a photo URL) comes from **another origin**, that server must send `Access-Control-Allow-Origin` headers. Without them the image still displays, but the canvas is *tainted* and `download()` / `toBlob()` / `toDataURL()` are blocked by the browser (`TAINTED_CANVAS`). Same-origin files and `File`/`Blob` sources (the usual guest-photo flow) are never affected.

## Preparing a design

Export your poster as a PNG with the photo window left transparent, and note the window's position as fractions of the poster size — e.g. a window starting at 10% from the left and 30% from the top, 80% wide and 45% tall is `{ x: 0.1, y: 0.3, width: 0.8, height: 0.45 }`. A 1080×1350 (4:5) poster works well for social sharing.

## Browser support

Any modern browser with Canvas 2D and Pointer Events. TypeScript types included. The pure geometry helpers also run in Node 18+ (that's how they're tested).

## License

MIT © [Bérenger ZOCLI](https://ubini.click)
