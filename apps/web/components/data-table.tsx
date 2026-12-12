'use client';

import { RightOutlined } from '@ant-design/icons';
import { Card, Table, type TableColumnsType } from 'antd';
import type { ReactNode } from 'react';
import { TableCard } from './ui';

export type Column<T> = {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Có giá trị này thì cột sắp xếp được. */
  sort?: (row: T) => string | number;
  className?: string;
  align?: 'left' | 'right' | 'center';
  width?: number | string;
  /** Cố định cột bên phải khi cuộn ngang (cột `status` tự cố định). */
  fixedRight?: boolean;
};

type Props<T> = {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  pageSize?: number;
  /** Bật cột chọn nhiều; trả về các khóa đang chọn. */
  selectable?: boolean;
  onSelectionChange?: (keys: string[]) => void;
  onRowClick?: (row: T) => void;
  activeKey?: string;
  empty?: string;
  loading?: boolean;
  /** Có tiêu đề thì bảng nằm trong thẻ "tiêu đề + số dòng + ô tìm kiếm". */
  title?: ReactNode;
  search?: string;
  onSearch?: (q: string) => void;
  searchPlaceholder?: string;
  extra?: ReactNode;
  toolbar?: ReactNode;
};

/** Bảng dùng chung = antd Table (sắp xếp, phân trang, chọn nhiều). Lọc do trang gọi tự làm rồi truyền `rows`. */
export function DataTable<T extends object>({
  columns,
  rows,
  rowKey,
  pageSize = 15,
  selectable,
  onSelectionChange,
  onRowClick,
  activeKey,
  empty = 'Không có kết quả phù hợp.',
  loading,
  title,
  search,
  onSearch,
  searchPlaceholder,
  extra,
  toolbar,
}: Props<T>) {
  // Cột trạng thái (và chevron của dòng bấm được) cố định bên phải, luôn nằm cuối bảng.
  const isFixed = (c: Column<T>) => c.fixedRight || c.key === 'status' || c.header === '';
  const ordered = [...columns.filter((c) => !isFixed(c)), ...columns.filter(isFixed)];
  const cols: TableColumnsType<T> = ordered.map((c) => {
    const f = c.sort;
    return {
      fixed: isFixed(c) ? ('right' as const) : undefined,
      key: c.key,
      title: c.header,
      className: c.className,
      align: c.align,
      width: c.width,
      render: (_: unknown, row: T) => c.cell(row),
      sorter: f
        ? (a: T, b: T) => {
            const x = f(a);
            const y = f(b);
            return x < y ? -1 : x > y ? 1 : 0;
          }
        : undefined,
    };
  });

  if (onRowClick)
    cols.push({
      key: '__chevron',
      title: '',
      width: 44,
      fixed: 'right',
      align: 'center',
      render: () => <RightOutlined style={{ fontSize: 12, opacity: 0.45 }} aria-label="Xem chi tiết" />,
    });

  const table = (
    <Table<T>
      columns={cols}
      dataSource={rows}
      rowKey={rowKey}
      loading={loading}
      size="middle"
      scroll={{ x: 'max-content' }}
      locale={{ emptyText: empty }}
      pagination={
        rows.length > pageSize
          ? {
              pageSize,
              showSizeChanger: false,
              size: 'small',
              showTotal: (n, [a, b]) => `${a}–${b} / ${n} dòng`,
              style: { marginInline: 16 },
            }
          : false
      }
      rowSelection={
        selectable
          ? { onChange: (keys) => onSelectionChange?.(keys.map(String)), columnWidth: 40 }
          : undefined
      }
      onRow={onRowClick ? (r) => ({ onClick: () => onRowClick(r), style: { cursor: 'pointer' } }) : undefined}
      rowClassName={(r) => (activeKey && rowKey(r) === activeKey ? 'ant-table-row-selected' : '')}
    />
  );

  if (title !== undefined)
    return (
      <TableCard
        title={title}
        count={rows.length}
        search={search}
        onSearch={onSearch}
        searchPlaceholder={searchPlaceholder}
        extra={extra}
        toolbar={toolbar}
      >
        {table}
      </TableCard>
    );
  return (
    <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
      {toolbar ? <div className="flex flex-wrap items-center gap-2 p-4 pb-0">{toolbar}</div> : null}
      {table}
    </Card>
  );
}
