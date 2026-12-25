// 사용법: node scripts/make-webp.mjs make 90
// 게임 화면이 쓰는 큰 그림을 같은 크기의 WebP로 바꾼다. 원래 PNG·JPG는 그대로 둔다.
import { createRequire } from "node:module";
import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sharp = createRequire(join(root, "package.json"))("sharp");
const game = join(root, "public/game");
const list = [
  ...(await readdir(join(game, "scenes/generated"))).filter((f) => f.endsWith(".png")).map((f) => `scenes/generated/${f}`),
  ...(await readdir(join(game, "characters/poses"))).filter((f) => f.endsWith(".png")).map((f) => `characters/poses/${f}`),
  "reference/story-reference-1.jpg",
];
const target = (file) => file.replace(/\.(png|jpg)$/, ".webp");
const quality = Number(process.argv[3] || 86);

if (process.argv[2] === "make") {
  for (const file of list) await sharp(join(game, file)).webp({ quality, alphaQuality: 100, effort: 6, smartSubsample: true }).toFile(join(game, target(file)));
}

