import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function prepareModel(path, url, digest, extract) {
  let bytes;
  try {
    bytes = await readFile(path);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (bytes && hash(bytes) === digest) return;
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(
      "Download failed for " + path + " (" + response.status + ")",
    );
  bytes = Buffer.from(await response.arrayBuffer());
  if (extract) bytes = extract(bytes);
  if (hash(bytes) !== digest) throw new Error("Checksum mismatch for " + path);
  await writeFile(path, bytes);
}
await mkdir("public", { recursive: true });
await prepareModel(
  "public/food.tflite",
  "https://www.kaggle.com/api/v1/models/google/aiy/tfLite/vision-classifier-food-v1/1/download",
  "03dd6d9129501f97be00775d9e17b5d9ad13be730149352adb8f4ca953b7a650",
  (input) =>
    execFileSync("tar", ["-xzOf", "-", "1.tflite"], {
      input,
      maxBuffer: 32 * 1024 * 1024,
    }),
);
await prepareModel(
  "public/pose.task",
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
  "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a",
);
await prepareModel(
  "public/voice-en-0.15.tar.gz",
  "https://ccoreilly.github.io/vosk-browser/models/vosk-model-small-en-us-0.15.tar.gz",
  "f0b24bb92a48ca575b6a96500d6b543f0f079c573dfe85bbe16001fc0404e1d8",
);
await cp("node_modules/@mediapipe/tasks-vision/wasm", "public/wasm", {
  recursive: true,
});

await cp("node_modules/@ffmpeg/core/dist/umd", "public/codec", {
  recursive: true,
});
