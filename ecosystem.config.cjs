// Demo/chạy thật bằng pm2: `pm2 start ecosystem.config.cjs`. Xem docs/ops/imac-demo-setup.md.
// API và worker đọc biến môi trường từ .env ở thư mục gốc. Cổng khác Sugami (web 3100, api 4100).
const root = __dirname;
const node = (name, dir, extra = {}) => ({
  name,
  cwd: `${root}/apps/${dir}`,
  script: 'dist/main.js',
  node_args: `--env-file=${root}/.env`,
  env: { NODE_ENV: 'production' },
  autorestart: true,
  exp_backoff_restart_delay: 500,
  max_memory_restart: '700M',
  ...extra,
});

module.exports = {
  apps: [
    node('bvsv-api', 'api'),
    node('bvsv-worker', 'worker'),
    // Nhận diện khuôn mặt (Python venv ở services/face/.venv, xem services/face/README.md). Cổng nội bộ 8100.
    {
      name: 'bvsv-face',
      cwd: `${root}/services/face`,
      script: 'run.sh',
      interpreter: 'bash',
      env: { FACE_THREADS: '2' },
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      max_memory_restart: '1200M',
    },
    // Sao lưu hằng đêm 02:30 (giờ máy). Chạy xong thì thoát, pm2 chỉ khởi động lại theo lịch; kết quả ở màn
    // Quản trị > Sao lưu dữ liệu. Khôi phục: docs/ops/sao-luu-khoi-phuc.md.
    {
      name: 'bvsv-backup',
      cwd: root,
      script: 'scripts/backup.sh',
      interpreter: 'bash',
      args: '--tag scheduled',
      cron_restart: '30 2 * * *',
      autorestart: false,
    },
    {
      name: 'bvsv-web',
      cwd: `${root}/apps/web`,
      script: 'node_modules/next/dist/bin/next',
      args: 'start --port 3100',
      env: { NODE_ENV: 'production' },
      autorestart: true,
      exp_backoff_restart_delay: 500,
      max_memory_restart: '700M',
    },
  ],
};
