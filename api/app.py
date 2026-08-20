import os
import re
import subprocess
import tempfile
import json
from pathlib import Path
from typing import List, Optional
from datetime import datetime, timedelta

from fastapi import FastAPI, UploadFile, File, HTTPException, Depends, status
from fastapi.responses import JSONResponse, HTMLResponse, FileResponse
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel
from sqlalchemy import create_engine, Column, Integer, String, Text, DateTime, ForeignKey
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, Session, relationship
import jwt
import bcrypt

# ===== إعداد SQLAlchemy =====
SQLALCHEMY_DATABASE_URL = "sqlite:///./wasl.db"
engine = create_engine(
    SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False}
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

# ===== إعداد كلمات المرور والتوكن =====
SECRET_KEY = "wasl-secret-key-change-in-production"
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 24 * 60

# ===== نماذج قاعدة البيانات =====
class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    name = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    projects = relationship("Project", back_populates="owner")

class Project(Base):
    __tablename__ = "projects"
    id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    name = Column(String, nullable=False)
    description = Column(Text, nullable=True)
    visibility = Column(String, default="private")
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    owner = relationship("User", back_populates="projects")
    files = relationship("FileModel", back_populates="project", cascade="all, delete-orphan")

class FileModel(Base):
    __tablename__ = "files"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    name = Column(String, nullable=False)
    content = Column(Text, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    project = relationship("Project", back_populates="files")

Base.metadata.create_all(bind=engine)

# ===== دوال مساعدة =====
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def hash_password(password: str) -> str:
    password_bytes = password.encode('utf-8')[:72]
    salt = bcrypt.gensalt()
    hashed = bcrypt.hashpw(password_bytes, salt)
    return hashed.decode('utf-8')

def verify_password(plain_password: str, hashed_password: str) -> bool:
    password_bytes = plain_password.encode('utf-8')[:72]
    hashed_bytes = hashed_password.encode('utf-8')
    return bcrypt.checkpw(password_bytes, hashed_bytes)

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

security = HTTPBearer()

async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db)
):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="غير مصرح بالوصول",
        headers={"WWW-Authenticate": "Bearer"},
    )
    token = credentials.credentials
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = int(payload.get("sub"))
        if user_id is None:
            raise credentials_exception
    except Exception:
        raise credentials_exception
    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise credentials_exception
    return user

# ===== نماذج Pydantic =====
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

class ProjectUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None

class FileListUpdate(BaseModel):
    files: List[dict]

# ===== إعداد التطبيق =====
app = FastAPI(title="WASL Platform API", version="1.0.0")

# ===== أقسام المحاكاة =====
MAX_FILE_SIZE = 10 * 1024 * 1024
DOCKER_IMAGE = "wasl-sim"

class CodeFile(BaseModel):
    name: str
    content: str

class SimulateRequest(BaseModel):
    files: List[CodeFile]
    top_module: Optional[str] = "testbench"

def parse_vcd(vcd_path: Path) -> dict:
    signals = {}
    current_time = 0
    max_time = 0
    var_defs = {}

    with open(vcd_path, 'r', encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if line.startswith('$var'):
                parts = line.split()
                if len(parts) >= 5:
                    width = int(parts[2])
                    code = parts[3]
                    name = parts[4]
                    var_defs[code] = (name, width)
                    signals[name] = {'name': name, 'width': width, 'values': []}
                continue
            if line.startswith('$end'):
                continue
            if line.startswith('#'):
                current_time = int(line[1:])
                max_time = max(max_time, current_time)
                continue
            if line and not line.startswith('$'):
                tokens = line.split()
                for token in tokens:
                    if not token:
                        continue
                    code = token[-1]
                    if code in var_defs:
                        name, width = var_defs[code]
                        value_str = token[:-1]
                        if value_str.startswith(('b', 'B')):
                            value_str = value_str[1:]
                        if len(value_str) < width and all(c in '01' for c in value_str):
                            value_str = value_str.rjust(width, '0')
                        signals[name]['values'].append((current_time, value_str))

    signal_list = []
    for name, data in signals.items():
        data['values'].sort(key=lambda x: x[0])
        width = data.get('width', 1)
        signal_list.append({
            'name': name,
            'width': width,
            'values': data['values']
        })
        if width > 1:
            for bit_idx in range(width):
                bit_name = f"{name}[{bit_idx}]"
                bit_values = []
                for t, val in data['values']:
                    if len(val) >= width:
                        bit_val = val[width - 1 - bit_idx]
                    else:
                        bit_val = '0'
                    bit_values.append((t, bit_val))
                signal_list.append({
                    'name': bit_name,
                    'width': 1,
                    'values': bit_values
                })

    return {'signals': signal_list, 'max_time': max_time}

def run_docker_simulation(design_dir: Path, design_files: List[str], top_module: str):
    # تحديد نوع الملفات لاختيار المحاكي المناسب
    vhdl_extensions = {".vhd", ".vhdl"}
    is_vhdl = any(Path(f).suffix.lower() in vhdl_extensions for f in design_files)

    if is_vhdl:
        # اكتشاف الوحدة العليا تلقائيًا إذا كانت top_module فارغة أو "testbench"
        if top_module in (None, "", "testbench"):
            tb_file = None
            for f in design_files:
                stem = Path(f).stem.lower()
                if "_tb" in stem or stem.endswith("tb"):
                    tb_file = f
                    break
            if tb_file:
                top_module = Path(tb_file).stem
            else:
                top_module = Path(design_files[0]).stem

        # أوامر GHDL
        analyze_cmd_parts = []
        for f in design_files:
            analyze_cmd_parts.append(f"ghdl -a {f}")
        analyze_cmd = " && ".join(analyze_cmd_parts)

        elaborate_cmd = f"ghdl -e {top_module}"
        run_cmd = f"ghdl -r {top_module} --vcd=dump.vcd --stop-time=1us"

        compile_cmd = f"{analyze_cmd} && {elaborate_cmd} && {run_cmd}"
    else:
        # Verilog
        compile_cmd = f"iverilog -o sim " + " ".join(design_files) + " && vvp sim"

    docker_cmd = [
        "docker", "run", "--rm",
        "-v", f"{design_dir}:/workdir",
        "-w", "/workdir",
        DOCKER_IMAGE,
        "sh", "-c", compile_cmd
    ]

    try:
        result = subprocess.run(docker_cmd, capture_output=True, text=True, timeout=60, check=False)
        stdout = result.stdout
        stderr = result.stderr
        vcd_size = 0
        for vcd in design_dir.glob("*.vcd"):
            vcd_size += vcd.stat().st_size
        return stdout, stderr, vcd_size
    except subprocess.TimeoutExpired:
        return "", "انتهت مهلة المحاكاة (60 ثانية).", 0
    except Exception as e:
        return "", f"خطأ: {e}", 0

@app.post("/api/simulate")
async def simulate(request: SimulateRequest):
    if not request.files:
        raise HTTPException(status_code=400, detail="يجب إرسال ملف واحد على الأقل")

    allowed_extensions = {".v", ".sv", ".vh", ".vhd", ".vhdl"}
    for f in request.files:
        ext = Path(f.name).suffix.lower()
        if ext not in allowed_extensions:
            raise HTTPException(status_code=400, detail=f"الملف {f.name} له امتداد غير مدعوم")
        if len(f.content) > MAX_FILE_SIZE:
            raise HTTPException(status_code=413, detail=f"الملف {f.name} يتجاوز الحد الأقصى")

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)
        design_files = []
        for f in request.files:
            file_path = tmp_path / f.name
            file_path.write_text(f.content, encoding="utf-8")
            design_files.append(f.name)

        stdout, stderr, vcd_size = run_docker_simulation(tmp_path, design_files, request.top_module)

        vcd_data = None
        for vcd_file in tmp_path.glob("*.vcd"):
            if vcd_file.exists() and vcd_file.stat().st_size > 0:
                try:
                    vcd_data = parse_vcd(vcd_file)
                except Exception:
                    vcd_data = None
                break

        return JSONResponse({
            "success": stderr == "" or "خطأ" not in stderr,
            "stdout": stdout,
            "stderr": stderr,
            "vcd_size": vcd_size,
            "vcd_data": vcd_data
        })

# ===== نقاط نهاية المصادقة =====
@app.post("/api/auth/signup", status_code=status.HTTP_201_CREATED)
async def signup(data: SignupRequest, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == data.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="البريد مسجل مسبقًا")
    user = User(
        email=data.email,
        password_hash=hash_password(data.password),
        name=data.name
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"message": "تم إنشاء الحساب بنجاح"}

@app.post("/api/auth/login")
async def login(data: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == data.email).first()
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(status_code=401, detail="بيانات الدخول غير صحيحة")
    token = create_access_token({"sub": str(user.id)})
    return {
        "access_token": token,
        "user": {"id": user.id, "email": user.email, "name": user.name}
    }

@app.get("/api/auth/me")
async def me(current_user: User = Depends(get_current_user)):
    return {"id": current_user.id, "email": current_user.email, "name": current_user.name}

# ===== نقاط نهاية المشاريع =====
@app.post("/api/projects", status_code=status.HTTP_201_CREATED)
async def create_project(data: ProjectCreate, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = Project(owner_id=current_user.id, name=data.name, description=data.description)
    db.add(project)
    db.commit()
    db.refresh(project)
    return {"id": project.id, "name": project.name, "description": project.description}

@app.get("/api/projects")
async def list_projects(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    projects = db.query(Project).filter(Project.owner_id == current_user.id).all()
    return [
        {"id": p.id, "name": p.name, "description": p.description, "visibility": p.visibility}
        for p in projects
    ]

@app.get("/api/projects/{project_id}")
async def get_project(project_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id, Project.owner_id == current_user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="المشروع غير موجود")
    files = [{"name": f.name, "content": f.content} for f in project.files]
    return {
        "id": project.id,
        "name": project.name,
        "description": project.description,
        "visibility": project.visibility,
        "files": files
    }

@app.put("/api/projects/{project_id}")
async def update_project(project_id: int, data: ProjectUpdate, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id, Project.owner_id == current_user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="المشروع غير موجود")
    if data.name is not None:
        project.name = data.name
    if data.description is not None:
        project.description = data.description
    db.commit()
    return {"message": "تم التحديث"}

@app.delete("/api/projects/{project_id}")
async def delete_project(project_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id, Project.owner_id == current_user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="المشروع غير موجود")
    db.delete(project)
    db.commit()
    return {"message": "تم حذف المشروع"}

@app.put("/api/projects/{project_id}/files")
async def save_project_files(project_id: int, data: FileListUpdate, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id, Project.owner_id == current_user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="المشروع غير موجود")
    for f in project.files:
        db.delete(f)
    for file_data in data.files:
        name = file_data.get("name")
        content = file_data.get("content", "")
        if not name:
            continue
        file_model = FileModel(project_id=project.id, name=name, content=content)
        db.add(file_model)
    db.commit()
    return {"message": "تم حفظ الملفات"}

# ===== تقديم الواجهة =====
@app.get("/", response_class=HTMLResponse)
async def read_index():
    return FileResponse("index.html")
