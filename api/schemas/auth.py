# api/schemas/auth.py
from typing import Optional

from pydantic import BaseModel


class SignupRequest(BaseModel):
    email: str
    password: str
    name: Optional[str] = None


class LoginRequest(BaseModel):
    email: str
    password: str
