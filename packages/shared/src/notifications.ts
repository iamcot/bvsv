/**
 * Nội dung thông báo (chuông trong ứng dụng + Web Push) dựng từ `notifications.payload`. Dùng chung cho API/worker
 * (đẩy lên máy) và web (chuông), nên chữ hiện ở hai nơi giống nhau. Thuần, có test.
 */

export type NoticeApp = 'field' | 'admin';

export interface NoticePayload {
  kind?: string;
  alertId?: string;
  alertKind?: string;
  level?: number;
  escalated?: boolean;
  siteId?: string | null;
  siteName?: string;
  shiftName?: string;
  workDate?: string;
  employeeId?: string | null;
  employeeName?: string;
  expected?: number | null;
  actual?: number | null;
  note?: string;
  requestId?: string;
  code?: string;
  status?: string;
  requestType?: string;
  message?: string;
  /** Ngày cuối (đơn nghỉ phép). */
  toDate?: string;
  /** Người trực thay (đơn đổi ca). */
  replacementName?: string;
  /** Số ca bị ảnh hưởng / số ca cần xếp bù; với hợp đồng sắp hết hạn: số ngày còn lại. */
  count?: number;
  /** Biên bản nghiệm thu chuyển kế toán (`kind: 'acceptance_sent'`; số HĐ ở `code`, khách ở `message`, tháng ở `note`). */
  /** Hợp đồng sắp hết hạn (`kind: 'contract_expiring'`; số hợp đồng ở `code`, khách hàng ở `message`). */
  contractId?: string;
  /** Khoản phải thu quá hạn (`kind: 'receivable_overdue'`; số HĐ ở `code`, khách ở `message`, số ngày quá hạn ở `count`, hạn ở `toDate`). */
  receivableId?: string;
  /** Chứng chỉ sắp hết hạn (`kind: 'certificate_expiring'`; tên loại ở `code`, nhân viên ở `employeeName`, ngày hết hạn ở `toDate`). */
  certificateId?: string;
  /** Phản ánh khách hàng quá hạn chưa xử lý (`kind: 'complaint_unresolved'`). */
  complaintId?: string;
  /** Sự kiện nghiệp vụ (`kind: 'event'`): tên sự kiện, xem `EVENT_TEXT`. */
  event?: string;
  /** Id đối tượng của sự kiện (lệnh điều động, phiếu bàn giao, kỳ công...). */
  refId?: string;
  /** Người thực hiện (tên hiển thị). */
  actorName?: string;
  fromSiteName?: string;
  toSiteName?: string;
  /** Nhắc việc (`kind: 'reminder'`): id việc, loại ('birthday'|'custom'), nội dung ở `message`, ghi chú ở `note`, ngày xảy ra ở `toDate`, số ngày còn lại ở `count`, đối tượng. */
  reminderId?: string;
  reminderKind?: string;
  subjectType?: string;
  subjectId?: string;
  subjectName?: string;
}

/** Sự kiện nghiệp vụ gửi qua lại giữa chấm công và admin: tiêu đề, và đường dẫn bên admin / bên chấm công. */
export const EVENT_TEXT: Record<string, { title: string; admin: string; field: string }> = {
  dispatch_pending: {
    title: 'Lệnh điều động chờ bạn xác nhận',
    admin: '/quan-tri/dieu-dong',
    field: '/thao-tac?tab=dieu-dong',
  },
  dispatch_created: {
    title: 'Có lệnh điều động mới',
    admin: '/quan-tri/dieu-dong',
    field: '/thao-tac?tab=dieu-dong',
  },
  dispatch_confirmed: {
    title: 'Lệnh điều động đã được xác nhận',
    admin: '/quan-tri/dieu-dong',
    field: '/thao-tac?tab=dieu-dong',
  },
  dispatch_cancelled: {
    title: 'Lệnh điều động đã bị hủy',
    admin: '/quan-tri/dieu-dong',
    field: '/thao-tac?tab=dieu-dong',
  },
  roster_updated: { title: 'Lịch ca thay đổi', admin: '/quan-tri/phan-ca', field: '/nhan-vien' },
  handover_created: {
    title: 'Có phiếu bàn giao ca mới',
    admin: '/quan-tri/ban-giao-ca',
    field: '/thao-tac?tab=ban-giao',
  },
  handover_confirmed: {
    title: 'Phiếu bàn giao ca đã được xác nhận',
    admin: '/quan-tri/ban-giao-ca',
    field: '/thao-tac?tab=ban-giao',
  },
  absence_marked: { title: 'Nhân viên nghỉ không phép', admin: '/quan-tri/phan-ca', field: '/nhan-vien' },
  shift_swapped: { title: 'Đổi người trực ngay tại ca', admin: '/quan-tri/phan-ca', field: '/nhan-vien' },
  period_draft_closed: { title: 'Kỳ công đã chốt nháp', admin: '/quan-tri/ky-cong', field: '/' },
  period_closed: { title: 'Kỳ công đã chốt chính thức', admin: '/quan-tri/ky-cong', field: '/' },
  period_reopened: { title: 'Kỳ công được mở lại', admin: '/quan-tri/ky-cong', field: '/' },
  complaint_created: { title: 'Phản ánh khách hàng mới', admin: '/quan-tri/phan-anh', field: '/' },
  incident_created: { title: 'Sự cố an ninh mới', admin: '/quan-tri/su-co', field: '/' },
  complaint_updated: { title: 'Phản ánh khách hàng có cập nhật', admin: '/quan-tri/phan-anh', field: '/' },
  incident_updated: { title: 'Sự cố an ninh có cập nhật', admin: '/quan-tri/su-co', field: '/' },
  commendation_created: { title: 'Khen thưởng mục tiêu', admin: '/quan-tri/phan-anh', field: '/' },
  inspection_created: {
    title: 'Biên bản kiểm tra mục tiêu mới',
    admin: '/quan-tri/kiem-tra-muc-tieu',
    field: '/',
  },
  qr_rotated: { title: 'Mã QR mục tiêu đã đổi', admin: '/quan-tri/muc-tieu', field: '/' },
  account_pending: {
    title: 'Tài khoản mới tự đăng ký, chờ cấp quyền',
    admin: '/quan-tri/tai-khoan',
    field: '/',
  },
};

export interface NoticeText {
  title: string;
  body: string;
  /** Đường dẫn trong web để mở khi bấm. */
  url: string;
  /** Cùng tag thì thông báo trên máy thay nhau (leo thang không chồng nhiều dòng). */
  tag: string;
}

export const ALERT_KIND_LABEL: Record<string, string> = {
  post_gap: 'Thủng vị trí',
  missing_checkout: 'Thiếu chấm ra',
  double_checkin: 'Chấm trùng',
  out_of_geofence: 'Chấm ngoài bán kính',
  officer_manual_heavy: 'Chọn tay nhiều',
  abandon_suspect: 'Nghi nghỉ ngang',
  staff_request: 'Xin người bù',
  face_mismatch: 'Chấm mặt không khớp',
  face_uncertain: 'Chấm mặt cần hậu kiểm',
};

export const REQUEST_TYPE_LABEL: Record<string, string> = {
  forgot_in: 'Quên chấm vào',
  forgot_out: 'Quên chấm ra',
  wrong_person: 'Chấm nhầm người',
  dispatch: 'Điều động chưa có lệnh',
  other: 'Khác',
  leave: 'Xin nghỉ phép',
  swap: 'Đổi ca',
};

const LEVEL_LABEL: Record<number, string> = {
  2: 'hành chính chi nhánh',
  3: 'trưởng phòng/lãnh đạo',
};

/** "2026-12-11" → "11/12". */
export function shortDate(ymd?: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? '');
  return m ? `${m[3]}/${m[2]}` : '';
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const join = (...parts: (string | undefined | false | null)[]) => parts.filter(Boolean).join(' ');

/** Ngày hoặc khoảng ngày của đơn: "11/12" hoặc "11/12–13/12". */
function dayRange(p: NoticePayload): string {
  const a = shortDate(p.workDate);
  const b = shortDate(p.toDate);
  return b && b !== a ? `${a}–${b}` : a;
}

function shiftLine(p: NoticePayload): string {
  const d = shortDate(p.workDate);
  // Tên ca đã có thể bắt đầu bằng "Ca" (vd "Ca Sáng"): không thêm lần nữa.
  const shift = p.shiftName ? (/^ca\s/i.test(p.shiftName) ? p.shiftName : `Ca ${p.shiftName}`) : '';
  if (shift && d) return `${shift} ngày ${d}`;
  if (shift) return shift;
  return d ? `Ngày ${d}` : '';
}

export function noticeUrl(p: NoticePayload, app: NoticeApp): string {
  if (p.kind === 'alert') return app === 'admin' ? '/quan-tri/canh-bao' : '/thao-tac?tab=canh-bao';
  if (p.kind === 'request_decided' || p.kind === 'request_pending')
    return app === 'admin' ? '/quan-tri/don-giai-trinh' : '/thao-tac?tab=don';
  if (p.kind === 'roster_changed') return app === 'admin' ? '/quan-tri/phan-ca' : '/nhan-vien';
  if (p.kind === 'contract_expiring')
    return p.contractId ? `/quan-tri/hop-dong/${p.contractId}` : '/quan-tri/hop-dong';
  if (p.kind === 'acceptance_sent') return '/quan-tri/hop-dong/nghiem-thu';
  if (p.kind === 'receivable_overdue') return '/quan-tri/hop-dong/phai-thu?status=overdue';
  if (p.kind === 'certificate_expiring') return '/quan-tri/chung-chi?tab=han';
  if (p.kind === 'complaint_unresolved') return '/quan-tri/phan-anh';
  if (p.kind === 'labor_contract_expiring') return '/quan-tri/nhan-su';
  if (p.kind === 'reminder') return app === 'admin' ? '/quan-tri/nhac-viec' : '/';
  if (p.kind === 'staff_punch') return '/quan-tri/cham-cong-nhan-vien';
  if (p.kind === 'event') {
    const e = EVENT_TEXT[p.event ?? ''];
    if (e) return app === 'admin' ? e.admin : e.field;
  }
  return app === 'admin' ? '/quan-tri/tong-quan' : '/';
}

export function describeNotice(p: NoticePayload, app: NoticeApp = 'field'): NoticeText {
  const url = noticeUrl(p, app);
  const site = p.siteName ?? 'mục tiêu';
  if (p.kind === 'alert') {
    const label = ALERT_KIND_LABEL[p.alertKind ?? ''] ?? 'Cảnh báo';
    const tag = `alert-${p.alertId ?? p.alertKind ?? 'x'}`;
    const esc =
      p.escalated && p.level && LEVEL_LABEL[p.level]
        ? `Chưa ai nhận, đã báo lên ${LEVEL_LABEL[p.level]}.`
        : '';
    const shift = shiftLine(p);
    let body: string;
    switch (p.alertKind) {
      case 'post_gap':
        body = join(
          shift ? `${shift}:` : '',
          p.expected != null
            ? `có ${p.actual ?? 0}/${p.expected} người tại vị trí.`
            : 'thiếu người tại vị trí.',
        );
        break;
      case 'staff_request':
        body = join(
          shift ? `${shift}:` : '',
          p.expected ? `cần ${p.expected} người.` : 'cần người bù.',
          p.note ? `Lý do: ${p.note}` : '',
        );
        break;
      case 'missing_checkout':
        body =
          join(
            p.employeeName ?? 'Nhân viên',
            'chưa chấm ra',
            p.shiftName ? `ca ${p.shiftName}` : '',
            shortDate(p.workDate) ? `ngày ${shortDate(p.workDate)}` : '',
          ) + '.';
        break;
      case 'out_of_geofence':
        body = join(
          p.employeeName ?? 'Nhân viên',
          p.actual != null ? `chấm cách mục tiêu ${p.actual} m` : 'chấm ngoài vùng mục tiêu',
          p.expected != null ? `(bán kính ${p.expected} m).` : '.',
        );
        break;
      case 'face_mismatch':
        body = join(
          p.employeeName ?? 'Nhân viên',
          'chấm mặt không khớp mẫu đã đăng ký, cần duyệt hoặc loại lượt chấm.',
        );
        break;
      case 'face_uncertain':
        body = 'Có lượt chấm mặt chưa chắc khớp hoặc chưa đối chiếu được, cần hậu kiểm.';
        break;
      default:
        body = shift;
    }
    return { title: `${label} · ${site}`, body: cap(join(body, esc)) || label, url, tag };
  }
  if (p.kind === 'staff_punch') {
    return {
      title: `Chấm công bất thường · ${p.employeeName ?? 'Nhân viên'}`,
      body: p.message ?? '',
      url,
      tag: `staff-punch-${p.refId ?? 'x'}`,
    };
  }
  if (p.kind === 'request_decided') {
    const ok = p.status === 'approved';
    return {
      title: `Đơn ${p.code ?? ''} ${ok ? 'đã được duyệt' : 'bị từ chối'}`.replace(/\s+/g, ' '),
      body: join(
        p.employeeName,
        p.requestType ? `· ${REQUEST_TYPE_LABEL[p.requestType] ?? p.requestType}` : '',
        dayRange(p) ? `· ngày ${dayRange(p)}` : '',
      ),
      url,
      tag: `req-${p.requestId ?? p.code ?? 'x'}`,
    };
  }
  if (p.kind === 'roster_changed') {
    const range = dayRange(p);
    const body =
      p.requestType === 'swap'
        ? join(
            p.replacementName ?? 'Người khác',
            'trực thay',
            p.employeeName ?? 'nhân viên',
            p.shiftName ? `ca ${p.shiftName}` : '',
            range ? `ngày ${range}` : '',
          ) + '.'
        : join(
            p.employeeName ?? 'Nhân viên',
            'nghỉ phép',
            range ? `ngày ${range}` : '',
            p.count ? `· ${p.count} ca trống cần xếp bù.` : '.',
          );
    return {
      title: `Lịch ca thay đổi · ${site}${p.code ? ` (đơn ${p.code})` : ''}`,
      body: body.replace(/ \./g, '.'),
      url,
      tag: `roster-${p.requestId ?? p.code ?? 'x'}-${p.siteId ?? ''}`,
    };
  }
  if (p.kind === 'request_pending') {
    return {
      title: `Đơn ${p.code ?? ''} chờ bạn duyệt`.replace(/\s+/g, ' '),
      body: join(
        p.employeeName,
        p.requestType ? `· ${REQUEST_TYPE_LABEL[p.requestType] ?? p.requestType}` : '',
        dayRange(p) ? `· ngày ${dayRange(p)}` : '',
      ),
      url,
      tag: `req-${p.requestId ?? p.code ?? 'x'}`,
    };
  }
  if (p.kind === 'acceptance_sent') {
    return {
      title: `Biên bản nghiệm thu ${p.code ?? ''} đã chuyển kế toán`.replace(/\s+/g, ' '),
      body: join(p.message, p.siteName, p.note ? `· ${p.note}` : ''),
      url,
      tag: `acceptance-${p.contractId ?? p.code ?? 'x'}`,
    };
  }
  if (p.kind === 'receivable_overdue') {
    return {
      title: `Phải thu quá hạn ${p.count ?? 0} ngày`,
      body: join(p.code, p.message, shortDate(p.toDate) ? `(hạn ${shortDate(p.toDate)})` : ''),
      url,
      tag: `receivable-${p.receivableId ?? p.code ?? 'x'}`,
    };
  }
  if (p.kind === 'contract_expiring') {
    const left = p.count ?? 0;
    return {
      title: `Hợp đồng ${p.code ?? ''} sắp hết hạn`.replace(/\s+/g, ' '),
      body: join(
        p.message,
        left > 0 ? `· còn ${left} ngày` : '· hết hạn hôm nay',
        shortDate(p.toDate) ? `(hết hạn ${shortDate(p.toDate)})` : '',
      ),
      url,
      tag: `contract-${p.contractId ?? p.code ?? 'x'}`,
    };
  }
  if (p.kind === 'certificate_expiring') {
    const left = p.count ?? 0;
    return {
      title: `Chứng chỉ ${p.code ?? ''} sắp hết hạn`.replace(/\s+/g, ' '),
      body: join(
        p.employeeName,
        left > 0 ? `· còn ${left} ngày` : '· hết hạn hôm nay',
        shortDate(p.toDate) ? `(hết hạn ${shortDate(p.toDate)})` : '',
      ),
      url,
      tag: `certificate-${p.certificateId ?? p.code ?? 'x'}`,
    };
  }
  if (p.kind === 'labor_contract_expiring') {
    const left = p.count ?? 0;
    return {
      title: `Hợp đồng lao động ${p.code ?? ''} sắp hết hạn`.replace(/\s+/g, ' '),
      body: join(
        p.employeeName,
        left > 0 ? `· còn ${left} ngày` : '· hết hạn hôm nay',
        shortDate(p.toDate) ? `(hết hạn ${shortDate(p.toDate)})` : '',
      ),
      url,
      tag: `labor-contract-${p.employeeId ?? p.code ?? 'x'}`,
    };
  }
  if (p.kind === 'reminder') {
    const left = p.count ?? 0;
    const when = left > 1 ? `còn ${left} ngày` : left === 1 ? 'ngày mai' : 'hôm nay';
    const title =
      p.reminderKind === 'birthday'
        ? `Sinh nhật · ${p.subjectName ?? p.message ?? ''}`
        : (p.message ?? 'Nhắc việc');
    return {
      title: title.trim(),
      body: join(
        p.reminderKind === 'birthday' && p.message && p.message !== p.subjectName ? p.message : '',
        p.reminderKind !== 'birthday' && p.subjectName ? p.subjectName : '',
        shortDate(p.toDate) ? `· ${when} (${shortDate(p.toDate)})` : `· ${when}`,
        p.note ? `· ${p.note}` : '',
      ).replace(/^· /, ''),
      url,
      tag: `reminder-${p.reminderId ?? 'x'}-${p.toDate ?? ''}`,
    };
  }
  if (p.kind === 'complaint_unresolved') {
    return {
      title: 'Phản ánh khách hàng chưa xử lý',
      body: join(`${site}:`, 'phản ánh', shortDate(p.workDate), 'đã quá 24 giờ chưa được tiếp nhận.'),
      url,
      tag: `complaint-${p.complaintId ?? 'x'}`,
    };
  }
  if (p.kind === 'event') {
    const e = EVENT_TEXT[p.event ?? ''];
    const route =
      p.fromSiteName && p.toSiteName
        ? `${p.fromSiteName} → ${p.toSiteName}`
        : (p.toSiteName ?? p.siteName ?? '');
    const shift = shiftLine(p);
    return {
      title: e?.title ?? 'Thông báo',
      body: cap(
        join(
          p.employeeName,
          route && `· ${route}`,
          shift && `· ${shift}`,
          p.count != null && `· ${p.count} ca`,
          p.message,
          p.actorName && `(bởi ${p.actorName})`,
        ),
      ),
      url,
      tag: `event-${p.event ?? 'x'}-${p.refId ?? ''}`,
    };
  }
  if (p.kind === 'test') {
    return { title: 'Thông báo thử', body: p.message ?? 'Máy này đã nhận được thông báo.', url, tag: 'test' };
  }
  return { title: 'Thông báo', body: p.message ?? '', url, tag: 'other' };
}
