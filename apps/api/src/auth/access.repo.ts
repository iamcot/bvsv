import type { ScopeInput } from '@bvsv/shared';

export interface UserRecord {
  id: string;
  username: string;
  fullName: string;
  passwordHash: string;
  status: 'active' | 'locked';
  mustChangePassword: boolean;
}

/** Cổng dữ liệu cho auth + scope; bản Prisma ở prisma-access.repo.ts, bản bộ nhớ dùng trong test. */
export interface AccessRepo {
  findUserByUsername(username: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  recordLoginFailure(userId: string): Promise<void>;
  recordLoginSuccess(userId: string, at: Date): Promise<void>;
  /** `mustChange` true khi quản trị đặt mật khẩu hộ (người dùng phải đổi lại). */
  setPasswordHash(userId: string, hash: string, mustChange?: boolean): Promise<void>;
  /** true nếu thiết bị chưa có hoặc không bị thu hồi / thuộc người khác. */
  deviceUsable(deviceId: string, userId: string): Promise<boolean>;

  createSession(s: { id: string; userId: string; deviceId: string | null; expiresAt: Date }): Promise<void>;
  findSession(
    id: string,
  ): Promise<{ id: string; userId: string; deviceId: string | null; expiresAt: Date } | null>;
  /** true nếu xóa được đúng một dòng (chống dùng lại refresh token song song). */
  deleteSession(id: string): Promise<boolean>;
  /** Trả về id các phiên đã xóa. */
  deleteUserSessions(userId: string, exceptId?: string): Promise<string[]>;

  permissionsOf(userId: string): Promise<string[]>;
  scopeInputOf(userId: string, at: Date): Promise<ScopeInput>;
}

export const ACCESS_REPO = Symbol('ACCESS_REPO');
