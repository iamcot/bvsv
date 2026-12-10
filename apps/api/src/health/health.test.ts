import { Test } from '@nestjs/testing';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { healthSchema } from '@bvsv/shared';
import { AppModule } from '../app.module.js';

process.env.JWT_SECRET ??= 'test-secret-test-secret-test-secret!!';

describe('GET /health', () => {
  it('returns ok in the shared health shape', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = moduleRef.createNestApplication();
    await app.init();
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(healthSchema.parse(res.body).service).toBe('api');
    await app.close();
  });
});
