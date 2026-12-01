# api/db.py
# SQLAlchemy 連線 / 資料表（_new 結尾）/ init_db()

from __future__ import annotations
import os
from datetime import datetime
from typing import Generator, Optional, Dict, Any

from dotenv import load_dotenv
from sqlalchemy import create_engine, text, String, DateTime, BigInteger, Integer, Float
from sqlalchemy.orm import sessionmaker, DeclarativeBase, Mapped, mapped_column
from sqlalchemy.dialects.mysql import JSON as MySQLJSON  # MySQL 8 原生 JSON

# 讀 .env
BASE_DIR = os.path.dirname(__file__)
load_dotenv(os.path.join(BASE_DIR, ".env"))

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError(
        "DATABASE_URL 未設定。請在 api/.env 放入例如：\n"
        "DATABASE_URL=mysql+pymysql://root:你的密碼@127.0.0.1:3306/test?charset=utf8mb4"
    )

# 建 engine / Session
engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,      # 連線存活檢查
    pool_recycle=1800,       # 30 分鐘 recycle
    future=True,
)
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False, future=True)


class Base(DeclarativeBase):
    pass


#  Posture（推論結果）
class PostureRecordNew(Base):
    """
    扁平欄位 + 備用 JSON：
    - event_time     : 依 payload.timestamp_iso 解析（已轉台灣時間）
    - sacrum_* / heel_* / camera_* 皆為獨立欄位
    - image_rel_*    : 三張圖的相對路徑
    - payload        : 原始 JSON 備查
    """
    __tablename__ = "posture_records_new"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    # created_at 仍保留 DB 預設，同時 API 也會主動塞台灣時間
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=text("CURRENT_TIMESTAMP"), nullable=False)

    event_time: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True, index=True)

    sacrum_class: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    sacrum_side: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    sacrum_protection: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    sacrum_confidence: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    heel_class: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    heel_confidence: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    camera_serial: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    camera_name: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)

    folder: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    image_rel_annotated: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    image_rel_depth_panel: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    image_rel_raw: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    payload: Mapped[Dict[str, Any]] = mapped_column(MySQLJSON, nullable=False, default=dict)


#  Gate 事件
class GateEventNew(Base):
    """
    重要欄位已扁平化，其餘補充放 info_json。
    典型事件：
      - gate_opening
      - arrival_confirmed（含 bed_count / ring_count / streak / streak_need）
      - timeout_no_nurse / timeout_no_patient / timeout_none（含 reason / elapsed）
      - subprocess_start（或 http 觸發時 trigger_mode='http'）
      - subprocess_end（含 return_code）
      - gate_quit
    """
    __tablename__ = "gate_events_new"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=text("CURRENT_TIMESTAMP"), nullable=False)

    event_time: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True, index=True)
    event: Mapped[str] = mapped_column(String(64), nullable=False, index=True)

    camera_serial: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    camera_name: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)

    # 扁平化欄位（選填）
    bed_count: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    ring_count: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    bed_present: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)     # 0/1
    nurse_present: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)   # 0/1
    streak: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    streak_need: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    elapsed: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    reason: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)

    trigger_mode: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)  # subprocess/http
    trigger_cmd: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    return_code: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)

    info_json: Mapped[Optional[Dict[str, Any]]] = mapped_column(MySQLJSON, nullable=True)


#  Session helpers 
def get_db() -> Generator:
    db = SessionLocal()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def init_db() -> None:
    """啟動時建表（若不存在）。"""
    Base.metadata.create_all(bind=engine)
