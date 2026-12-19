# Contributing

Thanks for helping jyserai-kit grow. Issues and pull requests are welcome in English or French.

## Ground rules

- **Zero dependencies, 100% client-side.** Nothing may upload a photo anywhere.
- The photo must always cover the whole zone — no hole, at any zoom or offset. Geometry changes need a test proving that invariant.
- Keep the pure helpers (`computeCover`, `clampOffset`, `clampZoom`, `resolvePhotoZone`, `photoRect`) free of DOM access so they stay testable in Node.
- New failure modes throw `JySeraiError` with a stable `code`, documented in both READMEs.
- Public API changes update `src/index.d.ts`, `README.md` and `README.fr.md` together.

## Running tests

```bash
npm test
```

Tests cover the pure geometry and kit logic with image-like fakes (no DOM). For visual changes, open the demo and check drag, pinch and download on a phone-sized viewport:

```bash
npx serve .
# then open /examples/
```
