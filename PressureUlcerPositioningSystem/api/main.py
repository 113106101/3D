# api/main.py
# FastAPI：/records（欄位化至 posture_records_new）、/files（靜態圖）、
#         /gate-events（相容舊/新 payload，欄位化至 gate_events_new）、
#         /gate/*、/trigger/*、/gate-simple（精簡查詢）

from __future__ import annotations
from typing import Optional, Dict, Any, List
from datetime import datetime
from zoneinfo import ZoneInfo
import os, base64, hmac, hashlib, time, json
from pathlib import Path

from fastapi import FastAPI, Depends, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field, ConfigDict

from sqlalchemy.orm import Session
from sqlalchemy import select, desc

from fastapi.responses import FileResponse
from cryptography.fernet import Fernet, InvalidToken
from Crypto.Cipher import AES
from Crypto.Util.Padding import pad, unpad

# 本地模組
from .db import (
    get_db, init_db,
    PostureRecordNew, GateEventNew,
)
from .proc import (
    start_gate, stop_gate, gate_status,
    start_model, stop_model, model_status,
)

#  環境變數 / 常數 
API_KEY = os.getenv("API_KEY", "")  # 啟/停端點需 x-api-key；若空字串則不驗證
PUBLIC_BASE_URL = os.getenv("PUBLIC_BASE_URL", "").rstrip("/")
TZ = ZoneInfo("Asia/Taipei")

USE_SIGNED_URLS = os.getenv("USE_SIGNED_URLS", "0") not in ("0", "false", "False")
FILES_URL_TTL = int(os.getenv("FILES_URL_TTL", "600"))
FERNET_KEY = os.getenv("SECRET_KEY", "").strip()
_fernet = Fernet(FERNET_KEY) if (USE_SIGNED_URLS and FERNET_KEY) else None

BASE_DIR = Path(__file__).resolve().parent.parent
CAPTURES_DIR = Path(os.getenv("CAPTURES_DIR", str(BASE_DIR / "captures"))).resolve()
CAPTURES_DIR.mkdir(parents=True, exist_ok=True)

SECRET_KEY = os.getenv("AES_SECRET_KEY").encode("utf-8")  # 32 bytes for AES-256
IV = os.getenv("IV").encode("utf-8")

#  FastAPI 
app = FastAPI(title="Posture API (new)", version="1.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],        
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 靜態圖庫（手機直接讀）
app.mount("/files", StaticFiles(directory=str(CAPTURES_DIR)), name="files")

#  加密 
def _safe_join_capture(rel_path: str) -> Path:
    rel = rel_path.lstrip("/").replace("\\", "/")
    p = (CAPTURES_DIR / rel).resolve()
    if not str(p).startswith(str(CAPTURES_DIR.resolve())):
        raise HTTPException(status_code=400, detail="invalid path")
    if not p.exists():
        raise HTTPException(status_code=404, detail="file not found")
    return p

def encrypt_text(plain_text: str) -> str:
    cipher = AES.new(SECRET_KEY, AES.MODE_CBC, IV)
    padded = pad(plain_text.encode("utf-8"), AES.block_size, style='pkcs7')
    encrypted_bytes = cipher.encrypt(padded)
    return base64.b64encode(encrypted_bytes).decode("utf-8")

def decrypt_text(encrypted_text: str) -> str:
    cipher = AES.new(SECRET_KEY, AES.MODE_CBC, IV)
    decrypted = cipher.decrypt(base64.b64decode(encrypted_text))
    unpadded = unpad(decrypted, AES.block_size, style='pkcs7')
    return unpadded.decode("utf-8")

def _make_encrypted_token(rel_path: str, ttl: int = FILES_URL_TTL) -> str:
    assert _fernet is not None
    exp = int(time.time()) + int(ttl)
    payload = {"p": rel_path, "exp": exp}
    token = _fernet.encrypt(json.dumps(payload, ensure_ascii=False).encode()).decode()
    return token

def _decrypt_token(token: str) -> str:
    assert _fernet is not None
    try:
        data = json.loads(_fernet.decrypt(token.encode(), ttl=None).decode())
    except InvalidToken:
        raise HTTPException(status_code=403, detail="invalid token")
    rel = data.get("p"); exp = int(data.get("exp", 0))
    if not rel or exp <= 0:
        raise HTTPException(status_code=400, detail="bad token payload")
    if time.time() > exp:
        raise HTTPException(status_code=403, detail="token expired")
    return rel

@app.get("/file-sec/{token}")
def file_secure(token: str):
    if not _fernet:
        raise HTTPException(status_code=503, detail="signed url disabled")
    rel = _decrypt_token(token)
    p = _safe_join_capture(rel)
    return FileResponse(str(p))

#  安全：API Key 
def require_api_key(request: Request):
    if not API_KEY:
        return
    if request.headers.get("x-api-key", "") != API_KEY:
        raise HTTPException(status_code=401, detail="invalid api key")


#  時間工具（台灣時間） 
def now_taipei_naive() -> datetime:
    """回傳台灣時間（naive DATETIME，便於寫入 MySQL DATETIME）。"""
    return datetime.now(TZ).replace(tzinfo=None)

def to_taipei_naive(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        # 視為台灣本地時間
        return dt
    # 轉台灣時區，再去掉 tzinfo
    return dt.astimezone(TZ).replace(tzinfo=None)

def parse_iso_to_taipei(ts: Optional[str]) -> Optional[datetime]:
    """
    支援 '2025-09-05T14:44:00', '2025-09-05T14:44:00+08:00', '2025-09-05T06:44:00Z'
    皆轉為台灣時間（naive）。
    """
    if not ts:
        return None
    s = ts.strip()
    try:
        if s.endswith("Z"):
            s = s[:-1]
            dt = datetime.fromisoformat(s).replace(tzinfo=ZoneInfo("UTC"))
        else:
            dt = datetime.fromisoformat(s)
            if dt.tzinfo is None:
                return dt  # 視為台灣本地
        return to_taipei_naive(dt)
    except Exception:
        return None


#  Pydantic 模型 
class PostureIn(BaseModel):
    timestamp_iso: str
    sacrum_class: Optional[str] = None
    sacrum_side: Optional[str] = None
    sacrum_protection: Optional[str] = None
    sacrum_confidence: Optional[float] = None
    heel_class: Optional[str] = None
    heel_confidence: Optional[float] = None
    camera_serial: Optional[str] = None
    camera_name: Optional[str] = None
    model_config = ConfigDict(extra="allow")


class ImagePathsIn(BaseModel):
    rgb_masked_annotated: Optional[str] = None
    depth_panel: Optional[str] = None
    rgb_masked_raw: Optional[str] = None
    model_config = ConfigDict(extra="allow")


class RecordCreate(BaseModel):
    data: PostureIn
    folder: Optional[str] = None
    image_paths: Optional[ImagePathsIn] = Field(
        default=None,
        description="三張圖相對路徑：rgb_masked_annotated / depth_panel / rgb_masked_raw",
    )


class RecordOut(BaseModel):
    id: int
    created_at: datetime
    event_time: Optional[datetime]

    sacrum_class: Optional[str]
    sacrum_side: Optional[str]
    sacrum_protection: Optional[str]
    sacrum_confidence: Optional[float]
    heel_class: Optional[str]
    heel_confidence: Optional[float]
    camera_serial: Optional[str]
    camera_name: Optional[str]

    folder: Optional[str]
    image_rel_annotated: Optional[str]
    image_rel_depth_panel: Optional[str]
    image_rel_raw: Optional[str]

    rgb_masked_annotated_url: Optional[str] = None
    depth_panel_url: Optional[str] = None
    rgb_masked_raw_url: Optional[str] = None

    data: Dict[str, Any]


#  Gate 
class GateEventIn(BaseModel):
    
    event: str
    timestamp_iso: Optional[str] = None
    camera_serial: Optional[str] = None
    camera_name: Optional[str] = None

    bed_count: Optional[int] = None
    ring_count: Optional[int] = None
    bed_present: Optional[int] = None
    nurse_present: Optional[int] = None
    streak: Optional[int] = None
    streak_need: Optional[int] = None
    elapsed: Optional[float] = None
    reason: Optional[str] = None

    trigger_mode: Optional[str] = None
    trigger_cmd: Optional[str] = None
    return_code: Optional[int] = None

    
    info: Optional[Dict[str, Any]] = None

    model_config = ConfigDict(extra="allow")


class GateEventOut(BaseModel):
    id: int
    created_at: datetime
    event_time: Optional[datetime]
    event: str
    camera_serial: Optional[str]
    camera_name: Optional[str]
    bed_count: Optional[int]
    ring_count: Optional[int]
    bed_present: Optional[int]
    nurse_present: Optional[int]
    streak: Optional[int]
    streak_need: Optional[int]
    elapsed: Optional[float]
    reason: Optional[str]
    trigger_mode: Optional[str]
    trigger_cmd: Optional[str]
    return_code: Optional[int]
    info_json: Optional[Dict[str, Any]]


class GateSimpleOut(BaseModel):
    event_time: datetime
    camera_serial: Optional[str] = None
    camera_name: Optional[str] = None
    bed_count: Optional[int] = None
    ring_count: Optional[int] = None
    bed_present: Optional[int] = None  # 0/1
    nurse_present: Optional[int] = None  # 0/1
    result: str  # arrived | no_nurse | no_patient | none


#  工具 
def _full_url_for(request: Request, rel_path: Optional[str]) -> Optional[str]:
    if not rel_path:
        return None
    rel = rel_path[1:] if rel_path.startswith("/") else rel_path
    base = PUBLIC_BASE_URL or str(request.base_url).rstrip("/")
    return f"{base}/files/{rel}"

def _record_to_out(request: Request, row: PostureRecordNew) -> RecordOut:
    return RecordOut(
        id=row.id,
        created_at=row.created_at,
        event_time=row.event_time,
        sacrum_class=row.sacrum_class,
        sacrum_side=row.sacrum_side,
        sacrum_protection=row.sacrum_protection,
        sacrum_confidence=row.sacrum_confidence,
        heel_class=row.heel_class,
        heel_confidence=row.heel_confidence,
        camera_serial=row.camera_serial,
        camera_name=row.camera_name,
        folder=row.folder,
        image_rel_annotated=row.image_rel_annotated,
        image_rel_depth_panel=row.image_rel_depth_panel,
        image_rel_raw=row.image_rel_raw,
        rgb_masked_annotated_url=_full_url_for(request, row.image_rel_annotated),
        depth_panel_url=_full_url_for(request, row.image_rel_depth_panel),
        rgb_masked_raw_url=_full_url_for(request, row.image_rel_raw),
        data=row.payload or {},
    )

def _flatten_from_info(data: GateEventIn) -> GateEventIn:
    """
    相容舊版：若只傳 {event, info}，把 info 內常見鍵補到 top-level。
    """
    if not data.info:
        return data
    info = data.info
    for k in [
        "timestamp_iso", "camera_serial", "camera_name",
        "bed_count", "ring_count", "bed_present", "nurse_present",
        "streak", "streak_need", "elapsed", "reason",
        "trigger_mode", "trigger_cmd", "return_code",
    ]:
        if getattr(data, k, None) is None and k in info:
            setattr(data, k, info.get(k))
    return data

# ===  4 種結果字串 ===
def _gate_result_of_event(ev: str) -> Optional[str]:
    mapping = {
        "arrival_confirmed":  "arrived",    # 兩者都成立
        "timeout_no_nurse":   "no_nurse",   # 護理師沒到
        "timeout_no_patient": "no_patient", # 病人不在
        "timeout_none":       "none",       # 兩個都不在
    }
    return mapping.get(ev)


#  啟動 
@app.on_event("startup")
def on_startup():
    init_db()
    CAPTURES_DIR.mkdir(parents=True, exist_ok=True)


#  Health 
@app.get("/health")
def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "version": app.version,
        "tz": "Asia/Taipei",
        "public_base_url": PUBLIC_BASE_URL or None,
        "captures_dir": str(CAPTURES_DIR),
    }


# Records 
@app.post("/records", response_model=RecordOut)
def create_record(payload: RecordCreate, request: Request, db: Session = Depends(get_db)):
    data_dict = payload.data.model_dump()
    event_dt = parse_iso_to_taipei(data_dict.get("timestamp_iso"))

    rel_annotated = encrypt_text(payload.image_paths.rgb_masked_annotated) if payload.image_paths else None
    rel_depth_panel = encrypt_text(payload.image_paths.depth_panel) if payload.image_paths else None
    rel_raw = encrypt_text(payload.image_paths.rgb_masked_raw) if payload.image_paths else None

    rec = PostureRecordNew(
        created_at=now_taipei_naive(),
        event_time=event_dt,
        sacrum_class=data_dict.get("sacrum_class"),
        sacrum_side=data_dict.get("sacrum_side"),
        sacrum_protection=data_dict.get("sacrum_protection"),
        sacrum_confidence=data_dict.get("sacrum_confidence"),
        heel_class=data_dict.get("heel_class"),
        heel_confidence=data_dict.get("heel_confidence"),
        camera_serial=data_dict.get("camera_serial"),
        camera_name=data_dict.get("camera_name"),
        folder=payload.folder,
        image_rel_annotated=rel_annotated,
        image_rel_depth_panel=rel_depth_panel,
        image_rel_raw=rel_raw,
        payload=data_dict,
    )
    db.add(rec)
    db.flush()
    db.refresh(rec)
    return _record_to_out(request, rec)


@app.get("/records", response_model=List[RecordOut])
def list_records(limit: int = 50, request: Request = None, db: Session = Depends(get_db)):
    stmt = (
        select(PostureRecordNew)
        .order_by(desc(PostureRecordNew.id))
        .limit(min(max(limit, 1), 200))
    )
    rows = db.execute(stmt).scalars().all()
    return [_record_to_out(request, r) for r in rows]


#  Gate Events 
@app.post("/gate-events", response_model=GateEventOut)
def create_gate_event(ev: GateEventIn, db: Session = Depends(get_db)):
    ev = _flatten_from_info(ev)
    if not ev.event:
        raise HTTPException(status_code=422, detail="event is required")

    row = GateEventNew(
        created_at=now_taipei_naive(),
        event_time=parse_iso_to_taipei(ev.timestamp_iso) or now_taipei_naive(),
        event=ev.event,
        camera_serial=ev.camera_serial,
        camera_name=ev.camera_name,
        bed_count=ev.bed_count,
        ring_count=ev.ring_count,
        bed_present=ev.bed_present,
        nurse_present=ev.nurse_present,
        streak=ev.streak,
        streak_need=ev.streak_need,
        elapsed=ev.elapsed,
        reason=ev.reason,
        trigger_mode=ev.trigger_mode,
        trigger_cmd=ev.trigger_cmd,
        return_code=ev.return_code,
        info_json=ev.info,
    )
    db.add(row)
    db.flush()
    db.refresh(row)
    return GateEventOut(
        id=row.id, created_at=row.created_at, event_time=row.event_time, event=row.event,
        camera_serial=row.camera_serial, camera_name=row.camera_name,
        bed_count=row.bed_count, ring_count=row.ring_count,
        bed_present=row.bed_present, nurse_present=row.nurse_present,
        streak=row.streak, streak_need=row.streak_need,
        elapsed=row.elapsed, reason=row.reason,
        trigger_mode=row.trigger_mode, trigger_cmd=row.trigger_cmd,
        return_code=row.return_code, info_json=row.info_json
    )


@app.get("/gate-events", response_model=List[GateEventOut])
def list_gate_events(limit: int = 50, db: Session = Depends(get_db)):
    stmt = (
        select(GateEventNew)
        .order_by(desc(GateEventNew.id))
        .limit(min(max(limit, 1), 200))
    )
    rows = db.execute(stmt).scalars().all()
    return [
        GateEventOut(
            id=r.id, created_at=r.created_at, event_time=r.event_time, event=r.event,
            camera_serial=r.camera_serial, camera_name=r.camera_name,
            bed_count=r.bed_count, ring_count=r.ring_count,
            bed_present=r.bed_present, nurse_present=r.nurse_present,
            streak=r.streak, streak_need=r.streak_need,
            elapsed=r.elapsed, reason=r.reason,
            trigger_mode=r.trigger_mode, trigger_cmd=r.trigger_cmd,
            return_code=r.return_code, info_json=r.info_json
        ) for r in rows
    ]


@app.get("/gate-simple", response_model=List[GateSimpleOut])
def gate_simple(
    limit: int = 50,
    camera_serial: Optional[str] = None,
    db: Session = Depends(get_db),
):
    wanted = ('arrival_confirmed', 'timeout_no_nurse', 'timeout_no_patient', 'timeout_none')
    stmt = select(GateEventNew).where(GateEventNew.event.in_(wanted))
    if camera_serial:
        stmt = stmt.where(GateEventNew.camera_serial == camera_serial)
    stmt = stmt.order_by(desc(GateEventNew.id)).limit(min(max(limit, 1), 200))

    rows = db.execute(stmt).scalars().all()
    out: List[GateSimpleOut] = []
    for r in rows:
        res = _gate_result_of_event(r.event)
        if not res:
            continue
        out.append(GateSimpleOut(
            event_time=r.event_time,
            camera_serial=r.camera_serial,
            camera_name=r.camera_name,
            bed_count=r.bed_count,
            ring_count=r.ring_count,
            bed_present=r.bed_present,
            nurse_present=r.nurse_present,
            result=res
        ))
    return out


#  Gate 控制（手機可呼叫） 
@app.post("/gate/start")
def gate_start(_: None = Depends(require_api_key)):
    ok, msg = start_gate()
    return {"ok": ok, "message": msg}

@app.post("/gate/stop")
def gate_stop(_: None = Depends(require_api_key)):
    ok, msg = stop_gate()
    return {"ok": ok, "message": msg}

@app.get("/gate/status")
def gate_status_api():
    return gate_status()


#  Model 觸發（手機可呼叫） 
@app.post("/trigger/start")
def trigger_start(_: None = Depends(require_api_key)):
    ok, msg = start_model()
    return {"ok": ok, "message": msg}

@app.post("/trigger/stop")
def trigger_stop(_: None = Depends(require_api_key)):
    ok, msg = stop_model()
    return {"ok": ok, "message": msg}

@app.get("/trigger/status")
def trigger_status_api():
    return model_status()


#  首頁 
@app.get("/", response_class=HTMLResponse)
def root():
    return f"""
<!doctype html><meta charset="utf-8">
<title>Posture API (new)</title>
<body style="font-family:system-ui,Segoe UI,Roboto">
  <h3>Posture API (new)</h3>
  <ul>
    <li><a href="/health">/health</a></li>
    <li><a href="/records">/records</a></li>
    <li><a href="/gate-events">/gate-events</a></li>
    <li><a href="/gate-simple">/gate-simple</a> （精簡守門員事件；可加 ?camera_serial=...）</li>
    <li><a href="/files">/files</a> （靜態圖庫根目錄）</li>
  </ul>
  <p>啟/停 Gate/Model 需在 Header 帶 <code>x-api-key</code>（若未設定 API_KEY 則不驗證）。</p>
  <p>TZ: Asia/Taipei | PUBLIC_BASE_URL: <code>{PUBLIC_BASE_URL or "(auto)"}</code></p>
</body>
"""
