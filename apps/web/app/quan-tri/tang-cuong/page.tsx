import { redirect } from 'next/navigation';

/** Đã gộp vào trang Điều động nhân sự (thẻ Điều động tăng cường). */
export default function Moved() {
  redirect('/quan-tri/dieu-dong?tab=tang-cuong');
}
