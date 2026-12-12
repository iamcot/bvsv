'use client';

import { Alert, Button, Card, Form, Input, Result, Typography } from 'antd';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';

/** Tự đăng ký: nhân viên đã có trong danh sách nhập, khớp SĐT + CCCD thì tạo tài khoản (chưa có vai trò). */
export function RegisterScreen() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  async function submit(v: { cccd?: string; phone?: string; password?: string; again?: string }) {
    const id = (v.cccd ?? '').replace(/\s/g, '');
    const ph = (v.phone ?? '').replace(/[\s.-]/g, '');
    const password = v.password ?? '';
    if (!/^(\d{9}|\d{12})$/.test(id)) return setError('CCCD gồm 12 số (hoặc CMND 9 số).');
    if (!/^\d{9,11}$/.test(ph)) return setError('Số điện thoại chưa đúng.');
    if (password.length < 8) return setError('Mật khẩu tối thiểu 8 ký tự.');
    if (password !== v.again) return setError('Hai mật khẩu chưa giống nhau.');
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cccd: id, phone: ph, password }),
      });
      const body = (await res.json().catch(() => ({}))) as { username?: string; message?: string | string[] };
      if (res.status === 201) setDone(body.username ?? ph);
      else if (res.status === 429) setError('Thử quá nhiều lần. Vui lòng quay lại sau ít phút.');
      else if (res.status < 500)
        setError(typeof body.message === 'string' ? body.message : 'Thông tin chưa hợp lệ.');
      else setError('Máy chủ đang lỗi. Vui lòng thử lại.');
    } catch {
      setError('Không kết nối được máy chủ. Vui lòng thử lại.');
    }
    setBusy(false);
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-8">
      <Card style={{ width: '100%', maxWidth: 420 }}>
        {done ? (
          <Result
            status="success"
            title="Đã tạo tài khoản"
            subTitle={
              <>
                Tên đăng nhập của bạn: <b>{done}</b>. Tài khoản chưa có quyền; quản lý sẽ cấp quyền sau, bạn
                vẫn đăng nhập được để xem trạng thái.
              </>
            }
            extra={
              <Link href="/dang-nhap">
                <Button type="primary">Đi tới đăng nhập</Button>
              </Link>
            }
          />
        ) : (
          <>
            <div
              style={{
                textAlign: 'center',
                marginBottom: 24,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
              }}
            >
              <Image src="/logo.png" alt="Bảo vệ Sao Vàng" width={64} height={64} priority />
              <Typography.Title level={3} style={{ margin: '12px 0 4px' }}>
                Đăng ký tài khoản
              </Typography.Title>
              <Typography.Text type="secondary">Dành cho nhân viên có trong danh sách</Typography.Text>
            </div>
            <Form layout="vertical" onFinish={(v) => void submit(v)} requiredMark={false} size="large">
              <Form.Item label="Số căn cước công dân" name="cccd">
                <Input inputMode="numeric" autoComplete="off" />
              </Form.Item>
              <Form.Item label="Số điện thoại (sẽ là tên đăng nhập)" name="phone">
                <Input inputMode="tel" autoComplete="tel" />
              </Form.Item>
              <Form.Item label="Mật khẩu (tối thiểu 8 ký tự)" name="password">
                <Input.Password autoComplete="new-password" />
              </Form.Item>
              <Form.Item label="Nhập lại mật khẩu" name="again">
                <Input.Password autoComplete="new-password" />
              </Form.Item>
              {error ? <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} /> : null}
              <Button type="primary" htmlType="submit" block loading={busy}>
                Tạo tài khoản
              </Button>
            </Form>
            <div style={{ textAlign: 'center', marginTop: 16 }}>
              <Typography.Text type="secondary">
                Đã có tài khoản? <Link href="/dang-nhap">Đăng nhập</Link>
              </Typography.Text>
            </div>
          </>
        )}
      </Card>
    </main>
  );
}
