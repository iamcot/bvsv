'use client';

import { DownloadOutlined, InboxOutlined } from '@ant-design/icons';
import { Alert, App, Button, Card, Space, Table, Tag, Typography, Upload } from 'antd';
import { useState } from 'react';
import { useAuth } from '../../../../components/auth-provider';
import { apiFetch } from '../../../../lib/auth';
import { downloadFile, readError } from '../../../../lib/use-api';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
type Result = { number: string; lines: number; ok: boolean; id?: string; errors: string[] };

/** Nhập hợp đồng từ Excel: xem trước từng hợp đồng rồi mới ghi; hợp đồng lỗi bị bỏ qua. */
export default function ContractImportPage() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<Result[] | null>(null);
  const [committed, setCommitted] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!can('contracts.write'))
    return <Alert type="warning" showIcon message="Bạn chưa có quyền nhập hợp đồng." />;

  async function send(f: File, commit: boolean) {
    setBusy(true);
    try {
      const res = await apiFetch(`/api/contracts/import${commit ? '?commit=1' : ''}`, {
        method: 'POST',
        headers: { 'content-type': XLSX },
        body: f,
      });
      if (!res.ok) return void message.error(await readError(res));
      const b = (await res.json()) as { contracts: Result[] };
      setRows(b.contracts);
      setCommitted(commit);
      if (commit) message.success(`Đã ghi ${b.contracts.filter((c) => c.ok).length} hợp đồng`);
    } finally {
      setBusy(false);
    }
  }

  const okCount = rows?.filter((r) => r.ok).length ?? 0;
  return (
    <>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        Nhập hợp đồng từ Excel
      </Typography.Title>
      <Card style={{ marginBottom: 16 }}>
        <Space direction="vertical" style={{ width: '100%' }} size="middle">
          <Typography.Text>
            Mỗi dòng Excel là một dòng dịch vụ; các dòng cùng số hợp đồng gộp thành một hợp đồng. Hệ thống xem
            trước, chỉ ghi khi anh/chị bấm "Ghi vào hệ thống".
          </Typography.Text>
          <Button
            icon={<DownloadOutlined />}
            onClick={async () => {
              const err = await downloadFile('/api/contracts/import-template', 'mau-nhap-hop-dong.xlsx');
              if (err) message.error(err);
            }}
          >
            Tải file mẫu
          </Button>
          <Upload.Dragger
            accept=".xlsx"
            maxCount={1}
            showUploadList={{ showRemoveIcon: false }}
            beforeUpload={(f) => {
              setFile(f);
              void send(f, false);
              return false;
            }}
          >
            <p className="ant-upload-drag-icon">
              <InboxOutlined />
            </p>
            <p>Kéo file .xlsx vào đây hoặc bấm để chọn</p>
          </Upload.Dragger>
        </Space>
      </Card>
      {rows ? (
        <Card
          title={committed ? 'Kết quả ghi' : 'Xem trước'}
          extra={
            !committed && file ? (
              <Button type="primary" disabled={!okCount} loading={busy} onClick={() => void send(file, true)}>
                Ghi vào hệ thống ({okCount} hợp đồng)
              </Button>
            ) : null
          }
        >
          <Table<Result>
            rowKey="number"
            size="middle"
            pagination={false}
            dataSource={rows}
            columns={[
              { title: 'Số hợp đồng', dataIndex: 'number' },
              { title: 'Số dòng', dataIndex: 'lines', align: 'right' },
              {
                title: 'Kết quả',
                render: (_, r) =>
                  r.ok ? (
                    <Tag color="green">{committed ? 'Đã ghi' : 'Hợp lệ'}</Tag>
                  ) : (
                    <Tag color="red">Lỗi</Tag>
                  ),
              },
              { title: 'Chi tiết', render: (_, r) => r.errors.map((e) => <div key={e}>{e}</div>) },
            ]}
          />
        </Card>
      ) : null}
    </>
  );
}
