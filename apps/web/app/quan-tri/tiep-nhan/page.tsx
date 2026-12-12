'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { EmployeeCreateForm } from '../../../components/catalog/employee-form';
import { Field, FormActions, FormError, Modal } from '../../../components/form';
import { StatusList } from '../../../components/hr/status-list';
import { sendJson } from '../../../lib/use-api';

/** Tiếp nhận nhân sự mới: nơi duy nhất tạo nhân sự (nút ở trang Nhân sự dẫn về đây). Hồ sơ chờ duyệt, duyệt (vào làm hoặc dự phòng) hoặc từ chối kèm lý do. */
export default function OnboardingPage() {
  const { can } = useAuth();
  const canWrite = can('people.write');
  const [create, setCreate] = useState(useSearchParams().get('moi') === '1');
  const [reject, setReject] = useState<{ id: string; name: string } | null>(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [tick, setTick] = useState(0);

  async function approve(id: string, standby: boolean) {
    const error = await sendJson('POST', `/api/employees/${id}/approve`, { standby });
    if (error) setErr(error);
    setTick((t) => t + 1);
  }
  async function doReject() {
    if (!reject) return;
    const error = await sendJson('POST', `/api/employees/${reject.id}/reject`, { note: note.trim() });
    if (error) return setErr(error);
    setReject(null);
    setNote('');
    setErr('');
    setTick((t) => t + 1);
  }

  return (
    <>
      <StatusList
        title="Tiếp nhận nhân sự mới"
        sub="Hồ sơ chờ duyệt. Duyệt để vào làm hoặc đưa vào danh sách dự phòng."
        status="pending"
        refreshKey={tick}
        empty="Không có hồ sơ chờ duyệt."
        actions={
          canWrite ? (
            <button className="btn btn-accent" onClick={() => setCreate(true)}>
              Tiếp nhận hồ sơ mới
            </button>
          ) : null
        }
        rowActions={(p) =>
          canWrite ? (
            <>
              <button className="btn btn-accent !px-2 !py-1" onClick={() => void approve(p.id, false)}>
                Duyệt vào làm
              </button>{' '}
              <button className="btn !px-2 !py-1" onClick={() => void approve(p.id, true)}>
                Duyệt dự phòng
              </button>{' '}
              <button className="btn !px-2 !py-1" onClick={() => setReject({ id: p.id, name: p.name })}>
                Từ chối
              </button>
            </>
          ) : null
        }
      />
      {err && !reject ? (
        <p role="alert" className="mt-2 text-[13px] text-red-700">
          {err}
        </p>
      ) : null}
      {create ? (
        <EmployeeCreateForm
          onboarding
          onClose={() => setCreate(false)}
          onSaved={() => {
            setCreate(false);
            setTick((t) => t + 1);
          }}
        />
      ) : null}
      {reject ? (
        <Modal title={`Từ chối hồ sơ: ${reject.name}`} onClose={() => setReject(null)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void doReject();
            }}
          >
            <Field label="Lý do từ chối (bắt buộc)">
              <input
                className="input"
                required
                maxLength={255}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>
            <FormError text={err} />
            <FormActions busy={false} onCancel={() => setReject(null)} submit="Từ chối" />
          </form>
        </Modal>
      ) : null}
    </>
  );
}
