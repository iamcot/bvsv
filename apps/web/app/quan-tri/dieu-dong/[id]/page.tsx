'use client';

import { useParams } from 'next/navigation';
import { DispatchDetail } from '../../../../components/detail/dispatch-detail';

/** Đường dẫn trực tiếp tới lệnh (liên kết cũ, in PDF); trong danh sách lệnh mở bằng drawer. */
export default function DispatchLetterPage() {
  const { id } = useParams<{ id: string }>();
  return <DispatchDetail id={id} />;
}
