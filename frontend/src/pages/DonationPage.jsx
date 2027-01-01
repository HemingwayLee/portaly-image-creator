import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Box, Button, ButtonBase, IconButton, Stack, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import { api } from "../api";
import { download } from "../studio/canvas";
import { CanvasView, Choice, ColorField, CropControls, PhotoPicker, Section } from "../studio/controls";
import { drawDonation, FORMATS, LANGUAGES } from "../studio/donation";
import { starterSettings, switchLanguage } from "../studio/starterCopy";
import StudioChat from "../studio/StudioChat";
import StudioLayout from "../studio/StudioLayout";
import useProject, { useImages } from "../studio/useProject";

const TEMPLATES = { card: "Card", overlay: "Full photo", letter: "Letter", pixel: "Pixel game" };
const TONES = { warm: "Warm", playful: "Playful", sincere: "Sincere", professional: "Professional" };
const MAX_PHOTOS = 3;
const DIRECTIONS = "Propose three different directions for this image.";

export default function DonationPage({ openId }) {
  const studio = useProject("donation");
  const { project, settings, change, setError, open } = studio;
  const [busy, setBusy] = useState(false);
  const [format, setFormat] = useState("1:1");
  const [selected, setSelected] = useState(null); // the photo whose crop is shown

  // Opened from the Pixel Art tab.
  useEffect(() => {
    if (openId) open(openId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);

  const images = useImages(project?.id, settings?.photos.map((p) => p.id) ?? []);
  const drawn = useDeferredValue(settings);
  const picture = useMemo(() => drawn && drawDonation(drawn, format, images), [drawn, format, images]);
  const directions = useMemo(
    () =>
      (drawn?.directions ?? []).map(({ name, ...look }) => ({
        name,
        look,
        canvas: drawDonation({ ...drawn, ...look }, "1:1", images),
      })),
    [drawn, images]
  );

  const upload = async (files) => {
    setBusy(true);
    try {
      const target = project ?? (await studio.create(files[0].name.replace(/\.[^.]+$/, ""), starterSettings("zh_TW")));
      const placed = [...target.settings.photos];
      for (const file of files.slice(0, MAX_PHOTOS - placed.length)) {
        placed.push({ id: (await api.uploadPhoto(target.id, file)).id, x: 0.5, y: 0.5, zoom: 1 });
      }
      change({ photos: placed });
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  const startWithoutPhoto = () =>
    studio.create("Donation image", starterSettings("zh_TW")).catch((e) => setError(e.message));

  const send = (text) => studio.send(text, drawDonation(settings, format, images).toDataURL("image/jpeg", 0.85));

  const downloadAll = async () => {
    try {
      for (const name of Object.keys(FORMATS)) {
        await download(drawDonation(settings, name, images), `${project.title}-${name.replace(":", "x")}.png`);
      }
    } catch (e) {
      setError(e.message);
    }
  };

  const text = (key, label, max, props) => (
    <TextField
      size="small" fullWidth label={label} value={settings[key]}
      onChange={(e) => change({ [key]: e.target.value })}
      slotProps={{ htmlInput: { maxLength: max } }} {...props}
    />
  );

  const photo = settings?.photos.find((p) => p.id === selected) ?? settings?.photos[0];
  const controls = settings && (
    <Stack spacing={3}>
      <Section title="Photos">
        <Stack direction="row" spacing={1}>
          {settings.photos.map((p, i) => (
            <Box key={p.id} sx={{ position: "relative" }}>
              <ButtonBase
                onClick={() => setSelected(p.id)}
                aria-label={`Adjust photo ${i + 1}`}
                sx={{ borderRadius: 1, overflow: "hidden", outline: p.id === photo.id ? 2 : 0, outlineStyle: "solid", outlineColor: "primary.main" }}
              >
                <Box component="img" alt="" src={`/api/projects/${project.id}/photos/${p.id}`} sx={{ width: 72, height: 72, objectFit: "cover", display: "block" }} />
              </ButtonBase>
              <Tooltip title="Remove">
                <IconButton
                  size="small"
                  aria-label={`Remove photo ${i + 1}`}
                  onClick={() => change({ photos: settings.photos.filter((other) => other.id !== p.id) })}
                  sx={{ position: "absolute", top: -8, right: -8, bgcolor: "background.paper", border: 1, borderColor: "divider", p: 0.25, "&:hover": { bgcolor: "background.paper" } }}
                >
                  <CloseIcon sx={{ fontSize: 14 }} />
                </IconButton>
              </Tooltip>
            </Box>
          ))}
        </Stack>
        {settings.photos.length < MAX_PHOTOS && <PhotoPicker multiple onFiles={upload} busy={busy} label="Add photos" />}
        {photo && (
          <CropControls
            crop={photo}
            onChange={(next) => change({ photos: settings.photos.map((p) => (p.id === photo.id ? next : p)) })}
          />
        )}
      </Section>

      <Section title="Let Claude design it">
        {text("purpose", "What is the support for?", 500, { multiline: true, minRows: 2, placeholder: "e.g. new microphone for my podcast" })}
        <Choice label="Language" value={settings.language} options={Object.fromEntries(Object.entries(LANGUAGES).map(([k, v]) => [k, v.label]))} onChange={(language) => change(switchLanguage(settings, language))} />
        <Choice label="Tone" value={settings.tone} options={TONES} onChange={(tone) => change({ tone })} />
        <Button variant="contained" disabled={!!studio.draft} onClick={() => send(DIRECTIONS)} sx={{ textTransform: "none" }}>
          {studio.draft ? "Claude is working…" : "Suggest three directions"}
        </Button>
      </Section>

      <Section title="Text">
        {text("headline", "Headline", 80, { multiline: true })}
        {text("body", "Message", 240, { multiline: true, minRows: 2 })}
        {text("cta", "Button", 30)}
        {text("name", "Your name or link", 60)}
      </Section>

      <Section title="Look">
        <Choice label="Layout" value={settings.template} options={TEMPLATES} onChange={(template) => change({ template })} />
        <ColorField label="Background" value={settings.background} onChange={(background) => change({ background })} />
        <ColorField label="Text" value={settings.text} onChange={(color) => change({ text: color })} />
        <ColorField label="Button" value={settings.accent} onChange={(accent) => change({ accent })} />
      </Section>
    </Stack>
  );

  const preview = (
    <>
      <ToggleButtonGroup exclusive size="small" value={format} onChange={(_, f) => f && setFormat(f)} sx={{ alignSelf: "center", mb: 2, flexShrink: 0 }}>
        {Object.entries(FORMATS).map(([name, { label }]) => (
          <ToggleButton key={name} value={name} sx={{ textTransform: "none" }}>{label}</ToggleButton>
        ))}
      </ToggleButtonGroup>
      <Box sx={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <CanvasView canvas={picture} aria-label="Donation image preview" sx={{ boxShadow: 3 }} />
      </Box>
      {directions.length > 0 && (
        <Stack direction="row" spacing={2} sx={{ mt: 2, justifyContent: "center", flexShrink: 0 }}>
          {directions.map(({ name, look, canvas }) => (
            <ButtonBase key={name} onClick={() => change(look)} sx={{ flexDirection: "column", borderRadius: 1, p: 0.5, "&:hover": { bgcolor: "action.hover" } }}>
              <CanvasView canvas={canvas} aria-label="" sx={{ width: { xs: 64, lg: 130 }, borderRadius: 1 }} />
              <Typography variant="caption" noWrap sx={{ maxWidth: { xs: 80, lg: 140 } }}>{name}</Typography>
            </ButtonBase>
          ))}
        </Stack>
      )}
    </>
  );

  return (
    <StudioLayout
      studio={studio}
      empty={
        <>
          <Typography variant="h4" sx={{ fontWeight: 600 }}>Make an image that asks for support</Typography>
          <PhotoPicker large multiple onFiles={upload} busy={busy} label="Choose up to 3 photos, or drop them here" />
          <Button onClick={startWithoutPhoto} sx={{ textTransform: "none" }}>Start without a photo</Button>
          <Typography variant="body2" color="text.secondary">
            Photos stay on this computer unless you ask Claude for help.
          </Typography>
        </>
      }
      controls={controls}
      preview={preview}
      actions={
        <>
          <Button onClick={downloadAll} sx={{ textTransform: "none" }}>Download all sizes</Button>
          <Button
            variant="contained"
            onClick={() => download(drawDonation(settings, format, images), `${project.title}-${format.replace(":", "x")}.png`).catch((e) => setError(e.message))}
            sx={{ textTransform: "none" }}
          >
            Download {format}
          </Button>
        </>
      }
      chat={
        <StudioChat
          turns={studio.turns}
          draft={studio.draft}
          onSend={send}
          onStop={studio.stop}
          suggestions={{
            "Warmer": "Make the wording and colors warmer",
            "Shorter text": "Make the text shorter",
            "Match my photo": "Choose colors that match my photo",
            "Rewrite in my language": `Rewrite all the text in ${LANGUAGES[settings?.language ?? "zh_TW"].label}`,
          }}
        />
      }
    />
  );
}
