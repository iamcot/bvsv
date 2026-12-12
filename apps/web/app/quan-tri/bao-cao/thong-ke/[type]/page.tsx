'use client';

import { DownloadOutlined, PrinterOutlined } from '@ant-design/icons';
import { Alert, App, Button, Card, Switch, Table, Typography } from 'antd';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { RangeBar } from '../../../../../components/reports/range-bar';
import { PageHeader } from '../../../../../components/ui';
import { useWorkUnit } from '../../../../../components/work-unit';
import { addDays, fmtDate, todayVN, validRange } from '../../../../../lib/report';
import { fmtCell, fmtDelta, type TableColumn, type TableResult } from '../../../../../lib/report-tables';
import { downloadFile, useApi } from '../../../../../lib/use-api';

/** Một báo cáo dạng bảng: khoảng ngày, so sánh kỳ trước, xuất Excel, in PDF (hộp thoại in của trình duyệt). */
export default function ReportTablePage() {
  const { type } = useParams<{ type: string }>();
  const { message } = App.useApp();
  const { scoped } = useWorkUnit();
  const [from, setFrom] = useState(() => addDays(todayVN(), -29));
  const [to, setTo] = useState(todayVN);
  const [compare, setCompare] = useState(false);
  const qs = `from=${from}&to=${to}${compare ? '&compare=1' : ''}`;
  const res = useApi<TableResult>(validRange(from, to) ? scoped(`/api/report-tables/${type}?${qs}`) : null);
  const r = res.data;

  async function exportXlsx() {
    const err = await downloadFile(
      scoped(`/api/report-tables/${type}?${qs}&format=xlsx`),
      `bao-cao-${type}-${from}_${to}.xlsx`,
    );
    if (err) message.error(err);
  }

  const cell = (c: TableColumn, row: Record<string, string | number | null>) => {
    const v = row[c.key];
    if (!compare || !c.compare || r?.compare == null) return fmtCell(v, c.type);
    const prev = Number(row[`${c.key}Prev`] ?? 0);
    const d = fmtDelta(Number(v ?? 0), prev, c.type);
    return (
      <span>
        {fmtCell(v, c.type)}{' '}
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          (kỳ trước {fmtCell(prev, c.type)}, {d})
        </Typography.Text>
      </span>
    );
  };

  return (
    <>
      <PageHeader
        scoped
        title={r?.title ?? 'Báo cáo'}
        actions={
          <>
            <Link className="btn" href="/quan-tri/bao-cao/thong-ke">
              Tất cả báo cáo
            </Link>
            <Button icon={<PrinterOutlined />} onClick={() => window.print()}>
              In / lưu PDF
            </Button>
            <Button type="primary" icon={<DownloadOutlined />} onClick={() => void exportXlsx()}>
              Xuất Excel
            </Button>
          </>
        }
      />
      <RangeBar from={from} to={to} onChange={(a, b) => (setFrom(a), setTo(b))} />
      <div className="mb-3 flex items-center gap-2">
        <Switch checked={compare} onChange={setCompare} /> So sánh với kỳ liền trước
      </div>
      {res.error ? <Alert type="error" showIcon message={res.error} style={{ marginBottom: 16 }} /> : null}
      {r ? (
        <div id="report-print">
          <Card
            title={r.title}
            extra={
              <span>
                {fmtDate(r.from)} – {fmtDate(r.to)}
                {r.compare ? ` · so với ${fmtDate(r.compare.from)} – ${fmtDate(r.compare.to)}` : ''}
              </span>
            }
          >
            {r.note ? (
              <Typography.Paragraph type="secondary" style={{ fontSize: 13 }}>
                {r.note}
              </Typography.Paragraph>
            ) : null}
            <Table
              rowKey="key"
              size="middle"
              loading={res.loading}
              dataSource={r.rows}
              scroll={{ x: 'max-content' }}
              pagination={{ pageSize: 25, showSizeChanger: false, hideOnSinglePage: true }}
              locale={{ emptyText: 'Không có dữ liệu trong kỳ này.' }}
              summary={() =>
                r.rows.length && Object.keys(r.totals).length ? (
                  <Table.Summary.Row>
                    {r.columns.map((c, i) => (
                      <Table.Summary.Cell
                        key={c.key}
                        index={i}
                        align={c.type === 'text' ? undefined : 'right'}
                      >
                        <b>
                          {i === 0
                            ? 'Tổng cộng'
                            : r.totals[c.key] == null
                              ? ''
                              : cell(c, {
                                  key: 'total',
                                  [c.key]: r.totals[c.key] ?? 0,
                                  [`${c.key}Prev`]: r.totals[`${c.key}Prev`] ?? 0,
                                })}
                        </b>
                      </Table.Summary.Cell>
                    ))}
                  </Table.Summary.Row>
                ) : null
              }
              columns={r.columns.map((c) => ({
                title: c.label,
                dataIndex: c.key,
                align: c.type === 'text' ? undefined : ('right' as const),
                render: (_: unknown, row) => cell(c, row),
              }))}
            />
          </Card>
        </div>
      ) : null}
    </>
  );
}
