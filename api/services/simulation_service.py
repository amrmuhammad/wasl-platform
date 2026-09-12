# api/services/simulation_service.py
import logging
import shutil
import tempfile
from datetime import datetime
from pathlib import Path
from typing import List, Optional

from fastapi import HTTPException

from core.config import settings
from schemas import SimulateRequest
from simulation_runner import run_docker_simulation
from vcd_parser import parse_vcd

logger = logging.getLogger("wasl")


class SimulationService:
    ALLOWED_EXTENSIONS = {".v", ".sv", ".vh", ".vhd", ".vhdl"}

    # ------------------------------------------------------------------ #
    # Public API
    # ------------------------------------------------------------------ #
    def run(self, request: SimulateRequest) -> dict:
        logger.info("=" * 80)
        logger.info("🔧 طلب محاكاة جديد")
        logger.info(f"   - عدد الملفات: {len(request.files)}")
        logger.info(f"   - معرف المشروع: {request.project_id or 'غير محدد'}")

        self._validate(request)

        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_path = Path(tmpdir)
            logger.info(f"📂 المجلد المؤقت: {tmp_path}")

            design_files = self._write_files(tmp_path, request.files)

            stdout, stderr, vcd_size = run_docker_simulation(
                tmp_path, design_files, request.top_module
            )

            vcd_file = self._find_vcd(tmp_path)
            vcd_data = self._parse_vcd(vcd_file) if vcd_file else None
            if vcd_file:
                self._save_vcd(vcd_file, request.project_id)

            return self._build_response(stdout, stderr, vcd_size, vcd_data)

    # ------------------------------------------------------------------ #
    # Validation
    # ------------------------------------------------------------------ #
    def _validate(self, request: SimulateRequest) -> None:
        if not request.files:
            logger.error("❌ لا توجد ملفات في الطلب")
            raise HTTPException(
                status_code=400, detail="يجب إرسال ملف واحد على الأقل"
            )

        for f in request.files:
            ext = Path(f.name).suffix.lower()
            if ext not in self.ALLOWED_EXTENSIONS:
                logger.warning(f"   ⚠️ ملف غير مدعوم: {f.name} (الامتداد: {ext})")
                raise HTTPException(
                    status_code=400,
                    detail=f"الملف {f.name} له امتداد غير مدعوم",
                )
            if len(f.content) > settings.max_file_size:
                logger.warning(
                    f"   ⚠️ ملف كبير جداً: {f.name} ({len(f.content)} بايت)"
                )
                raise HTTPException(
                    status_code=413,
                    detail=f"الملف {f.name} يتجاوز الحد الأقصى",
                )

    # ------------------------------------------------------------------ #
    # File handling
    # ------------------------------------------------------------------ #
    def _write_files(self, tmp_path: Path, files) -> List[str]:
        design_files: List[str] = []
        for f in files:
            file_path = tmp_path / f.name
            file_path.parent.mkdir(parents=True, exist_ok=True)
            file_path.write_text(f.content, encoding="utf-8")
            design_files.append(f.name)
            logger.debug(f"   تم حفظ الملف: {f.name} ({len(f.content)} بايت)")
        return design_files

    def _find_vcd(self, tmp_path: Path) -> Optional[Path]:
        vcd_files = list(tmp_path.glob("*.vcd"))
        if not vcd_files:
            logger.warning("   ❌ لا يوجد ملف VCD للتحليل أو النسخ")
            return None
        return vcd_files[0]

    def _parse_vcd(self, vcd_file: Path) -> Optional[dict]:
        logger.info(f"📂 تحليل ملف VCD: {vcd_file}")
        if not (vcd_file.exists() and vcd_file.stat().st_size > 0):
            logger.warning("   ❌ ملف VCD فارغ أو غير قابل للقراءة")
            return None
        try:
            vcd_data = parse_vcd(vcd_file)
            if vcd_data:
                logger.info(
                    f"   ✅ تم تحليل VCD: {len(vcd_data.get('signals', []))} إشارة"
                )
                return vcd_data
            logger.error("   ❌ فشل تحليل VCD (نتيجة فارغة)")
            return None
        except Exception as e:
            logger.error(f"   ❌ خطأ في تحليل VCD: {e}")
            return None

    def _save_vcd(self, vcd_file: Path, project_id: Optional[int]) -> None:
        if not (vcd_file.exists() and vcd_file.stat().st_size > 0):
            return
        try:
            tmp_export_dir = Path(settings.tmp_export_dir)
            tmp_export_dir.mkdir(exist_ok=True)

            stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            if project_id:
                dest_filename = f"wasl_project_{project_id}_{stamp}.vcd"
            else:
                dest_filename = f"wasl_{stamp}.vcd"

            dest_vcd = tmp_export_dir / dest_filename
            shutil.copy2(vcd_file, dest_vcd)
            logger.info(
                f"   ✅ تم نسخ ملف VCD إلى: {dest_vcd} "
                f"({dest_vcd.stat().st_size} بايت)"
            )
        except Exception as e:
            logger.warning(f"   ⚠️ فشل نسخ ملف VCD: {e}")

    # ------------------------------------------------------------------ #
    # Response
    # ------------------------------------------------------------------ #
    def _build_response(
        self,
        stdout: str,
        stderr: str,
        vcd_size: int,
        vcd_data: Optional[dict],
    ) -> dict:
        success = stderr == "" or "خطأ" not in stderr
        is_pass = "PASS" in stdout
        is_fail = "FAIL" in stdout

        logger.info("📊 نتيجة المحاكاة:")
        logger.info(f"   - نجاح: {success}")
        logger.info(f"   - PASS: {is_pass}")
        logger.info(f"   - FAIL: {is_fail}")
        logger.info(f"   - حجم VCD: {vcd_size} بايت")
        logger.info(f"   - بيانات VCD: {'موجودة' if vcd_data else 'غير موجودة'}")
        logger.info("=" * 80)

        return {
            "success": success,
            "stdout": stdout,
            "stderr": stderr,
            "vcd_size": vcd_size,
            "vcd_data": vcd_data,
        }


# Singleton
simulation_service = SimulationService()
