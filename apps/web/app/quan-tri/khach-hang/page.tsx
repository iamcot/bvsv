'use client';

import { useSearchParams } from 'next/navigation';
import { useBadgeTab, withCount } from '../../../components/badges';
import { RightOutlined } from '@ant-design/icons';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { CustomerForm } from '../../../components/catalog/customer-form';
import { DeleteButton } from '../../../components/catalog/site-actions';
import { PageHeader, Pill, StateNote, TableCard, useActionError } from '../../../components/ui';
import { useApi } from '../../../lib/use-api';
import { Seg } from '../../../components/antd-inputs';

type Customer = {
  id: string;
  code: string;
  taxCode: string | null;
  name: string;
  siteCount: number;
  contractCount: number;
};
type Filter = 'all' | 'missing' | 'missingContract';

/** Danh sách khách hàng. Mục tiêu của từng khách xem ở trang Mục tiêu bảo vệ. */
export default function CustomersPage() {
  const { can } = useAuth();
  const canWrite = can('sites.write');
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const qp = useSearchParams().get('filter');
  const [filter, setFilter] = useState<Filter>(
    qp === 'missingContract' ? 'missingContract' : qp === 'missing' ? 'missing' : 'all',
  );
  useEffect(() => {
    if (qp === 'missingContract' || qp === 'missing') setFilter(qp);
  }, [qp]);
  const nMissing = useBadgeTab('missing');
  const nMissingContract = useBadgeTab('missingContract');
  const list = useApi<{ items: Customer[]; total: number }>(
    `/api/customers/list?pageSize=200${dq ? `&q=${encodeURIComponent(dq)}` : ''}` +
      (filter !== 'all' ? '&missingTax=true' : '') +
      (filter === 'missingContract' ? '&hasContract=true' : ''),
  );
  const [dialog, setDialog] = useState<{ customer?: Customer } | null>(null);
  const [actionErr, setActionErr] = useActionError();

  return (
    <>
      <PageHeader
        title="Khách hàng"
        sub="Đối tượng được phục vụ, tách khỏi cây tổ chức Sao Vàng. Chỉ xóa được khách chưa có mục tiêu nào."
        actions={
          canWrite ? (
            <button className="btn btn-accent" onClick={() => setDialog({})}>
              <Plus size={15} /> Thêm khách hàng
            </button>
          ) : null
        }
      />
      <StateNote loading={false} error={actionErr} />
      <StateNote loading={list.loading && !list.data} error={list.error} />
      <div className="mb-3">
        <Seg
          value={filter}
          onChange={setFilter}
          options={[
            ['all', 'Tất cả'],
            ['missing', withCount('Chưa có MST', nMissing)],
            ['missingContract', withCount('Có hợp đồng, chưa có MST', nMissingContract)],
          ]}
        />
      </div>
      <TableCard
        title="Danh sách khách hàng"
        count={list.data?.total ?? 0}
        search={q}
        onSearch={setQ}
        searchPlaceholder="Tìm tên, MST hoặc mã khách hàng…"
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="th">Khách hàng</th>
                <th className="th">MST / Mã</th>
                <th className="th">Số mục tiêu</th>
                <th className="th">Hợp đồng</th>
                {canWrite ? <th className="th sticky-r" style={{ right: 44 }} /> : null}
                {canWrite ? <th className="th sticky-r w-11" /> : null}
              </tr>
            </thead>
            <tbody>
              {(list.data?.items ?? []).map((c) => (
                <tr
                  key={c.id}
                  className={`hover:bg-brand-500/5 ${canWrite ? 'cursor-pointer' : ''}`}
                  onClick={canWrite ? () => setDialog({ customer: c }) : undefined}
                >
                  <td className="td font-semibold">{c.name}</td>
                  <td className="td">
                    {c.taxCode ? (
                      <Pill cls="p-ok">{c.taxCode}</Pill>
                    ) : (
                      <span title="Chưa có MST, cần cập nhật">
                        <Pill cls="p-warn">Chưa có MST</Pill>{' '}
                        <span className="text-xs text-muted">{c.code}</span>
                      </span>
                    )}
                  </td>
                  <td className="td">
                    {c.siteCount > 0 ? (
                      <Link
                        href={`/quan-tri/muc-tieu?q=${encodeURIComponent(c.name)}`}
                        className="underline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {c.siteCount}
                      </Link>
                    ) : (
                      0
                    )}
                  </td>
                  <td className="td">{c.contractCount}</td>
                  {canWrite ? (
                    <td
                      className="td sticky-r whitespace-nowrap"
                      style={{ right: 44 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <DeleteButton
                        path={`/api/customers/${c.id}`}
                        label={`Xóa khách hàng ${c.name}`}
                        onDeleted={() => {
                          setActionErr('');
                          list.reload();
                        }}
                        onError={setActionErr}
                      />
                    </td>
                  ) : null}
                  {canWrite ? (
                    <td className="td sticky-r w-11 text-center">
                      <RightOutlined style={{ fontSize: 12, opacity: 0.45 }} />
                    </td>
                  ) : null}
                </tr>
              ))}
              {list.data && list.data.items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="td py-6 text-center text-muted">
                    Không có khách hàng nào.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </TableCard>
      {dialog ? (
        <CustomerForm
          customer={dialog.customer}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            list.reload();
          }}
        />
      ) : null}
    </>
  );
}
