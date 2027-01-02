import { useDeferredValue, useMemo, useState } from "react";
import { Box, Button, FormControlLabel, Stack, Switch, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { api } from "../api";
import { ASPECTS, convertPhoto, cropRect, download, drawSprite, enlarge, makeCanvas, resize, scaleFor, toBlob } from "../studio/canvas";
import { CanvasView, Choice, ColorField, CropControls, LabeledSlider, PhotoPicker, Section } from "../studio/controls";
import { starterSettings } from "../studio/starterCopy";
import CustomSizeDialog from "../studio/CustomSizeDialog";
import StudioChat from "../studio/StudioChat";
import StudioLayout from "../studio/StudioLayout";
import useProject, { useImages } from "../studio/useProject";

const PALETTE_NAMES = {
  photo: "From the photo", gameboy: "Game Boy", nes: "NES", pico8: "PICO-8", grayscale: "Grayscale", sepia: "Sepia",
};
const DITHERS = { none: "None", ordered: "Pattern", diffusion: "Smooth" };
const DRAW = "Redraw the person or main subject in this photo as a pixel art game character.";

/** The cropped photo itself, to compare with. */
function originalCrop(image, settings) {
  const [rw, rh] = ASPECTS[settings.aspect];
  const canvas = makeCanvas(Math.round((800 * rw) / Math.max(rw, rh)), Math.round((800 * rh) / Math.max(rw, rh)));
  canvas.getContext("2d").drawImage(image, ...cropRect(image, settings.crop, rw / rh), 0, 0, canvas.width, canvas.height);
  return canvas;
}

export default function PixelPage({ onUseInDonation }) {
  const studio = useProject("pixel");
  const { project, settings, change, setError } = studio;
  const [busy, setBusy] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [sizing, setSizing] = useState(false);

  const images = useImages(project?.id, settings?.photo_id ? [settings.photo_id] : []);
  const image = images[settings?.photo_id];
  const drawn = useDeferredValue(settings); // sliders stay smooth while the picture catches up
  const isCharacter = drawn?.mode === "character";

  const art = useMemo(() => {
    if (!drawn) return null;
    if (drawn.mode === "character") return drawn.sprite && drawSprite(drawn.sprite, drawn.background);
    return image ? convertPhoto(image, drawn) : null;
  }, [image, drawn]);

  const upload = async ([file]) => {
    setBusy(true);
    try {
      const id = project?.id ?? (await studio.create(file.name.replace(/\.[^.]+$/, ""))).id;
      const photo = await api.uploadPhoto(id, file);
      change({ photo_id: photo.id, crop: { x: 0.5, y: 0.5, zoom: 1 } });
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  const big = () => enlarge(art, scaleFor(art, 1024));
  const send = (text) => studio.send(text, art ? big().toDataURL("image/png") : null);
  const save = (canvas, suffix) =>
    download(canvas, `${project.title}-${suffix}.png`).catch((e) => setError(e.message));

  // The chosen shape, not the art's own size: 4:5 art can be 102x128, but should download as exactly 1080x1350.
  const ratio = () => {
    if (isCharacter) return art.width / art.height;
    const [rw, rh] = ASPECTS[drawn.aspect];
    return rw / rh;
  };

  const sendToDonation = async () => {
    setBusy(true);
    try {
      const created = await api.createProject({ kind: "donation", title: project.title, settings: starterSettings("zh_TW") });
      const photo = await api.uploadPhoto(created.id, await toBlob(big()));
      await api.updateProject(created.id, { settings: { photos: [{ id: photo.id, x: 0.5, y: 0.5, zoom: 1 }] } });
      onUseInDonation(created.id);
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  const controls = settings && (
    <Stack spacing={3}>
      <ToggleButtonGroup exclusive fullWidth size="small" value={settings.mode} onChange={(_, mode) => mode && change({ mode })}>
        <ToggleButton value="convert" sx={{ textTransform: "none" }}>Convert photo</ToggleButton>
        <ToggleButton value="character" sx={{ textTransform: "none" }}>Redraw character</ToggleButton>
      </ToggleButtonGroup>
      <PhotoPicker onFiles={upload} busy={busy} label={settings.photo_id ? "Replace photo" : "Add a photo"} />

      {settings.mode === "character" ? (
        <Section title="Character">
          <Typography variant="body2" color="text.secondary">
            Claude looks at your photo and draws a small game character, pixel by pixel. It usually takes a minute or
            more.
          </Typography>
          <Button variant="contained" disabled={!image || !!studio.draft} onClick={() => send(DRAW)} sx={{ textTransform: "none" }}>
            {studio.draft ? "Claude is working…" : settings.sprite ? "Draw again" : "Draw my character"}
          </Button>
          <FormControlLabel
            control={
              <Switch
                checked={settings.background !== "transparent"}
                onChange={(e) => change({ background: e.target.checked ? "#a8d8f0" : "transparent" })}
              />
            }
            label="Background color"
          />
          {settings.background !== "transparent" && (
            <ColorField label="Background" value={settings.background} onChange={(background) => change({ background })} />
          )}
        </Section>
      ) : (
        <>
          <Section title="Pixels">
            <LabeledSlider label="Detail" value={settings.grid} min={16} max={256} step={4} format={(v) => `${v} px`} onChange={(grid) => change({ grid })} />
            <Choice
              label="Palette"
              value={settings.palette}
              options={{ ...PALETTE_NAMES, ...(settings.custom_palette.length >= 2 && { custom: "Claude's palette" }) }}
              onChange={(palette) => change({ palette })}
            />
            {settings.palette === "photo" && (
              <LabeledSlider label="Colors" value={settings.colors} min={2} max={64} onChange={(colors) => change({ colors })} />
            )}
            <Choice label="Dithering" value={settings.dither} options={DITHERS} onChange={(dither) => change({ dither })} />
            {settings.dither !== "none" && (
              <LabeledSlider
                label="Dithering strength" value={settings.dither_strength} min={0} max={1} step={0.05}
                format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => change({ dither_strength: v })}
              />
            )}
            <FormControlLabel
              control={<Switch checked={settings.outline} onChange={(e) => change({ outline: e.target.checked })} />}
              label="Dark outlines"
            />
          </Section>
          <Section title="Crop">
            <Choice label="Shape" value={settings.aspect} options={Object.fromEntries(Object.keys(ASPECTS).map((a) => [a, a]))} onChange={(aspect) => change({ aspect })} />
            <CropControls crop={settings.crop} onChange={(crop) => change({ crop })} />
          </Section>
          <Section title="Color">
            {["brightness", "contrast", "saturation"].map((key) => (
              <LabeledSlider key={key} label={key[0].toUpperCase() + key.slice(1)} value={settings[key]} min={-100} max={100} onChange={(v) => change({ [key]: v })} />
            ))}
          </Section>
        </>
      )}
    </Stack>
  );

  const compare = comparing && image && !isCharacter;
  const shown = compare ? originalCrop(image, drawn) : art;
  const preview = (
    <>
      <Box sx={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
        {shown ? (
          <CanvasView
            canvas={compare ? shown : enlarge(shown, scaleFor(shown, 1024))}
            pixelated={!compare}
            aria-label={compare ? "Original photo" : "Pixel art preview"}
            // A checkerboard shows through where the picture is transparent.
            sx={{ background: "repeating-conic-gradient(#8883 0 25%, transparent 0 50%) 0 0 / 24px 24px" }}
          />
        ) : (
          <Typography color="text.secondary">
            {isCharacter ? "Your character will appear here" : settings?.photo_id ? "Loading…" : "Add a photo to start"}
          </Typography>
        )}
      </Box>
      {image && !isCharacter && (
        <Button
          size="small"
          onPointerDown={() => setComparing(true)}
          onPointerUp={() => setComparing(false)}
          onPointerLeave={() => setComparing(false)}
          onKeyDown={(e) => e.key === " " && setComparing(true)}
          onKeyUp={() => setComparing(false)}
          sx={{ textTransform: "none", alignSelf: "center", mt: 1, flexShrink: 0 }}
        >
          Hold to see the original
        </Button>
      )}
    </>
  );

  const plain = { textTransform: "none" };
  return (
    <StudioLayout
      studio={studio}
      empty={
        <>
          <Typography variant="h4" sx={{ fontWeight: 600 }}>Turn a photo into pixel art</Typography>
          <PhotoPicker large onFiles={upload} busy={busy} label="Choose a photo, or drop it here" />
          <Typography variant="body2" color="text.secondary">
            Photos stay on this computer unless you ask Claude for help.
          </Typography>
        </>
      }
      controls={controls}
      preview={preview}
      actions={
        <>
          <Button disabled={!art || busy} onClick={sendToDonation} sx={plain}>Use in donation image</Button>
          <Button disabled={!art} onClick={() => save(art, `${art.width}x${art.height}`)} sx={plain}>Download 1×</Button>
          <Button disabled={!art} onClick={() => setSizing(true)} sx={plain}>Custom size…</Button>
          <Button variant="contained" disabled={!art} onClick={() => save(big(), "large")} sx={plain}>Download large</Button>
          {sizing && art && (
            <CustomSizeDialog
              art={art}
              ratio={ratio()}
              onClose={() => setSizing(false)}
              onDownload={(width, height) => save(resize(art, width, height), `${width}x${height}`)}
            />
          )}
        </>
      }
      chat={
        <StudioChat
          turns={studio.turns}
          draft={studio.draft}
          onSend={send}
          onStop={studio.stop}
          suggestions={
            settings?.mode === "character"
              ? { "Bigger eyes": "Make the eyes bigger", "Simpler": "Simplify it, with fewer colors", "Add a wave": "Make the character wave" }
              : {
                  "Best settings": "Choose the crop and settings that suit this photo best.",
                  "Closer on the face": "Crop closer on the face",
                  "Retro game look": "Make it look like a retro console game",
                }
          }
        />
      }
    />
  );
}
