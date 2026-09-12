# api/services/export_import_service.py
import io
import logging
import zipfile
from pathlib import Path
from typing import Optional

from sqlalchemy.orm import Session

from core.config import settings
from db.models import FileModel, Project

logger = logging.getLogger("wasl")


class ExportImportService:
    # ------------------------------------------------------------------ #
    # Export
    # ------------------------------------------------------------------ #
    def export_zip(self, project: Project) -> io.BytesIO:
        """Return an in-memory ZIP containing the project files + latest VCD."""
        logger.info(f"📤 تصدير المشروع {project.id}")
        buffer = io.BytesIO()
        file_count = 0

        with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zf:
            for file_model in project.files:
                if file_model.name == ".folder":
                    continue
                full_path = (
                    f"{file_model.path}/{file_model.name}"
                    if file_model.path
                    else file_model.name
                )
                zf.writestr(full_path, file_model.content or "")
                file_count += 1

            vcd_file = self._find_latest_vcd(project.id)
            if vcd_file and vcd_file.exists():
                try:
                    zf.writestr("simulation.vcd", vcd_file.read_bytes())
                    file_count += 1
                    logger.info(f"   ✅ تم إضافة ملف VCD: {vcd_file.name}")
                except Exception as e:
                    logger.warning(f"   ⚠️ فشل إضافة ملف VCD: {e}")
            else:
                logger.info("   ℹ️ لا يوجد ملف VCD لإضافته")

        buffer.seek(0)
        logger.info(f"   ✅ ZIP جاهز: {file_count} ملفات")
        return buffer

    # ------------------------------------------------------------------ #
    # Import
    # ------------------------------------------------------------------ #
    def import_zip(
        self,
        db: Session,
        owner_id: int,
        filename: str,
        content: bytes,
    ) -> Project:
        """Extract a ZIP into a new Project. Caller has validated the size."""
        logger.info(f"📥 استيراد مشروع من ZIP: {filename}")

        project_name = Path(filename).stem
        project = Project(
            owner_id=owner_id,
            name=project_name,
            description="مستورد من ملف ZIP",
        )
        db.add(project)
        db.commit()
        db.refresh(project)

        try:
            file_count = self._extract_zip(db, project, content)
            db.commit()
            logger.info(f"   ✅ تم استيراد {file_count} ملف بنجاح")
            return project
        except zipfile.BadZipFile:
            logger.error("   ❌ ملف ZIP تالف")
            db.delete(project)
            db.commit()
            raise ValueError("BAD_ZIP")
        except Exception as e:
            logger.error(f"   ❌ خطأ أثناء الاستيراد: {e}")
            db.delete(project)
            db.commit()
            raise

    # ------------------------------------------------------------------ #
    # Helpers
    # ------------------------------------------------------------------ #
    def _extract_zip(
        self, db: Session, project: Project, content: bytes
    ) -> int:
        count = 0
        with zipfile.ZipFile(io.BytesIO(content)) as zf:
            entries = zf.namelist()
            logger.info(f"   عدد الملفات في ZIP: {len(entries)}")
            for entry in entries:
                if entry.endswith("/"):
                    continue
                path_parts = entry.split("/")
                file_name = path_parts[-1]
                folder_path = "/".join(path_parts[:-1]) if len(path_parts) > 1 else ""
                file_content = zf.read(entry).decode("utf-8", errors="ignore")
                db.add(
                    FileModel(
                        project_id=project.id,
                        name=file_name,
                        path=folder_path,
                        content=file_content,
                    )
                )
                count += 1
        return count

    def _find_latest_vcd(self, project_id: int) -> Optional[Path]:
        """Find the most recently modified VCD file for the given project."""
        tmp_dir = Path(settings.tmp_export_dir)
        if not tmp_dir.exists():
            return None

        # Prefer project-specific VCDs; fall back to any VCD
        candidates = list(tmp_dir.glob(f"wasl_project_{project_id}_*.vcd"))
        if not candidates:
            candidates = list(tmp_dir.glob("*.vcd"))
        if not candidates:
            return None
        return max(candidates, key=lambda f: f.stat().st_mtime)


# Singleton
export_import_service = ExportImportService()
