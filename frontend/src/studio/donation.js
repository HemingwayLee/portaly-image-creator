/** Draws a donation image from its settings. The preview and the export are the same drawing. */
import { convertPhoto, drawCropped, makeCanvas } from "./canvas";
import { hexToRgb } from "./pixelate";

export const FORMATS = {
  "1:1": { size: [1080, 1080], label: "Square 1:1" },
  "9:16": { size: [1080, 1920], label: "Story 9:16" },
  "16:9": { size: [1920, 1080], label: "Wide 16:9" },
};

export const LANGUAGES = {
  zh_TW: { label: "繁體中文", locale: "zh-TW", fonts: '"PingFang TC", "Noto Sans TC", "Microsoft JhengHei"' },
  zh_CN: { label: "简体中文", locale: "zh-CN", fonts: '"PingFang SC", "Noto Sans SC", "Microsoft YaHei"' },
  en: { label: "English", locale: "en", fonts: '"Avenir Next", "Segoe UI"' },
  ja_JP: { label: "日本語", locale: "ja", fonts: '"Hiragino Sans", "Noto Sans JP", "Yu Gothic"' },
};

// Punctuation that mustn't start a line.
const NO_LINE_START = /^[、。,.!?!?:;:;)」』】》〉…ー~〜%]/;

/** Text split into lines that fit `width`, breaking between words (also in Chinese and Japanese). */
function wrap(ctx, text, width, locale) {
  const segmenter = new Intl.Segmenter(locale, { granularity: "word" });
  const lines = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const { segment } of segmenter.segment(paragraph)) {
      if (line && ctx.measureText(line + segment).width > width && !NO_LINE_START.test(segment)) {
        lines.push(line.trimEnd());
        line = segment.trimStart();
      } else {
        line += segment;
      }
      // A single long word (e.g. a link) is broken wherever it has to be.
      while (ctx.measureText(line).width > width && [...line].length > 1 && !NO_LINE_START.test(segment)) {
        const letters = [...line];
        let n = letters.length - 1;
        while (n > 1 && ctx.measureText(letters.slice(0, n).join("")).width > width) n--;
        lines.push(letters.slice(0, n).join(""));
        line = letters.slice(n).join("");
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

const readableOn = (hex) => {
  const [r, g, b] = hexToRgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#1d1712" : "#ffffff";
};

/** Headline, body, button and name inside a box, shrunk until they fit. */
function drawText(ctx, s, [x, y, w, h], { align = "left", valign = "center", size = 84, mono = false }) {
  const { fonts, locale } = LANGUAGES[s.language];
  const family = `${mono ? 'ui-monospace, Menlo, "Courier New", ' : ""}${fonts}, sans-serif`;
  const font = (weight, px) => `${weight} ${px}px ${family}`;

  const layout = (scale) => {
    const px = { headline: size * scale, body: size * 0.45 * scale, cta: size * 0.45 * scale, name: size * 0.34 * scale };
    const parts = [];
    const add = (kind, text, weight, lineHeight, gap) => {
      if (!text.trim()) return;
      ctx.font = font(weight, px[kind]);
      const room = kind === "cta" ? w - px.cta * 2.4 : w;
      const lines = wrap(ctx, text.trim(), room, locale);
      const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const padding = kind === "cta" ? px.cta * 0.75 : 0;
      parts.push({
        kind, lines, widest, padding,
        font: ctx.font, px: px[kind], step: px[kind] * lineHeight,
        gap: parts.length ? gap * scale : 0,
        height: lines.length * px[kind] * lineHeight + padding * 2,
      });
    };
    add("headline", s.headline, 800, 1.25, 0);
    add("body", s.body, 500, 1.6, size * 0.35);
    add("cta", s.cta, 700, 1.25, size * 0.5);
    add("name", s.name, 500, 1.4, size * 0.35);
    return { parts, height: parts.reduce((sum, p) => sum + p.gap + p.height, 0) };
  };

  let scale = 1;
  let result = layout(scale);
  while (result.height > h && scale > 0.3) result = layout((scale -= 0.04));

  let top = valign === "bottom" ? y + h - result.height : valign === "top" ? y : y + (h - result.height) / 2;
  ctx.textBaseline = "middle";
  ctx.textAlign = align;
  const anchor = align === "center" ? x + w / 2 : x;
  for (const part of result.parts) {
    top += part.gap;
    ctx.font = part.font;
    let textX = anchor;
    if (part.kind === "cta") {
      const side = part.px * 1.2;
      const width = part.widest + side * 2;
      const left = align === "center" ? anchor - width / 2 : x;
      ctx.fillStyle = s.accent;
      ctx.beginPath();
      ctx.roundRect(left, top, width, part.height, mono ? 0 : part.height / 2);
      ctx.fill();
      if (align === "left") textX = x + side;
    }
    ctx.fillStyle = part.kind === "cta" ? readableOn(s.accent) : s.text;
    ctx.globalAlpha = part.kind === "name" ? 0.75 : 1;
    part.lines.forEach((line, i) => ctx.fillText(line, textX, top + part.padding + part.step * (i + 0.5)));
    ctx.globalAlpha = 1;
    top += part.height;
  }
}

/** Up to three photos filling a box: the first is the largest. */
function drawPhotos(ctx, photos, [x, y, w, h], radius, gap = 16) {
  const wide = w >= h;
  const main = photos.length > 1 ? 0.64 : 1;
  const boxes = [];
  if (photos.length < 2) boxes.push([x, y, w, h]);
  else {
    const rest = photos.length - 1;
    const mainSize = (wide ? w : h) * main - gap / 2;
    const side = (wide ? w : h) - mainSize - gap;
    const each = ((wide ? h : w) - gap * (rest - 1)) / rest;
    boxes.push(wide ? [x, y, mainSize, h] : [x, y, w, mainSize]);
    for (let i = 0; i < rest; i++) {
      const offset = i * (each + gap);
      boxes.push(wide ? [x + mainSize + gap, y + offset, side, each] : [x + offset, y + mainSize + gap, each, side]);
    }
  }
  boxes.forEach((box, i) => {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(...box, radius);
    ctx.clip();
    if (photos[i]) drawCropped(ctx, photos[i].image, photos[i], ...box);
    else {
      ctx.fillStyle = "rgba(128, 128, 128, 0.25)";
      ctx.fillRect(...box);
    }
    ctx.restore();
  });
}

const TEMPLATES = {
  card(ctx, s, photos, W, H) {
    const m = 64;
    if (W > H) {
      drawPhotos(ctx, photos, [m, m, W * 0.5 - m, H - m * 2], 40);
      drawText(ctx, s, [W * 0.5 + m, m, W * 0.5 - m * 2, H - m * 2], { size: 96 });
    } else {
      const top = H > W ? 220 : m; // stories keep the top and bottom clear of the app's own buttons
      const photoHeight = H > W ? H * 0.44 : H * 0.5;
      drawPhotos(ctx, photos, [m, top, W - m * 2, photoHeight], 40);
      const y = top + photoHeight + 48;
      drawText(ctx, s, [m, y, W - m * 2, H - y - (H > W ? 220 : m)], { size: H > W ? 96 : 76, valign: "top" });
    }
  },

  overlay(ctx, s, photos, W, H) {
    // The photo sits where the text isn't, and fades into the background color under it.
    const wide = W > H;
    const edge = wide ? W * 0.36 : H * 0.7;
    drawPhotos(ctx, photos, wide ? [edge, 0, W - edge, H] : [0, 0, W, edge], 0, 0);
    const [r, g, b] = hexToRgb(s.background);
    const shade = wide
      ? ctx.createLinearGradient(edge, 0, edge + W * 0.22, 0)
      : ctx.createLinearGradient(0, edge, 0, edge - H * 0.28);
    shade.addColorStop(0, `rgb(${r}, ${g}, ${b})`);
    shade.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.75)`);
    shade.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);
    if (wide) drawText(ctx, s, [96, 96, W * 0.38, H - 192], { size: 92 });
    else {
      const bottom = H > W * 1.2 ? 240 : 72;
      drawText(ctx, s, [72, H * 0.54, W - 144, H * 0.46 - bottom], { size: H > W ? 100 : 80, valign: "bottom" });
    }
  },

  letter(ctx, s, photos, W, H) {
    const tall = H > W;
    const d = tall ? 420 : 300;
    const top = tall ? 280 : 80;
    const shown = photos.length ? photos : [null];
    const step = d * 0.8;
    shown.forEach((photo, i) => {
      const cx = W / 2 + (i - (shown.length - 1) / 2) * step;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, top + d / 2, d / 2, 0, Math.PI * 2);
      ctx.fillStyle = "#c9c2ba";
      ctx.fill();
      ctx.clip();
      if (photo) drawCropped(ctx, photo.image, photo, cx - d / 2, top, d, d);
      ctx.restore();
      ctx.strokeStyle = s.background;
      ctx.lineWidth = 12;
      ctx.stroke();
    });
    const y = top + d + 48;
    const side = tall ? 96 : W > H ? 320 : 110;
    drawText(ctx, s, [side, y, W - side * 2, H - y - (tall ? 260 : 64)], {
      align: "center",
      size: tall ? 104 : 80,
      valign: tall ? "top" : "center",
    });
  },

  pixel(ctx, s, photos, W, H) {
    const u = 12; // size of the frame's pixels
    const tall = H > W;
    const m = 48;
    const boxHeight = tall ? 720 : W > H ? 440 : 470;
    const y = H - boxHeight - (tall ? 220 : m);
    // The dialog box overlaps only the bottom of the photo, so it doesn't cover the face.
    const photoHeight = Math.round(y + boxHeight * 0.2);
    ctx.fillStyle = s.accent;
    ctx.fillRect(0, 0, W, H);
    const photo = photos[0];
    if (photo) {
      const art = convertPhoto(
        photo.image,
        {
          crop: photo, grid: 120, palette: "photo", colors: 24, dither: "none", dither_strength: 0,
          outline: false, brightness: 0, contrast: 10, saturation: 15,
        },
        [W, photoHeight]
      );
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(art, 0, 0, W, photoHeight);
      ctx.imageSmoothingEnabled = true;
    }
    const w = W - m * 2;
    const frame = (color, inset) => {
      ctx.fillStyle = color;
      ctx.fillRect(m + inset + u, y + inset, w - (inset + u) * 2, boxHeight - inset * 2);
      ctx.fillRect(m + inset, y + inset + u, w - inset * 2, boxHeight - (inset + u) * 2);
    };
    frame(s.text, 0);
    frame(s.background, u);
    frame(s.accent, u * 2);
    frame(s.background, u * 2.5);
    const pad = u * 5;
    drawText(ctx, s, [m + pad, y + pad, w - pad * 2, boxHeight - pad * 2], { size: 76, mono: true });
  },
};

/** `images` maps photo ids to loaded images; photos still loading are skipped. */
export function drawDonation(settings, format, images) {
  const [W, H] = FORMATS[format].size;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = settings.background;
  ctx.fillRect(0, 0, W, H);
  const photos = settings.photos.filter((p) => images[p.id]).map((p) => ({ ...p, image: images[p.id] }));
  TEMPLATES[settings.template](ctx, settings, photos, W, H);
  return canvas;
}
