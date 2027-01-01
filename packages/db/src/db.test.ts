import { describe, expect, it } from 'vitest';
import { allowKeyRetrieval, DEFAULT_ROLES, hashPassword, parseDatabaseUrl, verifyPassword } from './index.js';

describe('parseDatabaseUrl', () => {
  it('reads host, port and credentials', () => {
    expect(parseDatabaseUrl('mysql://u:p%40ss@db:3307/bvsv')).toEqual({
      host: 'db',
      port: 3307,
      user: 'u',
      password: 'p@ss',
      database: 'bvsv',
    });
  });
  it('rejects other schemes', () => {
    expect(() => parseDatabaseUrl('postgres://x/y')).toThrow();
  });
});

describe('password', () => {
  it('verifies the right password only', async () => {
    const h = await hashPassword('correct-horse');
    expect(await verifyPassword('correct-horse', h)).toBe(true);
    expect(await verifyPassword('wrong-horse', h)).toBe(false);
  });
});

describe('DEFAULT_ROLES', () => {
  it('has unique codes and only the admin role holds "*"', () => {
    const codes = DEFAULT_ROLES.map((r) => r.code);
    expect(new Set(codes).size).toBe(codes.length);
    const wildcard = DEFAULT_ROLES.filter((r) => (r.permissions as readonly string[]).includes('*'));
    expect(wildcard.map((r) => r.code)).toEqual(['admin']);
  });
});

describe('allowKeyRetrieval', () => {
  it('is on for a local database only', () => {
    expect(allowKeyRetrieval('127.0.0.1')).toBe(true);
    expect(allowKeyRetrieval('localhost')).toBe(true);
    expect(allowKeyRetrieval('db.example.com')).toBe(false);
  });
});
