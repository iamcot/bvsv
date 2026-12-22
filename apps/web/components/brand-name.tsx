/** Tên hệ thống. `stacked`: khối giữa trang đăng nhập; mặc định: bản hai dòng gọn cho thanh đầu trang. */
export function BrandName({
  stacked = false,
  accent = 'text-[#1677ff]',
}: {
  stacked?: boolean;
  /** Màu chữ OPERATIONS (đổi khi đặt trên nền màu). */
  accent?: string;
}) {
  if (stacked)
    return (
      <h1 className="m-0 flex flex-col items-center">
        <span className="text-[26px] font-extrabold leading-8 tracking-wide">SAO VÀNG FB</span>
        <span className={`pl-[0.42em] text-[15px] font-semibold leading-6 tracking-[0.42em] ${accent}`}>
          OPERATIONS
        </span>
        <span className="mt-2 text-[12.5px] font-normal leading-5 opacity-60">
          Centralized Operations Management System
        </span>
      </h1>
    );
  return (
    <span className="flex flex-col whitespace-nowrap leading-none">
      <b className="text-[13px] leading-[16px] tracking-wide sm:text-[15px] sm:leading-[17px]">SAO VÀNG FB</b>
      <span
        className={`text-[9px] font-semibold leading-[12px] tracking-[0.3em] sm:text-[10px] sm:leading-[13px] sm:tracking-[0.34em] ${accent}`}
      >
        OPERATIONS
      </span>
    </span>
  );
}
