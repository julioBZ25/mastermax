import {
  TOKEN_ACCEPTED_TYPES,
  TOKEN_MAX_BYTES,
  TOKEN_MIN_SIDE,
  TOKEN_OUTPUT_SIZE,
} from '../../convex/rules/tokens';

/** Mensajes de DISENO §15.4. */
export const IMAGE_ERRORS = {
  type: 'Formato no válido. Usa PNG, JPG o WEBP.',
  size: 'La imagen pesa más de 5 MB.',
  small: 'La imagen es muy pequeña (mínimo 128×128).',
  decode: 'No se pudo leer la imagen.',
  upload: 'No se pudo subir la imagen.',
} as const;

/** Comprueba tipo y peso antes de leer la imagen. Devuelve el mensaje de error o `null`. */
export function checkFile(file: { type: string; size: number }): string | null {
  if (!(TOKEN_ACCEPTED_TYPES as readonly string[]).includes(file.type)) return IMAGE_ERRORS.type;
  if (file.size > TOKEN_MAX_BYTES) return IMAGE_ERRORS.size;
  return null;
}

export const isBigEnough = (w: number, h: number) => Math.min(w, h) >= TOKEN_MIN_SIDE;

export type LoadedImage = { el: HTMLImageElement; width: number; height: number };

/** Decodifica el archivo en una imagen. Rechaza con el mensaje a mostrar. */
export async function loadImage(file: File): Promise<LoadedImage> {
  const url = URL.createObjectURL(file);
  try {
    const el = new Image();
    el.src = url;
    try {
      await el.decode();
    } catch {
      throw new Error(IMAGE_ERRORS.decode);
    }
    const width = el.naturalWidth;
    const height = el.naturalHeight;
    if (!width || !height) throw new Error(IMAGE_ERRORS.decode);
    if (!isBigEnough(width, height)) throw new Error(IMAGE_ERRORS.small);
    return { el, width, height };
  } finally {
    // La imagen ya está decodificada: la URL temporal no hace falta.
    URL.revokeObjectURL(url);
  }
}

/** Recorte: centro en píxeles de la imagen y zoom (1 = el lado menor completo). */
export type Crop = { cx: number; cy: number; zoom: number };

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;

export function initialCrop(width: number, height: number): Crop {
  return { cx: width / 2, cy: height / 2, zoom: 1 };
}

/** Cuadrado de la imagen original que se ve con ese recorte (siempre dentro de la imagen). */
export function cropSquare(width: number, height: number, crop: Crop) {
  const zoom = Math.min(Math.max(crop.zoom, MIN_ZOOM), MAX_ZOOM);
  const side = Math.min(width, height) / zoom;
  const sx = Math.min(Math.max(crop.cx - side / 2, 0), width - side);
  const sy = Math.min(Math.max(crop.cy - side / 2, 0), height - side);
  return { sx, sy, side };
}

/** Mueve el recorte `dx, dy` píxeles de pantalla dentro de un visor de `viewport` px. */
export function panCrop(
  width: number,
  height: number,
  crop: Crop,
  dx: number,
  dy: number,
  viewport: number,
): Crop {
  const { side } = cropSquare(width, height, crop);
  const k = side / viewport;
  const half = side / 2;
  return {
    zoom: crop.zoom,
    cx: Math.min(Math.max(crop.cx - dx * k, half), width - half),
    cy: Math.min(Math.max(crop.cy - dy * k, half), height - half),
  };
}

export function drawCrop(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  width: number,
  height: number,
  crop: Crop,
  size: number,
) {
  const { sx, sy, side } = cropSquare(width, height, crop);
  ctx.clearRect(0, 0, size, size);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Dibuja el recorte en un lienzo de 512×512 y lo exporta como WEBP (JPEG si el
 * navegador no sabe codificar WEBP). Volver a codificar la imagen elimina los
 * metadatos EXIF (ESPECIFICACION §12).
 */
export async function renderToken(image: LoadedImage, crop: Crop): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = TOKEN_OUTPUT_SIZE;
  canvas.height = TOKEN_OUTPUT_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(IMAGE_ERRORS.decode);
  drawCrop(ctx, image.el, image.width, image.height, crop, TOKEN_OUTPUT_SIZE);
  let blob = await toBlob(canvas, 'image/webp', 0.9);
  if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', 0.9);
  if (!blob) throw new Error(IMAGE_ERRORS.decode);
  return blob;
}

/** Sube un blob a la URL de `generateUploadUrl` y devuelve el id del archivo. */
export async function uploadBlob(uploadUrl: string, blob: Blob): Promise<string> {
  const res = await fetch(uploadUrl, {
    method: 'POST',
    headers: { 'Content-Type': blob.type },
    body: blob,
  });
  if (!res.ok) throw new Error(IMAGE_ERRORS.upload);
  const { storageId } = (await res.json()) as { storageId: string };
  return storageId;
}

/** Ancho máximo de la imagen de una campaña (T06). */
export const CAMPAIGN_IMAGE_MAX_WIDTH = 1200;

/** Medidas de salida: el ancho no pasa de `maxWidth` y se mantiene la proporción. */
export function fitWidth(width: number, height: number, maxWidth: number) {
  if (width <= maxWidth) return { width, height };
  return { width: maxWidth, height: Math.max(1, Math.round((height * maxWidth) / width)) };
}

/**
 * Reduce la imagen a `maxWidth` de ancho (sin recortar) y la exporta como WEBP
 * (JPEG si el navegador no sabe). Quita los metadatos EXIF (§12).
 */
export async function renderResized(
  image: LoadedImage,
  maxWidth = CAMPAIGN_IMAGE_MAX_WIDTH,
): Promise<Blob> {
  const { width, height } = fitWidth(image.width, image.height, maxWidth);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(IMAGE_ERRORS.decode);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image.el, 0, 0, width, height);
  let blob = await toBlob(canvas, 'image/webp', 0.85);
  if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', 0.85);
  if (!blob) throw new Error(IMAGE_ERRORS.decode);
  return blob;
}
