# api/routers/templates.py
from fastapi import APIRouter, Depends

from auth import get_current_user
from db.models import User
from services.template_service import template_service

router = APIRouter(prefix="/api/templates", tags=["templates"])


@router.get("/")
async def list_templates(current_user: User = Depends(get_current_user)):
    return template_service.list_all()
