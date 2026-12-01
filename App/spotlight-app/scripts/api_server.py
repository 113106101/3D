from fastapi import FastAPI
from scripts.pose_inference import run_pose_inference_once

app = FastAPI()

@app.get("/inference")
def inference():
    result = run_pose_inference_once()
    return result
