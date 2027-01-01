/** Turns RGBA pixels into pixel art. Pure functions on arrays: no canvas, so they can run anywhere. */

export const PALETTES = {
  gameboy: ["#0f380f", "#306230", "#8bac0f", "#9bbc0f"],
  nes: [
    "#000000", "#7c7c7c", "#bcbcbc", "#fcfcfc", "#0000bc", "#0078f8", "#3cbcfc", "#a4e4fc", "#4428bc", "#6844fc",
    "#9878f8", "#d8b8f8", "#940084", "#d800cc", "#f878f8", "#f8b8f8", "#a80020", "#e40058", "#f85898", "#f8a4c0",
    "#a81000", "#f83800", "#f87858", "#f0d0b0", "#881400", "#e45c10", "#fca044", "#fce0a8", "#503000", "#ac7c00",
    "#f8b800", "#f8d878", "#007800", "#00b800", "#b8f818", "#d8f878", "#005800", "#58d854", "#004058", "#008888",
    "#00e8d8", "#00fcfc",
  ],
  pico8: [
    "#000000", "#1d2b53", "#7e2553", "#008751", "#ab5236", "#5f574f", "#c2c3c7", "#fff1e8", "#ff004d", "#ffa300",
    "#ffec27", "#00e436", "#29adff", "#83769c", "#ff77a8", "#ffccaa",
  ],
  grayscale: ["#000000", "#242424", "#484848", "#6d6d6d", "#919191", "#b6b6b6", "#dadada", "#ffffff"],
  sepia: ["#2b1a0e", "#4d3019", "#734a28", "#99683c", "#bd8b58", "#d9b07c", "#eed3a6", "#fdf3da"],
};

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

export const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Averages every `factor` x `factor` block into one pixel. */
export function shrink(data, width, height, factor) {
  const w = width / factor;
  const h = height / factor;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let dy = 0; dy < factor; dy++) {
        for (let dx = 0; dx < factor; dx++) {
          const i = ((y * factor + dy) * width + x * factor + dx) * 4;
          const alpha = data[i + 3];
          r += data[i] * alpha;
          g += data[i + 1] * alpha;
          b += data[i + 2] * alpha;
          a += alpha;
        }
      }
      const o = (y * w + x) * 4;
      if (a) {
        out[o] = r / a;
        out[o + 1] = g / a;
        out[o + 2] = b / a;
      }
      out[o + 3] = a / (factor * factor);
    }
  }
  return out;
}

function adjust(data, { brightness, contrast, saturation }) {
  const gain = contrast >= 0 ? 1 + contrast / 50 : 1 + contrast / 100;
  const sat = 1 + saturation / 100;
  for (let i = 0; i < data.length; i += 4) {
    const l = luma(data[i], data[i + 1], data[i + 2]);
    for (let c = 0; c < 3; c++) {
      data[i + c] = clamp((l + (data[i + c] - l) * sat - 128) * gain + 128 + brightness * 1.28);
    }
  }
}

/** Index of the closest color, weighting channels roughly as the eye does. */
function nearest(palette, r, g, b) {
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const dr = r - palette[i][0];
    const dg = g - palette[i][1];
    const db = b - palette[i][2];
    const distance = dr * dr * 3 + dg * dg * 4 + db * db * 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = i;
    }
  }
  return best;
}

/** The `count` colors that represent the image best: median cut, refined by k-means. */
export function extractPalette(data, count) {
  const pixels = [];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] >= 128) pixels.push([data[i], data[i + 1], data[i + 2]]);
  if (!pixels.length) return [[0, 0, 0]];

  const measure = (items) => {
    let range = -1;
    let channel = 0;
    for (let c = 0; c < 3; c++) {
      let min = 255, max = 0;
      for (const p of items) {
        if (p[c] < min) min = p[c];
        if (p[c] > max) max = p[c];
      }
      if (max - min > range) {
        range = max - min;
        channel = c;
      }
    }
    return { items, range, channel };
  };
  const boxes = [measure(pixels)];
  while (boxes.length < count) {
    let pick = -1;
    let score = 0;
    boxes.forEach((box, i) => {
      const s = box.range * Math.sqrt(box.items.length);
      if (s > score) [score, pick] = [s, i];
    });
    if (pick < 0) break; // fewer distinct colors than asked for
    const { items, channel } = boxes[pick];
    items.sort((a, b) => a[channel] - b[channel]);
    const middle = items.length >> 1;
    boxes.splice(pick, 1, measure(items.slice(0, middle)), measure(items.slice(middle)));
  }

  const average = (items) => [0, 1, 2].map((c) => items.reduce((sum, p) => sum + p[c], 0) / items.length);
  let palette = boxes.map((box) => average(box.items));
  for (let round = 0; round < 4; round++) {
    const sums = palette.map(() => [0, 0, 0, 0]);
    for (const p of pixels) {
      const sum = sums[nearest(palette, p[0], p[1], p[2])];
      sum[0] += p[0];
      sum[1] += p[1];
      sum[2] += p[2];
      sum[3]++;
    }
    palette = palette.map((old, i) => (sums[i][3] ? sums[i].slice(0, 3).map((v) => v / sums[i][3]) : old));
  }
  return palette.map((color) => color.map(Math.round));
}

function choosePalette(data, settings) {
  if (settings.palette === "custom" && settings.custom_palette.length >= 2) return settings.custom_palette.map(hexToRgb);
  return PALETTES[settings.palette]?.map(hexToRgb) ?? extractPalette(data, settings.colors);
}

/** Darkens pixels on the dark side of strong edges to the palette's darkest color. */
function drawOutline(source, out, width, height, palette) {
  const darkest = palette.reduce((a, b) => (luma(...b) < luma(...a) ? b : a));
  const light = (x, y) => {
    const i = (Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))) * 4;
    return source[i + 3] < 128 ? 255 : luma(source[i], source[i + 1], source[i + 2]);
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const brightest = Math.max(light(x - 1, y), light(x + 1, y), light(x, y - 1), light(x, y + 1));
      const i = (y * width + x) * 4;
      if (out[i + 3] && brightest - light(x, y) > 48) out.set(darkest, i);
    }
  }
}

/** Pixel art from an image already at its final size. Returns new RGBA data. */
export function pixelate(input, width, height, settings) {
  const source = new Uint8ClampedArray(input);
  adjust(source, settings);
  const palette = choosePalette(source, settings);
  const work = Float32Array.from(source);
  const out = new Uint8ClampedArray(source.length);
  // Ordered dithering nudges colors by about the gap between palette colors.
  const spread = settings.dither === "ordered" ? (settings.dither_strength * 255) / Math.cbrt(palette.length) : 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (source[i + 3] < 128) continue; // stays transparent
      const nudge = spread * BAYER[(y % 4) * 4 + (x % 4)];
      const rgb = [0, 1, 2].map((c) => clamp(work[i + c] + nudge));
      const color = palette[nearest(palette, ...rgb)];
      out.set(color, i);
      out[i + 3] = 255;
      if (settings.dither !== "diffusion") continue;
      // Floyd-Steinberg: pass the error on to pixels not yet drawn.
      for (const [dx, dy, share] of [[1, 0, 7], [-1, 1, 3], [0, 1, 5], [1, 1, 1]]) {
        if (x + dx < 0 || x + dx >= width || y + dy >= height) continue;
        const j = ((y + dy) * width + x + dx) * 4;
        for (let c = 0; c < 3; c++) work[j + c] += ((rgb[c] - color[c]) * share * settings.dither_strength) / 16;
      }
    }
  }
  if (settings.outline) drawOutline(source, out, width, height, palette);
  return out;
}
