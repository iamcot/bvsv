import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './common/app-setup.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  // Sau Cloudflare Tunnel / reverse proxy: tin proxy đầu tiên cho req.ip.
  (app.getHttpAdapter().getInstance() as { set: (k: string, v: unknown) => void }).set('trust proxy', 1);
  configureApp(app);
  app.setGlobalPrefix('api', { exclude: ['health'] });
  app.enableShutdownHooks();
  const port = Number(process.env.API_PORT ?? 4000);
  await app.listen(port);
  console.log(`BVSV API listening on http://localhost:${port}`);
}

void bootstrap();
