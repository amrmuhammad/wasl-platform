# routers/simulation.py
from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from pathlib import Path
import tempfile
import shutil
from datetime import datetime
import logging
from core.config import settings
from schemas import SimulateRequest
from simulation_runner import run_docker_simulation
from vcd_parser import parse_vcd

router = APIRouter(prefix="/api", tags=["simulation"])
logger = logging.getLogger("wasl")
MAX_FILE_SIZE = settings.max_file_size

@router.post("/simulate")
async def simulate(request: SimulateRequest):
    logger.info("=" * 80)
    logger.info("🔧 طلب محاكاة جديد")
    logger.info(f"   - عدد الملفات: {len(request.files)}")
    logger.info(f"   - معرف المشروع: {request.project_id or 'غير محدد'}")

    if not request.files:
        logger.error("❌ لا توجد ملفات في الطلب")
        raise HTTPException(status_code=400, detail="يجب إرسال ملف واحد على الأقل")

    allowed_extensions = {".v", ".sv", ".vh", ".vhd", ".vhdl"}
    for f in request.files:
        ext = Path(f.name).suffix.lower()
        if ext not in allowed_extensions:
            logger.warning(f"   ⚠️ ملف غير مدعوم: {f.name} (الامتداد: {ext})")
            raise HTTPException(status_code=400, detail=f"الملف {f.name} له امتداد غير مدعوم")
        if len(f.content) > MAX_FILE_SIZE:
            logger.warning(f"   ⚠️ ملف كبير جداً: {f.name} ({len(f.content)} بايت)")
            raise HTTPException(status_code=413, detail=f"الملف {f.name} يتجاوز الحد الأقصى")

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)
        logger.info(f"📂 المجلد المؤقت: {tmp_path}")
        design_files = []

        for f in request.files:
            file_path = tmp_path / f.name
            file_path.parent.mkdir(parents=True, exist_ok=True)
            file_path.write_text(f.content, encoding="utf-8")
            design_files.append(f.name)
            logger.debug(f"   تم حفظ الملف: {f.name} ({len(f.content)} بايت)")

        stdout, stderr, vcd_size = run_docker_simulation(tmp_path, design_files, request.top_module)

        vcd_data = None
        vcd_files = list(tmp_path.glob("*.vcd"))

        if vcd_files:
            vcd_file = vcd_files[0]
            logger.info(f"📂 تحليل ملف VCD: {vcd_file}")

            if vcd_file.exists() and vcd_file.stat().st_size > 0:
                try:
                    vcd_data = parse_vcd(vcd_file)
                    if vcd_data:
                        logger.info(f"   ✅ تم تحليل VCD: {len(vcd_data.get('signals', []))} إشارة")
                    else:
                        logger.error("   ❌ فشل تحليل VCD (نتيجة فارغة)")
                except Exception as e:
                    logger.error(f"   ❌ خطأ في تحليل VCD: {e}")
                    vcd_data = None
            else:
                logger.warning(f"   ❌ ملف VCD فارغ أو غير قابل للقراءة")

            if vcd_file.exists() and vcd_file.stat().st_size > 0:
                try:
                    tmp_export_dir = Path(settings.tmp_export_dir)
                    tmp_export_dir.mkdir(exist_ok=True)
                    if request.project_id:
                        dest_filename = f"wasl_project_{request.project_id}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.vcd"
                    else:
                        dest_filename = f"wasl_{datetime.now().strftime('%Y%m%d_%H%M%S')}.vcd"
                    dest_vcd = tmp_export_dir / dest_filename
                    shutil.copy2(vcd_file, dest_vcd)
                    logger.info(f"   ✅ تم نسخ ملف VCD إلى: {dest_vcd} ({dest_vcd.stat().st_size} بايت)")
                except Exception as e:
                    logger.warning(f"   ⚠️ فشل نسخ ملف VCD: {e}")
        else:
            logger.warning("   ❌ لا يوجد ملف VCD للتحليل أو النسخ")

        success = stderr == "" or "خطأ" not in stderr
        is_pass = "PASS" in stdout
        is_fail = "FAIL" in stdout

        logger.info(f"📊 نتيجة المحاكاة:")
        logger.info(f"   - نجاح: {success}")
        logger.info(f"   - PASS: {is_pass}")
        logger.info(f"   - FAIL: {is_fail}")
        logger.info(f"   - حجم VCD: {vcd_size} بايت")
        logger.info(f"   - بيانات VCD: {'موجودة' if vcd_data else 'غير موجودة'}")
        logger.info("=" * 80)

        return JSONResponse({
            "success": success,
            "stdout": stdout,
            "stderr": stderr,
            "vcd_size": vcd_size,
            "vcd_data": vcd_data
        })
