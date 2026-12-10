import { connection } from 'next/server';
import { LoginScreen } from '@/components/login/login-screen';

export default async function LoginPage() {
  // Giờ hiển thị lấy từ máy chủ lúc render; client chỉ đếm tiếp theo độ lệch.
  await connection();
  return <LoginScreen serverNow={Date.now()} />;
}
