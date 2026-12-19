// jyserai-kit — "J'y serai" event-poster photo frames, 100% client-side.
//
// An organizer ships a poster design with an empty (transparent) photo zone.
// Each guest drops their photo into the zone, zooms / drags to frame it, and
// downloads the final image. The design is drawn OVER the photo, so the
// transparent zone is the window the photo shows through. Nothing is ever
// uploaded: no server, no dependency, just Canvas.
//
// Extracted from the "J'y serai" feature of UBINI (https://ubini.click),
// a contest-voting and ticketing platform in Africa.

export class JySeraiError extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.name = "JySeraiError";
    this.code = code;
  }
}

const SHAPES = new Set(["rect", "circle", "rounded"]);

// ---------------------------------------------------------------------------
// Pure geometry helpers (no DOM — unit-tested in Node)
// ---------------------------------------------------------------------------

/** Clamp a zoom factor into [min, max]. Zoom 1 = photo covers the zone exactly. */
export function clampZoom(zoom, min = 1, max = 4) {
  if (!Number.isFinite(zoom)) return min;
  return Math.min(max, Math.max(min, zoom));
}

/**
 * Size at which a photo covers a zone ("cover" fit), multiplied by zoom.
 * At zoom 1 the photo touches the zone on its short side and overflows on
 * the long side — it can be dragged, but never leaves a hole.
 */
export function computeCover(photoWidth, photoHeight, zoneWidth, zoneHeight, zoom = 1) {
  assertPositive(photoWidth, "photoWidth");
  assertPositive(photoHeight, "photoHeight");
  assertPositive(zoneWidth, "zoneWidth");
  assertPositive(zoneHeight, "zoneHeight");
  const scale = Math.max(zoneWidth / photoWidth, zoneHeight / photoHeight) * zoom;
  return { width: photoWidth * scale, height: photoHeight * scale, scale };
}

/**
 * Clamp a photo offset so the photo always covers the whole zone.
 * Offset = photo top-left relative to zone top-left, so each component
 * lives in [zone - photo, 0]. A missing axis is centered.
 */
export function clampOffset(offset, photoSize, zoneSize) {
  const clampAxis = (value, photo, zone) => {
    const min = Math.min(0, zone - photo);
    if (!Number.isFinite(value)) return min / 2; // centered
    return Math.min(0, Math.max(min, value));
  };
  return {
    x: clampAxis(offset?.x, photoSize.width, zoneSize.width),
    y: clampAxis(offset?.y, photoSize.height, zoneSize.height),
  };
}

/**
 * Resolve a photo zone to pixels.
 * Coordinates are relative (0–1 of the output size) when width and height
 * are both <= 1, otherwise they are pixels. `radius` (shape "rounded") is
 * relative to the zone's smaller side when <= 1, otherwise pixels.
 */
export function resolvePhotoZone(zone, canvasWidth, canvasHeight) {
  if (!zone || typeof zone !== "object") {
    throw new JySeraiError("INVALID_ZONE", "photoZone is required: { x, y, width, height, shape?, radius? }.");
  }
  assertPositive(canvasWidth, "canvasWidth");
  assertPositive(canvasHeight, "canvasHeight");
  const { x = 0, y = 0, width, height, shape = "rect", radius = 0 } = zone;
  for (const [name, value] of [["x", x], ["y", y], ["width", width], ["height", height], ["radius", radius]]) {
    if (!Number.isFinite(value) || value < 0) {
      throw new JySeraiError("INVALID_ZONE", `photoZone.${name} must be a finite number >= 0, got ${value}.`);
    }
  }
  if (width === 0 || height === 0) {
    throw new JySeraiError("INVALID_ZONE", "photoZone.width and photoZone.height must be > 0.");
  }
  if (!SHAPES.has(shape)) {
    throw new JySeraiError("INVALID_ZONE", `photoZone.shape must be "rect", "circle" or "rounded", got "${shape}".`);
  }
  const relative = width <= 1 && height <= 1;
  const px = relative
    ? { x: x * canvasWidth, y: y * canvasHeight, width: width * canvasWidth, height: height * canvasHeight }
    : { x, y, width, height };
  const maxRadius = Math.min(px.width, px.height) / 2;
  const radiusPx = shape === "rounded"
    ? Math.min(maxRadius, radius <= 1 ? radius * Math.min(px.width, px.height) : radius)
    : 0;
  return { ...px, shape, radius: radiusPx, relative };
}

/**
 * Absolute rectangle where the photo is drawn: cover-fit at `zoom`,
 * offset clamped so the zone is always fully covered.
 * `zone` is a pixel zone (see resolvePhotoZone), `photo` is { width, height }.
 */
export function photoRect(zone, photo, zoom = 1, offset) {
  const covered = computeCover(photo.width, photo.height, zone.width, zone.height, zoom);
  const clamped = clampOffset(offset, covered, zone);
  return {
    x: zone.x + clamped.x,
    y: zone.y + clamped.y,
    width: covered.width,
    height: covered.height,
    offset: clamped,
  };
}

function assertPositive(value, name) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new JySeraiError("INVALID_OPTIONS", `${name} must be a finite number > 0, got ${value}.`);
  }
}

// ---------------------------------------------------------------------------
// Image loading (browser)
// ---------------------------------------------------------------------------

function imageSize(source) {
  const width = source?.naturalWidth || source?.width;
  const height = source?.naturalHeight || source?.height;
  return width > 0 && height > 0 ? { width, height } : null;
}

function isImageLike(source) {
  return !!source && typeof source === "object" && !!imageSize(source);
}

function isBlob(source) {
  return typeof Blob !== "undefined" && source instanceof Blob;
}

async function loadImage(source, { crossOrigin, code, label }) {
  if (isImageLike(source)) {
    // HTMLImageElement / ImageBitmap / canvas-like: wait for decode if needed.
    if (typeof source.decode === "function" && source.complete === false) {
      try { await source.decode(); } catch { /* fall through to size check */ }
    }
    if (!imageSize(source)) {
      throw new JySeraiError(code, `${label} image has no readable size (not loaded yet?).`);
    }
    return { image: source, objectUrl: null };
  }
  if (isBlob(source)) {
    if (typeof createImageBitmap === "function") {
      try {
        // Respect EXIF orientation for phone photos when supported.
        const bitmap = await createImageBitmap(source, { imageOrientation: "from-image" });
        return { image: bitmap, objectUrl: null };
      } catch {
        try {
          return { image: await createImageBitmap(source), objectUrl: null };
        } catch { /* fall through to <img> */ }
      }
    }
    if (typeof URL === "undefined" || typeof Image === "undefined") {
      throw new JySeraiError("UNSUPPORTED_ENVIRONMENT", `${label} Blob loading needs a browser (Image / createImageBitmap).`);
    }
    const objectUrl = URL.createObjectURL(source);
    try {
      return { image: await loadFromUrl(objectUrl, null, code, label), objectUrl };
    } catch (error) {
      URL.revokeObjectURL(objectUrl);
      throw error;
    }
  }
  if (typeof source === "string" && source.length > 0) {
    return { image: await loadFromUrl(source, crossOrigin, code, label), objectUrl: null };
  }
  throw new JySeraiError(
    "INVALID_SOURCE",
    `${label} source must be a URL string, a File/Blob, an HTMLImageElement or an ImageBitmap.`,
  );
}

function loadFromUrl(url, crossOrigin, code, label) {
  if (typeof Image === "undefined") {
    throw new JySeraiError("UNSUPPORTED_ENVIRONMENT", `${label} URL loading needs a browser (Image).`);
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = crossOrigin;
    img.onload = () => resolve(img);
    img.onerror = () => reject(new JySeraiError(
      code,
      `${label} failed to load from ${url}. Check the URL and, for another origin, that the server sends CORS headers (Access-Control-Allow-Origin) — otherwise the canvas is tainted and download is blocked.`,
    ));
    img.src = url;
  });
}

// ---------------------------------------------------------------------------
// The kit
// ---------------------------------------------------------------------------

/**
 * Create a "J'y serai" kit.
 *
 * @param {object} options
 * @param {string|Blob|HTMLImageElement|ImageBitmap} options.design
 *   Poster design with a transparent photo zone: URL, File/Blob,
 *   HTMLImageElement or ImageBitmap. Cross-origin URLs need CORS headers
 *   or the final download will be blocked (tainted canvas).
 * @param {{x:number,y:number,width:number,height:number,shape?:string,radius?:number}} options.photoZone
 *   Where the photo shows through. Relative 0–1 coordinates when width and
 *   height are both <= 1, pixels otherwise. shape: "rect" (default),
 *   "circle" or "rounded" (radius relative to the zone's smaller side
 *   when <= 1, pixels otherwise).
 * @param {number} [options.width]  Output width in px. Defaults to the
 *   design's natural width (height follows the design ratio if omitted).
 * @param {number} [options.height] Output height in px.
 * @param {string|null} [options.background] Fill behind everything,
 *   default "#ffffff". Pass null for transparency.
 * @param {number} [options.maxZoom=4] Maximum zoom (1 = cover exactly).
 * @param {string} [options.crossOrigin="anonymous"] For URL sources.
 *   Pass null to load without CORS (download may then be blocked).
 */
export function createJySerai(options = {}) {
  const {
    design,
    photoZone,
    width,
    height,
    background = "#ffffff",
    maxZoom = 4,
    crossOrigin = "anonymous",
  } = options;
  if (design === undefined || design === null) {
    throw new JySeraiError("INVALID_OPTIONS", "createJySerai({ design, photoZone }) — design is required.");
  }
  if (!photoZone) {
    throw new JySeraiError("INVALID_ZONE", "createJySerai({ design, photoZone }) — photoZone is required.");
  }
  if (width !== undefined) assertPositive(width, "width");
  if (height !== undefined) assertPositive(height, "height");
  assertPositive(maxZoom, "maxZoom");
  if (maxZoom < 1) throw new JySeraiError("INVALID_OPTIONS", "maxZoom must be >= 1.");

  const state = {
    designImage: null,
    designObjectUrl: null,
    photoImage: null,
    photoObjectUrl: null,
    width: width ?? null,
    height: height ?? null,
    zoom: 1,
    offset: null, // null = centered; becomes {x, y} in output px once set
    destroyed: false,
  };
  const listeners = new Set();
  const emit = () => { for (const cb of [...listeners]) cb(api.getState()); };
  const assertAlive = () => {
    if (state.destroyed) throw new JySeraiError("DESTROYED", "This kit was destroyed; create a new one.");
  };

  let designPromise = null;
  function ensureDesign() {
    assertAlive();
    if (!designPromise) {
      designPromise = loadImage(design, { crossOrigin, code: "DESIGN_LOAD_FAILED", label: "Design" })
        .then(({ image, objectUrl }) => {
          state.designImage = image;
          state.designObjectUrl = objectUrl;
          const natural = imageSize(image);
          if (state.width === null && state.height === null) {
            state.width = natural.width;
            state.height = natural.height;
          } else if (state.width === null) {
            state.width = Math.round((state.height * natural.width) / natural.height);
          } else if (state.height === null) {
            state.height = Math.round((state.width * natural.height) / natural.width);
          }
          emit();
          return api;
        })
        .catch((error) => { designPromise = null; throw error; });
    }
    return designPromise;
  }

  function zonePx() {
    if (state.width === null || state.height === null) {
      throw new JySeraiError("DESIGN_NOT_READY", "Design is not loaded yet — await kit.ready() first (or pass width and height).");
    }
    return resolvePhotoZone(photoZone, state.width, state.height);
  }

  function currentRect() {
    if (!state.photoImage) return null;
    return photoRect(zonePx(), imageSize(state.photoImage), state.zoom, state.offset ?? undefined);
  }

  function reclamp() {
    const rect = currentRect();
    if (rect) state.offset = rect.offset;
  }

  const api = {
    /** Resolves once the design is loaded and the output size is known. */
    ready: () => ensureDesign(),

    /** Load the guest photo: File/Blob, URL, HTMLImageElement or ImageBitmap. Resets zoom/offset. */
    async setPhoto(source) {
      assertAlive();
      const { image, objectUrl } = await loadImage(source, {
        crossOrigin, code: "PHOTO_LOAD_FAILED", label: "Photo",
      });
      if (state.photoObjectUrl) URL.revokeObjectURL(state.photoObjectUrl);
      state.photoImage = image;
      state.photoObjectUrl = objectUrl;
      state.zoom = 1;
      state.offset = null;
      emit();
      return api;
    },

    hasPhoto: () => !!state.photoImage,

    /** Set zoom (1 = cover the zone exactly, max = maxZoom). Keeps the zone center framed. */
    setZoom(zoom) {
      assertAlive();
      const next = clampZoom(zoom, 1, maxZoom);
      if (state.photoImage && state.offset) {
        // Keep the photo point under the zone center stationary.
        const zone = zonePx();
        const before = computeCover(...photoDims(), zone.width, zone.height, state.zoom);
        const after = computeCover(...photoDims(), zone.width, zone.height, next);
        const ratio = after.width / before.width;
        state.offset = {
          x: zone.width / 2 - (zone.width / 2 - state.offset.x) * ratio,
          y: zone.height / 2 - (zone.height / 2 - state.offset.y) * ratio,
        };
      }
      state.zoom = next;
      reclamp();
      emit();
      return api;
    },

    /** Multiply zoom by a factor (pinch / wheel). */
    zoomBy(factor) {
      if (!Number.isFinite(factor) || factor <= 0) return api;
      return api.setZoom(state.zoom * factor);
    },

    /** Drag the photo by (dx, dy) output pixels. Bounded: no hole, ever. */
    move(dx, dy) {
      assertAlive();
      if (!state.photoImage) return api;
      const rect = currentRect();
      state.offset = { x: rect.offset.x + (dx || 0), y: rect.offset.y + (dy || 0) };
      reclamp();
      emit();
      return api;
    },

    /** Set the photo offset directly (output px, relative to the zone). Clamped. */
    setOffset(offset) {
      assertAlive();
      state.offset = offset ? { x: offset.x, y: offset.y } : null;
      reclamp();
      emit();
      return api;
    },

    /** Back to zoom 1, centered. */
    reset() {
      assertAlive();
      state.zoom = 1;
      state.offset = null;
      emit();
      return api;
    },

    getState() {
      const ready = state.width !== null && state.height !== null;
      return {
        ready,
        width: state.width,
        height: state.height,
        hasPhoto: !!state.photoImage,
        zoom: state.zoom,
        maxZoom,
        offset: state.offset ? { ...state.offset } : null,
        photoZone: ready ? zonePx() : null,
        photoRect: ready && state.photoImage ? currentRect() : null,
      };
    },

    /** Subscribe to state changes (photo, zoom, move…). Returns an unsubscribe function. */
    onChange(callback) {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },

    /**
     * Draw background, clipped photo, then the design OVER it.
     * Pass a canvas to draw into it (its size is set to the output size;
     * scale it with CSS for display), or omit it to get a new canvas.
     * Async because the design may still be loading.
     */
    async render(canvas) {
      await ensureDesign();
      const target = canvas ?? createCanvas(state.width, state.height);
      target.width = state.width;
      target.height = state.height;
      const ctx = target.getContext("2d");
      if (!ctx) throw new JySeraiError("UNSUPPORTED_ENVIRONMENT", "Canvas 2D context is not available.");
      ctx.clearRect(0, 0, state.width, state.height);
      if (background) {
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, state.width, state.height);
      }
      if (state.photoImage) {
        const zone = zonePx();
        const rect = currentRect();
        ctx.save();
        clipPath(ctx, zone);
        ctx.clip();
        ctx.drawImage(state.photoImage, rect.x, rect.y, rect.width, rect.height);
        ctx.restore();
      }
      ctx.drawImage(state.designImage, 0, 0, state.width, state.height);
      return target;
    },

    /** Final image as a Blob (PNG by default). */
    async toBlob({ type = "image/png", quality } = {}) {
      const canvas = await api.render();
      return canvasToBlob(canvas, type, quality);
    },

    /** Final image as a data URL (PNG by default). */
    async toDataURL({ type = "image/png", quality } = {}) {
      const canvas = await api.render();
      try {
        return canvas.toDataURL(type, quality);
      } catch (error) {
        throw tainted(error);
      }
    },

    /** Download the final image (PNG by default). Browser only. */
    async download(filename = "jy-serai.png", { type = "image/png", quality } = {}) {
      assertAlive();
      if (typeof document === "undefined") {
        throw new JySeraiError("UNSUPPORTED_ENVIRONMENT", "download() needs a browser; use toBlob() elsewhere.");
      }
      const blob = await api.toBlob({ type, quality });
      const url = URL.createObjectURL(blob);
      try {
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      return api;
    },

    /** Release object URLs and listeners. The kit cannot be reused after. */
    destroy() {
      if (state.designObjectUrl) URL.revokeObjectURL(state.designObjectUrl);
      if (state.photoObjectUrl) URL.revokeObjectURL(state.photoObjectUrl);
      state.designObjectUrl = state.photoObjectUrl = null;
      state.designImage = state.photoImage = null;
      listeners.clear();
      state.destroyed = true;
    },
  };

  function photoDims() {
    const size = imageSize(state.photoImage);
    return [size.width, size.height];
  }

  // Validate the zone eagerly when the output size is already known.
  if (state.width !== null && state.height !== null) zonePx();

  return api;
}

function createCanvas(width, height) {
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  throw new JySeraiError("UNSUPPORTED_ENVIRONMENT", "render() needs a browser canvas (or pass your own canvas).");
}

function clipPath(ctx, zone) {
  ctx.beginPath();
  if (zone.shape === "circle") {
    ctx.ellipse(
      zone.x + zone.width / 2, zone.y + zone.height / 2,
      zone.width / 2, zone.height / 2, 0, 0, Math.PI * 2,
    );
  } else if (zone.shape === "rounded" && zone.radius > 0) {
    const { x, y, width: w, height: h, radius: r } = zone;
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(x, y, w, h, r);
    } else {
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
  } else {
    ctx.rect(zone.x, zone.y, zone.width, zone.height);
  }
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    const done = (blob) => (blob
      ? resolve(blob)
      : reject(new JySeraiError("EXPORT_FAILED", `Canvas could not be encoded as ${type}.`)));
    try {
      if (typeof canvas.convertToBlob === "function") {
        canvas.convertToBlob({ type, quality }).then(done, (e) => reject(tainted(e)));
      } else {
        canvas.toBlob(done, type, quality);
      }
    } catch (error) {
      reject(tainted(error));
    }
  });
}

function tainted(error) {
  if (error?.name === "SecurityError") {
    return new JySeraiError(
      "TAINTED_CANVAS",
      "The canvas is tainted by a cross-origin image without CORS headers, so export is blocked. Serve the design (and photo URLs) with Access-Control-Allow-Origin, or pass them as File/Blob.",
      { cause: error },
    );
  }
  return error;
}

// ---------------------------------------------------------------------------
// Gestures: drag + pinch (+ optional wheel), Pointer Events, no dependency
// ---------------------------------------------------------------------------

/**
 * Attach drag-to-move and pinch-to-zoom to the canvas showing the kit.
 * Coordinates are converted from CSS pixels to output pixels, so the
 * canvas can be displayed at any size. Returns a detach function that
 * removes every listener and restores the canvas touch-action.
 *
 * The kit emits onChange on every move/zoom — re-render there:
 *   const detach = attachGestures(canvas, kit);
 *   kit.onChange(() => kit.render(canvas));
 */
export function attachGestures(canvas, kit, { wheel = true } = {}) {
  if (!canvas || typeof canvas.addEventListener !== "function") {
    throw new JySeraiError("INVALID_OPTIONS", "attachGestures(canvas, kit) — canvas must be a canvas element.");
  }
  if (!kit || typeof kit.move !== "function" || typeof kit.zoomBy !== "function") {
    throw new JySeraiError("INVALID_OPTIONS", "attachGestures(canvas, kit) — kit must come from createJySerai().");
  }

  const pointers = new Map(); // pointerId -> {x, y} in client px
  let lastPinchDistance = null;
  let lastMidpoint = null;
  const previousTouchAction = canvas.style?.touchAction;
  if (canvas.style) canvas.style.touchAction = "none";

  const scaleFactor = () => {
    const rect = canvas.getBoundingClientRect();
    const { width } = kit.getState();
    return rect.width > 0 && width ? width / rect.width : 1;
  };
  const midpoint = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  const pinchDistance = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  function onPointerDown(event) {
    canvas.setPointerCapture?.(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      lastPinchDistance = pinchDistance();
      lastMidpoint = midpoint();
    }
  }

  function onPointerMove(event) {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const current = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, current);
    const factor = scaleFactor();
    if (pointers.size === 1) {
      kit.move((current.x - previous.x) * factor, (current.y - previous.y) * factor);
    } else if (pointers.size === 2) {
      const distance = pinchDistance();
      const mid = midpoint();
      if (lastPinchDistance > 0) kit.zoomBy(distance / lastPinchDistance);
      if (lastMidpoint) kit.move((mid.x - lastMidpoint.x) * factor, (mid.y - lastMidpoint.y) * factor);
      lastPinchDistance = distance;
      lastMidpoint = mid;
    }
  }

  function onPointerUp(event) {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) {
      lastPinchDistance = null;
      lastMidpoint = null;
    }
  }

  function onWheel(event) {
    event.preventDefault();
    kit.zoomBy(Math.exp(-event.deltaY * 0.0015));
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  if (wheel) canvas.addEventListener("wheel", onWheel, { passive: false });

  return function detachGestures() {
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerUp);
    if (wheel) canvas.removeEventListener("wheel", onWheel);
    pointers.clear();
    if (canvas.style) canvas.style.touchAction = previousTouchAction ?? "";
  };
}

export default createJySerai;
