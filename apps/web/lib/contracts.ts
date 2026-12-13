export type ContractValue = {
  lineCount: number;
  quantity: number;
  monthlyExVat: number;
  monthlyVat: number;
  monthlyTotal: number;
};

export type ContractRow = {
  id: string;
  number: string;
  status: string;
  displayStatus: string;
  daysLeft: number;
  startDate: string;
  endDate: string;
  signedOn: string | null;
  vatPercent: string | number;
  customer: { id: string; code: string; name: string };
  customerBranch: { id: string; name: string; kind: string } | null;
  orgUnit: { id: string; name: string };
  serviceGroup?: { id: string; name: string } | null;
  owner: { id: string; fullName: string } | null;
  value: ContractValue;
};

export const STATUS_TAG: Record<string, { label: string; color: string }> = {
  draft: { label: 'Nháp', color: 'default' },
  active: { label: 'Hiệu lực', color: 'green' },
  expiring: { label: 'Sắp hết hạn', color: 'orange' },
  expired: { label: 'Đã hết hạn', color: 'red' },
  terminated: { label: 'Đã thanh lý', color: 'volcano' },
  cancelled: { label: 'Đã hủy', color: 'default' },
};

export const vnd = (n: number | string | null | undefined) =>
  n == null ? '—' : `${Math.round(Number(n)).toLocaleString('vi-VN')} đ`;

export const fmtDate = (d: string | null | undefined) =>
  d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '—';
