# routers/projects.py
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from models import Project, FileModel, User
from schemas import ProjectCreate, ProjectUpdate, FileListUpdate
from auth import get_current_user
from constants import TEMPLATES

router = APIRouter(prefix="/api/projects", tags=["projects"])

@router.post("/", status_code=201)
async def create_project(
    data: ProjectCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    project = Project(owner_id=current_user.id, name=data.name, description=data.description)
    db.add(project)
    db.commit()
    db.refresh(project)

    if data.template_id and data.template_id in TEMPLATES:
        for file_data in TEMPLATES[data.template_id]["files"]:
            file_model = FileModel(
                project_id=project.id,
                name=file_data["name"],
                path=file_data.get("path", ""),
                content=file_data["content"]
            )
            db.add(file_model)
        db.commit()

    return {"id": project.id, "name": project.name, "description": project.description}

@router.get("/")
async def list_projects(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    projects = db.query(Project).filter(Project.owner_id == current_user.id).all()
    return [
        {"id": p.id, "name": p.name, "description": p.description, "visibility": p.visibility}
        for p in projects
    ]

@router.get("/{project_id}")
async def get_project(
    project_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    project = db.query(Project).filter(Project.id == project_id, Project.owner_id == current_user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="المشروع غير موجود")
    files = [{"name": f.name, "path": f.path, "content": f.content} for f in project.files]
    return {
        "id": project.id,
        "name": project.name,
        "description": project.description,
        "visibility": project.visibility,
        "files": files
    }

@router.put("/{project_id}")
async def update_project(
    project_id: int,
    data: ProjectUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    project = db.query(Project).filter(Project.id == project_id, Project.owner_id == current_user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="المشروع غير موجود")
    if data.name is not None:
        project.name = data.name
    if data.description is not None:
        project.description = data.description
    db.commit()
    return {"message": "تم التحديث"}

@router.delete("/{project_id}")
async def delete_project(
    project_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    project = db.query(Project).filter(Project.id == project_id, Project.owner_id == current_user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="المشروع غير موجود")
    db.delete(project)
    db.commit()
    return {"message": "تم حذف المشروع"}

@router.put("/{project_id}/files")
async def save_project_files(
    project_id: int,
    data: FileListUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    project = db.query(Project).filter(Project.id == project_id, Project.owner_id == current_user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="المشروع غير موجود")
    for f in project.files:
        db.delete(f)
    for file_data in data.files:
        file_model = FileModel(
            project_id=project.id,
            name=file_data.name,
            path=file_data.path,
            content=file_data.content
        )
        db.add(file_model)
    db.commit()
    return {"message": "تم حفظ الملفات"}
