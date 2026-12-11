import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { defaultDispatchLetterSettings, dispatchLetterModel } from '@bvsv/shared';
import { renderDispatchLetterPdf } from './letter-pdf.js';

describe('dispatch letter PDF', () => {
  it('renders an A4 PDF with Vietnamese text', async () => {
    const m = dispatchLetterModel({
      settings: { ...defaultDispatchLetterSettings(), signerName: 'Nguyễn Văn Ký' },
      issuedDate: '2026-12-10',
      employee: {
        fullName: 'Lê Văn Giả',
        code: '9990001',
        dob: '1990-07-22',
        cccd: '000000000001',
        cccdIssuedAt: '2021-06-29',
        cccdIssuedPlace: 'Cục trưởng cục CS QLHC về TTXH',
        permanentAddress: '1/2 KP 3, Phường 4, Thị xã Giả Định, Tỉnh Mẫu',
        phone: '0900000000',
        education: '12/12',
        title: null,
        hasPhoto: false,
      },
      siteLabel: 'Ngân hàng Mẫu Việt Nam – Trung tâm Quản lý Tiền mặt – 1 Đường Giả',
      replaces: 'Trần Văn Thay',
      workDate: '2026-12-11',
      shiftStart: '07:00',
      shiftEnd: '19:00',
      reason: 'Tăng cường thay nhân sự nghỉ phép.',
    });
    const pdf = await renderDispatchLetterPdf(m);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    if (process.env.LETTER_PDF_OUT) writeFileSync(process.env.LETTER_PDF_OUT, pdf);
  });
});
