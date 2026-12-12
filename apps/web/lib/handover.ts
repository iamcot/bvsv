/** Bàn giao ca trực (Đề án IV.5): biên bản giao nhận giữa ca trước và ca sau tại một mục tiêu. */
export type Handover = {
  id: string;
  siteId: string;
  siteName?: string;
  postId: string | null;
  workDate: string;
  fromShiftTemplateId: string;
  toShiftTemplateId: string;
  headcountOut: number;
  headcountIn: number;
  equipmentNote: string | null;
  incidentNote: string | null;
  summary: string | null;
  status: 'draft' | 'confirmed';
  createdBy: string;
  createdByName?: string;
  confirmedBy?: string | null;
  confirmedAt?: string | null;
  createdAt: string;
};
export const HANDOVER_STATUS = {
  draft: ['Chờ ca nhận xác nhận', 'p-warn'],
  confirmed: ['Đã xác nhận', 'p-ok'],
} as const;
