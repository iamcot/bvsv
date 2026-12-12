'use client';

import { SearchOutlined } from '@ant-design/icons';
import { Alert, App, Card, Empty, Input, Pagination, Spin, Statistic, Typography } from 'antd';
import { useCallback, type ReactNode } from 'react';
import { WorkUnitNote } from './work-unit';

/** `scoped`: trang lọc theo "phạm vi làm việc", hiện dòng "Đang xem: …" khi đang lọc. */
export function PageHeader({
  title,
  sub,
  actions,
  scoped,
}: {
  title: string;
  sub?: string;
  actions?: ReactNode;
  scoped?: boolean;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start gap-3">
      <div className="min-w-0">
        <Typography.Title level={4} style={{ margin: 0 }}>
          {title}
        </Typography.Title>
        {sub ? (
          <Typography.Text type="secondary" style={{ display: 'block', marginTop: 4 }}>
            {sub}
          </Typography.Text>
        ) : null}
        {scoped ? <WorkUnitNote /> : null}
      </div>
      {actions ? <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** Thẻ số liệu = antd Card + Statistic. */
export function Kpi({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'ok' | 'warn' | 'bad';
}) {
  const color =
    tone === 'bad' ? '#cf1322' : tone === 'warn' ? '#d46b08' : tone === 'ok' ? '#389e0d' : undefined;
  return (
    <Card variant="outlined" styles={{ body: { padding: '16px 20px' } }}>
      <Statistic title={label} value={value} styles={color ? { content: { color } } : undefined} />
      {hint ? (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {hint}
        </Typography.Text>
      ) : null}
    </Card>
  );
}

/** Lưới các thẻ số liệu, đều cột như hàng thẻ của antd Pro. */
export function KpiRow({ children, cols = 4 }: { children: ReactNode; cols?: 2 | 3 | 4 | 5 | 6 }) {
  const lg = {
    2: 'lg:grid-cols-2',
    3: 'lg:grid-cols-3',
    4: 'lg:grid-cols-4',
    5: 'lg:grid-cols-5',
    6: 'lg:grid-cols-6',
  }[cols];
  return <div className={`mb-4 grid grid-cols-2 gap-4 ${lg}`}>{children}</div>;
}

/**
 * Thẻ bao bảng: tiêu đề + số lượng + ô tìm kiếm / nút ở bên phải (như "All Employees 32").
 * `search`: có thì hiện ô tìm kiếm.
 */
export function TableCard({
  title,
  count,
  search,
  onSearch,
  searchPlaceholder = 'Tìm kiếm…',
  extra,
  toolbar,
  children,
  flush = true,
}: {
  title: ReactNode;
  count?: number;
  search?: string;
  onSearch?: (q: string) => void;
  searchPlaceholder?: string;
  extra?: ReactNode;
  /** Hàng bộ lọc nằm trong thẻ, trên bảng. */
  toolbar?: ReactNode;
  children: ReactNode;
  /** Bảng sát mép thẻ (mặc định). */
  flush?: boolean;
}) {
  return (
    <Card
      className="mb-4"
      title={
        <span className="flex items-center gap-2">
          <span>{title}</span>
          {count !== undefined ? <CountBadge n={count} /> : null}
        </span>
      }
      extra={
        onSearch || extra ? (
          <span className="flex items-center gap-2 py-2">
            {onSearch ? (
              <Input
                allowClear
                prefix={<SearchOutlined style={{ color: 'rgba(0,0,0,.25)' }} />}
                placeholder={searchPlaceholder}
                value={search}
                onChange={(e) => onSearch(e.target.value)}
                style={{ width: 240 }}
                className="hidden! sm:inline-flex!"
              />
            ) : null}
            {extra}
          </span>
        ) : undefined
      }
      styles={{ body: { padding: flush && !toolbar ? 0 : undefined } }}
    >
      {onSearch ? (
        <div className="p-3 sm:hidden">
          <Input
            allowClear
            prefix={<SearchOutlined style={{ color: 'rgba(0,0,0,.25)' }} />}
            placeholder={searchPlaceholder}
            value={search}
            onChange={(e) => onSearch(e.target.value)}
          />
        </div>
      ) : null}
      {toolbar ? <div className="mb-4 flex flex-wrap items-center gap-2">{toolbar}</div> : null}
      {children}
    </Card>
  );
}

export function CountBadge({ n }: { n: number }) {
  return (
    <span
      style={{
        fontSize: 12,
        fontWeight: 500,
        lineHeight: '20px',
        padding: '0 8px',
        borderRadius: 4,
        background: 'var(--c-track)',
        color: 'var(--c-ink)',
      }}
    >
      {n.toLocaleString('vi-VN')}
    </span>
  );
}

/** Hàng bộ lọc trong một thẻ antd. */
export function FilterBar({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <Card className={`mb-4 ${className}`} styles={{ body: { padding: 16 } }}>
      <div className="flex flex-wrap items-end gap-3">{children}</div>
    </Card>
  );
}

/** Ô lọc có nhãn phía trên (nhãn 14px, màu chữ chính như antd Form dọc). */
export function Field({
  label,
  children,
  className = '',
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <span style={{ fontSize: 14, color: 'var(--c-ink)' }}>{label}</span>
      {children}
    </div>
  );
}

export function Pill({ cls, children }: { cls: string; children: ReactNode }) {
  return <span className={`pill ${cls}`}>{children}</span>;
}

export function EmptyRow({
  colSpan,
  text = 'Không có kết quả phù hợp.',
}: {
  colSpan: number;
  text?: string;
}) {
  return (
    <tr>
      <td colSpan={colSpan} className="td py-8 text-center text-faint">
        {text}
      </td>
    </tr>
  );
}

export function StateNote({
  loading,
  error,
  children,
}: {
  loading: boolean;
  error: string;
  children?: ReactNode;
}) {
  if (error) return <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />;
  if (loading)
    return (
      <div className="mb-4 flex items-center gap-2 text-faint">
        <Spin size="small" /> Đang tải…
      </div>
    );
  return <>{children}</>;
}

/** Phân trang phía máy chủ = antd Pagination (căn phải, có tổng). */
export function Pager({
  page,
  pages,
  total,
  unit = 'dòng',
  onChange,
}: {
  page: number;
  pages: number;
  total?: number;
  unit?: string;
  onChange: (p: number) => void;
}) {
  if (pages <= 1) return null;
  return (
    <div className="mt-4 flex justify-end">
      <Pagination
        current={page}
        total={pages * 10}
        pageSize={10}
        showSizeChanger={false}
        onChange={onChange}
        showTotal={total !== undefined ? () => `${total.toLocaleString('vi-VN')} ${unit}` : undefined}
      />
    </div>
  );
}

/** Thẻ rỗng = antd Empty trong Card. */
export function EmptyCard({ text = 'Không có kết quả phù hợp.' }: { text?: ReactNode }) {
  return (
    <Card>
      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={text} />
    </Card>
  );
}

/**
 * Lỗi của thao tác (bấm nút trên trang) hiện thành popup, không phải dải đỏ trên đầu trang.
 * Dùng thay cho `useState('')`: `[err, setErr]` — `setErr('lý do')` mở popup, `setErr('')` không làm gì; `err` luôn rỗng
 * nên các chỗ cũ vẫn render `{err ? … : null}` mà không hiện gì. Lỗi tải dữ liệu cả trang và lỗi trong biểu mẫu vẫn
 * để trong trang/biểu mẫu.
 */
export function useActionError(): [string, (msg: string) => void] {
  const { modal } = App.useApp();
  const show = useCallback(
    (msg: string) => {
      if (msg)
        modal.error({ title: 'Không thực hiện được', content: msg, okText: 'Đã hiểu', centered: true });
    },
    [modal],
  );
  return ['', show];
}
