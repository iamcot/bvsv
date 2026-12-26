'use client';

import { Alert, Button, Card, Form, Input, Typography } from 'antd';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError, fetchMe, isAdminUser, login } from '../../lib/auth';
import { BrandName } from '../brand-name';
import { ServerClock } from './server-clock';

/** Đăng nhập: antd mặc định, nền trắng xám nhạt, màu chủ đạo xanh #1677ff (theo theme ở AntdProvider). */
export function LoginScreen({ serverNow }: { serverNow: number }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(v: { username?: string; password?: string }) {
    const username = (v.username ?? '').trim();
    const password = v.password ?? '';
    if (!username || !password) return setError('Vui lòng nhập tên đăng nhập và mật khẩu.');
    setError('');
    setBusy(true);
    try {
      await login(username, password);
      let admin = false;
      try {
        admin = isAdminUser((await fetchMe()).permissions);
      } catch {
        /* không đọc được quyền thì vào trang điểm danh; trang tự kiểm tra lại */
      }
      // Trên điện thoại vào thẳng trang chấm công (khối quản trị mở bằng nút "Quản trị").
      router.replace(admin && window.innerWidth >= 768 ? '/quan-tri/tong-quan' : '/');
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        const min = Math.ceil((err.retryAfterSec ?? 900) / 60);
        setError(`Đăng nhập sai nhiều lần, tài khoản tạm khóa khoảng ${min} phút.`);
      } else if (err instanceof ApiError && err.status < 500) {
        setError(err.message);
      } else {
        setError('Không kết nối được máy chủ. Vui lòng thử lại.');
      }
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-8">
      <Card style={{ width: '100%', maxWidth: 400 }}>
        <div
          style={{
            textAlign: 'center',
            marginBottom: 24,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          <Image src="/logo.png" alt="" width={72} height={72} priority />
          <div style={{ marginTop: 12 }}>
            <BrandName stacked />
          </div>
        </div>
        <Form layout="vertical" onFinish={(v) => void submit(v)} requiredMark={false} size="large">
          <Form.Item label="Tên đăng nhập" name="username">
            <Input autoComplete="username" autoFocus />
          </Form.Item>
          <Form.Item label="Mật khẩu" name="password">
            <Input.Password autoComplete="current-password" />
          </Form.Item>
          {error ? <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} /> : null}
          <Button type="primary" htmlType="submit" block loading={busy}>
            Đăng nhập
          </Button>
        </Form>
        <div style={{ textAlign: 'center', marginTop: 16 }}>
          <Typography.Paragraph type="secondary" style={{ marginBottom: 4 }}>
            Quên mật khẩu? Liên hệ quản trị hệ thống.
          </Typography.Paragraph>
          <Typography.Text type="secondary">
            Chưa có tài khoản? <Link href="/dang-ky">Đăng ký bằng số điện thoại và CCCD</Link>
          </Typography.Text>
        </div>
      </Card>
      <Typography.Text type="secondary" style={{ marginTop: 16, fontSize: 12, textAlign: 'center' }}>
        <ServerClock serverNow={serverNow} /> · Phiên đăng nhập được ghi nhật ký
      </Typography.Text>
    </main>
  );
}
