'use client';

import { Pencil, Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { CustomerForm } from '../../../components/catalog/customer-form';
import { DeleteButton } from '../../../components/catalog/site-actions';
import { PageHeader, Pill, StateNote, TableCard } from '../../../components/ui';
import { useApi } from '../../../lib/use-api';

type Customer = { id: string; code: string; name: string; siteCount: number };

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
  const list = useApi<{ items: Customer[]; total: number }>(
    `/api/customers/list?pageSize=200${dq ? `&q=${encodeURIComponent(dq)}` : ''}`,
  );
  const [dialog, setDialog] = useState<{ customer?: Customer } | null>(null);
  const [actionErr, setActionErr] = useState('');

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
      <TableCard
        title="Danh sách khách hàng"
        count={list.data?.total ?? 0}
        search={q}
        onSearch={setQ}
        searchPlaceholder="Tìm tên hoặc mã khách hàng…"
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="th">Khách hàng</th>
                <th className="th">Mã</th>
                <th className="th">Số mục tiêu</th>
                {canWrite ? <th className="th" /> : null}
              </tr>
            </thead>
            <tbody>
              {(list.data?.items ?? []).map((c) => (
                <tr key={c.id} className="hover:bg-brand-500/5">
                  <td className="td font-semibold">{c.name}</td>
                  <td className="td">
                    <Pill cls="p-idle">{c.code}</Pill>
                  </td>
                  <td className="td">
                    {c.siteCount > 0 ? (
                      <Link href={`/quan-tri/muc-tieu?q=${encodeURIComponent(c.name)}`} className="underline">
                        {c.siteCount}
                      </Link>
                    ) : (
                      0
                    )}
                  </td>
                  {canWrite ? (
                    <td className="td whitespace-nowrap">
                      <button
                        className="btn !px-2 !py-1"
                        onClick={() => setDialog({ customer: c })}
                        aria-label={`Sửa khách hàng ${c.name}`}
                      >
                        <Pencil size={13} />
                      </button>{' '}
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
                </tr>
              ))}
              {list.data && list.data.items.length === 0 ? (
                <tr>
                  <td colSpan={4} className="td py-6 text-center text-muted">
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
