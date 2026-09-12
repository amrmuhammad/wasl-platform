# api/schemas/project.py
from typing import List, Optional

from pydantic import BaseModel


class ProjectCreate(BaseModel):
    name: str
    description: Optional[str] = None
    template_id: Optional[str] = None


class ProjectUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None


class FileData(BaseModel):
    name: str
    content: str = ""
    path: str = ""


class FileListUpdate(BaseModel):
    files: List[FileData]
