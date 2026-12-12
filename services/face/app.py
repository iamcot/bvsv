"""Dịch vụ nhận diện khuôn mặt BVSV (InsightFace ONNX, chạy CPU). Chỉ API NestJS gọi nội bộ.

POST /embed  (thân thô image/jpeg|png)  -> các khuôn mặt tìm thấy: hộp, điểm phát hiện, vector 512 chiều đã chuẩn hóa, chất lượng.
GET  /health
Không lưu gì; so khớp và lưu vector (mã hóa) do API làm.
"""
import os
import time

import cv2
import numpy as np
from fastapi import FastAPI, HTTPException, Request
from insightface.app import FaceAnalysis

MODEL = os.environ.get("FACE_MODEL", "buffalo_s")
ROOT = os.environ.get("FACE_MODELS_DIR", os.path.join(os.path.dirname(__file__), "models"))
TOKEN = os.environ.get("FACE_TOKEN", "")
DET = int(os.environ.get("FACE_DET_SIZE", "480"))
MAX_BYTES = 4 * 1024 * 1024

cv2.setNumThreads(int(os.environ.get("FACE_THREADS", "2")))
analysis = FaceAnalysis(
    name=MODEL,
    root=ROOT,
    allowed_modules=["detection", "recognition"],
    providers=["CPUExecutionProvider"],
    provider_options=[{"intra_op_num_threads": int(os.environ.get("FACE_THREADS", "2"))}],
)
analysis.prepare(ctx_id=-1, det_size=(DET, DET))
app = FastAPI(title="bvsv-face")


def quality(img: np.ndarray, face) -> dict:
    h, w = img.shape[:2]
    x1, y1, x2, y2 = [int(v) for v in face.bbox]
    x1, y1, x2, y2 = max(0, x1), max(0, y1), min(w, x2), min(h, y2)
    crop = cv2.cvtColor(img[y1:y2, x1:x2], cv2.COLOR_BGR2GRAY) if x2 > x1 and y2 > y1 else None
    blur = brightness = 0.0
    if crop is not None and crop.size:
        crop = cv2.resize(crop, (112, 112))
        blur = float(cv2.Laplacian(crop, cv2.CV_64F).var())
        brightness = float(crop.mean())
    yaw = roll = 0.0
    kps = getattr(face, "kps", None)
    if kps is not None:
        le, re, nose = kps[0], kps[1], kps[2]
        eye = max(1e-6, float(np.linalg.norm(re - le)))
        yaw = float((nose[0] - (le[0] + re[0]) / 2) / eye)
        roll = float(np.degrees(np.arctan2(re[1] - le[1], re[0] - le[0])))
    return {
        "faceRatio": round((y2 - y1) / h, 3),
        "blur": round(blur, 1),
        "brightness": round(brightness, 1),
        "yaw": round(yaw, 3),
        "roll": round(roll, 1),
    }


@app.get("/health")
def health():
    return {"ok": True, "model": MODEL}


@app.post("/embed")
async def embed(req: Request):
    if TOKEN and req.headers.get("x-face-token") != TOKEN:
        raise HTTPException(401, "token")
    body = await req.body()
    if not body or len(body) > MAX_BYTES:
        raise HTTPException(413, "image size")
    img = cv2.imdecode(np.frombuffer(body, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(400, "image")
    t = time.time()
    faces = sorted(analysis.get(img), key=lambda f: -(f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]))
    return {
        "width": img.shape[1],
        "height": img.shape[0],
        "ms": int((time.time() - t) * 1000),
        "faces": [
            {
                "bbox": [round(float(v), 1) for v in f.bbox],
                "score": round(float(f.det_score), 3),
                "embedding": [round(float(v), 5) for v in f.normed_embedding],
                "quality": quality(img, f),
            }
            for f in faces[:5]
        ],
    }
