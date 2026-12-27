'use client';

import { Button, Drawer } from 'antd';
import type { ReactNode } from 'react';

/**
 * Khung chi tiết dùng chung: mọi nơi bấm vào dòng để xem/sửa đều mở drawer bên phải
 * (không dùng lẫn trang riêng và popup).
 */
export function DetailDrawer({
  title,
  onClose,
  children,
  width = 720,
  extra,
}: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  /** Số px, hoặc "100%" để mở hết chiều ngang. */
  width?: number | string;
  extra?: ReactNode;
}) {
  return (
    <Drawer
      open
      title={title}
      onClose={onClose}
      size={width}
      extra={extra}
      destroyOnHidden
      styles={{ body: { paddingTop: 16 } }}
    >
      {children}
    </Drawer>
  );
}

/** Thay cho antd Modal ở các form có nút Lưu/Hủy: cùng API (open, onCancel, onOk…) nhưng mở dạng drawer. */
export function FormDrawer({
  title,
  open,
  onCancel,
  onOk,
  okText = 'Lưu',
  cancelText = 'Hủy',
  confirmLoading,
  children,
  width = 560,
}: {
  title: ReactNode;
  open: boolean;
  onCancel: () => void;
  onOk: () => void;
  okText?: string;
  cancelText?: string;
  confirmLoading?: boolean;
  children: ReactNode;
  width?: number;
}) {
  return (
    <Drawer
      open={open}
      title={title}
      onClose={onCancel}
      size={width}
      destroyOnHidden
      footer={
        <div className="flex justify-end gap-2">
          <Button onClick={onCancel}>{cancelText}</Button>
          <Button type="primary" loading={confirmLoading} onClick={onOk}>
            {okText}
          </Button>
        </div>
      }
    >
      {children}
    </Drawer>
  );
}
