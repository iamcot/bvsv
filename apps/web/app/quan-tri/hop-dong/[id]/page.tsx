'use client';

import { useParams } from 'next/navigation';
import { ContractDetail } from '../../../../components/detail/contract-detail';

/** Đường dẫn trực tiếp tới hợp đồng; trong danh sách hợp đồng mở bằng drawer. */
export default function ContractDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <ContractDetail id={id} />;
}
