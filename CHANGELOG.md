# Changelog

## 0.1.0 — 2026-12-19

- First public release, extracted from the "J'y serai" photo-frame feature of UBINI.
- `createJySerai({ design, photoZone, width, height, background, maxZoom, crossOrigin })`: design drawn over the photo, photo clipped to the zone shape (`rect` / `circle` / `rounded`), relative or pixel zone coordinates.
- `setPhoto` (File/Blob, URL, HTMLImageElement, ImageBitmap; EXIF orientation respected when supported), `setZoom` / `zoomBy`, `move` / `setOffset` — always bounded so the photo covers the whole zone, never a hole.
- `render`, `toBlob`, `toDataURL`, `download` (PNG by default), `onChange`, `getState`, `destroy`.
- `attachGestures(canvas, kit)`: drag + pinch + wheel via Pointer Events, cleanly detachable.
- Pure geometry helpers exported (`computeCover`, `clampOffset`, `clampZoom`, `resolvePhotoZone`, `photoRect`), unit-tested in Node.
- `JySeraiError` with stable codes, including `TAINTED_CANVAS` for cross-origin designs without CORS headers.
- Zero dependencies, browser-first, TypeScript types included, self-contained demo in `examples/`.
