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
