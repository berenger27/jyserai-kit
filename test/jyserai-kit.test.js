import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createJySerai,
  attachGestures,
  clampZoom,
  computeCover,
  clampOffset,
  resolvePhotoZone,
  photoRect,
  JySeraiError,
} from "../src/index.js";

const approx = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// --- computeCover -----------------------------------------------------------

test("computeCover: landscape photo in a square zone overflows horizontally", () => {
  const covered = computeCover(2000, 1000, 500, 500);
  assert.equal(covered.height, 500);
  assert.equal(covered.width, 1000);
  assert.equal(covered.scale, 0.5);
});

test("computeCover: portrait photo in a wide zone overflows vertically", () => {
  const covered = computeCover(1000, 2000, 800, 400);
  assert.equal(covered.width, 800);
  assert.equal(covered.height, 1600);
});

test("computeCover: zoom multiplies the cover size", () => {
  const covered = computeCover(1000, 1000, 500, 500, 2);
  assert.equal(covered.width, 1000);
  assert.equal(covered.height, 1000);
});

test("computeCover: rejects non-positive sizes", () => {
  assert.throws(() => computeCover(0, 100, 100, 100), (e) => e instanceof JySeraiError);
  assert.throws(() => computeCover(100, 100, -5, 100), (e) => e.code === "INVALID_OPTIONS");
});

// --- clampZoom / clampOffset ------------------------------------------------

test("clampZoom bounds and survives NaN", () => {
  assert.equal(clampZoom(0.5), 1);
  assert.equal(clampZoom(10), 4);
  assert.equal(clampZoom(2), 2);
  assert.equal(clampZoom(NaN), 1);
  assert.equal(clampZoom(3, 1, 2), 2);
});

test("clampOffset keeps the photo covering the zone on both axes", () => {
  const photo = { width: 1000, height: 600 };
  const zone = { width: 500, height: 500 };
  assert.deepEqual(clampOffset({ x: 50, y: 50 }, photo, zone), { x: 0, y: 0 });
  assert.deepEqual(clampOffset({ x: -9999, y: -9999 }, photo, zone), { x: -500, y: -100 });
  assert.deepEqual(clampOffset({ x: -250, y: -50 }, photo, zone), { x: -250, y: -50 });
});

test("clampOffset centers a missing offset", () => {
  assert.deepEqual(
    clampOffset(undefined, { width: 1000, height: 500 }, { width: 500, height: 500 }),
    { x: -250, y: 0 },
  );
});

// --- resolvePhotoZone --------------------------------------------------------

test("resolvePhotoZone: relative coordinates scale to the output size", () => {
  const zone = resolvePhotoZone(
    { x: 0.1, y: 0.25, width: 0.8, height: 0.5, shape: "rounded", radius: 0.1 },
    1080, 1350,
  );
  assert.ok(approx(zone.x, 108));
  assert.ok(approx(zone.y, 337.5));
  assert.ok(approx(zone.width, 864));
  assert.ok(approx(zone.height, 675));
  assert.equal(zone.shape, "rounded");
  assert.ok(approx(zone.radius, 67.5)); // 0.1 of the smaller side (675)
  assert.equal(zone.relative, true);
});

test("resolvePhotoZone: pixel coordinates pass through, radius clamped", () => {
  const zone = resolvePhotoZone(
    { x: 100, y: 200, width: 400, height: 300, shape: "rounded", radius: 999 },
    1080, 1350,
  );
  assert.deepEqual(
    { x: zone.x, y: zone.y, width: zone.width, height: zone.height },
    { x: 100, y: 200, width: 400, height: 300 },
  );
  assert.equal(zone.radius, 150); // half the smaller side
  assert.equal(zone.relative, false);
});

test("resolvePhotoZone: defaults to rect, radius 0", () => {
  const zone = resolvePhotoZone({ x: 0, y: 0, width: 1, height: 1 }, 800, 600);
  assert.equal(zone.shape, "rect");
  assert.equal(zone.radius, 0);
  assert.equal(zone.width, 800);
});

test("resolvePhotoZone: invalid zones throw INVALID_ZONE", () => {
  const bad = [
    undefined,
    { x: 0, y: 0, width: 0, height: 0.5 },
    { x: -0.1, y: 0, width: 0.5, height: 0.5 },
    { x: 0, y: 0, width: 0.5, height: 0.5, shape: "star" },
    { x: 0, y: 0, width: NaN, height: 0.5 },
  ];
  for (const zone of bad) {
    assert.throws(() => resolvePhotoZone(zone, 1080, 1350), (e) => e.code === "INVALID_ZONE");
  }
});

// --- photoRect ---------------------------------------------------------------

test("photoRect: centered by default, covers the zone with no hole", () => {
  const zone = { x: 100, y: 100, width: 500, height: 500 };
  const rect = photoRect(zone, { width: 2000, height: 1000 });
  assert.equal(rect.height, 500);
  assert.equal(rect.width, 1000);
  assert.equal(rect.x, 100 - 250);
  assert.equal(rect.y, 100);
});

test("photoRect: extreme offsets are clamped, zone always covered", () => {
  const zone = { x: 50, y: 80, width: 600, height: 400 };
  for (const zoom of [1, 1.5, 4]) {
    for (const offset of [{ x: 1e6, y: 1e6 }, { x: -1e6, y: -1e6 }, { x: 0, y: -1e6 }]) {
      const rect = photoRect(zone, { width: 1200, height: 900 }, zoom, offset);
      assert.ok(rect.x <= zone.x + 1e-9, "left edge covered");
      assert.ok(rect.y <= zone.y + 1e-9, "top edge covered");
      assert.ok(rect.x + rect.width >= zone.x + zone.width - 1e-9, "right edge covered");
      assert.ok(rect.y + rect.height >= zone.y + zone.height - 1e-9, "bottom edge covered");
    }
  }
});

// --- createJySerai (logic only, image-like fakes, no DOM) --------------------

const fakeDesign = { width: 1080, height: 1350 };
const zone = { x: 0.1, y: 0.3, width: 0.8, height: 0.45, shape: "rounded", radius: 0.06 };

test("createJySerai validates options eagerly", () => {
  assert.throws(() => createJySerai({ photoZone: zone }), (e) => e.code === "INVALID_OPTIONS");
  assert.throws(() => createJySerai({ design: fakeDesign }), (e) => e.code === "INVALID_ZONE");
  assert.throws(
    () => createJySerai({ design: fakeDesign, photoZone: { ...zone, shape: "star" }, width: 1080, height: 1350 }),
    (e) => e.code === "INVALID_ZONE",
  );
  assert.throws(
    () => createJySerai({ design: fakeDesign, photoZone: zone, maxZoom: 0.5 }),
    (e) => e.code === "INVALID_OPTIONS",
  );
});

test("kit: ready, setPhoto, zoom and move stay bounded", async () => {
  const kit = createJySerai({ design: fakeDesign, photoZone: zone });
  await kit.ready();
  let state = kit.getState();
  assert.equal(state.width, 1080);
  assert.equal(state.height, 1350);
  assert.equal(state.hasPhoto, false);

  await kit.setPhoto({ width: 2000, height: 1000 });
  state = kit.getState();
  assert.equal(state.hasPhoto, true);
  assert.equal(state.zoom, 1);
  assert.ok(state.photoRect.width >= state.photoZone.width);

  kit.setZoom(99);
  assert.equal(kit.getState().zoom, 4); // maxZoom
  kit.zoomBy(0.0001);
  assert.equal(kit.getState().zoom, 1);

  kit.move(-1e6, -1e6);
  state = kit.getState();
  assert.ok(state.photoRect.x + state.photoRect.width >= state.photoZone.x + state.photoZone.width - 1e-9);
  assert.ok(state.photoRect.y + state.photoRect.height >= state.photoZone.y + state.photoZone.height - 1e-9);

  kit.reset();
  state = kit.getState();
  assert.equal(state.zoom, 1);
  assert.equal(state.offset, null);
  kit.destroy();
});

test("kit: onChange fires and unsubscribes", async () => {
  const kit = createJySerai({ design: fakeDesign, photoZone: zone, width: 1080, height: 1350 });
  const seen = [];
  const off = kit.onChange((s) => seen.push(s.zoom));
  await kit.setPhoto({ width: 800, height: 800 });
  kit.setZoom(2);
  off();
  kit.setZoom(3);
  assert.deepEqual(seen, [1, 2]);
  kit.destroy();
});

test("kit: invalid photo source and destroyed kit throw coded errors", async () => {
  const kit = createJySerai({ design: fakeDesign, photoZone: zone, width: 1080, height: 1350 });
  await assert.rejects(() => kit.setPhoto(42), (e) => e.code === "INVALID_SOURCE");
  kit.destroy();
  assert.throws(() => kit.setZoom(2), (e) => e.code === "DESTROYED");
});

test("attachGestures validates its arguments", () => {
  assert.throws(() => attachGestures(null, {}), (e) => e.code === "INVALID_OPTIONS");
  assert.throws(
    () => attachGestures({ addEventListener() {} }, {}),
    (e) => e.code === "INVALID_OPTIONS",
  );
});
