import { z } from 'zod';

/** Giấy tờ trong hồ sơ nhân sự (theo cột "Tình trạng hồ sơ" của file danh sách lao động). */
export const DOSSIER_ITEMS = {
  commitment: 'Phiếu thông tin + cam kết',
  resume: 'Sơ yếu lý lịch',
  background: 'Xác nhận nhân sự / lý lịch tư pháp',
  healthCert: 'Giấy khám sức khỏe',
  idCopy: 'Bản sao CCCD',
  diploma: 'Bằng cấp',
  certificates: 'Chứng chỉ',
} as const;
export type DossierKey = keyof typeof DOSSIER_ITEMS;
export const DOSSIER_KEYS = Object.keys(DOSSIER_ITEMS) as DossierKey[];

export const dossierItemSchema = z.object({
  done: z.boolean(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  note: z.string().trim().max(150).nullable().optional(),
});
export const dossierSchema = z.object({
  /** Ghi chú chung về bộ hồ sơ, vd. "G (QĐ xuất ngũ)". */
  summary: z.string().trim().max(150).nullable().optional(),
  items: z.partialRecord(z.enum(DOSSIER_KEYS as [DossierKey, ...DossierKey[]]), dossierItemSchema),
});
export type Dossier = z.infer<typeof dossierSchema>;
