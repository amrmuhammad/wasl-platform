# api/routers/projects.py
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from auth import get_current_user
from database import get_db
from db.models import User
from schemas import FileListUpdate, ProjectCreate, ProjectUpdate
from services.project_service import project_service

router = APIRouter(prefix="/api/projects", tags=["projects"])


def _require_owned_project(db: Session, project_id: int, owner_id: int):
    project = project_service.get_owned(db, project_id, owner_id)
    if not project:
        raise HTTPException(status_code=404, detail="المشروع غير موجود")
    return project


@router.post("/", status_code=201)
async def create_project(
    data: ProjectCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = project_service.create(
        db,
        owner_id=current_user.id,
        name=data.name,
        description=data.description,
        template_id=data.template_id,
    )
    return {
        "id": project.id,
        "name": project.name,
        "description": project.description,
    }


@router.get("/")
async def list_projects(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    projects = project_service.list_owned(db, current_user.id)
    return [
        {
            "id": p.id,
            "name": p.name,
            "description": p.description,
            "visibility": p.visibility,
        }
        for p in projects
    ]


@router.get("/{project_id}")
async def get_project(
    project_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = _require_owned_project(db, project_id, current_user.id)
    files = [
        {"name": f.name, "path": f.path, "content": f.content}
        for f in project.files
    ]
    return {
        "id": project.id,
        "name": project.name,
        "description": project.description,
        "visibility": project.visibility,
        "files": files,
    }


@router.put("/{project_id}")
async def update_project(
    project_id: int,
    data: ProjectUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = _require_owned_project(db, project_id, current_user.id)
    project_service.update(
        db, project, name=data.name, description=data.description
    )
    return {"message": "تم التحديث"}


@router.delete("/{project_id}")
async def delete_project(
    project_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = _require_owned_project(db, project_id, current_user.id)
    project_service.delete(db, project)
    return {"message": "تم حذف المشروع"}


@router.put("/{project_id}/files")
async def save_project_files(
    project_id: int,
    data: FileListUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = _require_owned_project(db, project_id, current_user.id)
    count = project_service.replace_files(db, project, data.files)
    return {"message": "تم حفظ الملفات", "count": count}
