'use client';

import { CameraOutlined } from '@ant-design/icons';
import { App, Button, Space } from 'antd';
import { useState } from 'react';
import { MAX_IMAGE_UPLOAD_BYTES } from '@bvsv/shared';
import { apiFetch, apiUpload } from '../../lib/auth';
import { readError } from '../../lib/use-api';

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
  const [pct, setPct] = useState<number | null>(null);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX_IMAGE_UPLOAD_BYTES)
      return void message.error(
        `Ảnh ${(f.size / 1048576).toFixed(1)} MB, vượt giới hạn ${MAX_IMAGE_UPLOAD_BYTES / 1048576} MB.`,
      );
    setBusy(true);
    setPct(0);
    try {
      const res = await apiUpload('/api/inspections/photo', f, {
        headers: { 'content-type': f.type || 'image/jpeg' },
        onProgress: setPct,
      });
      if (!res.ok) message.error(`Tải ảnh không được: ${await readError(res)}`);
      else onChange?.(((await res.json()) as { photoKey: string }).photoKey);
    } catch (e) {
      message.error(e instanceof Error ? e.message : 'Không kết nối được máy chủ.');
    } finally {
      setBusy(false);
      setPct(null);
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
          <CameraOutlined /> {busy ? (pct !== null && pct < 1 ? `Đang tải ${Math.round(pct * 100)}%` : 'Đang xử lý…') : value ? 'Đổi ảnh' : 'Chụp/chọn ảnh'}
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
