import { useState } from "react";
import { Alert, Box, Button, IconButton, MenuItem, Select, Stack, Tab, Tabs, Tooltip, useMediaQuery } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import UndoIcon from "@mui/icons-material/Undo";

/**
 * Controls, preview and Claude side by side; on small screens the preview stays on top and the other two share
 * the space below. With no project open, shows `empty` instead. `studio` is what useProject returns.
 */
export default function StudioLayout({ studio, empty, controls, preview, actions, chat }) {
  const wide = useMediaQuery((theme) => theme.breakpoints.up("lg"));
  const [panel, setPanel] = useState("controls");
  const { project, projects, error, setError } = studio;

  const removeProject = () => {
    if (window.confirm(`Delete "${project.title}" and its photos?`)) studio.remove();
  };

  const scroll = { overflowY: "auto", p: 2 };
  return (
    <Stack sx={{ flex: 1, minWidth: 0, minHeight: 0 }}>
      <Stack direction="row" useFlexGap spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", px: 2, py: 1, borderBottom: 1, borderColor: "divider" }}>
        <Select
          size="small"
          displayEmpty
          value={project?.id ?? ""}
          onChange={(e) => studio.open(e.target.value)}
          inputProps={{ "aria-label": "Design" }}
          sx={{ width: 200 }}
        >
          <MenuItem value="" disabled>
            {projects.length ? "Open a design" : "No designs yet"}
          </MenuItem>
          {project && !projects.some((p) => p.id === project.id) && <MenuItem value={project.id}>{project.title}</MenuItem>}
          {projects.map((p) => (
            <MenuItem key={p.id} value={p.id}>
              {p.title}
            </MenuItem>
          ))}
        </Select>
        {project && (
          <>
            <Button startIcon={<AddIcon />} onClick={studio.close} sx={{ textTransform: "none" }}>
              New
            </Button>
            <Tooltip title="Undo">
              <span>
                <IconButton onClick={studio.undo} disabled={!studio.canUndo} aria-label="Undo">
                  <UndoIcon />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title="Delete design">
              <IconButton onClick={removeProject} aria-label="Delete design">
                <DeleteOutlineIcon />
              </IconButton>
            </Tooltip>
            <Box sx={{ flex: 1 }} />
            {actions}
          </>
        )}
      </Stack>
      {error && (
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {!project ? (
        <Stack spacing={2} sx={{ flex: 1, alignItems: "center", justifyContent: "center", textAlign: "center", p: 2 }}>
          {empty}
        </Stack>
      ) : wide ? (
        <Box sx={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "300px minmax(0, 1fr) 340px" }}>
          <Box sx={{ ...scroll, borderRight: 1, borderColor: "divider" }}>{controls}</Box>
          <Box sx={{ minHeight: 0, minWidth: 0, p: 3, display: "flex", flexDirection: "column" }}>{preview}</Box>
          <Box sx={{ minHeight: 0, borderLeft: 1, borderColor: "divider" }}>{chat}</Box>
        </Box>
      ) : (
        <>
          <Box sx={{ height: "42%", flexShrink: 0, p: 1.5, display: "flex", flexDirection: "column" }}>{preview}</Box>
          <Tabs value={panel} onChange={(_, v) => setPanel(v)} variant="fullWidth" sx={{ borderTop: 1, borderBottom: 1, borderColor: "divider", flexShrink: 0 }}>
            <Tab value="controls" label="Controls" sx={{ textTransform: "none" }} />
            <Tab value="chat" label="Ask Claude" sx={{ textTransform: "none" }} />
          </Tabs>
          <Box sx={{ flex: 1, minHeight: 0, ...(panel === "controls" && scroll) }}>
            {panel === "controls" ? controls : chat}
          </Box>
        </>
      )}
    </Stack>
  );
}
