import { useEffect, useRef } from "react";
import { Alert, Box, Chip, Stack, Typography } from "@mui/material";
import Composer from "../components/Composer";
import Markdown from "../components/Markdown";

const TOOL_LABELS = {
  update_design: "Changed the design",
  draw_character: "Drew the character",
  edit_character: "Touched up the character",
  propose_directions: "Proposed three directions",
};

function StudioTurn({ turn, streaming }) {
  const failed = new Set(turn.activity.filter((e) => e.type === "tool_result" && e.is_error).map((e) => e.tool_use_id));
  const tools = turn.activity.filter((e) => e.type === "tool_use");
  return (
    <Box sx={{ mb: 2.5 }}>
      <Box sx={{ bgcolor: "action.selected", px: 1.5, py: 1, borderRadius: 2, mb: 1, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
        {turn.question}
      </Box>
      {tools.map((t) => (
        <Typography key={t.id} variant="caption" color="text.secondary" sx={{ display: "block" }}>
          {failed.has(t.id) ? "↻ Tried a change that didn't work" : `✓ ${TOOL_LABELS[t.name.split("__").at(-1)] ?? t.name}`}
        </Typography>
      ))}
      {turn.content && <Markdown>{turn.content}</Markdown>}
      {streaming && <Typography color="text.secondary">Working…</Typography>}
      {turn.error && (
        <Alert severity="error" sx={{ mt: 1, wordBreak: "break-word" }}>
          {turn.error}
        </Alert>
      )}
      {turn.status === "stopped" && !streaming && (
        <Typography variant="caption" color="text.secondary">
          Stopped
        </Typography>
      )}
    </Box>
  );
}

/** The chat beside a design. `suggestions` is {label: message}; a message may be the same as its label. */
export default function StudioChat({ turns, draft, suggestions, onSend, onStop }) {
  const bottom = useRef(null);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [turns, draft]);

  return (
    <Stack sx={{ height: "100%", minHeight: 0 }}>
      <Box sx={{ flex: 1, overflowY: "auto", p: 2, minHeight: 0 }}>
        {turns.length === 0 && !draft && (
          <Typography variant="body2" color="text.secondary">
            Ask Claude to change the design in your own words. Your photo and the preview are sent to Anthropic when
            you send a message, and not before.
          </Typography>
        )}
        {turns.map((t) => (
          <StudioTurn key={t.id} turn={t} />
        ))}
        {draft && <StudioTurn turn={draft} streaming />}
        <div ref={bottom} />
      </Box>
      <Box sx={{ p: 1.5, pt: 0 }}>
        <Stack direction="row" useFlexGap spacing={0.75} sx={{ flexWrap: "wrap", mb: 1 }}>
          {Object.entries(suggestions).map(([label, message]) => (
            <Chip key={label} size="small" variant="outlined" label={label} disabled={!!draft} onClick={() => onSend(message)} />
          ))}
        </Stack>
        <Composer onSend={onSend} onStop={onStop} streaming={!!draft} placeholder="Ask Claude" />
      </Box>
    </Stack>
  );
}
