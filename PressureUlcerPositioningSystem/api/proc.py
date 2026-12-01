# api/proc.py

from __future__ import annotations
import os
import sys
import subprocess
from typing import Optional, Tuple

# 估算專案根目錄
HERE = os.path.dirname(__file__)
ROOT = os.path.dirname(HERE)

# 兩個全域行程物件
_gate_proc: Optional[subprocess.Popen] = None
_model_proc: Optional[subprocess.Popen] = None

def _python_exe() -> str:
    # 優先使用目前環境的 Python
    return sys.executable or "python"

def _common_env() -> dict:
    env = os.environ.copy()
    # 讓 Gate/Model 知道 API Base（Gate 會打 /gate-events；Model 會打 /records）
    env.setdefault("API_BASE_URL", "http://127.0.0.1:8000")
    env.setdefault("POSTURE_API_URL", "http://127.0.0.1:8000/records")
    return env

#  Gate 
def start_gate() -> Tuple[bool, str]:
    global _gate_proc
    if _gate_proc and _gate_proc.poll() is None:
        return True, "gate already running"

    gate_py = os.path.join(ROOT, "yolo_arrival_gate_only.py")
    if not os.path.exists(gate_py):
        return False, f"gate script not found: {gate_py}"

    try:
        _gate_proc = subprocess.Popen([_python_exe(), gate_py],
                                      cwd=ROOT, env=_common_env(),
                                      stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        return True, f"gate started pid={_gate_proc.pid}"
    except Exception as e:
        return False, f"gate start failed: {e}"

def stop_gate() -> Tuple[bool, str]:
    global _gate_proc
    if not _gate_proc or _gate_proc.poll() is not None:
        return True, "gate not running"
    try:
        _gate_proc.terminate()
        _gate_proc.wait(timeout=5)
        return True, "gate stopped"
    except Exception:
        try:
            _gate_proc.kill()
            return True, "gate killed"
        except Exception as e:
            return False, f"gate stop failed: {e}"

def gate_status() -> dict:
    if _gate_proc and _gate_proc.poll() is None:
        return {"running": True, "pid": _gate_proc.pid}
    return {"running": False}


# Model 
def start_model() -> Tuple[bool, str]:
    global _model_proc
    if _model_proc and _model_proc.poll() is None:
        return True, "model already running"

    model_py = os.path.join(ROOT, "realtime_9_API.py")
    if not os.path.exists(model_py):
        return False, f"model script not found: {model_py}"

    try:
        _model_proc = subprocess.Popen([_python_exe(), model_py],
                                       cwd=ROOT, env=_common_env(),
                                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        return True, f"model started pid={_model_proc.pid}"
    except Exception as e:
        return False, f"model start failed: {e}"

def stop_model() -> Tuple[bool, str]:
    global _model_proc
    if not _model_proc or _model_proc.poll() is not None:
        return True, "model not running"
    try:
        _model_proc.terminate()
        _model_proc.wait(timeout=5)
        return True, "model stopped"
    except Exception:
        try:
            _model_proc.kill()
            return True, "model killed"
        except Exception as e:
            return False, f"model stop failed: {e}"

def model_status() -> dict:
    if _model_proc and _model_proc.poll() is None:
        return {"running": True, "pid": _model_proc.pid}
    return {"running": False}
