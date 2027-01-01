import { useRef, useState } from "react";
import { Box, Button, MenuItem, Slider, Stack, TextField, Typography } from "@mui/material";
import AddPhotoAlternateOutlinedIcon from "@mui/icons-material/AddPhotoAlternateOutlined";

export function Section({ title, children }) {
  return (
    <Stack spacing={1.5}>
      <Typography variant="overline" color="text.secondary" sx={{ lineHeight: 1.5 }}>
        {title}
      </Typography>
      {children}
    </Stack>
  );
}

export function LabeledSlider({ label, value, onChange, format = (v) => v, ...props }) {
  return (
    <Box>
      <Stack direction="row" sx={{ justifyContent: "space-between" }}>
        <Typography variant="body2">{label}</Typography>
        <Typography variant="body2" color="text.secondary">
          {format(value)}
        </Typography>
      </Stack>
      <Slider size="small" aria-label={label} value={value} onChange={(_, v) => onChange(v)} {...props} />
    </Box>
  );
}

/** `options` is {value: label}. */
export function Choice({ label, value, options, onChange }) {
  return (
    <TextField select size="small" fullWidth label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {Object.entries(options).map(([v, text]) => (
        <MenuItem key={v} value={v}>
          {text}
        </MenuItem>
      ))}
    </TextField>
  );
}

export function ColorField({ label, value, onChange }) {
  return (
    <Stack component="label" direction="row" spacing={1} sx={{ alignItems: "center", cursor: "pointer" }}>
      <Box
        component="input"
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        sx={{ width: 32, height: 32, p: 0, border: 0, bgcolor: "transparent", cursor: "pointer" }}
      />
      <Typography variant="body2">{label}</Typography>
    </Stack>
  );
}

const percent = (v) => `${Math.round(v * 100)}%`;

export function CropControls({ crop, onChange }) {
  const set = (key) => (v) => onChange({ ...crop, [key]: v });
  return (
    <>
      <LabeledSlider label="Zoom" value={crop.zoom} min={1} max={6} step={0.05} format={(v) => `${v.toFixed(2)}×`} onChange={set("zoom")} />
      <LabeledSlider label="Left – right" value={crop.x} min={0} max={1} step={0.01} format={percent} onChange={set("x")} />
      <LabeledSlider label="Up – down" value={crop.y} min={0} max={1} step={0.01} format={percent} onChange={set("y")} />
    </>
  );
}

/** Lets you pick photos, or drop them on it. `onFiles` gets an array of files. */
export function PhotoPicker({ onFiles, multiple = false, busy = false, large = false, label }) {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const choose = (list) => {
    const files = [...list].slice(0, multiple ? undefined : 1);
    if (files.length && !busy) onFiles(files);
  };
  return (
    <Button
      variant="outlined"
      color={over ? "primary" : "inherit"}
      disabled={busy}
      onClick={() => input.current.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        choose(e.dataTransfer.files);
      }}
      startIcon={<AddPhotoAlternateOutlinedIcon />}
      sx={{
        textTransform: "none",
        borderStyle: "dashed",
        ...(large && { width: "100%", maxWidth: 480, height: 200, fontSize: "1rem" }),
      }}
    >
      {busy ? "Uploading…" : label}
      <input
        ref={input}
        type="file"
        hidden
        multiple={multiple}
        accept="image/*,.heic,.heif"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          choose(e.target.files);
          e.target.value = ""; // so the same photo can be picked again
        }}
      />
    </Button>
  );
}

/** Shows a canvas drawn elsewhere, scaled to fit its container. */
export function CanvasView({ canvas, pixelated = false, sx, ...props }) {
  const attach = (element) => {
    if (!element || !canvas) return;
    element.width = canvas.width;
    element.height = canvas.height;
    element.getContext("2d").drawImage(canvas, 0, 0);
  };
  return (
    <Box
      component="canvas"
      role="img"
      ref={attach}
      sx={{ display: "block", maxWidth: "100%", maxHeight: "100%", imageRendering: pixelated ? "pixelated" : "auto", ...sx }}
      {...props}
    />
  );
}
