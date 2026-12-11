import { z } from 'zod';

/** Cấu hình in lệnh điều động (lưu ở bảng `settings`, khóa `dispatch_letter`). */
export const DISPATCH_LETTER_KEY = 'dispatch_letter';

const line = z.string().trim().max(200);
export const dispatchLetterSettingsSchema = z.object({
  /** Tên công ty in trong thân lệnh và khối ký, vd. "Công ty CPDV Bảo Vệ Sao Vàng FB". */
  companyName: line.min(1),
  /** Địa danh ở dòng ngày tháng, vd. "TP. Hồ Chí Minh". */
  place: line.min(1),
  /** Dòng nhỏ dưới logo (website). */
  website: line,
  /** Các dòng "Căn cứ…". */
  basis: z.array(line.min(1)).max(6),
  signerTitle: line,
  signerName: line,
  /** Khóa file logo trong storage (tải lên ở màn Cấu hình). */
  logoKey: z.string().max(255).nullable(),
});
export type DispatchLetterSettings = z.infer<typeof dispatchLetterSettingsSchema>;

export function defaultDispatchLetterSettings(): DispatchLetterSettings {
  return {
    companyName: 'Công ty CPDV Bảo Vệ Sao Vàng FB',
    place: 'TP. Hồ Chí Minh',
    website: 'baovesaovang.vn',
    basis: [
      'Căn cứ vào Quyết định thành lập Công ty CPDV Bảo Vệ Sao Vàng FB;',
      'Căn cứ vào tình hình thực tế tại mục tiêu bảo vệ.',
    ],
    signerTitle: 'Phó Giám đốc',
    signerName: '',
    logoKey: null,
  };
}

/** Trộn giá trị đã lưu lên mặc định; giá trị hỏng rơi về mặc định. */
export function mergeDispatchLetterSettings(stored: unknown): DispatchLetterSettings {
  const d = defaultDispatchLetterSettings();
  if (!stored || typeof stored !== 'object') return d;
  const r = dispatchLetterSettingsSchema.partial().safeParse(stored);
  if (!r.success) return d;
  const out: DispatchLetterSettings = { ...d };
  for (const [k, v] of Object.entries(r.data)) if (v !== undefined) Object.assign(out, { [k]: v });
  return out;
}

/** Dữ liệu một lệnh điều động, đủ để dựng bản xem và bản PDF giống nhau. */
export interface DispatchLetterData {
  settings: DispatchLetterSettings;
  /** Ngày ký (YYYY-MM-DD, giờ VN). */
  issuedDate: string;
  employee: {
    fullName: string;
    code: string;
    dob: string | null;
    cccd: string;
    cccdIssuedAt: string | null;
    cccdIssuedPlace: string | null;
    permanentAddress: string | null;
    phone: string | null;
    education: string | null;
    title: string | null;
    hasPhoto: boolean;
  };
  /** Tên nơi nhận đầy đủ, vd. "Ngân hàng X – Chi nhánh Y". */
  siteLabel: string;
  replaces: string | null;
  /** Ngày công (YYYY-MM-DD) và giờ ca "HH:mm". */
  workDate: string;
  shiftStart: string | null;
  shiftEnd: string | null;
  reason: string;
}

export type LetterRun = { text: string; bold?: boolean };

export interface DispatchLetterModel {
  website: string;
  dateLine: string;
  title: string;
  basis: string[];
  intro: LetterRun[];
  profile: { label: string; value: string; extra?: { label: string; value: string } }[];
  assignment: LetterRun[];
  reason: string;
  effective: string;
  companyUpper: string;
  signerTitle: string;
  signerName: string;
}

/** YYYY-MM-DD → dd/mm/yyyy. */
export const viDate = (ymd: string | null): string => {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-');
  return `${d}/${m}/${y}`;
};

/** "07:00" → "7h00’". */
export const viShiftTime = (hhmm: string): string => {
  const [h, m] = hhmm.split(':');
  return `${Number(h)}h${m ?? '00'}’`;
};

/** Dựng nội dung lệnh theo mẫu "Lệnh điều động nhân sự" của công ty (bản xem web và PDF dùng chung). */
export function dispatchLetterModel(d: DispatchLetterData): DispatchLetterModel {
  const [y, m, day] = d.issuedDate.split('-');
  const s = d.settings;
  const e = d.employee;
  const name = e.fullName;
  const shift =
    d.shiftStart && d.shiftEnd
      ? `Ca trực từ ${viShiftTime(d.shiftStart)} – ${viShiftTime(d.shiftEnd)} ngày ${viDate(d.workDate)}.`
      : `Ngày ${viDate(d.workDate)}.`;
  return {
    website: s.website,
    dateLine: `${s.place}, ngày ${day} tháng ${m} năm ${y}`,
    title: 'LỆNH ĐIỀU ĐỘNG NHÂN SỰ',
    basis: s.basis,
    intro: [
      { text: `${s.companyName} quyết định điều động nhân viên ` },
      { text: name, bold: true },
      {
        text: ` đến nhận nhiệm vụ bảo vệ tại: ${d.siteLabel}, trích ngang lý lịch của nhân viên như sau:`,
      },
    ],
    profile: [
      { label: 'Họ và tên', value: name },
      { label: 'MSNV', value: e.code },
      { label: 'Ngày tháng năm sinh', value: viDate(e.dob) },
      { label: 'Số CMND/CCCD', value: e.cccd },
      {
        label: 'Cấp ngày',
        value: viDate(e.cccdIssuedAt),
        extra: { label: 'Tại', value: e.cccdIssuedPlace ?? '' },
      },
      { label: 'Địa chỉ thường trú', value: e.permanentAddress ?? '' },
      { label: 'Số điện thoại', value: e.phone ?? '' },
      { label: 'Trình độ văn hóa', value: e.education ?? '' },
      { label: 'Chức vụ', value: e.title?.trim() || 'Nhân viên' },
    ],
    assignment: [
      { text: 'Nhân viên ' },
      { text: name, bold: true },
      ...(d.replaces
        ? [
            { text: ' được điều động đến làm việc tại vị trí trên thay nhân sự ' },
            { text: `${d.replaces},`, bold: true },
            { text: ` ${shift}` },
          ]
        : [{ text: ` được điều động đến làm việc tại vị trí trên, ${shift}` }]),
    ],
    reason: d.reason,
    effective: 'Lệnh điều động này có hiệu lực kể từ ngày ký.',
    companyUpper: s.companyName.toLocaleUpperCase('vi-VN'),
    signerTitle: s.signerTitle.toLocaleUpperCase('vi-VN'),
    signerName: s.signerName,
  };
}

/** Tên file gợi ý: "LDD.NV <Họ tên>_<Mục tiêu>_Ngày dd.mm.yyyy.pdf" (bỏ ký tự không hợp lệ). */
export function dispatchLetterFilename(fullName: string, siteName: string, workDate: string): string {
  const clean = (v: string) =>
    v
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  return `LDD.NV ${clean(fullName)}_${clean(siteName)}_Ngày ${viDate(workDate).replace(/\//g, '.')}.pdf`;
}
