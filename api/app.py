import os
import subprocess
import tempfile
from pathlib import Path

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.responses import JSONResponse, HTMLResponse, FileResponse

app = FastAPI(title="WASL Simulator API", version="0.1.0")

MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB
DOCKER_IMAGE = "wasl-sim"

def run_docker_simulation(design_path: Path, testbench_path: Path) -> tuple[str, str]:
    container_workdir = "/workdir"
    compile_cmd = f"iverilog -o sim design.v testbench.v && vvp sim"
    docker_cmd = [
        "docker", "run", "--rm",
        "-v", f"{design_path.parent}:{container_workdir}",
        "-w", container_workdir,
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
        return result.stdout, result.stderr
    except subprocess.TimeoutExpired:
        return "", "انتهت مهلة المحاكاة (60 ثانية) وأُلغيت المهمة."
    except Exception as e:
        return "", f"حدث خطأ أثناء تنفيذ Docker: {str(e)}"

@app.post("/simulate")
async def simulate(
    design: UploadFile = File(..., description="ملف التصميم (Verilog)"),
    testbench: UploadFile = File(..., description="ملف الاختبار (testbench)")
):
    allowed_extensions = {".v", ".sv", ".vh"}
    design_ext = Path(design.filename).suffix.lower()
    tb_ext = Path(testbench.filename).suffix.lower()
    if design_ext not in allowed_extensions or tb_ext not in allowed_extensions:
        raise HTTPException(status_code=400, detail="يجب أن تكون الملفات بامتداد .v أو .sv")

    design_content = await design.read()
    testbench_content = await testbench.read()
    if len(design_content) > MAX_FILE_SIZE or len(testbench_content) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="حجم الملف يتجاوز الحد الأقصى (10 ميغابايت)")

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)
        design_path = tmp_path / "design.v"
        testbench_path = tmp_path / "testbench.v"
        design_path.write_bytes(design_content)
        testbench_path.write_bytes(testbench_content)

        stdout, stderr = run_docker_simulation(design_path, testbench_path)

        response = {
            "success": stderr == "" or "خطأ" not in stderr,
            "stdout": stdout,
            "stderr": stderr,
        }

        vcd_file = tmp_path / "testbench.vcd"
        if vcd_file.exists():
            response["vcd_size"] = vcd_file.stat().st_size
        else:
            response["vcd_size"] = 0

        return JSONResponse(content=response)

@app.get("/health")
async def health():
    return {"status": "ok"}

# تقديم index.html
@app.get("/", response_class=HTMLResponse)
async def read_index():
    return FileResponse("index.html")
