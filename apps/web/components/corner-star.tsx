/**
 * Ngôi sao Sao Vàng in chìm ở góc phải trên mọi trang (trang trí, không nhận thao tác).
 * Desktop: sao lớn bị cắt ở góc. Điện thoại: chỉ lộ nửa trái của sao.
 */
export function CornerStar() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 100 100" className="corner-star">
      <polygon
        points="50,4 61,38 97,38 68,60 79,95 50,73 21,95 32,60 3,38 39,38"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <polygon
        points="50,18 58,42 84,42 63,57 71,82 50,67 29,82 37,57 16,42 42,42"
        fill="none"
        stroke="currentColor"
        strokeWidth="0.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}
