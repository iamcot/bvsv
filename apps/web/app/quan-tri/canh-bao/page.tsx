'use client';

import { useBadgeTab, withCount } from '../../../components/badges';
import { useWorkUnit } from '../../../components/work-unit';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { DataTable } from '../../../components/data-table';
import { DetailDrawer, FormDrawer } from '../../../components/detail-drawer';
import { PageHeader, Pill, StateNote, useActionError } from '../../../components/ui';
import {
  ALERT_KIND,
  ALERT_STATUS,
  fmtDuration,
  minutesSince,
  useSiteNames,
  type AlertItem,
} from '../../../lib/alerts';
import { postJson, sendJson, useApi } from '../../../lib/use-api';
import { Select } from '../../../components/select';
import { link } from '../../../lib/return-to';
import { Seg } from '../../../components/antd-inputs';

type Page<T> = { items: T[]; total: number };
type Dispatch = {
  id: string;
  employee: { fullName: string };
  toSite: { id: string };
  workDate: string | null;
  shiftTemplateId: string | null;
  fromAt: string;
  toAt: string;
  status: string;
  reason: string | null;
};

function AlertDetail({
  a,
  siteName,
  onChanged,
  initialMode = null,
}: {
  a: AlertItem;
  siteName: string;
  onChanged: () => void;
  initialMode?: null | 'close' | 'reassign';
}) {
  const { can } = useAuth();
  const [mode, setMode] = useState<null | 'close' | 'reassign'>(initialMode);
  const [reason, setReason] = useState('');
  const [dismiss, setDismiss] = useState(false);
  const [dispatchId, setDispatchId] = useState('');
  const [err, setErr] = useActionError();
  const dispatches = useApi<Page<Dispatch>>(
    mode === 'reassign' ? '/api/dispatches?pageSize=100&view=incoming' : null,
  );
  const candidates = (dispatches.data?.items ?? []).filter(
    (d) =>
      d.toSite.id === a.siteId &&
      d.status !== 'cancelled' &&
      d.workDate === a.workDate &&
      (!a.shiftTemplateId || d.shiftTemplateId === a.shiftTemplateId),
  );
  const hhmm = (iso: string) =>
    new Date(iso).toLocaleTimeString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
    });
  const isOpen = a.status === 'open' || a.status === 'acknowledged';
  const mins = minutesSince(a.openedAt);

  async function run(path: string, body?: unknown) {
    const e = await sendJson('POST', `/api/alerts/${a.id}/${path}`, body);
    setErr(e ?? '');
    if (!e) {
      setMode(null);
      setReason('');
      onChanged();
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-base font-semibold">
          {ALERT_KIND[a.kind] ?? a.kind}: {siteName}
        </span>
        <Pill cls={ALERT_STATUS[a.status][1]}>{ALERT_STATUS[a.status][0]}</Pill>
        {isOpen ? <Pill cls="p-gold">Cấp {a.level}</Pill> : null}
        <span className="ml-auto text-xs text-muted">
          {a.workDate.split('-').reverse().join('/')} · mở {fmtDuration(mins)} trước
        </span>
      </div>
      {a.kind === 'post_gap' ? (
        <p className="mt-1 text-[14px] text-soft">
          Định biên {a.expected ?? '–'}, đang có mặt {a.actual ?? '–'}
          {a.missing ? `, thiếu ${a.missing}` : ''} · tích lũy {fmtDuration(a.gapMinutes)}.
        </p>
      ) : null}
      {a.kind === 'staff_request' ? (
        <p className="mt-1 text-[14px] text-soft">
          Chỉ huy mục tiêu xin thêm <b>{a.expected ?? '?'} người</b>
          {a.note ? `: ${a.note}` : ''}. Đã điều {a.resolution?.dispatchIds?.length ?? 0}/{a.expected ?? '?'};
          đủ người thì yêu cầu tự đóng.
        </p>
      ) : null}
      {a.kind === 'face_mismatch' || a.kind === 'face_uncertain' ? (
        <p className="mt-1 text-[14px] text-soft">
          {a.kind === 'face_mismatch'
            ? 'Chấm mặt không khớp mẫu đã đăng ký của nhân viên.'
            : `${a.actual ?? 1} lượt chấm mặt chưa chắc khớp hoặc chưa đối chiếu được trong ca.`}{' '}
          <a className="underline" href="/quan-tri/duyet-cham-mat">
            Duyệt hoặc loại lượt chấm
          </a>
        </p>
      ) : null}
      {a.kind === 'out_of_geofence' ? (
        <p className="mt-1 text-[14px] text-soft">
          Chấm công cách mục tiêu {a.actual ?? '–'} m, bán kính cấu hình {a.expected ?? '–'} m (lệch{' '}
          {a.actual !== null && a.expected !== null ? Math.max(0, a.actual - a.expected) : '–'} m).
        </p>
      ) : null}
      {a.resolution?.reason || a.resolution?.auto ? (
        <p className="mt-1 text-xs text-muted">
          {a.resolution.auto ? 'Tự đóng vì đã đủ người.' : `Lý do đóng: ${a.resolution.reason}`}
        </p>
      ) : null}
      {isOpen && can('alerts.resolve') ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {a.status === 'open' ? (
            <button className="btn btn-accent" onClick={() => void run('ack')}>
              Nhận xử lý
            </button>
          ) : null}
          {a.status === 'acknowledged' ? (
            <button className="btn" onClick={() => setMode(mode === 'reassign' ? null : 'reassign')}>
              Điều người thay
            </button>
          ) : null}
          <button className="btn" onClick={() => setMode(mode === 'close' ? null : 'close')}>
            Đóng
          </button>
        </div>
      ) : null}
      {mode === 'close' ? (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="min-w-[220px] flex-1 text-[14px]">
            Lý do đóng
            <input
              className="input mt-1"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={255}
            />
          </label>
          <label className="flex items-center gap-1.5 pb-2 text-[14px]">
            <input
              type="checkbox"
              className="accent-brand-600"
              checked={dismiss}
              onChange={(e) => setDismiss(e.target.checked)}
            />{' '}
            Bỏ qua (không phải sự cố)
          </label>
          <button
            className="btn btn-accent"
            disabled={!reason.trim()}
            onClick={() => void run('close', { reason: reason.trim(), dismiss })}
          >
            Xác nhận đóng
          </button>
        </div>
      ) : null}
      {mode === 'reassign' && a.status === 'acknowledged' ? (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="min-w-[260px] flex-1 text-[14px]">
            Lệnh đã tạo cho đúng ngày và ca này
            <Select className="input mt-1" value={dispatchId} onChange={(e) => setDispatchId(e.target.value)}>
              <option value="">
                {dispatches.loading
                  ? 'Đang tải…'
                  : candidates.length
                    ? 'Chọn lệnh…'
                    : 'Chưa có lệnh nào cho ngày và ca này, hãy tạo lệnh mới'}
              </option>
              {candidates.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.employee.fullName} · hiệu lực {hhmm(d.fromAt)}–{hhmm(d.toAt)}
                  {d.reason ? ` · ${d.reason}` : ''}
                </option>
              ))}
            </Select>
          </label>
          <button
            className="btn btn-accent"
            disabled={!dispatchId}
            onClick={() => void run('reassign', { dispatchId })}
          >
            Ghi nhận lệnh này
          </button>
          <p className="basis-full text-xs text-muted">
            Lệnh đã tạo thì người đó đã được chuyển sang mục tiêu ngay lúc tạo; bước này chỉ ghi nhận lệnh vào
            cảnh báo (đủ người thì cảnh báo tự đóng). Muốn điều thêm người thì bấm &quot;Tạo lệnh điều
            động&quot;.
          </p>
          <a
            className="pb-2 text-[14px] underline"
            href={link('/quan-tri/dieu-dong', {
              new: '1',
              alert: a.id,
              need:
                a.kind === 'staff_request'
                  ? String(Math.max(0, (a.expected ?? 1) - (a.resolution?.dispatchIds?.length ?? 0)))
                  : null,
              site: a.siteId,
              date: a.workDate,
              shift: a.shiftTemplateId,
              reason:
                a.kind === 'staff_request' && a.note
                  ? `Bù người: ${a.note}`
                  : `Bù thiếu người (${ALERT_KIND[a.kind] ?? a.kind})`,
              from: '/quan-tri/canh-bao',
              fromLabel: 'Cảnh báo',
            })}
          >
            Tạo lệnh điều động
          </a>
        </div>
      ) : null}
      {err ? (
        <p role="alert" className="mt-2 text-[14px] text-red-700">
          {err}
        </p>
      ) : null}
    </div>
  );
}

export default function AlertsPage() {
  const [filter, setFilter] = useState<'active' | AlertItem['status']>('active');
  const [kind, setKind] = useState('');
  const { scoped } = useWorkUnit();
  const list = useApi<Page<AlertItem>>(
    scoped(
      `/api/alerts?pageSize=100${filter === 'active' ? '&active=true' : `&status=${filter}`}${kind ? `&kind=${kind}` : ''}`,
    ),
  );
  const siteName = useSiteNames();
  const { reload } = list;
  const nActive = useBadgeTab('active');
  const { can } = useAuth();
  const [sel, setSel] = useState<{ id: string; mode: null | 'close' | 'reassign' } | null>(null);
  const [actionErr, setActionErr] = useActionError();
  const selected = sel ? (list.data?.items.find((x) => x.id === sel.id) ?? null) : null;
  const [picked, setPicked] = useState<string[]>([]);
  const [bulkClose, setBulkClose] = useState(false);
  const [bulkReason, setBulkReason] = useState('Đóng hàng loạt (đang kiểm thử)');
  const [bulkDismiss, setBulkDismiss] = useState(true);
  const [bulkMsg, setBulkMsg] = useState('');
  async function runBulk(body: object) {
    const { data, error } = await postJson<{ ok: number; failed: number }>('/api/alerts/bulk', {
      ids: picked,
      ...body,
    });
    setBulkMsg(error ?? `Thành công ${data?.ok ?? 0}, lỗi ${data?.failed ?? 0}.`);
    setBulkClose(false);
    setPicked([]);
    setTableKey((k) => k + 1);
    reload();
  }
  const bulkAck = () => runBulk({ action: 'ack' });
  const [tableKey, setTableKey] = useState(0);
  async function ack(id: string) {
    setActionErr((await sendJson('POST', `/api/alerts/${id}/ack`)) ?? '');
    reload();
  }

  useEffect(() => {
    const t = setInterval(reload, 30_000);
    return () => clearInterval(t);
  }, [reload]);

  return (
    <>
      <PageHeader
        scoped
        title="Cảnh báo"
        sub="Thủng vị trí và thiếu chấm ra. Chưa ai nhận sau 15 phút thì lên cấp HC chi nhánh, sau 30 phút lên trưởng phòng HC. Tự làm mới mỗi 30 giây."
        actions={
          <Select
            className="input w-auto"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            aria-label="Loại cảnh báo"
          >
            <option value="">Mọi loại</option>
            {Object.entries(ALERT_KIND).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        }
      />
      <div className="mb-4">
        <Seg
          value={filter}
          onChange={setFilter}
          options={[
            ['active', withCount('Đang mở', nActive)],
            ['resolved', ALERT_STATUS.resolved[0]],
            ['dismissed', ALERT_STATUS.dismissed[0]],
          ]}
        />
      </div>
      <StateNote loading={list.loading && !list.data} error={list.error || actionErr}>
        <DataTable
          key={tableKey}
          rows={list.data?.items ?? []}
          rowKey={(a) => a.id}
          pageSize={20}
          selectable={can('alerts.resolve')}
          onSelectionChange={setPicked}
          toolbar={
            picked.length ? (
              <>
                <b className="text-[14px]">Đã chọn {picked.length}</b>
                <button className="btn" onClick={() => void bulkAck()}>
                  Nhận xử lý
                </button>
                <button className="btn btn-accent" onClick={() => setBulkClose(true)}>
                  Đóng {picked.length} cảnh báo
                </button>
              </>
            ) : undefined
          }
          onRowClick={(a) => setSel({ id: a.id, mode: null })}
          activeKey={sel?.id}
          empty="Không có cảnh báo."
          columns={[
            {
              key: 'kind',
              header: 'Loại',
              cell: (a) => ALERT_KIND[a.kind] ?? a.kind,
              sort: (a) => a.kind,
              className: 'font-semibold whitespace-nowrap',
            },
            {
              key: 'site',
              header: 'Mục tiêu',
              cell: (a) => siteName(a.siteId, a.siteName),
              sort: (a) => siteName(a.siteId, a.siteName),
            },
            {
              key: 'day',
              header: 'Ngày công',
              cell: (a) => a.workDate.split('-').reverse().join('/'),
              sort: (a) => a.workDate,
              className: 'whitespace-nowrap',
            },
            {
              key: 'level',
              header: 'Cấp',
              cell: (a) =>
                a.status === 'open' || a.status === 'acknowledged' ? (
                  <Pill cls="p-gold">Cấp {a.level}</Pill>
                ) : (
                  '–'
                ),
              sort: (a) => a.level,
            },
            {
              key: 'gap',
              header: 'Thiếu / định biên',
              cell: (a) =>
                a.kind === 'post_gap' || a.kind === 'staff_request'
                  ? `${a.missing ?? Math.max(0, (a.expected ?? 0) - (a.actual ?? 0))} / ${a.expected ?? '–'}`
                  : '–',
              align: 'right',
            },
            {
              key: 'opened',
              header: 'Mở lúc',
              cell: (a) => `${fmtDuration(minutesSince(a.openedAt))} trước`,
              sort: (a) => a.openedAt,
              className: 'whitespace-nowrap text-xs',
            },
            {
              key: 'status',
              header: 'Trạng thái',
              cell: (a) => <Pill cls={ALERT_STATUS[a.status][1]}>{ALERT_STATUS[a.status][0]}</Pill>,
              sort: (a) => a.status,
            },
            {
              key: 'act',
              header: '',
              cell: (a) =>
                (a.status === 'open' || a.status === 'acknowledged') && can('alerts.resolve') ? (
                  <span className="flex gap-1.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    {a.status === 'open' ? (
                      <button className="btn btn-accent !px-2 !py-1" onClick={() => void ack(a.id)}>
                        Nhận xử lý
                      </button>
                    ) : null}
                    {a.status === 'acknowledged' ? (
                      <button
                        className="btn !px-2 !py-1"
                        onClick={() => setSel({ id: a.id, mode: 'reassign' })}
                      >
                        Điều người thay
                      </button>
                    ) : null}
                    <button className="btn !px-2 !py-1" onClick={() => setSel({ id: a.id, mode: 'close' })}>
                      Đóng
                    </button>
                  </span>
                ) : null,
            },
          ]}
        />
      </StateNote>
      {bulkMsg ? (
        <p role="status" className="mb-3 text-[14px]">
          {bulkMsg}
        </p>
      ) : null}
      {bulkClose ? (
        <FormDrawer
          title={`Đóng ${picked.length} cảnh báo`}
          open
          width={480}
          okText="Xác nhận đóng"
          onCancel={() => setBulkClose(false)}
          onOk={() => void runBulk({ action: 'close', reason: bulkReason.trim(), dismiss: bulkDismiss })}
        >
          <p className="mb-3 text-[14px]">
            Thao tác này đóng {picked.length} cảnh báo đã chọn và không hoàn tác được.
          </p>
          <label className="block text-[14px]">
            Lý do đóng
            <input
              className="input mt-1"
              value={bulkReason}
              onChange={(e) => setBulkReason(e.target.value)}
              maxLength={255}
            />
          </label>
          <label className="mt-3 flex items-center gap-1.5 text-[14px]">
            <input
              type="checkbox"
              className="accent-brand-600"
              checked={bulkDismiss}
              onChange={(e) => setBulkDismiss(e.target.checked)}
            />{' '}
            Bỏ qua (không phải sự cố)
          </label>
        </FormDrawer>
      ) : null}
      {selected ? (
        <DetailDrawer
          title={`${ALERT_KIND[selected.kind] ?? selected.kind}: ${siteName(selected.siteId, selected.siteName)}`}
          width={640}
          onClose={() => setSel(null)}
        >
          <AlertDetail
            key={`${selected.id}-${sel?.mode}`}
            a={selected}
            siteName={siteName(selected.siteId, selected.siteName)}
            initialMode={sel?.mode ?? null}
            onChanged={reload}
          />
        </DetailDrawer>
      ) : null}
    </>
  );
}
