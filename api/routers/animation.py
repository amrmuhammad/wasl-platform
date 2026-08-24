# api/routers/animation.py
from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session
from database import get_db
from models import Project, User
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
        logger.warning(f"❌ المشروع {project_id} غير موجود أو لا يملكه المستخدم")
        raise HTTPException(status_code=404, detail="المشروع غير موجود")

    # تحويل ملفات المشروع إلى قائمة من القواميس (اسم + محتوى)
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
            logger.debug(f"   - ملف مضاف: {file_model.name} (الحجم: {len(file_model.content)} بايت)")
        else:
            logger.debug(f"   - تم تخطي الملف: {file_model.name} (امتداد غير مدعوم)")

    if not file_contents:
        logger.warning("⚠️ لا توجد ملفات Verilog في المشروع")
        raise HTTPException(status_code=400, detail="لا توجد ملفات Verilog في المشروع")

    # بناء الشجرة
    logger.info("🔄 استدعاء build_module_tree_from_files...")
    try:
        root_node = build_module_tree_from_files(file_contents)
    except Exception as e:
        logger.error(f"❌ استثناء أثناء بناء الشجرة: {e}")
        logger.error(traceback.format_exc())
        raise HTTPException(status_code=500, detail=f"فشل تحليل ملفات Verilog: {str(e)}")

    if not root_node:
        logger.error("❌ فشل تحليل ملفات Verilog (العقدة الجذرية فارغة)")
        raise HTTPException(status_code=500, detail="فشل تحليل ملفات Verilog (العقدة الجذرية فارغة)")

    logger.info(f"✅ تم بناء الشجرة، الوحدة العليا: {root_node.name}")

    # توليد السرد الثابت
    logger.info("📝 توليد السرد الثابت...")
    narrative_data = generate_static_narrative(root_node)
    logger.info("✅ تم توليد السرد الثابت")

    return narrative_data


@router.post("/narrative")
async def get_dynamic_narrative(
    project_id: int = Body(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    توليد السرد الديناميكي بناءً على أحدث ملف VCD للمشروع.
    """
    logger.info(f"📜 طلب سرد ديناميكي للمشروع {project_id}")

    project = db.query(Project).filter(Project.id == project_id, Project.owner_id == current_user.id).first()
    if not project:
        logger.warning(f"❌ المشروع {project_id} غير موجود أو لا يملكه المستخدم")
        raise HTTPException(status_code=404, detail="المشروع غير موجود")

    # البحث عن أحدث ملف VCD
    tmp_dir = Path("tmp")
    if not tmp_dir.exists():
        logger.warning("⚠️ مجلد tmp غير موجود")
        raise HTTPException(status_code=404, detail="لا توجد محاكاة سابقة لهذا المشروع")

    vcd_files = list(tmp_dir.glob(f"wasl_project_{project_id}_*.vcd"))
    if not vcd_files:
        logger.warning(f"⚠️ لا يوجد ملف VCD للمشروع {project_id} في مجلد tmp")
        raise HTTPException(status_code=404, detail="لا يوجد ملف VCD لهذا المشروع")

    latest_vcd = max(vcd_files, key=lambda f: f.stat().st_mtime)
    logger.info(f"📂 استخدام ملف VCD: {latest_vcd.name} (آخر تعديل: {latest_vcd.stat().st_mtime})")

    # تحليل VCD
    logger.info("🔄 تحليل ملف VCD...")
    try:
        vcd_data = parse_vcd(latest_vcd)
    except Exception as e:
        logger.error(f"❌ فشل تحليل VCD: {e}")
        logger.error(traceback.format_exc())
        raise HTTPException(status_code=500, detail=f"فشل تحليل ملف VCD: {str(e)}")

    if not vcd_data:
        logger.error("❌ فشل تحليل ملف VCD (نتيجة فارغة)")
        raise HTTPException(status_code=500, detail="فشل تحليل ملف VCD (نتيجة فارغة)")

    logger.info("✅ تم تحليل VCD بنجاح")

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

    logger.info("🔄 بناء الشجرة للسرد الديناميكي...")
    try:
        root_node = build_module_tree_from_files(file_contents)
    except Exception as e:
        logger.error(f"❌ استثناء أثناء بناء الشجرة للسرد الديناميكي: {e}")
        logger.error(traceback.format_exc())
        raise HTTPException(status_code=500, detail=f"فشل تحليل ملفات Verilog للسرد الديناميكي: {str(e)}")

    if not root_node:
        logger.error("❌ فشل تحليل ملفات Verilog للسرد الديناميكي (عقدة فارغة)")
        raise HTTPException(status_code=500, detail="فشل تحليل ملفات Verilog للسرد الديناميكي")

    # توليد السرد الديناميكي
    logger.info("📝 توليد السرد الديناميكي...")
    steps = generate_dynamic_narrative(vcd_data, root_node)
    logger.info(f"✅ تم توليد {len(steps)} خطوة سردية")

    return {"steps": steps}
