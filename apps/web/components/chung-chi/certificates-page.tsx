'use client';

import { Alert, Tabs, Typography } from 'antd';
import { useState } from 'react';
import { useBadgeTab, withCount } from '../badges';
import { useAuth } from '../auth-provider';
import { useApi } from '../../lib/use-api';
import { CertificatesTab } from './certificates-tab';
import { CoursesTab } from './courses-tab';
import type { CertType } from './types';
import { TypesTab } from './types-tab';

export type CertTab = 'chung-chi' | 'han' | 'khoa' | 'loai';

/** Hồ sơ chứng chỉ, theo dõi hạn, kế hoạch và kết quả đào tạo (D5). Mỗi mục menu mở cùng màn với tab khác nhau. */
export function CertificatesPage({ initial = 'chung-chi' }: { initial?: CertTab }) {
  const { can } = useAuth();
  const [tab, setTab] = useState<CertTab>(initial);
  const nExpiring = useBadgeTab('expiring');
  const nCourse = useBadgeTab('noAttendee');
  const types = useApi<CertType[]>('/api/certificate-types');
  if (!can('people.read')) return <Alert type="warning" showIcon message="Bạn chưa có quyền xem mục này." />;
  const list = types.data ?? [];
  return (
    <>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        Chứng chỉ và đào tạo
      </Typography.Title>
      <Typography.Paragraph type="secondary">
        Chứng chỉ nghiệp vụ bảo vệ, PCCC, sơ cấp cứu có ngày hết hạn; nhắc trước 90, 60 và 30 ngày. Khóa đào
        tạo có danh sách người dự, người đạt được cấp chứng chỉ tự động.
      </Typography.Paragraph>
      <Tabs
        activeKey={tab}
        onChange={(k) => setTab(k as CertTab)}
        destroyOnHidden
        items={[
          { key: 'chung-chi', label: 'Chứng chỉ', children: <CertificatesTab types={list} /> },
          {
            key: 'han',
            label: withCount('Theo dõi thời hạn', nExpiring),
            children: <CertificatesTab expiringOnly types={list} />,
          },
          { key: 'khoa', label: withCount('Khóa đào tạo', nCourse), children: <CoursesTab types={list} /> },
          { key: 'loai', label: 'Loại chứng chỉ', children: <TypesTab types={list} reload={types.reload} /> },
        ]}
      />
    </>
  );
}
