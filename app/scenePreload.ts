import {
  EARLY_ROUTE_GATE_ROUTE,
  MID_ROUTE_GATE_ROUTE,
  ROUTE_BRIDGE_ROUTE,
  STORY,
  resolveEarlyRouteGate,
  resolveMidRouteGate,
  resolveRouteBridge,
  type StoryFlagState,
} from "./story";
import { resolveSceneArt } from "./sceneArt";

const ENDING_IDS = Object.values(STORY).filter((node) => node.ending).map((node) => node.id);

function destinations(nextId: string, flags: StoryFlagState) {
  if (nextId === "resolve") return ENDING_IDS;
  if (nextId === EARLY_ROUTE_GATE_ROUTE) return [resolveEarlyRouteGate(flags)];
  if (nextId === MID_ROUTE_GATE_ROUTE) return [resolveMidRouteGate(flags)];
  if (nextId === ROUTE_BRIDGE_ROUTE) return [resolveRouteBridge(flags)];
  return [nextId];
}

/** 지금 장면에서 depth번 안에 나올 수 있는 장면 그림을 가까운 순서로 돌려준다. */
export function upcomingSceneImages(nodeId: string, flags: StoryFlagState = {}, depth = 3) {
  const images = new Set<string>();
  const seen = new Set([nodeId]);
  let layer = [{ id: nodeId, flags }];
  for (let step = 0; step < depth; step += 1) {
    const next: typeof layer = [];
    for (const current of layer) {
      const node = STORY[current.id];
      if (!node) continue;
      const exits = node.choices
        ? node.choices.map((choice) => ({ next: choice.next, flags: { ...current.flags, ...choice.setFlags } }))
        : node.next ? [{ next: node.next, flags: { ...current.flags, ...node.setFlags } }] : [];
      for (const exit of exits) {
        for (const id of destinations(exit.next, exit.flags)) {
          if (!STORY[id] || seen.has(id)) continue;
          seen.add(id);
          images.add(resolveSceneArt(STORY[id], STORY[id].ending ? "ending" : "play").image);
          next.push({ id, flags: exit.flags });
        }
      }
    }
    layer = next;
  }
  return [...images];
}
