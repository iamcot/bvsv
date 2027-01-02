'use client';

import { UploadOutlined } from '@ant-design/icons';
import { App, Alert, Button, Popconfirm, Space, Table, Upload } from 'antd';
import { apiFetch } from '../../lib/auth';
import { uploadDocument } from '../../lib/upload';
import { readError, sendJson, useApi } from '../../lib/use-api';

type Doc = {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  note: string | null;
  createdAt: string;
};

const size = (n: number) =>
  n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

/** Tài liệu đính kèm hợp đồng: bản scan hợp đồng, phụ lục, biên bản (PDF, ảnh JPEG/PNG). */
export function ContractDocuments({ id, canWrite }: { id: string; canWrite: boolean }) {
  const { message } = App.useApp();
  const list = useApi<Doc[]>(`/api/contracts/${id}/documents`);

  async function upload(f: File) {
    const key = 'upload-doc';
    const err = await uploadDocument(`/api/contracts/${id}/documents?name=${encodeURIComponent(f.name)}`, f, (p) =>
      message.open({
        key,
        type: 'loading',
        duration: 0,
        content: p >= 1 ? `${f.name}: đã gửi xong, đang xử lý…` : `Đang tải ${f.name}: ${Math.round(p * 100)}%`,
      }),
    );
    message.destroy(key);
    if (err) return void message.error(`Không tải được "${f.name}": ${err}`);
    message.success('Đã tải tài liệu');
    list.reload();
  }
  async function open(d: Doc) {
    const res = await apiFetch(`/api/contracts/${id}/documents/${d.id}`);
    if (!res.ok) return void message.error(await readError(res));
    window.open(URL.createObjectURL(await res.blob()), '_blank');
  }
  async function remove(d: Doc) {
    const err = await sendJson('DELETE', `/api/contracts/${id}/documents/${d.id}`);
    if (err) return void message.error(err);
    list.reload();
  }

  return (
    <>
      {list.error ? <Alert type="error" showIcon message={list.error} style={{ marginBottom: 12 }} /> : null}
      {canWrite ? (
        <Upload
          accept="application/pdf,image/jpeg,image/png"
          showUploadList={false}
          beforeUpload={(f) => {
            void upload(f);
            return false;
          }}
        >
          <Button icon={<UploadOutlined />} style={{ marginBottom: 12 }}>
            Tải tài liệu (PDF, ảnh)
          </Button>
        </Upload>
      ) : null}
      <Table<Doc>
        rowKey="id"
        size="small"
        pagination={false}
        loading={list.loading}
        dataSource={list.data ?? []}
        locale={{ emptyText: 'Chưa có tài liệu đính kèm' }}
        columns={[
          { title: 'Tên file', dataIndex: 'name' },
          { title: 'Dung lượng', align: 'right', render: (_, d) => size(d.sizeBytes) },
          { title: 'Ngày tải', render: (_, d) => new Date(d.createdAt).toLocaleDateString('vi-VN') },
          {
            title: '',
            render: (_, d) => (
              <Space>
                <Button type="link" onClick={() => void open(d)}>
                  Mở
                </Button>
                {canWrite ? (
                  <Popconfirm title="Gỡ tài liệu khỏi hợp đồng?" onConfirm={() => void remove(d)}>
                    <Button type="link" danger>
                      Gỡ
                    </Button>
                  </Popconfirm>
                ) : null}
              </Space>
            ),
          },
        ]}
      />
    </>
  );
}
