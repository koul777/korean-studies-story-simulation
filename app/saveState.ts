import { EVIDENCE, STORY } from "./story";
import type { StoryStats } from "./story";

export type SavePhase = "play" | "ending";
export type StoryFlags = Record<string, boolean>;
export type FlagPatch = Record<string, boolean | undefined>;
export type ChoiceHistoryItem = { nodeId: string; choiceId: string; label: string; next: string };

export type SaveData = {
  schemaVersion: number;
  contentVersion: string;
  phase: SavePhase;
  nodeId: string;
  stats: StoryStats;
  evidence: string[];
  history: string[];
  flags: StoryFlags;
  choiceHistory: ChoiceHistoryItem[];
  visitedNodes: string[];
};

export const SAVE_KEY = "korean-studies-strange-adventure-v2";
export const PREVIOUS_SAVE_KEY = `${SAVE_KEY}-previous`;
export const SOUND_KEY = "korean-studies-strange-adventure-sound";
/** 이만큼은 읽은 이야기만 따로 남긴다(첫 선택을 지난 정도). */
const PREVIOUS_SAVE_MIN_SCENES = 5;
export const SAVE_SCHEMA_VERSION = 3;
export const CONTENT_VERSION = "scene-art-branching-v1";
export const INITIAL_STATS: StoryStats = { insight: 1, empathy: 1, order: 1, bond: 0 };

function clampStat(value: number) {
  return Math.max(0, Math.min(9, value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function normalizeStat(value: unknown, fallback: number) {
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numeric) ? clampStat(Math.round(numeric)) : fallback;
}

function normalizeStats(value: unknown): StoryStats {
  const source = isRecord(value) ? value : {};
  return {
    insight: normalizeStat(source.insight, INITIAL_STATS.insight),
    empathy: normalizeStat(source.empathy, INITIAL_STATS.empathy),
    order: normalizeStat(source.order, INITIAL_STATS.order),
    bond: normalizeStat(source.bond, INITIAL_STATS.bond),
  };
}

function normalizeStringArray(value: unknown, allowed: (id: string) => boolean, limit = 80) {
  if (!Array.isArray(value)) return [];
  const unique = new Set<string>();
  value.forEach((item) => {
    if (typeof item === "string" && allowed(item)) unique.add(item);
  });
  return Array.from(unique).slice(-limit);
}

export function appendVisitedNode(current: string[], nodeId: string) {
  const withoutCurrent = current.filter((id) => id !== nodeId);
  return [...withoutCurrent.slice(-119), nodeId];
}

function normalizeFlags(value: unknown): StoryFlags {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, active]) => typeof active === "boolean")) as StoryFlags;
}

function normalizeChoiceHistory(value: unknown): ChoiceHistoryItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!isRecord(item) || typeof item.nodeId !== "string" || typeof item.choiceId !== "string") return [];
    return [{
      nodeId: item.nodeId,
      choiceId: item.choiceId,
      label: typeof item.label === "string" ? item.label : item.choiceId,
      next: typeof item.next === "string" ? item.next : "",
    }];
  }).slice(-80);
}

export function applyFlagPatch(flags: StoryFlags, patch?: FlagPatch) {
  if (!patch) return flags;
  const next = { ...flags };
  Object.entries(patch).forEach(([key, value]) => {
    if (value === undefined) {
      delete next[key];
    } else {
      next[key] = value;
    }
  });
  return next;
}

export function parseSaveData(raw: string | null): SaveData | null {
  try {
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed) || typeof parsed.nodeId !== "string" || !Object.hasOwn(STORY, parsed.nodeId)) return null;
    if (parsed.schemaVersion !== SAVE_SCHEMA_VERSION || parsed.contentVersion !== CONTENT_VERSION) return null;
    const node = STORY[parsed.nodeId];
    const phase: SavePhase = parsed.phase === "ending" && node.ending ? "ending" : "play";
    const history = normalizeStringArray(parsed.history, (id) => Object.hasOwn(STORY, id), 80);
    return {
      schemaVersion: SAVE_SCHEMA_VERSION,
      contentVersion: CONTENT_VERSION,
      phase,
      nodeId: parsed.nodeId,
      stats: normalizeStats(parsed.stats),
      evidence: normalizeStringArray(parsed.evidence, (id) => Object.hasOwn(EVIDENCE, id), 30),
      history,
      flags: normalizeFlags(parsed.flags),
      choiceHistory: normalizeChoiceHistory(parsed.choiceHistory),
      visitedNodes: appendVisitedNode(normalizeStringArray(parsed.visitedNodes, (id) => Object.hasOwn(STORY, id), 120), parsed.nodeId),
    };
  } catch {
    return null;
  }
}

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "getItem" | "setItem">;

// 쿠키와 사이트 데이터를 막은 브라우저는 localStorage를 부르기만 해도 오류를 낸다. 그때는 저장 기록이 없는 것으로 본다.
function readItem(key: string, storage?: ReadStorage) {
  try {
    return (storage ?? localStorage).getItem(key);
  } catch {
    return null;
  }
}

function writeItem(key: string, value: string, storage?: WriteStorage) {
  try {
    (storage ?? localStorage).setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function loadSaveFromStorage(storage?: ReadStorage) {
  return parseSaveData(readItem(SAVE_KEY, storage));
}

export function loadPreviousSave(storage?: ReadStorage) {
  return parseSaveData(readItem(PREVIOUS_SAVE_KEY, storage));
}

/** 새 이야기를 시작하기 전에 하던 이야기를 따로 남긴다. 방금 시작했거나 결말까지 본 이야기는 남기지 않는다. */
export function keepPreviousSave(storage?: WriteStorage): "kept" | "nothing" | "failed" {
  const save = loadSaveFromStorage(storage);
  if (!save || STORY[save.nodeId].ending || save.visitedNodes.length < PREVIOUS_SAVE_MIN_SCENES) return "nothing";
  return writeItem(PREVIOUS_SAVE_KEY, JSON.stringify(save), storage) ? "kept" : "failed";
}

/** 남겨 둔 이야기와 지금 이야기를 맞바꾼다. 어느 쪽도 사라지지 않는다. */
export function swapPreviousSave(storage?: WriteStorage) {
  const previous = loadPreviousSave(storage);
  if (!previous) return null;
  const current = readItem(SAVE_KEY, storage);
  if (current && !writeItem(PREVIOUS_SAVE_KEY, current, storage)) return null;
  writeItem(SAVE_KEY, JSON.stringify(previous), storage);
  return previous;
}

export function readSoundOn(storage?: ReadStorage) {
  return readItem(SOUND_KEY, storage) !== "off";
}

export function writeSoundOn(on: boolean, storage?: WriteStorage) {
  return writeItem(SOUND_KEY, on ? "on" : "off", storage);
}
