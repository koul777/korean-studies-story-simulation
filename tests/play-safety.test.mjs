import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const root = new URL("../", import.meta.url);
const asUrl = (code) => `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;

async function compile(name, imports = {}) {
  const source = await readFile(new URL(`app/${name}.ts`, root), "utf8");
  let code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  for (const [from, to] of Object.entries(imports)) code = code.replaceAll(`"${from}"`, JSON.stringify(to));
  return asUrl(code);
}

const storyUrl = await compile("story");
const sceneArtUrl = await compile("sceneArt");
const { STORY, START_NODE } = await import(storyUrl);
const { SCENE_ART, resolveSceneArt } = await import(sceneArtUrl);
const save = await import(await compile("saveState", { "./story": storyUrl }));
const { upcomingSceneImages } = await import(await compile("scenePreload", { "./story": storyUrl, "./sceneArt": sceneArtUrl }));

function memoryStorage(initial = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => { items.set(key, value); },
  };
}

const blockedStorage = {
  getItem() { throw new Error("SecurityError"); },
  setItem() { throw new Error("SecurityError"); },
};

function makeSave(nodeId, scenes) {
  return JSON.stringify({
    schemaVersion: save.SAVE_SCHEMA_VERSION,
    contentVersion: save.CONTENT_VERSION,
    nodeId,
    stats: { insight: 3, empathy: 2, order: 4, bond: 1 },
    evidence: [],
    history: [],
    flags: {},
    choiceHistory: [],
    visitedNodes: Object.keys(STORY).slice(0, scenes),
  });
}

test("저장이 막힌 브라우저에서도 오류 없이 저장 기록이 없는 것으로 본다", () => {
  assert.equal(save.loadSaveFromStorage(blockedStorage), null);
  assert.equal(save.loadPreviousSave(blockedStorage), null);
  assert.equal(save.keepPreviousSave(blockedStorage), "nothing");
  assert.equal(save.swapPreviousSave(blockedStorage), null);
  assert.equal(save.readSoundOn(blockedStorage), true);
  assert.equal(save.writeSoundOn(false, blockedStorage), false);
  // Node에는 localStorage가 없다. 인자를 주지 않아도 오류가 나지 않아야 한다.
  assert.equal(save.loadSaveFromStorage(), null);
});

test("새 이야기를 시작해도 하던 이야기를 되찾을 수 있다", () => {
  const storage = memoryStorage({ [save.SAVE_KEY]: makeSave("c4_board_pre", 30) });
  assert.equal(save.keepPreviousSave(storage), "kept");
  storage.setItem(save.SAVE_KEY, makeSave(START_NODE, 1));

  // 방금 시작한 이야기로 다시 '새 이야기 시작'을 눌러도 남겨 둔 이야기를 덮어쓰지 않는다.
  assert.equal(save.keepPreviousSave(storage), "nothing");
  assert.equal(save.loadPreviousSave(storage).nodeId, "c4_board_pre");

  assert.equal(save.swapPreviousSave(storage).nodeId, "c4_board_pre");
  assert.equal(save.loadSaveFromStorage(storage).nodeId, "c4_board_pre");
  assert.equal(save.loadPreviousSave(storage).nodeId, START_NODE);
});

test("결말까지 본 이야기는 따로 남기지 않는다", () => {
  const storage = memoryStorage({ [save.SAVE_KEY]: makeSave("end_balanced", 60) });
  assert.equal(save.keepPreviousSave(storage), "nothing");
  assert.equal(storage.items.has(save.PREVIOUS_SAVE_KEY), false);
});

test("저장 공간이 모자라 따로 남기지 못하면 그 사실을 알린다", () => {
  const storage = memoryStorage({ [save.SAVE_KEY]: makeSave("c4_board_pre", 30) });
  storage.setItem = () => { throw new Error("QuotaExceededError"); };
  assert.equal(save.keepPreviousSave(storage), "failed");
  assert.equal(save.loadSaveFromStorage(storage).nodeId, "c4_board_pre");
});

test("소리를 끈 설정을 기억한다", () => {
  const storage = memoryStorage();
  assert.equal(save.readSoundOn(storage), true);
  save.writeSoundOn(false, storage);
  assert.equal(save.readSoundOn(storage), false);
  save.writeSoundOn(true, storage);
  assert.equal(save.readSoundOn(storage), true);
});

test("이야기에 없는 장면 이름이 적힌 저장 기록은 열지 않는다", () => {
  for (const nodeId of ["no_such_node", "constructor", "toString", "__proto__"]) {
    assert.equal(save.parseSaveData(makeSave(nodeId, 5)), null, nodeId);
  }
});

test("다음에 나올 장면 그림을 빠짐없이 미리 받는다", () => {
  for (const node of Object.values(STORY)) {
    const images = upcomingSceneImages(node.id, {}, 1);
    const direct = (node.choices?.map((choice) => choice.next) ?? [node.next]).filter((id) => STORY[id]);
    for (const id of direct) {
      const { image } = resolveSceneArt(STORY[id], STORY[id].ending ? "ending" : "play");
      assert.ok(images.includes(image), `${node.id} 다음 ${id}의 ${image}`);
    }
  }
  assert.ok(upcomingSceneImages(START_NODE, {}, 3).length <= 6);
  assert.deepEqual(upcomingSceneImages("no_such_node"), []);
});

test("장면 그림과 대신 쓸 그림, 원래 그림이 모두 있다", async () => {
  for (const art of Object.values(SCENE_ART)) {
    await access(new URL(`public${art.image}`, root));
    if (!art.image.endsWith(".webp")) continue;
    assert.ok(art.fallback, `${art.id}에 대신 쓸 그림이 없다`);
    await access(new URL(`public${art.fallback}`, root));
  }
});

test("오프닝 영상 사본이 있고, 다 받지 않아도 재생할 수 있는 차례로 담겨 있다", async () => {
  const game = await readFile(new URL("app/StoryGame.tsx", root), "utf8");
  const path = game.match(/const OPENING_VIDEO = "([^"]+)"/)?.[1];
  assert.ok(path, "OPENING_VIDEO가 없다");
  const head = (await readFile(new URL(`public${path}`, root))).subarray(0, 1_000_000).toString("latin1");
  assert.ok(head.includes("moov") && head.indexOf("moov") < head.indexOf("mdat"), "영상 정보(moov)가 앞에 있어야 한다");
});

test("선택지를 두 번 연달아 눌러도 두 번째 클릭은 받지 않는다", async () => {
  // 실제 클릭은 브라우저에서 따로 확인했다. 여기서는 두 단추가 같은 검사를 거치는지만 본다.
  const game = await readFile(new URL("app/StoryGame.tsx", root), "utf8");
  assert.equal(game.match(/if \(isSecondClickOfChoice\(event\)\) return;/g)?.length, 2);
});
