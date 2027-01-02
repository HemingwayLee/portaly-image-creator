import { useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from "@mui/material";

const MAX_SIDE = 8192; // browsers fail to create much larger images

/**
 * Asks for an exact download size. Width and height follow each other, so the picture is never stretched.
 * `ratio` is width / height, and `art` is the picture at one pixel per art pixel.
 */
export default function CustomSizeDialog({ art, ratio, onClose, onDownload }) {
  const [edited, setEdited] = useState({ side: "width", text: String(ratio >= 1 ? Math.round(1080 * ratio) : 1080) });

  const typed = Number(edited.text);
  const other = Math.round(edited.side === "width" ? typed / ratio : typed * ratio);
  const [width, height] = edited.side === "width" ? [typed, other] : [other, typed];
  const valid = Number.isInteger(typed) && Math.min(width, height) >= 1 && Math.max(width, height) <= MAX_SIDE;

  let note = " ";
  if (!valid) note = `Enter whole numbers, up to ${MAX_SIDE} px per side.`;
  else if (width < art.width || height < art.height) note = `Smaller than the art itself (${art.width} × ${art.height}), so some detail will be lost.`;
  else if (width % art.width || height % art.height) note = "Some pixels will be slightly larger than others at this size.";

  const field = (side, label, value) => (
    <TextField
      label={label}
      type="number"
      size="small"
      fullWidth
      autoFocus={side === "width"}
      error={!valid}
      value={edited.side === side ? edited.text : value || ""}
      onChange={(e) => setEdited({ side, text: e.target.value })}
      slotProps={{ htmlInput: { min: 1, max: MAX_SIDE, step: 1 } }}
    />
  );

  const submit = (e) => {
    e.preventDefault();
    if (!valid) return;
    onDownload(width, height);
    onClose();
  };

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <form onSubmit={submit} noValidate>
        <DialogTitle>Download custom size</DialogTitle>
        <DialogContent>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", pt: 1, pb: 1.5 }}>
            {field("width", "Width (px)", width)}
            <Typography color="text.secondary">×</Typography>
            {field("height", "Height (px)", height)}
          </Stack>
          <Typography variant="body2" color={valid ? "text.secondary" : "error"} aria-live="polite" sx={{ minHeight: "2.9em" }}>
            {note}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} sx={{ textTransform: "none" }}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={!valid} sx={{ textTransform: "none" }}>Download</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
