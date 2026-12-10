import { defineConfig } from 'vitest/config';

// Tạo file xlsx và gọi DB có thể chậm khi máy bận (CI, chạy song song bằng turbo).
export default defineConfig({ test: { testTimeout: 30_000, hookTimeout: 30_000 } });
