# routers/export_import.py
from fastapi import APIRouter, UploadFile, File, HTTPException, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from database import get_db
from models import Project, User, FileModel
from auth import get_current_user
import zipfile
import io
from pathlib import Path
import logging

from core.config import settings

router = APIRouter(prefix="/api", tags=["export_import"])
logger = logging.getLogger("wasl")
MAX_FILE_SIZE = settings.max_file_size

def find_latest_vcd_for_project(project_id: int):
    """البحث عن أحدث ملف VCD مرتبط بالمشروع في مجلد tmp/"""
    tmp_dir = Path(settings.tmp_export_dir)
    if not tmp_dir.exists():
        return None
    vcd_files = list(tmp_dir.glob("*.vcd"))
    if not vcd_files:
        return None
    return max(vcd_files, key=lambda f: f.stat().st_mtime)

@router.get("/projects/{project_id}/export")
async def export_project(
    project_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    logger.info(f"📤 تصدير المشروع {project_id}")
    project = db.query(Project).filter(Project.id == project_id, Project.owner_id == current_user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="المشروع غير موجود")

    zip_buffer = io.BytesIO()
    file_count = 0

    with zipfile.ZipFile(zip_buffer, 'w', zipfile.ZIP_DEFLATED) as zip_file:
        for file_model in project.files:
            if file_model.name == '.folder':
                continue
            full_path = f"{file_model.path}/{file_model.name}" if file_model.path else file_model.name
            zip_file.writestr(full_path, file_model.content or "")
            file_count += 1

        vcd_file = find_latest_vcd_for_project(project_id)
        if vcd_file and vcd_file.exists():
            try:
                vcd_content = vcd_file.read_bytes()
                zip_file.writestr("simulation.vcd", vcd_content)
                file_count += 1
                logger.info(f"   ✅ تم إضافة ملف VCD: {vcd_file.name}")
            except Exception as e:
                logger.warning(f"   ⚠️ فشل إضافة ملف VCD: {e}")
        else:
            logger.info("   ℹ️ لا يوجد ملف VCD لإضافته")

    zip_buffer.seek(0)
    filename = f"{project.name}.zip"
    return StreamingResponse(
        zip_buffer,
        media_type="application/zip",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )

@router.post("/projects/import", status_code=201)
async def import_project(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    logger.info(f"📥 استيراد مشروع من ZIP: {file.filename}")

    if not file.filename.endswith('.zip'):
        raise HTTPException(status_code=400, detail="يجب رفع ملف ZIP")

    content = await file.read()
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="حجم الملف يتجاوز الحد الأقصى")

    project_name = Path(file.filename).stem
    project = Project(owner_id=current_user.id, name=project_name, description="مستورد من ملف ZIP")
    db.add(project)
    db.commit()
    db.refresh(project)

    try:
        with zipfile.ZipFile(io.BytesIO(content)) as zip_file:
            for entry in zip_file.namelist():
                if entry.endswith('/'):
                    continue
                path_parts = entry.split('/')
                file_name = path_parts[-1]
                folder_path = '/'.join(path_parts[:-1]) if len(path_parts) > 1 else ''
                file_content = zip_file.read(entry).decode('utf-8', errors='ignore')
                file_model = FileModel(
                    project_id=project.id,
                    name=file_name,
                    path=folder_path,
                    content=file_content
                )
                db.add(file_model)
        db.commit()
        return {"id": project.id, "name": project.name, "description": project.description}
    except zipfile.BadZipFile:
        db.delete(project)
        db.commit()
        raise HTTPException(status_code=400, detail="ملف ZIP غير صالح")
    except Exception as e:
        db.delete(project)
        db.commit()
        raise HTTPException(status_code=500, detail=f"فشل الاستيراد: {str(e)}")
