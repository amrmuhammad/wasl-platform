# routers/templates.py
from fastapi import APIRouter, Depends
from models import User
from auth import get_current_user
from constants import TEMPLATES

router = APIRouter(prefix="/api/templates", tags=["templates"])

@router.get("/")
async def list_templates(current_user: User = Depends(get_current_user)):
    templates_list = []
    for tid, tdata in TEMPLATES.items():
        templates_list.append({
            "id": tid,
            "name": tdata["name"],
            "description": tdata["description"],
            "file_count": len(tdata["files"])
        })
    return templates_list
