// Chép WASM của MediaPipe (nhận diện góc mặt chạy ngay trên điện thoại) vào public/ để tự phục vụ, không phụ thuộc CDN.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const src = join(dirname(require.resolve('@mediapipe/tasks-vision')), 'wasm');
const dst = join(import.meta.dirname, '..', 'public', 'mediapipe');
mkdirSync(dst, { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) copyFileSync(join(src, f), join(dst, f));
