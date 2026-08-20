import os
import re
import subprocess
import tempfile
import json
from pathlib import Path
from typing import List, Optional

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.responses import JSONResponse, HTMLResponse, FileResponse
from pydantic import BaseModel

app = FastAPI(title="WASL Simulator API", version="0.9.1-debug")

MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB
DOCKER_IMAGE = "wasl-sim"

class CodeFile(BaseModel):
    name: str
    content: str

class SimulateRequest(BaseModel):
    files: List[CodeFile]
    top_module: Optional[str] = "testbench"


def parse_vcd(vcd_path: Path) -> dict:
    """
    يقرأ ملف VCD ويستخرج الإشارات وقيمها عبر الزمن.
    يدعم الإشارات 1-bit والمتعددة، ويفكك المتعددة إلى بتات فردية.
    """
    print(f"[DEBUG] parse_vcd: قراءة الملف {vcd_path}")
    signals = {}
    current_time = 0
    max_time = 0
    var_defs = {}  # code -> (name, width)

    # نمط لاستخراج قيمة ومعرّف: مثل b0011! أو 0! أو 1"
    value_pattern = re.compile(r'(b[01xz]+|[01xz])([!-~])')

    with open(vcd_path, 'r', encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            # معالجة تعريفات الإشارات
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
            # معالجة تغييرات القيم: نزيل المسافات ثم نبحث عن أزواج (قيمة، معرّف)
            if line and not line.startswith('$'):
                clean_line = line.replace(' ', '')
                for m in value_pattern.finditer(clean_line):
                    value_str = m.group(1)
                    code = m.group(2)
                    if code in var_defs:
                        name, width = var_defs[code]
                        # إزالة حرف b الزائد في القيم الثنائية
                        if value_str.startswith(('b', 'B')):
                            value_str = value_str[1:]
                        # تطبيع الطول: إضافة أصفار بادئة إذا لزم
                        if len(value_str) < width and all(c in '01' for c in value_str):
                            value_str = value_str.rjust(width, '0')
                        signals[name]['values'].append((current_time, value_str))

    print(f"[DEBUG] parse_vcd: تم العثور على {len(signals)} إشارة")
    for name, data in signals.items():
        print(f"[DEBUG] parse_vcd: إشارة '{name}' width={data['width']} عدد القيم={len(data['values'])}")
        if data['values']:
            print(f"    أول 5 قيم: {data['values'][:5]}")

    # بناء قائمة الإشارات النهائية مع تفكيك المتجهات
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

    print(f"[DEBUG] parse_vcd: إجمالي الإشارات بعد التفكيك = {len(signal_list)}")
    return {'signals': signal_list, 'max_time': max_time}


def run_docker_simulation(design_dir: Path, design_files: List[str], top_module: str) -> tuple[str, str, int]:
    compile_cmd = (
        "iverilog -o sim " + " ".join(design_files) + " && vvp sim"
    )

    print(f"[DEBUG] run_docker: تشغيل الأمر {compile_cmd} في {design_dir}")
    docker_cmd = [
        "docker", "run", "--rm",
        "-v", f"{design_dir}:/workdir",
        "-w", "/workdir",
        DOCKER_IMAGE,
        "sh", "-c", compile_cmd
    ]

    try:
        result = subprocess.run(
            docker_cmd,
            capture_output=True,
            text=True,
            timeout=60,
            check=False
        )
        stdout = result.stdout
        stderr = result.stderr
        print(f"[DEBUG] run_docker: stdout:\n{stdout}")
        print(f"[DEBUG] run_docker: stderr:\n{stderr}")

        vcd_size = 0
        for vcd in design_dir.glob("*.vcd"):
            vcd_size += vcd.stat().st_size
        print(f"[DEBUG] run_docker: حجم ملفات VCD = {vcd_size}")

        return stdout, stderr, vcd_size
    except subprocess.TimeoutExpired:
        print("[DEBUG] run_docker: انتهت مهلة المحاكاة")
        return "", "انتهت مهلة المحاكاة (60 ثانية) وأُلغيت المهمة.", 0
    except Exception as e:
        print(f"[DEBUG] run_docker: خطأ: {str(e)}")
        return "", f"حدث خطأ أثناء تنفيذ Docker: {str(e)}", 0


@app.post("/api/simulate")
async def simulate(request: SimulateRequest):
    print(f"[DEBUG] /api/simulate: استقبال {len(request.files)} ملف")
    for f in request.files:
        print(f"    {f.name} ({len(f.content)} بايت)")

    if not request.files:
        raise HTTPException(status_code=400, detail="يجب إرسال ملف واحد على الأقل")

    allowed_extensions = {".v", ".sv", ".vh"}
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

        stdout, stderr, vcd_size = run_docker_simulation(
            tmp_path, design_files, request.top_module
        )

        vcd_data = None
        for vcd_file in tmp_path.glob("*.vcd"):
            if vcd_file.exists() and vcd_file.stat().st_size > 0:
                print(f"[DEBUG] /api/simulate: وجدنا ملف VCD {vcd_file}")
                try:
                    vcd_data = parse_vcd(vcd_file)
                    print(f"[DEBUG] /api/simulate: vcd_data keys={list(vcd_data.keys())}")
                    print(f"[DEBUG] /api/simulate: عدد الإشارات={len(vcd_data['signals'])}")
                except Exception as e:
                    print(f"[DEBUG] /api/simulate: فشل تحليل VCD: {e}")
                    vcd_data = None
                break

        response = {
            "success": stderr == "" or "خطأ" not in stderr,
            "stdout": stdout,
            "stderr": stderr,
            "vcd_size": vcd_size,
            "vcd_data": vcd_data
        }
        print(f"[DEBUG] /api/simulate: إرجاع استجابة نجاح={response['success']}")
        return JSONResponse(response)


# نقاط أخرى مثل /simulate و /health و / موجودة كما في النسخة السابقة
# ... (تجدها في النسخة الكاملة السابقة، لم تتغير)


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/", response_class=HTMLResponse)
async def read_index():
    return FileResponse("index.html")
