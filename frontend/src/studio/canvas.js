import { pixelate, shrink } from "./pixelate";

export const ASPECTS = { "1:1": [1, 1], "4:5": [4, 5], "9:16": [9, 16], "16:9": [16, 9] };

export function makeCanvas(width, height) {
  return Object.assign(document.createElement("canvas"), { width, height });
}

/** The part of a photo a crop selects, for a target width/height ratio. */
export function cropRect(image, { x, y, zoom }, ratio) {
  const { naturalWidth: w, naturalHeight: h } = image;
  const cw = Math.min(w, h * ratio) / zoom;
  const ch = cw / ratio;
  return [x * (w - cw), y * (h - ch), cw, ch];
}

export function drawCropped(ctx, image, crop, x, y, w, h) {
  ctx.drawImage(image, ...cropRect(image, crop, w / h), x, y, w, h);
}

const OVERSAMPLE = 6;

/** A photo as a small pixel-art canvas, one canvas pixel per art pixel. */
export function convertPhoto(image, settings, [rw, rh] = ASPECTS[settings.aspect]) {
  const longer = Math.max(rw, rh);
  const w = Math.max(1, Math.round((settings.grid * rw) / longer));
  const h = Math.max(1, Math.round((settings.grid * rh) / longer));
  const big = makeCanvas(w * OVERSAMPLE, h * OVERSAMPLE);
  const bigCtx = big.getContext("2d", { willReadFrequently: true });
  bigCtx.imageSmoothingQuality = "high";
  drawCropped(bigCtx, image, settings.crop, 0, 0, big.width, big.height);
  const small = shrink(bigCtx.getImageData(0, 0, big.width, big.height).data, big.width, big.height, OVERSAMPLE);
  const canvas = makeCanvas(w, h);
  canvas.getContext("2d").putImageData(new ImageData(pixelate(small, w, h, settings), w, h), 0, 0);
  return canvas;
}

/** The character Claude drew, one canvas pixel per letter. */
export function drawSprite({ palette, rows }, background) {
  const canvas = makeCanvas(rows[0].length, rows.length);
  const ctx = canvas.getContext("2d");
  if (background !== "transparent") {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  rows.forEach((row, y) =>
    [...row].forEach((key, x) => {
      if (key === ".") return;
      ctx.fillStyle = palette[key];
      ctx.fillRect(x, y, 1, 1);
    })
  );
  return canvas;
}

/** Redrawn at an exact size with hard pixel edges. */
export function resize(source, width, height) {
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Enlarged by a whole number so pixels stay square and sharp. */
export const enlarge = (source, scale) => resize(source, source.width * scale, source.height * scale);

export const scaleFor = (canvas, target) => Math.max(1, Math.round(target / Math.max(canvas.width, canvas.height)));

export const toBlob = (canvas) =>
  new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't create the image"))), "image/png")
  );

export async function download(canvas, filename) {
  const url = URL.createObjectURL(await toBlob(canvas));
  const link = Object.assign(document.createElement("a"), { href: url, download: filename });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
