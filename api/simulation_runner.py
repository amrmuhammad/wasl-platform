# simulation_runner.py
import subprocess
import tempfile
import logging
from pathlib import Path
from typing import List

from core.config import settings

logger = logging.getLogger("wasl")
DOCKER_IMAGE = settings.docker_image

def run_docker_simulation(design_dir: Path, design_files: List[str], top_module: str):
    """تشغيل المحاكاة داخل حاوية Docker مع سجلات تفصيلية"""
    logger.info("=" * 60)
    logger.info("🔄 بدء تشغيل المحاكاة (Docker)")
    logger.info(f"   عدد الملفات: {len(design_files)}")
    logger.info(f"   المجلد: {design_dir}")
    logger.info(f"   الوحدة العليا: {top_module}")

    for f in design_files:
        file_path = design_dir / f
        if file_path.exists():
            logger.debug(f"   - {f} ({file_path.stat().st_size} بايت)")
        else:
            logger.warning(f"   - {f} (غير موجود)")

    try:
        docker_version = subprocess.run(["docker", "--version"], capture_output=True, text=True)
        logger.debug(f"   Docker: {docker_version.stdout.strip()}")
    except Exception as e:
        logger.warning(f"   ⚠️ لا يمكن التحقق من Docker: {e}")

    vhdl_extensions = {".vhd", ".vhdl"}
    is_vhdl = any(Path(f).suffix.lower() in vhdl_extensions for f in design_files)
    logger.info(f"   نوع الملفات: {'VHDL' if is_vhdl else 'Verilog'}")

    if is_vhdl:
        if top_module in (None, "", "testbench"):
            tb_file = None
            for f in design_files:
                stem = Path(f).stem.lower()
                if "_tb" in stem or stem.endswith("tb"):
                    tb_file = f
                    break
            if tb_file:
                top_module = Path(tb_file).stem
                logger.info(f"   تم اكتشاف testbench: {top_module}")
            else:
                top_module = Path(design_files[0]).stem
                logger.info(f"   استخدام الملف الأول كوحدة عليا: {top_module}")

        analyze_cmd_parts = []
        for f in design_files:
            analyze_cmd_parts.append(f"ghdl -a {f}")
        analyze_cmd = " && ".join(analyze_cmd_parts)
        elaborate_cmd = f"ghdl -e {top_module}"
        run_cmd = f"ghdl -r {top_module} --vcd=dump.vcd --stop-time=1us"
        compile_cmd = f"{analyze_cmd} && {elaborate_cmd} && {run_cmd}"
    else:
        # استخدام الأمر الأساسي (بدون تحسين) للحفاظ على الإشارات
        compile_cmd = f"iverilog -o sim " + " ".join(design_files) + " && vvp sim"

    logger.info(f"🛠️ أمر المحاكاة: {compile_cmd}")

    docker_cmd = [
        "docker", "run", "--rm",
        "-v", f"{design_dir}:/workdir",
        "-w", "/workdir",
        DOCKER_IMAGE,
        "sh", "-c", compile_cmd
    ]

    logger.info(f"🐳 أمر Docker: {' '.join(docker_cmd)}")

    try:
        result = subprocess.run(docker_cmd, capture_output=True, text=True, timeout=settings.simulation_timeout_seconds, check=False)
        stdout = result.stdout
        stderr = result.stderr

        logger.info(f"📊 نتائج المحاكاة:")
        logger.info(f"   - returncode: {result.returncode}")
        logger.info(f"   - stdout: {len(stdout)} حرف")
        logger.info(f"   - stderr: {len(stderr)} حرف")

        if stdout:
            logger.debug(f"   stdout (أول 500 حرف):\n{stdout[:500]}")
        if stderr:
            logger.debug(f"   stderr (أول 500 حرف):\n{stderr[:500]}")

        vcd_files = list(design_dir.glob("*.vcd"))
        vcd_size = 0
        for vcd in vcd_files:
            vcd_size += vcd.stat().st_size
            logger.info(f"   ✅ ملف VCD موجود: {vcd.name} (حجمه: {vcd.stat().st_size} بايت)")

        if not vcd_files:
            logger.warning("   ❌ لم يتم العثور على أي ملف VCD")
            all_vcd = list(design_dir.rglob("*.vcd"))
            if all_vcd:
                logger.info(f"   🔍 تم العثور على ملفات VCD في مسارات فرعية: {[str(p) for p in all_vcd]}")

        logger.info("✅ اكتملت المحاكاة")
        logger.info("=" * 60)
        return stdout, stderr, vcd_size
    except subprocess.TimeoutExpired:
        logger.error("⏰ انتهت مهلة المحاكاة (60 ثانية)")
        return "", "انتهت مهلة المحاكاة (60 ثانية).", 0
    except Exception as e:
        logger.error(f"❌ خطأ أثناء المحاكاة: {e}")
        import traceback
        logger.error(traceback.format_exc())
        return "", f"خطأ: {e}", 0
