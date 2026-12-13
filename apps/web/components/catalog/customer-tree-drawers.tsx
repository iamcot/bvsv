'use client';

import { Alert, App, Button, Table, Tag } from 'antd';
import Link from 'next/link';
import { here, link } from '../../lib/return-to';
import { useState, type FormEvent } from 'react';
import { STATUS_TAG, fmtDate, vnd, type ContractRow } from '../../lib/contracts';
import { useAuth } from '../auth-provider';
import { postJson, sendJson, useApi } from '../../lib/use-api';
import { ContractDetail } from '../detail/contract-detail';
import { DetailDrawer } from '../detail-drawer';
import { Field, FormActions, FormError, Modal } from '../form';

/** Hợp đồng của một khách hoặc một chi nhánh khách trên cây; bấm một hợp đồng để mở chi tiết. */
export function TreeContractsDrawer({
  customerId,
  branchId,
  title,
  onClose,
}: {
  customerId: string;
  branchId?: string;
  title: string;
  onClose: () => void;
}) {
  const list = useApi<{ items: ContractRow[] }>(`/api/contracts?customerId=${customerId}&pageSize=100`);
  const [openId, setOpenId] = useState<string | null>(null);
  const rows = (list.data?.items ?? []).filter((c) => !branchId || c.customerBranch?.id === branchId);
  return (
    <>
      <DetailDrawer title={`Hợp đồng: ${title}`} width={760} onClose={onClose}>
        {list.error ? <Alert type="error" showIcon message={list.error} /> : null}
        <Table
          size="small"
          rowKey="id"
          loading={list.loading}
          pagination={false}
          dataSource={rows}
          onRow={(r) => ({ onClick: () => setOpenId(r.id), style: { cursor: 'pointer' } })}
          locale={{ emptyText: 'Chưa có hợp đồng.' }}
          columns={[
            { title: 'Số hợp đồng', dataIndex: 'number' },
            {
              title: 'Trạng thái',
              dataIndex: 'displayStatus',
              render: (s: string) => <Tag color={STATUS_TAG[s]?.color}>{STATUS_TAG[s]?.label ?? s}</Tag>,
            },
            { title: 'Hết hạn', dataIndex: 'endDate', render: fmtDate },
            {
              title: 'Giá trị / tháng',
              render: (_: unknown, r: ContractRow) => vnd(r.value.monthlyExVat),
              align: 'right',
            },
          ]}
        />
        <p className="mt-3 text-xs text-muted">
          Thêm hoặc xóa hợp đồng ở trang{' '}
          <Link
            href={link('/quan-tri/hop-dong', { from: here(), fromLabel: 'Khách hàng' })}
            className="underline"
          >
            Hợp đồng dịch vụ
          </Link>
          .
        </p>
      </DetailDrawer>
      {openId ? (
        <DetailDrawer title="Hợp đồng" width={1100} onClose={() => setOpenId(null)}>
          <ContractDetail
            id={openId}
            onGone={() => {
              setOpenId(null);
              list.reload();
            }}
          />
        </DetailDrawer>
      ) : null}
    </>
  );
}

type Req = {
  id: string;
  postId: string;
  weekdays: number[];
  headcount: number;
  fromDate: string;
  toDate: string | null;
};
type SiteDetail = { name: string; customerId: string; posts: { id: string; name: string }[] };

/** Định biên của một mục tiêu: số người theo vị trí, kèm nút đồng bộ vị trí từ hợp đồng của khách (vị trí cũng tự hiện khi mở); sửa chi tiết ở trang Định biên. */
export function TreeStaffingDrawer({
  siteId,
  title,
  onClose,
}: {
  siteId: string;
  title: string;
  onClose: () => void;
}) {
  const { can } = useAuth();
  const { message } = App.useApp();
  const site = useApi<SiteDetail>(`/api/sites/${siteId}`);
  const customerId = site.data?.customerId;
  const contracts = useApi<{ items: ContractRow[] }>(
    customerId ? `/api/contracts?customerId=${customerId}&pageSize=100` : null,
  );
  const [syncing, setSyncing] = useState<string | null>(null);
  async function sync(c: ContractRow) {
    setSyncing(c.id);
    const { data, error } = await postJson<{
      created: number;
      updated: number;
      removed: number;
      skipped: unknown[];
    }>(`/api/contracts/${c.id}/sync-requirements`, {});
    setSyncing(null);
    if (error || !data) return void message.error(error ?? 'Không sinh được định biên');
    message.success(
      `Đã đồng bộ vị trí từ ${c.number}: gắn ${data.updated} dòng, tạo mới ${(data as { postsCreated?: number }).postsCreated ?? 0} vị trí. Ca và số người nhập ở "Sửa định biên".`,
    );
    reqs.reload();
    posts.reload();
  }
  const reqs = useApi<Req[]>(`/api/sites/${siteId}/requirements`);
  const posts = useApi<{ id: string; name: string; contractQuantity?: number }[]>(
    `/api/sites/${siteId}/posts`,
  );
  const post = (id: string) => site.data?.posts.find((p) => p.id === id)?.name ?? '—';
  const today = new Date().toISOString().slice(0, 10);
  const live = (reqs.data ?? []).filter((r) => !r.toDate || r.toDate >= today);
  return (
    <DetailDrawer title={`Định biên: ${title}`} width={640} onClose={onClose}>
      <div className="mb-1 text-sm font-semibold">Vị trí theo hợp đồng</div>
      <Table
        size="small"
        rowKey="id"
        loading={posts.loading}
        pagination={false}
        dataSource={(posts.data ?? []).filter((p) => (p.contractQuantity ?? 0) > 0)}
        locale={{ emptyText: 'Chưa có vị trí nào gắn với hợp đồng. Bấm "Đồng bộ vị trí" ở dưới.' }}
        columns={[
          { title: 'Vị trí', dataIndex: 'name' },
          { title: 'Hợp đồng ghi', dataIndex: 'contractQuantity', align: 'right' },
          {
            title: 'Đã xếp định biên (người)',
            align: 'right' as const,
            render: (_: unknown, p: { id: string }) =>
              live.filter((r) => r.postId === p.id).reduce((s, r) => s + r.headcount, 0),
          },
        ]}
      />
      <div className="mb-1 mt-4 text-sm font-semibold">Định biên đang hiệu lực</div>
      <Table
        size="small"
        rowKey="id"
        loading={reqs.loading}
        pagination={false}
        dataSource={live}
        locale={{ emptyText: 'Chưa có định biên đang hiệu lực.' }}
        columns={[
          { title: 'Vị trí', render: (_: unknown, r: Req) => post(r.postId) },
          { title: 'Số người', dataIndex: 'headcount', align: 'right' },
          { title: 'Từ ngày', dataIndex: 'fromDate', render: fmtDate },
          {
            title: 'Đến ngày',
            dataIndex: 'toDate',
            render: (d: string | null) => (d ? fmtDate(d) : 'Không thời hạn'),
          },
        ]}
      />
      {can('contracts.write') ? (
        <div className="mt-4">
          <div className="mb-1 text-sm font-semibold">Đồng bộ vị trí từ hợp đồng</div>
          <p className="mb-2 text-xs text-muted">
            Chọn hợp đồng đang hiệu lực của khách này, hệ thống tạo và gắn vị trí gác theo các dòng dịch vụ.
            Số lượng trong hợp đồng chỉ để tham khảo; ca và số người mỗi ca nhập ở "Sửa định biên", thời gian
            tự giới hạn trong hiệu lực hợp đồng. Bấm lại an toàn.
          </p>
          <Table
            size="small"
            rowKey="id"
            loading={contracts.loading}
            pagination={false}
            dataSource={(contracts.data?.items ?? []).filter((c) =>
              ['active', 'expiring'].includes(c.displayStatus),
            )}
            locale={{ emptyText: 'Khách này chưa có hợp đồng đang hiệu lực.' }}
            columns={[
              { title: 'Số hợp đồng', dataIndex: 'number' },
              { title: 'Hết hạn', dataIndex: 'endDate', render: fmtDate },
              {
                title: '',
                align: 'right' as const,
                render: (_: unknown, c: ContractRow) => (
                  <Button size="small" loading={syncing === c.id} onClick={() => void sync(c)}>
                    Đồng bộ vị trí
                  </Button>
                ),
              },
            ]}
          />
        </div>
      ) : null}
      <p className="mt-3 text-sm">
        <Link
          href={link('/quan-tri/dinh-bien', { site: siteId, from: here(), fromLabel: 'Khách hàng' })}
          className="underline"
        >
          Sửa định biên của mục tiêu này
        </Link>
      </p>
    </DetailDrawer>
  );
}

/** Thêm hoặc sửa chi nhánh (PGD) của một khách hàng. */
export function BranchDialog({
  customerId,
  branch,
  onClose,
  onSaved,
}: {
  customerId: string;
  branch?: { id: string; code: string; name: string; kind: 'head_office' | 'branch' };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [code, setCode] = useState(branch?.code ?? '');
  const [name, setName] = useState(branch?.name ?? '');
  const [kind, setKind] = useState<'head_office' | 'branch'>(branch?.kind ?? 'branch');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body = { code: code.trim(), name: name.trim(), kind };
    const error = branch
      ? await sendJson('PATCH', `/api/customer-branches/${branch.id}`, body)
      : await sendJson('POST', '/api/customer-branches', { ...body, customerId });
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
  }
  return (
    <Modal title={branch ? 'Sửa chi nhánh' : 'Thêm chi nhánh'} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3">
        <Field label="Tên chi nhánh (PGD)">
          <input
            className="input mt-1"
            required
            maxLength={191}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Mã" hint="Duy nhất trong khách hàng; chữ không dấu, số, - _ .">
          <input
            className="input mt-1"
            required
            maxLength={32}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </Field>
        <Field label="Loại">
          <select
            className="input mt-1"
            value={kind}
            onChange={(e) => setKind(e.target.value as 'head_office' | 'branch')}
          >
            <option value="branch">Chi nhánh / phòng giao dịch</option>
            <option value="head_office">Hội sở</option>
          </select>
        </Field>
        <FormError text={err} />
        <FormActions busy={busy} onCancel={onClose} submit="Lưu" />
      </form>
    </Modal>
  );
}
