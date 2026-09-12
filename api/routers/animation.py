# api/routers/animation.py
from fastapi import APIRouter, Body, Depends, HTTPException
from sqlalchemy.orm import Session

from auth import get_current_user
from database import get_db
from db.models import User
from services.animation_service import animation_service
from services.project_service import project_service

router = APIRouter(prefix="/api/animation", tags=["animation"])


@router.get("/tree")
async def get_module_tree(
    project_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = project_service.get_owned(db, project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=404, detail="المشروع غير موجود")
    return animation_service.build_tree(project)


@router.post("/narrative")
async def get_dynamic_narrative(
    payload: dict = Body(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    raw_id = payload.get("project_id")
    if raw_id is None:
        raise HTTPException(
            status_code=422, detail="يجب إرسال project_id في جسم الطلب"
        )
    try:
        project_id = int(raw_id)
    except (ValueError, TypeError):
        raise HTTPException(
            status_code=422, detail="project_id يجب أن يكون عدداً صحيحاً"
        )

    project = project_service.get_owned(db, project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=404, detail="المشروع غير موجود")

    steps = animation_service.build_narrative(project)
    return {"steps": steps}
