import { describe, expect, it } from 'vitest';
import {
  defaultDispatchLetterSettings,
  dispatchLetterFilename,
  dispatchLetterModel,
  mergeDispatchLetterSettings,
  type DispatchLetterData,
} from './dispatch-letter.js';

const base: DispatchLetterData = {
  settings: defaultDispatchLetterSettings(),
  issuedDate: '2026-12-10',
  employee: {
    fullName: 'Nguyễn Văn An',
    code: '9990001',
    dob: '1990-07-22',
    cccd: '000000000001',
    cccdIssuedAt: '2021-06-29',
    cccdIssuedPlace: 'Cục CS QLHC về TTXH',
    permanentAddress: '1 Đường Giả, Phường 1',
    phone: '0900000000',
    education: '12/12',
    title: null,
    hasPhoto: false,
  },
  siteLabel: 'Khách hàng A – Mục tiêu B',
  replaces: 'Trần Văn Bình',
  workDate: '2026-12-11',
  shiftStart: '07:00',
  shiftEnd: '19:00',
  reason: 'Tăng cường thay nhân sự nghỉ phép.',
};
const text = (runs: { text: string }[]) => runs.map((r) => r.text).join('');

describe('dispatch letter model', () => {
  it('follows the company template', () => {
    const m = dispatchLetterModel(base);
    expect(m.dateLine).toBe('TP. Hồ Chí Minh, ngày 10 tháng 12 năm 2026');
    expect(text(m.intro)).toContain(
      'quyết định điều động nhân viên Nguyễn Văn An đến nhận nhiệm vụ bảo vệ tại: Khách hàng A – Mục tiêu B',
    );
    expect(text(m.assignment)).toBe(
      'Nhân viên Nguyễn Văn An được điều động đến làm việc tại vị trí trên thay nhân sự Trần Văn Bình, Ca trực từ 7h00’ – 19h00’ ngày 11/12/2026.',
    );
    expect(m.profile.find((p) => p.label === 'Ngày tháng năm sinh')?.value).toBe('22/07/1990');
    expect(m.profile.find((p) => p.label === 'Chức vụ')?.value).toBe('Nhân viên');
    expect(m.companyUpper).toBe('CÔNG TY CPDV BẢO VỆ SAO VÀNG FB');
  });
  it('omits the replacement clause when nobody is replaced', () => {
    expect(text(dispatchLetterModel({ ...base, replaces: null }).assignment)).toBe(
      'Nhân viên Nguyễn Văn An được điều động đến làm việc tại vị trí trên, Ca trực từ 7h00’ – 19h00’ ngày 11/12/2026.',
    );
  });
  it('merges stored settings over defaults and ignores junk', () => {
    expect(mergeDispatchLetterSettings({ place: 'Hà Nội' }).place).toBe('Hà Nội');
    expect(mergeDispatchLetterSettings({ place: 5 }).place).toBe('TP. Hồ Chí Minh');
    expect(mergeDispatchLetterSettings(null).basis).toHaveLength(2);
  });
  it('builds a safe file name', () => {
    expect(dispatchLetterFilename('Nguyễn Văn An', 'VTB/79A', '2026-12-11')).toBe(
      'LDD.NV Nguyễn Văn An_VTB 79A_Ngày 11.12.2026.pdf',
    );
  });
});
