# api/services/animation_service.py
import logging
from pathlib import Path
from typing import List, Optional

from fastapi import HTTPException

from core.config import settings
from db.models import Project
from narrative_engine import generate_dynamic_narrative, generate_static_narrative
from vcd_parser import parse_vcd
from verilog_parser import build_module_tree_from_files

logger = logging.getLogger("wasl")


class AnimationService:
    VERILOG_EXTENSIONS = {".v", ".sv", ".vh", ".vhd"}

    # ------------------------------------------------------------------ #
    # Public API
    # ------------------------------------------------------------------ #
    def build_tree(self, project: Project) -> dict:
        """Return the static module tree + narrative for a project."""
        logger.info(f"🌳 طلب شجرة المكونات للمشروع {project.id}")

        files = self._collect_verilog_files(project)
        if not files:
            raise HTTPException(
                status_code=400, detail="لا توجد ملفات Verilog في المشروع"
            )

        root_node = build_module_tree_from_files(files)
        if not root_node:
            raise HTTPException(
                status_code=500, detail="فشل تحليل ملفات Verilog (العقدة الجذرية فارغة)"
            )

        narrative_data = generate_static_narrative(root_node)
        new_animation_flag = settings.new_animation

        return {**narrative_data, "new_animation": new_animation_flag}

    def build_narrative(self, project: Project) -> List[dict]:
        """Return the dynamic narrative steps based on the latest VCD."""
        logger.info(f"📜 طلب سرد ديناميكي للمشروع {project.id}")

        vcd_file = self._find_latest_vcd(project.id)
        if vcd_file is None:
            raise HTTPException(
                status_code=404, detail="لا يوجد ملف VCD لهذا المشروع"
            )
        logger.info(f"📂 استخدام ملف VCD: {vcd_file.name}")

        vcd_data = self._parse_vcd(vcd_file)
        if not vcd_data:
            raise HTTPException(
                status_code=500, detail="فشل تحليل ملف VCD (نتيجة فارغة)"
            )

        files = self._collect_verilog_files(project)
        root_node = build_module_tree_from_files(files)
        if not root_node:
            raise HTTPException(
                status_code=500,
                detail="فشل تحليل ملفات Verilog للسرد الديناميكي",
            )

        steps = generate_dynamic_narrative(vcd_data, root_node)
        logger.info(f"✅ تم توليد {len(steps)} خطوة سردية")
        return steps

    # ------------------------------------------------------------------ #
    # Helpers
    # ------------------------------------------------------------------ #
    def _collect_verilog_files(self, project: Project) -> List[dict]:
        files: List[dict] = []
        for file_model in project.files:
            if file_model.name == ".folder":
                continue
            ext = Path(file_model.name).suffix.lower()
            if ext in self.VERILOG_EXTENSIONS:
                files.append(
                    {
                        "name": file_model.name,
                        "content": file_model.content or "",
                    }
                )
        return files

    def _find_latest_vcd(self, project_id: int) -> Optional[Path]:
        tmp_dir = Path(settings.tmp_export_dir)
        if not tmp_dir.exists():
            return None
        candidates = list(tmp_dir.glob(f"wasl_project_{project_id}_*.vcd"))
        if not candidates:
            return None
        return max(candidates, key=lambda f: f.stat().st_mtime)

    def _parse_vcd(self, vcd_file: Path) -> Optional[dict]:
        try:
            return parse_vcd(vcd_file)
        except Exception as e:
            logger.error(f"❌ فشل تحليل VCD: {e}")
            return None


# Singleton
animation_service = AnimationService()
