'use client';

import { CameraOutlined } from '@ant-design/icons';
import { App, Button, Space } from 'antd';
import { useState } from 'react';
import { apiFetch } from '../../lib/auth';

/** Mở ảnh đã tải (cần đăng nhập nên lấy qua fetch rồi mở bằng blob). */
export async function openPhoto(key: string): Promise<string | null> {
  const res = await apiFetch(`/api/inspections/photo/${key}`);
  if (!res.ok) return 'Không mở được ảnh.';
  window.open(URL.createObjectURL(await res.blob()), '_blank');
  return null;
}

/** Chọn/chụp một ảnh JPEG/PNG (tối đa 3 MB), tải lên và trả về khóa ảnh. Dùng như control của Form.Item. */
export function PhotoField({ value, onChange }: { value?: string; onChange?: (k?: string) => void }) {
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const res = await apiFetch('/api/inspections/photo', {
        method: 'POST',
        headers: { 'content-type': f.type || 'image/jpeg' },
        body: f,
      });
      if (!res.ok) message.error('Tải ảnh không được (JPEG/PNG, tối đa 3 MB).');
      else onChange?.(((await res.json()) as { photoKey: string }).photoKey);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Space size={4}>
      <label>
        <input
          type="file"
          accept="image/jpeg,image/png"
          capture="environment"
          style={{ display: 'none' }}
          onChange={(e) => void pick(e.target.files?.[0])}
        />
        <span className="ant-btn ant-btn-default ant-btn-sm" style={{ cursor: 'pointer' }}>
          <CameraOutlined /> {busy ? 'Đang tải…' : value ? 'Đổi ảnh' : 'Chụp/chọn ảnh'}
        </span>
      </label>
      {value ? (
        <Button size="small" type="link" onClick={() => void openPhoto(value)}>
          Xem ảnh
        </Button>
      ) : null}
    </Space>
  );
}
