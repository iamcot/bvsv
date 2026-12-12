'use client';

import { useEffect } from 'react';
import { Pill, StateNote } from '../ui';
import {
  ALERT_KIND,
  ALERT_STATUS,
  fmtDuration,
  minutesSince,
  useSiteNames,
  type AlertItem,
} from '../../lib/alerts';
import { sendJson, useApi } from '../../lib/use-api';
import { link } from '../../lib/return-to';
import { useAuth } from '../auth-provider';

/** Cảnh báo đang mở thuộc mục tiêu của tôi: nhận xử lý để không leo thang lên cấp trên. */
export function FieldAlerts() {
  const { can } = useAuth();
  const list = useApi<{ items: AlertItem[] }>('/api/alerts?active=true&pageSize=50');
  const siteName = useSiteNames();
  useEffect(() => {
    const t = setInterval(list.reload, 30_000);
    return () => clearInterval(t);
  }, [list.reload]);

  async function ack(id: string) {
    await sendJson('POST', `/api/alerts/${id}/ack`);
    list.reload();
  }
  return (
    <div className="space-y-3">
      <h2 className="text-[15px] font-extrabold">Cảnh báo đang mở</h2>
      <StateNote loading={list.loading && !list.data} error={list.error} />
      <ul className="space-y-2">
        {(list.data?.items ?? []).map((a) => (
          <li key={a.id} className="glass space-y-1 p-3 text-[13px]">
            <div className="flex items-center gap-2">
              <b className="text-[14px]">{ALERT_KIND[a.kind] ?? a.kind}</b>
              <span className="ml-auto">
                <Pill cls={ALERT_STATUS[a.status][1]}>{ALERT_STATUS[a.status][0]}</Pill>
              </span>
            </div>
            <div>
              {a.siteId ? siteName(a.siteId, a.siteName) : ''} · {a.workDate.split('-').reverse().join('/')}
            </div>
            {a.kind === 'staff_request' ? (
              <div className="text-red-700">
                Xin thêm người{a.expected ? ` (${a.expected})` : ''}
                {a.note ? `: ${a.note}` : ''}
              </div>
            ) : null}
            {a.kind === 'out_of_geofence' ? (
              <div className="text-amber-800">
                Chấm cách mục tiêu {a.actual} m (cho phép {a.expected} m)
              </div>
            ) : null}
            {a.missing ? (
              <div className="text-red-700">
                Thiếu {a.missing} người ({a.actual}/{a.expected}){can('dispatch.write') ? ' · ' : null}
                {can('dispatch.write') ? (
                  <a
                    className="font-semibold underline"
                    href={link('/thao-tac', {
                      tab: 'dieu-dong',
                      new: '1',
                      site: a.siteId,
                      date: a.workDate,
                      shift: a.shiftTemplateId,
                      reason: 'Bù thiếu người',
                      from: '/thao-tac?tab=canh-bao',
                      fromLabel: 'Cảnh báo',
                    })}
                  >
                    Điều động người bù
                  </a>
                ) : null}
              </div>
            ) : null}
            <div className="text-muted">
              Mở {fmtDuration(minutesSince(a.openedAt))} trước · cấp {a.level}
            </div>
            {a.status === 'open' ? (
              <button className="btn btn-accent !py-1" onClick={() => void ack(a.id)}>
                Nhận xử lý
              </button>
            ) : null}
          </li>
        ))}
        {list.data && list.data.items.length === 0 ? (
          <li className="text-[13px] text-muted">Không có cảnh báo nào đang mở.</li>
        ) : null}
      </ul>
    </div>
  );
}
