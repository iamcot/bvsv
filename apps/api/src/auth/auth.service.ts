import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  HttpException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { hashPassword, verifyPassword } from '@bvsv/db';
import { AUTH_CONFIG, type AuthConfig } from '../common/config.js';
import { ACCESS_REPO, type AccessRepo, type UserRecord } from './access.repo.js';
import { signJwt } from './jwt.js';
import { LoginThrottle } from './login-throttle.js';
import { SessionRevocations } from './session-revocations.js';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  user: { id: string; username: string; fullName: string };
  /** true: client phải chuyển tới màn đổi mật khẩu, mọi API khác trả 403 password_change_required. */
  mustChangePassword: boolean;
}

const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');
// Băm giả để thời gian phản hồi không lộ tài khoản có tồn tại hay không.
const DUMMY_HASH = 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64');

@Injectable()
export class AuthService {
  constructor(
    @Inject(ACCESS_REPO) private readonly repo: AccessRepo,
    @Inject(AUTH_CONFIG) private readonly cfg: AuthConfig,
    private readonly throttle: LoginThrottle,
    private readonly revoked: SessionRevocations,
  ) {}

  private async issue(user: UserRecord, deviceId: string | null, now: Date): Promise<TokenPair> {
    const refreshToken = randomBytes(32).toString('base64url');
    const sid = sha256(refreshToken);
    await this.repo.createSession({
      id: sid,
      userId: user.id,
      deviceId,
      expiresAt: new Date(now.getTime() + this.cfg.refreshTtlSec * 1000),
    });
    const iat = Math.floor(now.getTime() / 1000);
    const exp = iat + this.cfg.accessTtlSec;
    return {
      accessToken: signJwt({ sub: user.id, sid, iat, exp }, this.cfg.jwtSecret),
      refreshToken,
      accessExpiresAt: new Date(exp * 1000).toISOString(),
      user: { id: user.id, username: user.username, fullName: user.fullName },
      mustChangePassword: user.mustChangePassword,
    };
  }

  async login(
    username: string,
    password: string,
    deviceId: string | null,
    now = new Date(),
  ): Promise<TokenPair> {
    const name = username.trim().toLowerCase();
    const wait = await this.throttle.lockedFor(name);
    if (wait > 0) {
      throw new HttpException(
        { message: 'Tài khoản tạm khóa do đăng nhập sai nhiều lần', retryAfterSec: wait },
        429,
      );
    }
    const user = await this.repo.findUserByUsername(name);
    const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) {
      await this.throttle.fail(name);
      if (user) await this.repo.recordLoginFailure(user.id);
      throw new UnauthorizedException('Sai tên đăng nhập hoặc mật khẩu');
    }
    if (user.status !== 'active') throw new UnauthorizedException('Tài khoản đã bị khóa');
    if (deviceId && !(await this.repo.deviceUsable(deviceId, user.id))) {
      throw new UnauthorizedException('Thiết bị không được phép');
    }
    await this.throttle.clear(name);
    await this.repo.recordLoginSuccess(user.id, now);
    return this.issue(user, deviceId, now);
  }

  /** Xoay refresh token: token cũ chỉ dùng được một lần. */
  async refresh(refreshToken: string, now = new Date()): Promise<TokenPair> {
    const sid = sha256(refreshToken);
    const session = await this.repo.findSession(sid);
    if (!session) throw new UnauthorizedException('Phiên không hợp lệ');
    if (session.expiresAt <= now) {
      await this.repo.deleteSession(sid);
      throw new UnauthorizedException('Phiên đã hết hạn');
    }
    const user = await this.repo.findUserById(session.userId);
    if (!user || user.status !== 'active') {
      await this.repo.deleteSession(sid);
      throw new UnauthorizedException('Tài khoản đã bị khóa');
    }
    if (!(await this.repo.deleteSession(sid))) throw new UnauthorizedException('Phiên không hợp lệ');
    await this.revoked.revoke(sid, this.cfg.accessTtlSec);
    return this.issue(user, session.deviceId, now);
  }

  async logout(sid: string): Promise<void> {
    await this.repo.deleteSession(sid);
    await this.revoked.revoke(sid, this.cfg.accessTtlSec);
  }

  async changePassword(userId: string, currentSid: string, oldPw: string, newPw: string): Promise<void> {
    if (oldPw === newPw) throw new BadRequestException('Mật khẩu mới phải khác mật khẩu hiện tại');
    const user = await this.repo.findUserById(userId);
    if (!user || !(await verifyPassword(oldPw, user.passwordHash))) {
      throw new UnauthorizedException('Mật khẩu hiện tại không đúng');
    }
    await this.repo.setPasswordHash(userId, await hashPassword(newPw), false);
    for (const sid of await this.repo.deleteUserSessions(userId, currentSid)) {
      await this.revoked.revoke(sid, this.cfg.accessTtlSec);
    }
  }
}
