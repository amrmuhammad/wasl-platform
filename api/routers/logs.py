# api/routers/logs.py
from fastapi import APIRouter, Request
import logging
import json
from datetime import datetime

router = APIRouter(prefix="/api", tags=["logs"])
logger = logging.getLogger("wasl_client_logs")

# إعداد معالج لكتابة السجلات في ملف
file_handler = logging.FileHandler("loadModuleTree__1.log")
file_handler.setLevel(logging.DEBUG)
formatter = logging.Formatter('%(asctime)s - %(levelname)s - %(message)s')
file_handler.setFormatter(formatter)
logger.addHandler(file_handler)
logger.setLevel(logging.DEBUG)

@router.post("/log")
async def receive_log(request: Request):
    try:
        data = await request.json()
        level = data.get('level', 'info')
        message = data.get('message', '')
        extra = data.get('data', {})
        # تسجيل في الملف عبر logger
        log_method = getattr(logger, level, logger.info)
        log_method(f"{message} | extra: {json.dumps(extra, ensure_ascii=False)}")
        return {"status": "ok"}
    except Exception as e:
        logger.error(f"فشل في تسجيل السجل: {e}")
        return {"status": "error", "detail": str(e)}, 500
