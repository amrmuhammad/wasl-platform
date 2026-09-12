# api/routers/auth.py
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from database import get_db
from db.models import User
from auth import get_current_user
from schemas import LoginRequest, SignupRequest
from services.auth_service import auth_service

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/signup", status_code=status.HTTP_201_CREATED)
async def signup(data: SignupRequest, db: Session = Depends(get_db)):
    if auth_service.get_user_by_email(db, data.email):
        raise HTTPException(status_code=400, detail="البريد مسجل مسبقًا")

    auth_service.create_user(db, data.email, data.password, data.name)
    return {"message": "تم إنشاء الحساب بنجاح"}


@router.post("/login")
async def login(data: LoginRequest, db: Session = Depends(get_db)):
    user = auth_service.authenticate(db, data.email, data.password)
    if not user:
        raise HTTPException(status_code=401, detail="بيانات الدخول غير صحيحة")

    token = auth_service.create_access_token({"sub": str(user.id)})
    return {
        "access_token": token,
        "user": {"id": user.id, "email": user.email, "name": user.name},
    }


@router.get("/me")
async def me(current_user: User = Depends(get_current_user)):
    return {
        "id": current_user.id,
        "email": current_user.email,
        "name": current_user.name,
    }
