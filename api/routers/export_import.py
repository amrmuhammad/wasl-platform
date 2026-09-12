# api/routers/export_import.py
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from auth import get_current_user
from core.config import settings
from database import get_db
from db.models import User
from services.export_import_service import export_import_service
from services.project_service import project_service

router = APIRouter(prefix="/api", tags=["export_import"])


@router.get("/projects/{project_id}/export")
async def export_project(
    project_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = project_service.get_owned(db, project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=404, detail="المشروع غير موجود")

    zip_buffer = export_import_service.export_zip(project)
    filename = f"{project.name}.zip"
    return StreamingResponse(
        zip_buffer,
        media_type="application/zip",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@router.post("/projects/import", status_code=201)
async def import_project(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not file.filename or not file.filename.endswith(".zip"):
        raise HTTPException(status_code=400, detail="يجب رفع ملف ZIP")

    content = await file.read()
    if len(content) > settings.max_file_size:
        raise HTTPException(status_code=413, detail="حجم الملف يتجاوز الحد الأقصى")

    try:
        project = export_import_service.import_zip(
            db, current_user.id, file.filename, content
        )
    except ValueError as e:
        if str(e) == "BAD_ZIP":
            raise HTTPException(status_code=400, detail="ملف ZIP غير صالح")
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"فشل الاستيراد: {e}")

    return {
        "id": project.id,
        "name": project.name,
        "description": project.description,
    }
