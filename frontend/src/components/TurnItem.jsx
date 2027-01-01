import { useState } from "react";
import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import CheckIcon from "@mui/icons-material/Check";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import Markdown from "./Markdown";
import ToolCall from "./ToolCall";

function Question({ text }) {
  return (
    <Stack sx={{ alignItems: "flex-end", my: 2 }}>
      <Box
        sx={{
          maxWidth: "80%",
          bgcolor: "action.selected",
          px: 2,
          py: 1.25,
          borderRadius: 3,
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
        }}
      >
        {text}
      </Box>
    </Stack>
  );
}

/** Copies the answer's Markdown to the clipboard and briefly shows the result. */
function CopyButton({ text }) {
  const [result, setResult] = useState(null); // null | "Copied" | "Couldn't copy"

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setResult("Copied");
    } catch {
      setResult("Couldn't copy");
    }
    setTimeout(() => setResult(null), 2000);
  };

  return (
    <Button
      size="small"
      onClick={copy}
      startIcon={result === "Copied" ? <CheckIcon /> : <ContentCopyIcon />}
      sx={{ color: "text.secondary", textTransform: "none", minWidth: 0, px: 1 }}
    >
      {result ?? "Copy"}
    </Button>
  );
}

export default function TurnItem({ turn, streaming = false }) {
  const results = Object.fromEntries(
    turn.activity.filter((b) => b.type === "tool_result").map((b) => [b.tool_use_id, b])
  );
  const tools = turn.activity.filter((b) => b.type === "tool_use");

  return (
    <>
      <Question text={turn.question} />
      <Box sx={{ my: 2 }}>
        {tools.map((tool) => (
          <ToolCall key={tool.id} tool={tool} result={results[tool.id]} running={streaming} />
        ))}
        {turn.content && <Markdown>{turn.content}</Markdown>}
        {streaming && !turn.content && tools.length === 0 && (
          <Typography color="text.secondary">Thinking…</Typography>
        )}
        {turn.error && (
          <Alert severity="error" sx={{ my: 1, whiteSpace: "pre-wrap" }}>
            {turn.error}
          </Alert>
        )}
        {turn.status === "stopped" && !streaming && (
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
            Stopped
          </Typography>
        )}
        {!streaming && (
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", mt: 1, ml: -1 }}>
            {turn.content && <CopyButton text={turn.content} />}
            {turn.cost_usd != null && (
              <Typography variant="caption" color="text.disabled">
                ${turn.cost_usd.toFixed(4)}
              </Typography>
            )}
          </Stack>
        )}
      </Box>
    </>
  );
}
