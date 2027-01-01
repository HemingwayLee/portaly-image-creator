import { useCallback, useEffect, useRef, useState } from "react";
import { api, applyEvent, newTurn, streamStudioMessage, watchTurn } from "../api";

const SAVE_DELAY = 400;
const UNDO_LIMIT = 50;
const UNDO_PAUSE = 600; // changes closer together than this (dragging a slider) are undone as one

const pick = (object, keys) => Object.fromEntries(keys.map((k) => [k, object[k]]));

function remember(key, id) {
  try {
    if (id) localStorage.setItem(key, String(id));
    else localStorage.removeItem(key);
  } catch {
    // Storage unavailable (private mode): the last project just isn't reopened.
  }
}
function recall(key) {
  try {
    return Number(localStorage.getItem(key)) || null;
  } catch {
    return null;
  }
}

/**
 * The open project of one studio tab: its settings (saved as they change, with undo) and its chat with Claude.
 * The user and Claude both change settings by sending only the fields that differ.
 */
export default function useProject(kind) {
  const storageKey = `studio.${kind}`;
  const [projects, setProjects] = useState([]);
  const [project, setProject] = useState(null);
  const [turns, setTurns] = useState([]);
  const [draft, setDraft] = useState(null); // the answer being written
  const [error, setError] = useState(null);
  const [undoStack, setUndoStack] = useState([]);

  const projectRef = useRef(null);
  const pending = useRef({}); // settings changed but not yet saved
  const saving = useRef(Promise.resolve()); // saves run one after another, so an older one can't land last
  const timer = useRef(null);
  const lastChange = useRef(0);
  const watching = useRef(null);

  const show = useCallback((next) => {
    projectRef.current = next;
    setProject(next);
  }, []);

  const refreshList = useCallback(async () => setProjects(await api.listProjects(kind)), [kind]);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const settings = pending.current;
    const id = projectRef.current?.id;
    pending.current = {};
    if (id && Object.keys(settings).length) {
      saving.current = saving.current
        .then(() => api.updateProject(id, { settings }))
        .catch((e) => setError(`Couldn't save: ${e.message}`));
    }
    return saving.current;
  }, []);

  const rememberForUndo = (settings) => {
    const now = Date.now();
    if (now - lastChange.current > UNDO_PAUSE) setUndoStack((s) => [...s.slice(1 - UNDO_LIMIT), settings]);
    lastChange.current = now;
  };

  const applyLocally = (patch) => {
    show({ ...projectRef.current, settings: { ...projectRef.current.settings, ...patch } });
  };

  const save = (patch) => {
    applyLocally(patch);
    pending.current = { ...pending.current, ...patch };
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY);
  };

  const change = (patch) => {
    rememberForUndo(projectRef.current.settings);
    save(patch);
  };

  const undo = () => {
    const previous = undoStack.at(-1);
    if (!previous) return;
    setUndoStack((s) => s.slice(0, -1));
    lastChange.current = 0;
    save(previous);
  };

  /** Claude changed some settings on the server: take those, keep everything else as it is here. */
  const pullSettings = async (id, keys) => {
    const { settings } = await api.getProject(id);
    if (projectRef.current?.id !== id) return;
    const fresh = pick(settings, keys.filter((k) => !(k in pending.current)));
    const current = projectRef.current.settings;
    if (Object.keys(fresh).every((k) => JSON.stringify(fresh[k]) === JSON.stringify(current[k]))) return;
    lastChange.current = 0; // always its own undo step
    rememberForUndo(current);
    lastChange.current = 0;
    applyLocally(fresh);
  };

  /** Show an answer as it's written. `run(handlers)` streams its events into `initial`. */
  const follow = async (id, initial, run) => {
    const controller = new AbortController();
    watching.current = controller;
    let turn = initial;
    setDraft(turn);
    try {
      await run({
        signal: controller.signal,
        onEvent: (event) => {
          if (controller.signal.aborted) return;
          if (event.type === "settings") pullSettings(id, event.keys).catch((e) => setError(e.message));
          turn = applyEvent(turn, event);
          setDraft(turn);
        },
      });
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message);
    }
    if (controller.signal.aborted) return;
    watching.current = null;
    setDraft(null);
    if (turn.id != null) setTurns((list) => [...list, turn]);
    else if (turn.turnId) open(id); // the stream broke before the answer was saved: ask the server
  };

  const close = () => {
    flush();
    watching.current?.abort();
    watching.current = null;
    setDraft(null);
    setTurns([]);
    setUndoStack([]);
    setError(null);
    show(null);
    remember(storageKey, null);
  };

  const open = async (id) => {
    close();
    try {
      await saving.current;
      const { turns: saved, ...opened } = await api.getProject(id);
      show(opened);
      remember(storageKey, id);
      const last = saved.at(-1);
      if (last?.status === "running") {
        setTurns(saved.slice(0, -1));
        follow(id, { ...newTurn(last.question, last.model), turnId: last.id }, (on) => watchTurn(last.id, on));
      } else setTurns(saved);
    } catch (e) {
      setError(e.message);
    }
  };

  const create = async (title, settings = {}) => {
    const created = await api.createProject({ kind, title: title.slice(0, 200) || "Untitled", settings });
    close();
    show(created);
    remember(storageKey, created.id);
    refreshList().catch(() => {});
    return created;
  };

  const remove = async () => {
    const { id } = projectRef.current;
    pending.current = {};
    close();
    try {
      await api.deleteProject(id);
    } catch (e) {
      setError(`Couldn't delete: ${e.message}`);
    }
    refreshList().catch(() => {});
  };

  const send = async (text, preview) => {
    const { id } = projectRef.current;
    setError(null);
    await flush(); // Claude reads the saved settings
    await follow(id, newTurn(text, ""), (on) => streamStudioMessage(id, text, preview, on));
  };

  const stop = () => {
    if (draft?.turnId) api.cancelTurn(draft.turnId).catch((e) => setError(`Couldn't stop: ${e.message}`));
  };

  useEffect(() => {
    refreshList().catch((e) => setError(`Cannot reach the API: ${e.message}`));
    const last = recall(storageKey);
    if (last) open(last);
    return () => watching.current?.abort();
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    projects, project, settings: project?.settings, turns, draft, error, setError,
    change, undo, canUndo: undoStack.length > 0, open, close, create, remove, send, stop,
  };
}

/** Loads a project's photos: {id: HTMLImageElement}, filled in as they arrive. */
export function useImages(projectId, ids) {
  const [images, setImages] = useState({});
  const key = ids.join(",");
  useEffect(() => {
    let current = true;
    for (const id of key ? key.split(",") : []) {
      const image = new Image();
      image.onload = () => current && setImages((all) => ({ ...all, [id]: image }));
      image.src = `/api/projects/${projectId}/photos/${id}`;
    }
    return () => {
      current = false;
    };
  }, [projectId, key]);
  return images;
}
