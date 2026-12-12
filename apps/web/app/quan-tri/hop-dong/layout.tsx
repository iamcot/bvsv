import type { ReactNode } from 'react';
import { AntdProvider } from '../../../components/hop-dong/antd-provider';

export default function ContractsLayout({ children }: { children: ReactNode }) {
  return <AntdProvider>{children}</AntdProvider>;
}
