# api/schemas/simulation.py
from typing import List, Optional

from pydantic import BaseModel


class CodeFile(BaseModel):
    name: str
    content: str


class SimulateRequest(BaseModel):
    files: List[CodeFile]
    top_module: Optional[str] = "testbench"
    project_id: Optional[int] = None
