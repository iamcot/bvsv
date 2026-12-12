'use client';

import { Select } from 'antd';
import { useApi } from '../../lib/use-api';

/** Chọn mục tiêu trong phạm vi quyền của người dùng. Dùng như control của Form.Item. */
export function SiteSelect({ value, onChange }: { value?: string; onChange?: (v: string) => void }) {
  const sites = useApi<{ items: { id: string; code: string; name: string }[] }>(
    '/api/sites?pageSize=200&isActive=true',
  );
  return (
    <Select
      showSearch
      optionFilterProp="label"
      placeholder="Chọn mục tiêu"
      value={value}
      onChange={onChange}
      options={(sites.data?.items ?? []).map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }))}
    />
  );
}
