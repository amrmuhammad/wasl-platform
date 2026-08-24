# main.py
import sys
import logging
from pathlib import Path

# ============================================================
# 1. إعداد التسجيل المبكر (قبل أي استيراد)
# ============================================================
logging.basicConfig(
    level=logging.DEBUG,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger("wasl_main")

logger.info("🚀 بدء تحميل main.py...")

# ============================================================
# 2. محاولة استيراد الوحدات المطلوبة
# ============================================================
try:
    logger.info("محاولة استيراد FastAPI...")
    from fastapi import FastAPI
    logger.info("✅ تم استيراد FastAPI")
except Exception as e:
    logger.error(f"❌ فشل استيراد FastAPI: {e}")
    sys.exit(1)

try:
    logger.info("محاولة استيراد StaticFiles و FileResponse...")
    from fastapi.staticfiles import StaticFiles
    from fastapi.responses import FileResponse
    logger.info("✅ تم استيراد StaticFiles و FileResponse")
except Exception as e:
    logger.error(f"❌ فشل استيراد StaticFiles/FileResponse: {e}")
    sys.exit(1)

try:
    logger.info("محاولة استيراد database...")
    from database import engine, Base
    logger.info("✅ تم استيراد database")
except Exception as e:
    logger.error(f"❌ فشل استيراد database: {e}")
    sys.exit(1)

try:
    logger.info("محاولة استيراد routers...")
    # ✅ إضافة animation إلى قائمة الاستيراد
    from routers import auth, projects, templates, simulation, export_import, animation
    logger.info("✅ تم استيراد routers")
except Exception as e:
    logger.error(f"❌ فشل استيراد routers: {e}")
    logger.error("   تأكد من وجود ملف routers/__init__.py")
    sys.exit(1)

# ============================================================
# 3. إنشاء جداول قاعدة البيانات
# ============================================================
try:
    logger.info("إنشاء جداول قاعدة البيانات...")
    Base.metadata.create_all(bind=engine)
    logger.info("✅ تم إنشاء جداول قاعدة البيانات")
except Exception as e:
    logger.error(f"❌ فشل إنشاء جداول قاعدة البيانات: {e}")
    sys.exit(1)

# ============================================================
# 4. إنشاء تطبيق FastAPI
# ============================================================
try:
    logger.info("إنشاء تطبيق FastAPI...")
    app = FastAPI(title="WASL Platform API", version="1.0.0")
    logger.info("✅ تم إنشاء التطبيق")
except Exception as e:
    logger.error(f"❌ فشل إنشاء التطبيق: {e}")
    sys.exit(1)

# ============================================================
# 5. تسجيل الروترات
# ============================================================
try:
    logger.info("تسجيل روتر المصادقة...")
    app.include_router(auth.router)
    logger.info("✅ تم تسجيل روتر المصادقة")
except Exception as e:
    logger.error(f"❌ فشل تسجيل روتر المصادقة: {e}")
    sys.exit(1)

try:
    logger.info("تسجيل روتر المشاريع...")
    app.include_router(projects.router)
    logger.info("✅ تم تسجيل روتر المشاريع")
except Exception as e:
    logger.error(f"❌ فشل تسجيل روتر المشاريع: {e}")
    sys.exit(1)

try:
    logger.info("تسجيل روتر القوالب...")
    app.include_router(templates.router)
    logger.info("✅ تم تسجيل روتر القوالب")
except Exception as e:
    logger.error(f"❌ فشل تسجيل روتر القوالب: {e}")
    sys.exit(1)

try:
    logger.info("تسجيل روتر المحاكاة...")
    app.include_router(simulation.router)
    logger.info("✅ تم تسجيل روتر المحاكاة")
except Exception as e:
    logger.error(f"❌ فشل تسجيل روتر المحاكاة: {e}")
    sys.exit(1)

try:
    logger.info("تسجيل روتر التصدير/الاستيراد...")
    app.include_router(export_import.router)
    logger.info("✅ تم تسجيل روتر التصدير/الاستيراد")
except Exception as e:
    logger.error(f"❌ فشل تسجيل روتر التصدير/الاستيراد: {e}")
    sys.exit(1)

# ============================================================
# ✅ تسجيل روتر الرسوم المتحركة (Animation)
# ============================================================
try:
    logger.info("تسجيل روتر الرسوم المتحركة...")
    app.include_router(animation.router)
    logger.info("✅ تم تسجيل روتر الرسوم المتحركة")
except Exception as e:
    logger.error(f"❌ فشل تسجيل روتر الرسوم المتحركة: {e}")
    sys.exit(1)

# ============================================================
# 6. تقديم الملفات الثابتة
# ============================================================
try:
    static_path = Path("static")
    if static_path.exists():
        logger.info("تقديم الملفات الثابتة...")
        app.mount("/static", StaticFiles(directory="static"), name="static")
        logger.info("✅ تم تقديم الملفات الثابتة")
    else:
        logger.warning("⚠️ مجلد static غير موجود، سيتم تخطي التحميل")
except Exception as e:
    logger.error(f"❌ فشل تحميل الملفات الثابتة: {e}")

# ============================================================
# 7. مسار الصفحة الرئيسية
# ============================================================
@app.get("/", response_class=FileResponse)
async def read_index():
    logger.debug("📄 طلب الصفحة الرئيسية")
    return FileResponse("index.html")

# ============================================================
# 8. رسائل بدء التشغيل
# ============================================================
logger.info("=" * 80)
logger.info("🚀 بدء تشغيل منصة وَصْل (FastAPI) - النسخة المقسمة")
logger.info("   - قاعدة البيانات: SQLite (./wasl.db)")
logger.info("   - صورة Docker للمحاكاة: wasl-sim")
logger.info("=" * 80)

# ============================================================
# 9. (اختياري) تشغيل مباشر للتشخيص
# ============================================================
if __name__ == "__main__":
    import os
    import uvicorn

    # debugpy + uvicorn reload can crash with SystemExit 3 during attach/restart.
    # Keep reload only for normal CLI runs, not for debugger sessions.
    is_debug_session = "debugpy" in sys.modules or os.environ.get("DEBUGPY_RUNNING") == "1"
    uvicorn.run(app, host="127.0.0.1", port=8000, reload=not is_debug_session)
