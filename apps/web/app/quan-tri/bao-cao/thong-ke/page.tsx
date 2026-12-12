'use client';

import { Alert, Card, Col, Row, Tag, Typography } from 'antd';
import Link from 'next/link';
import { PageHeader } from '../../../../components/ui';
import { useApi } from '../../../../lib/use-api';
import type { Catalog } from '../../../../lib/report-tables';

/** Danh mục báo cáo bắt buộc của đề án: mở từng báo cáo, hoặc xem mục "Sắp có" và lý do. */
export default function ReportCatalogPage() {
  const cat = useApi<Catalog>('/api/report-tables');
  const groups = [...new Set((cat.data?.reports ?? []).map((r) => r.group))];
  return (
    <>
      <PageHeader
        title="Báo cáo thống kê"
        sub="Mỗi báo cáo lọc theo phạm vi quyền của bạn, so sánh với kỳ trước, xuất Excel và in PDF."
      />
      {cat.error ? <Alert type="error" showIcon message={cat.error} style={{ marginBottom: 16 }} /> : null}
      {groups.map((g) => (
        <div key={g} style={{ marginBottom: 16 }}>
          <Typography.Title level={5}>{g}</Typography.Title>
          <Row gutter={[16, 16]}>
            {cat.data?.reports
              .filter((r) => r.group === g)
              .map((r) => (
                <Col key={r.type} xs={24} md={12} xl={8}>
                  <Link href={`/quan-tri/bao-cao/thong-ke/${r.type}`}>
                    <Card hoverable size="small" title={r.title}>
                      <Typography.Text type="secondary">{r.description}</Typography.Text>
                    </Card>
                  </Link>
                </Col>
              ))}
          </Row>
        </div>
      ))}
      {cat.data?.comingSoon.length ? (
        <>
          <Typography.Title level={5}>Sắp có</Typography.Title>
          <Row gutter={[16, 16]}>
            {cat.data.comingSoon.map((r) => (
              <Col key={r.type} xs={24} md={12} xl={8}>
                <Card size="small" title={r.title} extra={<Tag>Sắp có</Tag>}>
                  <Typography.Text type="secondary">{r.reason}</Typography.Text>
                </Card>
              </Col>
            ))}
          </Row>
        </>
      ) : null}
    </>
  );
}
