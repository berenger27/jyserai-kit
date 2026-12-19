export type JySeraiShape = "rect" | "circle" | "rounded";

/** URL string, File/Blob, HTMLImageElement, ImageBitmap, or any image-like object with width/height. */
export type JySeraiSource = string | Blob | HTMLImageElement | ImageBitmap | { width: number; height: number };

export interface PhotoZone {
  x: number;
  y: number;
  /** Relative 0–1 of the output size when width and height are both <= 1, pixels otherwise. */
  width: number;
  height: number;
  shape?: JySeraiShape;
  /** For shape "rounded": relative to the zone's smaller side when <= 1, pixels otherwise. */
  radius?: number;
}

export interface ResolvedPhotoZone {
  x: number;
  y: number;
  width: number;
  height: number;
  shape: JySeraiShape;
  radius: number;
  relative: boolean;
}

export interface CreateJySeraiOptions {
  /** Poster design with a transparent photo zone. Cross-origin URLs need CORS headers. */
  design: JySeraiSource;
  photoZone: PhotoZone;
  /** Output width in px. Defaults to the design's natural width. */
  width?: number;
  /** Output height in px. Defaults to the design's natural height. */
  height?: number;
  /** Fill behind everything. Default "#ffffff"; null for transparency. */
  background?: string | null;
  /** Maximum zoom (1 = cover the zone exactly). Default 4. */
  maxZoom?: number;
  /** For URL sources. Default "anonymous"; null loads without CORS. */
  crossOrigin?: string | null;
}

export interface JySeraiState {
  ready: boolean;
  width: number | null;
  height: number | null;
  hasPhoto: boolean;
  zoom: number;
  maxZoom: number;
  /** Photo top-left relative to the zone, output px. null = centered. */
  offset: { x: number; y: number } | null;
  photoZone: ResolvedPhotoZone | null;
  photoRect: { x: number; y: number; width: number; height: number; offset: { x: number; y: number } } | null;
}

export interface ExportOptions {
  type?: string;
  quality?: number;
}

export interface JySeraiKit {
  ready(): Promise<JySeraiKit>;
  setPhoto(source: JySeraiSource): Promise<JySeraiKit>;
  hasPhoto(): boolean;
  setZoom(zoom: number): JySeraiKit;
  zoomBy(factor: number): JySeraiKit;
  move(dx: number, dy: number): JySeraiKit;
  setOffset(offset: { x: number; y: number } | null): JySeraiKit;
  reset(): JySeraiKit;
  getState(): JySeraiState;
  onChange(callback: (state: JySeraiState) => void): () => void;
  render(canvas?: HTMLCanvasElement): Promise<HTMLCanvasElement>;
  toBlob(options?: ExportOptions): Promise<Blob>;
  toDataURL(options?: ExportOptions): Promise<string>;
  download(filename?: string, options?: ExportOptions): Promise<JySeraiKit>;
  destroy(): void;
}

export declare class JySeraiError extends Error {
  name: "JySeraiError";
  code:
    | "INVALID_OPTIONS"
    | "INVALID_ZONE"
    | "INVALID_SOURCE"
    | "DESIGN_LOAD_FAILED"
    | "PHOTO_LOAD_FAILED"
    | "DESIGN_NOT_READY"
    | "TAINTED_CANVAS"
    | "EXPORT_FAILED"
    | "UNSUPPORTED_ENVIRONMENT"
    | "DESTROYED";
  constructor(code: string, message: string, options?: { cause?: unknown });
}

export declare function createJySerai(options: CreateJySeraiOptions): JySeraiKit;

/** Drag-to-move + pinch-to-zoom (+ wheel) on the display canvas. Returns a detach function. */
export declare function attachGestures(
  canvas: HTMLCanvasElement,
  kit: JySeraiKit,
  options?: { wheel?: boolean },
): () => void;

// Pure geometry helpers (no DOM)
export declare function clampZoom(zoom: number, min?: number, max?: number): number;
export declare function computeCover(
  photoWidth: number,
  photoHeight: number,
  zoneWidth: number,
  zoneHeight: number,
  zoom?: number,
): { width: number; height: number; scale: number };
export declare function clampOffset(
  offset: { x?: number; y?: number } | null | undefined,
  photoSize: { width: number; height: number },
  zoneSize: { width: number; height: number },
): { x: number; y: number };
export declare function resolvePhotoZone(
  zone: PhotoZone,
  canvasWidth: number,
  canvasHeight: number,
): ResolvedPhotoZone;
export declare function photoRect(
  zone: { x: number; y: number; width: number; height: number },
  photo: { width: number; height: number },
  zoom?: number,
  offset?: { x?: number; y?: number },
): { x: number; y: number; width: number; height: number; offset: { x: number; y: number } };

export default createJySerai;
