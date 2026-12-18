import { describe, expect, it } from 'vitest';
import { describeNotice, noticeUrl, shortDate } from './notifications.js';

describe('describeNotice', () => {
  it('post gap with names and escalation', () => {
    const t = describeNotice(
      {
        kind: 'alert',
        alertId: 'a1',
        alertKind: 'post_gap',
        siteName: 'Tòa A',
        shiftName: 'Ngày',
        workDate: '2026-12-11',
        expected: 3,
        actual: 2,
        level: 2,
        escalated: true,
      },
      'admin',
    );
    expect(t.title).toBe('Thủng vị trí · Tòa A');
    expect(t.body).toBe(
      'Ca Ngày ngày 11/12: có 2/3 người tại vị trí. Chưa ai nhận, đã báo lên hành chính chi nhánh.',
    );
    expect(t.url).toBe('/quan-tri/canh-bao');
    expect(t.tag).toBe('alert-a1');
  });

  it('old payload without names still reads', () => {
    const t = describeNotice({ kind: 'alert', alertKind: 'post_gap', expected: 1, actual: 0 });
    expect(t.title).toBe('Thủng vị trí · mục tiêu');
    expect(t.body).toBe('Có 0/1 người tại vị trí.');
    expect(t.url).toBe('/thao-tac?tab=canh-bao');
  });

  it('out of geofence', () => {
    const t = describeNotice({
      kind: 'alert',
      alertKind: 'out_of_geofence',
      siteName: 'Kho B',
      employeeName: 'Nguyễn Văn A',
      expected: 200,
      actual: 850,
    });
    expect(t.body).toBe('Nguyễn Văn A chấm cách mục tiêu 850 m (bán kính 200 m).');
  });

  it('requests', () => {
    const d = describeNotice(
      { kind: 'request_decided', code: 'GT2612-AB', status: 'rejected', requestType: 'forgot_in' },
      'field',
    );
    expect(d.title).toBe('Đơn GT2612-AB bị từ chối');
    expect(d.url).toBe('/thao-tac?tab=don');
    const p = describeNotice(
      { kind: 'request_pending', code: 'GT2612-AB', employeeName: 'B', workDate: '2026-12-10' },
      'admin',
    );
    expect(p.title).toBe('Đơn GT2612-AB chờ bạn duyệt');
    expect(p.body).toBe('B · ngày 10/12');
    expect(p.url).toBe('/quan-tri/don-giai-trinh');
  });

  it('leave and swap', () => {
    const p = describeNotice({
      kind: 'request_pending',
      code: 'GT2612-CD',
      employeeName: 'B',
      requestType: 'leave',
      workDate: '2026-12-12',
      toDate: '2026-12-14',
    });
    expect(p.body).toBe('B · Xin nghỉ phép · ngày 12/12–14/12');
    const l = describeNotice(
      {
        kind: 'roster_changed',
        requestType: 'leave',
        code: 'GT2612-CD',
        siteName: 'Kho B',
        employeeName: 'Nguyễn Văn A',
        workDate: '2026-12-12',
        toDate: '2026-12-14',
        count: 3,
      },
      'field',
    );
    expect(l.title).toBe('Lịch ca thay đổi · Kho B (đơn GT2612-CD)');
    expect(l.body).toBe('Nguyễn Văn A nghỉ phép ngày 12/12–14/12 · 3 ca trống cần xếp bù.');
    expect(l.url).toBe('/nhan-vien');
    const s = describeNotice({
      kind: 'roster_changed',
      requestType: 'swap',
      siteName: 'Kho B',
      employeeName: 'A',
      replacementName: 'C',
      shiftName: 'Ngày',
      workDate: '2026-12-12',
    });
    expect(s.body).toBe('C trực thay A ca Ngày ngày 12/12.');
  });

  it('helpers', () => {
    expect(shortDate('2026-01-05')).toBe('05/01');
    expect(shortDate(undefined)).toBe('');
    expect(noticeUrl({ kind: 'test' }, 'field')).toBe('/');
  });
});

describe('describeNotice: hợp đồng sắp hết hạn', () => {
  it('nêu số hợp đồng, khách hàng, số ngày còn lại và mở trang hợp đồng', () => {
    const t = describeNotice(
      {
        kind: 'contract_expiring',
        contractId: 'c1',
        code: 'HD-01/2026',
        message: 'ACB',
        count: 30,
        toDate: '2026-12-31',
      },
      'admin',
    );
    expect(t.title).toBe('Hợp đồng HD-01/2026 sắp hết hạn');
    expect(t.body).toBe('ACB · còn 30 ngày (hết hạn 31/12)');
    expect(t.url).toBe('/quan-tri/hop-dong/c1');
  });

  it('describes an unresolved complaint reminder', () => {
    const n = describeNotice(
      { kind: 'complaint_unresolved', siteName: 'NH A', workDate: '2026-12-10', complaintId: 'c1' },
      'admin',
    );
    expect(n.url).toBe('/quan-tri/phan-anh');
    expect(n.body).toContain('NH A');
    expect(n.body).toContain('10/12');
  });
});

describe('reminder notice', () => {
  it('birthday tomorrow', () => {
    const t = describeNotice(
      {
        kind: 'reminder',
        reminderId: 'r1',
        reminderKind: 'birthday',
        subjectName: 'VietinBank CN6',
        message: 'Giám đốc Nguyễn Văn A (47 tuổi)',
        toDate: '2027-01-01',
        count: 1,
      },
      'admin',
    );
    expect(t.title).toBe('Sinh nhật · VietinBank CN6');
    expect(t.body).toBe('Giám đốc Nguyễn Văn A (47 tuổi) · ngày mai (01/01)');
    expect(t.url).toBe('/quan-tri/nhac-viec');
    expect(t.tag).toBe('reminder-r1-2027-01-01');
  });
  it('custom reminder today with note', () => {
    const t = describeNotice(
      {
        kind: 'reminder',
        reminderId: 'r2',
        message: 'Gửi quà tết',
        note: 'Chuẩn bị 10 phần',
        toDate: '2027-01-05',
        count: 0,
      },
      'admin',
    );
    expect(t.title).toBe('Gửi quà tết');
    expect(t.body).toBe('hôm nay (05/01) · Chuẩn bị 10 phần');
  });
});
