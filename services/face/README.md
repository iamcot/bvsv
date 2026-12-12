# services/face

Dịch vụ nhận diện khuôn mặt (Python, ONNX: InsightFace `buffalo_s`, chạy CPU, ~50–150 ms/ảnh). Chỉ API NestJS gọi nội bộ (cổng 127.0.0.1:8100).

- `POST /embed` (thân thô JPEG/PNG): các khuôn mặt tìm thấy (lớn nhất trước): hộp, điểm phát hiện, vector 512 chiều đã chuẩn hóa, chất lượng (cỡ mặt, độ nét, độ sáng, nghiêng).
- `GET /health`.
- Dịch vụ **không lưu gì**. So khớp (cosine) và lưu vector (mã hóa AES-GCM, bảng `face_templates`) do API làm.

## Cài và chạy (không Docker)

```bash
cd services/face
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
./run.sh            # lần đầu tự tải mô hình (~120 MB) vào services/face/models
# pm2: pm2 start services/face/run.sh --name bvsv-face --interpreter bash
```

Biến môi trường (service): `FACE_PORT` (8100), `FACE_MODELS_DIR`, `FACE_THREADS` (2; iMac chạy chung Sugami nên giữ thấp), `FACE_DET_SIZE` (480), `FACE_TOKEN` (tùy chọn).
Biến của API: `FACE_SERVICE_URL=http://127.0.0.1:8100`, `FACE_TOKEN`, `FACE_ACCEPT` (0.45), `FACE_GRAY` (0.30). Không đặt `FACE_SERVICE_URL` thì chấm bằng mặt chỉ lưu ảnh, gắn cờ `face_unverified` như trước.

Đã đo thử (tổng hợp, ảnh chân dung giả lập): cùng người sau lật/tối/mờ/xoay 0,95–0,99; người khác ≈ 0. Ngưỡng 0,45/0,30 chỉ là mốc đầu: **phải chỉnh bằng ảnh thật trên điện thoại ban đêm, ngoài trời, đội mũ** (màn "Thử nhận diện" ghi lại điểm để so).
