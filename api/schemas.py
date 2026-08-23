# schemas.py
from pydantic import BaseModel
from typing import List, Optional

class SignupRequest(BaseModel):
    email: str
    password: str
    name: Optional[str] = None

class LoginRequest(BaseModel):
    email: str
    password: str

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

class CodeFile(BaseModel):
    name: str
    content: str

class SimulateRequest(BaseModel):
    files: List[CodeFile]
    top_module: Optional[str] = "testbench"
    project_id: Optional[int] = None
