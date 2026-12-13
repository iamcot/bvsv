'use client';

import { SitePicker } from '../site-picker';

/** Chọn mục tiêu trong phạm vi quyền của người dùng (tìm phía máy chủ). Dùng như control của Form.Item. */
export function SiteSelect({ value, onChange }: { value?: string; onChange?: (v: string) => void }) {
  return <SitePicker value={value} onChange={onChange} placeholder="Chọn mục tiêu" />;
}
