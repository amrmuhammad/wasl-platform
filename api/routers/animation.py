# api/routers/animation.py
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from models import Project, FileModel, User
from auth import get_current_user
from verilog_parser import build_module_tree_from_files
from narrative_engine import generate_static_narrative, generate_dynamic_narrative
from vcd_parser import parse_vcd
from pathlib import Path
import logging

router = APIRouter(prefix="/api/animation", tags=["animation"])
logger = logging.getLogger("wasl")

@router.get("/tree")
async def get_module_tree(
    project_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    إرجاع الشجرة الهرمية للمشروع مع السرد الثابت.
    """
    logger.info(f"🌳 طلب شجرة المكونات للمشروع {project_id}")
    project = db.query(Project).filter(Project.id == project_id, Project.owner_id == current_user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="المشروع غير موجود")

    # تحويل ملفات المشروع إلى قائمة من القواميس (اسم + محتوى)
    file_contents = []
    for file_model in project.files:
        # نتخطى ملفات .folder والملفات غير Verilog
        if file_model.name == '.folder':
            continue
        ext = Path(file_model.name).suffix.lower()
        if ext in ['.v', '.sv', '.vh', '.vhd']:
            file_contents.append({
                'name': file_model.name,
                'content': file_model.content or ''
            })

    if not file_contents:
        raise HTTPException(status_code=400, detail="لا توجد ملفات Verilog في المشروع")

    # بناء الشجرة
    root_node = build_module_tree_from_files(file_contents)
    if not root_node:
        raise HTTPException(status_code=500, detail="فشل تحليل ملفات Verilog")

    # توليد السرد الثابت
    narrative_data = generate_static_narrative(root_node)

    return narrative_data


@router.post("/narrative")
async def get_dynamic_narrative(
    project_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    توليد السرد الديناميكي بناءً على أحدث ملف VCD للمشروع.
    """
    logger.info(f"📜 طلب سرد ديناميكي للمشروع {project_id}")
    project = db.query(Project).filter(Project.id == project_id, Project.owner_id == current_user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="المشروع غير موجود")

    # البحث عن أحدث ملف VCD
    tmp_dir = Path("tmp")
    if not tmp_dir.exists():
        raise HTTPException(status_code=404, detail="لا توجد محاكاة سابقة لهذا المشروع")

    vcd_files = list(tmp_dir.glob(f"wasl_project_{project_id}_*.vcd"))
    if not vcd_files:
        raise HTTPException(status_code=404, detail="لا يوجد ملف VCD لهذا المشروع")

    latest_vcd = max(vcd_files, key=lambda f: f.stat().st_mtime)
    logger.info(f"📂 استخدام ملف VCD: {latest_vcd.name}")

    # تحليل VCD
    vcd_data = parse_vcd(latest_vcd)
    if not vcd_data:
        raise HTTPException(status_code=500, detail="فشل تحليل ملف VCD")

    # بناء الشجرة (نحتاجها لربط الإشارات بالمكونات)
    file_contents = []
    for file_model in project.files:
        if file_model.name == '.folder':
            continue
        ext = Path(file_model.name).suffix.lower()
        if ext in ['.v', '.sv', '.vh', '.vhd']:
            file_contents.append({
                'name': file_model.name,
                'content': file_model.content or ''
            })
    root_node = build_module_tree_from_files(file_contents)
    if not root_node:
        raise HTTPException(status_code=500, detail="فشل تحليل ملفات Verilog")

    # توليد السرد الديناميكي
    steps = generate_dynamic_narrative(vcd_data, root_node)

    return {"steps": steps}
