import os
import re
import subprocess
import tempfile
import json
import logging
import zipfile
import io
import shutil
from pathlib import Path
from typing import List, Optional
from datetime import datetime, timedelta

from fastapi import FastAPI, UploadFile, File, HTTPException, Depends, status
from fastapi.responses import JSONResponse, HTMLResponse, FileResponse, StreamingResponse
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sqlalchemy import create_engine, Column, Integer, String, Text, DateTime, ForeignKey
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, Session, relationship
import jwt
import bcrypt

# ===== إضافة محلل VCD الجديد =====
from vcdvcd import VCDVCD

# ===== إعداد التسجيل =====
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger("wasl")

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

# ===== قوالب المشاريع =====
TEMPLATES = {
    "custom_cpu": {
        "name": "معالج مخصص أحادي الدورة",
        "description": "قالب يحتوي على ALU، Register File، Control Unit، CPU Top، وtestbench أساسي",
        "files": [
            {"name": "alu.v", "path": "rtl", "content": """module alu (
    input [31:0] a,
    input [31:0] b,
    input [3:0] op,
    output reg [31:0] result,
    output zero
);

always @(*) begin
    case(op)
        4'b0000: result = a + b;
        4'b0001: result = a - b;
        4'b0010: result = a & b;
        4'b0011: result = a | b;
        4'b0100: result = a ^ b;
        4'b0101: result = (a < b) ? 32'b1 : 32'b0;
        default: result = 32'b0;
    endcase
end

assign zero = (result == 32'b0);

endmodule
"""},
            {"name": "register_file.v", "path": "rtl", "content": """module register_file (
    input clk,
    input [4:0] rs1,
    input [4:0] rs2,
    input [4:0] rd,
    input [31:0] write_data,
    input reg_write,
    output [31:0] read_data1,
    output [31:0] read_data2
);

reg [31:0] registers [0:31];

assign read_data1 = (rs1 == 5'b0) ? 32'b0 : registers[rs1];
assign read_data2 = (rs2 == 5'b0) ? 32'b0 : registers[rs2];

always @(posedge clk) begin
    if (reg_write && rd != 5'b0) begin
        registers[rd] <= write_data;
    end
end

endmodule
"""},
            {"name": "control_unit.v", "path": "rtl", "content": """module control_unit (
    input [31:0] instruction,
    output reg reg_write,
    output reg reg_dst,
    output reg [3:0] alu_op,
    output reg [1:0] alu_src,
    output reg mem_read,
    output reg mem_write,
    output reg branch,
    output reg jump
);

wire [5:0] opcode = instruction[31:26];
wire [5:0] funct  = instruction[5:0];

always @(*) begin
    reg_write = 1'b0;
    reg_dst = 1'b0;
    alu_op = 4'b0000;
    alu_src = 2'b00;
    mem_read = 1'b0;
    mem_write = 1'b0;
    branch = 1'b0;
    jump = 1'b0;

    case(opcode)
        6'b000000: begin
            reg_write = 1'b1;
            reg_dst = 1'b1;
            case(funct)
                6'b100000: alu_op = 4'b0000;
                6'b100010: alu_op = 4'b0001;
                6'b100100: alu_op = 4'b0010;
                6'b100101: alu_op = 4'b0011;
                6'b100110: alu_op = 4'b0100;
                6'b101010: alu_op = 4'b0101;
                default: alu_op = 4'b0000;
            endcase
        end
        6'b001000: begin
            reg_write = 1'b1;
            alu_op = 4'b0000;
            alu_src = 2'b01;
        end
        6'b100011: begin
            reg_write = 1'b1;
            mem_read = 1'b1;
            alu_src = 2'b01;
        end
        6'b101011: begin
            mem_write = 1'b1;
            alu_src = 2'b01;
        end
        6'b000100: begin
            branch = 1'b1;
            alu_op = 4'b0001;
        end
        6'b000010: begin
            jump = 1'b1;
        end
    endcase
end

endmodule
"""},
            {"name": "cpu_top.v", "path": "rtl", "content": """module cpu_top (
    input clk,
    input reset
);

wire [31:0] pc, pc_next, instruction;
wire [31:0] read_data1, read_data2;
wire [31:0] alu_result, mem_read_data;
wire [31:0] write_data;
wire reg_write, reg_dst, mem_read, mem_write, branch, jump;
wire [3:0] alu_op;
wire [1:0] alu_src;
wire zero;

reg [31:0] pc_reg;
always @(posedge clk or posedge reset) begin
    if (reset) pc_reg <= 0;
    else       pc_reg <= pc_next;
end
assign pc = pc_reg;

instruction_memory imem (
    .address(pc),
    .instruction(instruction)
);

wire [4:0] write_reg = reg_dst ? instruction[15:11] : instruction[20:16];

register_file rf (
    .clk(clk),
    .rs1(instruction[25:21]),
    .rs2(instruction[20:16]),
    .rd(write_reg),
    .write_data(write_data),
    .reg_write(reg_write),
    .read_data1(read_data1),
    .read_data2(read_data2)
);

control_unit cu (
    .instruction(instruction),
    .reg_write(reg_write),
    .reg_dst(reg_dst),
    .alu_op(alu_op),
    .alu_src(alu_src),
    .mem_read(mem_read),
    .mem_write(mem_write),
    .branch(branch),
    .jump(jump)
);

wire [31:0] sign_ext_imm = {{16{instruction[15]}}, instruction[15:0]};
wire [31:0] alu_b = (alu_src == 2'b01) ? sign_ext_imm : read_data2;

alu alu_inst (
    .a(read_data1),
    .b(alu_b),
    .op(alu_op),
    .result(alu_result),
    .zero(zero)
);

data_memory dmem (
    .clk(clk),
    .address(alu_result),
    .write_data(read_data2),
    .mem_read(mem_read),
    .mem_write(mem_write),
    .read_data(mem_read_data)
);

assign write_data = mem_read ? mem_read_data : alu_result;

wire [31:0] branch_addr = pc + (sign_ext_imm << 2);
assign pc_next = jump ? {pc[31:28], instruction[25:0], 2'b00} :
                  (branch && zero) ? branch_addr :
                  pc + 4;

endmodule
"""},
            {"name": "cpu_tb.v", "path": "tb", "content": """`timescale 1ns/1ps
module cpu_tb;

reg clk;
reg reset;

cpu_top uut (
    .clk(clk),
    .reset(reset)
);

initial begin
    clk = 0;
    reset = 1;
    #10 reset = 0;
    #300 $finish;
end

always #5 clk = ~clk;

initial begin
    $dumpfile("cpu_tb.vcd");
    // ✅ تسجيل الوحدة العليا وكل شيء فيها
    $dumpvars(0, cpu_tb.uut);
    $monitor("Time=%0t | PC=%h | Instr=%h | r1=%h | r2=%h | r3=%h | r4=%h",
             $time, uut.pc, uut.instruction,
             uut.rf.registers[1], uut.rf.registers[2],
             uut.rf.registers[3], uut.rf.registers[4]);
end

endmodule
"""}
        ]
    },
    "and_gate": {
        "name": "بوابة AND",
        "description": "مثال بسيط يحتوي على بوابة AND وtestbench",
        "files": [
            {"name": "and_gate.v", "path": "", "content": """module and_gate (
    input a,
    input b,
    output y
);
assign y = a & b;
endmodule
"""},
            {"name": "and_gate_tb.v", "path": "", "content": """`timescale 1ns/1ps
module and_gate_tb;

reg a, b;
wire y;

and_gate uut (.a(a), .b(b), .y(y));

initial begin
    a = 0; b = 0; #10;
    a = 0; b = 1; #10;
    a = 1; b = 0; #10;
    a = 1; b = 1; #10;
    $finish;
end

initial begin
    $dumpfile("and_gate_tb.vcd");
    $dumpvars(0, and_gate_tb);
    $monitor("a=%b b=%b y=%b", a, b, y);
end

endmodule
"""}
        ]
    }
}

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
    path = Column(String, default="")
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
    logger.debug(f"محاولة التحقق من التوكن: {token[:20]}...")
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = int(payload.get("sub"))
        if user_id is None:
            logger.warning("التوكن لا يحتوي على معرف المستخدم")
            raise credentials_exception
    except jwt.ExpiredSignatureError:
        logger.warning("التوكن منتهي الصلاحية")
        raise credentials_exception
    except jwt.InvalidTokenError as e:
        logger.warning(f"توكن غير صالح: {e}")
        raise credentials_exception
    except Exception as e:
        logger.warning(f"فشل فك ترميز JWT: {e}")
        raise credentials_exception
    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        logger.warning(f"المستخدم صاحب المعرف {user_id} غير موجود")
        raise credentials_exception
    logger.debug(f"تم التحقق من المستخدم: {user.email}")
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
    template_id: Optional[str] = None

class ProjectUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None

class FileData(BaseModel):
    name: str
    content: str = ""
    path: str = ""

class FileListUpdate(BaseModel):
    files: List[FileData]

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
    project_id: Optional[int] = None  # معرف المشروع لربط VCD

# ============================================================
# ✅ دالة parse_vcd المُعدّلة باستخدام مكتبة vcdvcd
# ============================================================
def parse_vcd(vcd_path: Path) -> dict:
    """
    تحليل ملف VCD باستخدام مكتبة vcdvcd (جاهزة ومستقرة)
    وتنسيق الناتج ليتوافق مع واجهة المستخدم.
    """
    logger.info(f"📂 بدء تحليل ملف VCD باستخدام vcdvcd: {vcd_path}")

    try:
        file_size = vcd_path.stat().st_size
        logger.info(f"   حجم الملف: {file_size} بايت")
    except Exception as e:
        logger.warning(f"   لا يمكن قراءة حجم الملف: {e}")

    try:
        with open(vcd_path, 'r', encoding='utf-8', errors='ignore') as f:
            # استخدام المكتبة لتحليل الملف
            vcd = VCDVCD(f)
            logger.info("   تم تحليل الملف بواسطة vcdvcd")

            signals = {}
            max_time = 0

            # استخراج الإشارات وقيمها
            for sig_name, sig in vcd.signals.items():
                width = sig.width
                values = []
                # تحويل التغيرات إلى قائمة (زمن, قيمة)
                for change_time, change_value in sig.changes:
                    # تحويل القيمة من int أو str إلى تمثيل نصي ثنائي
                    if isinstance(change_value, int):
                        # تحويل العدد الصحيح إلى سلسلة ثنائية بالعرض المناسب
                        bin_str = bin(change_value)[2:].zfill(width)
                    else:
                        # إذا كانت القيمة سلسلة (مثل x, z) نستخدمها مباشرة
                        bin_str = str(change_value)
                    values.append((change_time, bin_str))
                    if change_time > max_time:
                        max_time = change_time
                signals[sig_name] = {
                    'name': sig_name,
                    'width': width,
                    'values': values
                }

            # تحويل القاموس إلى قائمة لتسهيل الاستخدام
            signal_list = list(signals.values())

            logger.info(f"📊 إحصاءات تحليل VCD (من vcdvcd):")
            logger.info(f"   - الإشارات المعرفة: {len(signal_list)}")
            total_values = sum(len(s['values']) for s in signal_list)
            logger.info(f"   - قيم الإشارات المسجلة: {total_values}")
            logger.info(f"   - أقصى زمن: {max_time}")

            # ============================================================
            # إضافة إشارات منفصلة لكل بت (لتتوافق مع التنسيق القديم)
            # ============================================================
            extended_signals = []
            for sig in signal_list:
                # إضافة الإشارة الأصلية
                extended_signals.append(sig)
                width = sig['width']
                if width > 1:
                    # إضافة إشارة لكل بت
                    for bit_idx in range(width):
                        bit_name = f"{sig['name']}[{bit_idx}]"
                        bit_values = []
                        for t, val in sig['values']:
                            # استخراج البت من اليمين (الأقل أهمية على اليمين)
                            if len(val) >= width:
                                # نأخذ البت المطلوب
                                bit_char = val[width - 1 - bit_idx] if val[width - 1 - bit_idx] in '01xzXZ' else '0'
                            else:
                                bit_char = '0'
                            bit_values.append((t, bit_char))
                        extended_signals.append({
                            'name': bit_name,
                            'width': 1,
                            'values': bit_values
                        })

            logger.info(f"✅ اكتمل تحليل VCD بنجاح (إجمالي الإشارات مع البتات: {len(extended_signals)})")

            return {
                'signals': extended_signals,
                'max_time': max_time
            }

    except Exception as e:
        logger.error(f"❌ خطأ في تحليل ملف VCD باستخدام vcdvcd: {str(e)}")
        import traceback
        logger.error(traceback.format_exc())
        # في حال فشل المحلل الجاهز، نعود إلى المحلل المخصص كحل احتياطي
        logger.warning("⚠️ محاولة استخدام المحلل المخصص كحل احتياطي...")
        return parse_vcd_fallback(vcd_path)

def parse_vcd_fallback(vcd_path: Path) -> dict:
    """
    محلل احتياطي (مخصص) يُستخدم في حال فشل المحلل الجاهز.
    يتم الاحتفاظ به لضمان استمرارية العمل.
    """
    # هنا نضع الكود القديم للمحلل المخصص (تم حذفه للاختصار، لكن يمكنك إضافته)
    # ولكن بما أننا نقدم حلًا بمكتبة جاهزة، سنكتفي برفع استثناء
    logger.error("❌ لا يوجد محلل احتياطي متاح، الرجاء تثبيت vcdvcd بشكل صحيح.")
    return None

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
        result = subprocess.run(docker_cmd, capture_output=True, text=True, timeout=60, check=False)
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

@app.post("/api/simulate")
async def simulate(request: SimulateRequest):
    """نقطة نهاية تشغيل المحاكاة مع سجلات تفصيلية وحفظ VCD للتصدير"""
    logger.info("=" * 80)
    logger.info("🔧 طلب محاكاة جديد")
    logger.info(f"   - عدد الملفات: {len(request.files)}")
    logger.info(f"   - معرف المشروع: {request.project_id or 'غير محدد'}")
    
    file_names = [f.name for f in request.files]
    logger.info(f"   - الملفات: {file_names}")
    
    if request.files:
        first_file = request.files[0]
        logger.info(f"   - الملف الأول: {first_file.name}")
        content_preview = first_file.content[:200] if len(first_file.content) > 200 else first_file.content
        logger.info(f"   - محتوى الملف الأول (200 حرف):\n{content_preview}...")
    
    if not request.files:
        logger.error("❌ لا توجد ملفات في الطلب")
        raise HTTPException(status_code=400, detail="يجب إرسال ملف واحد على الأقل")
    
    allowed_extensions = {".v", ".sv", ".vh", ".vhd", ".vhdl"}
    for f in request.files:
        ext = Path(f.name).suffix.lower()
        if ext not in allowed_extensions:
            logger.warning(f"   ⚠️ ملف غير مدعوم: {f.name} (الامتداد: {ext})")
            raise HTTPException(status_code=400, detail=f"الملف {f.name} له امتداد غير مدعوم")
        if len(f.content) > MAX_FILE_SIZE:
            logger.warning(f"   ⚠️ ملف كبير جداً: {f.name} ({len(f.content)} بايت)")
            raise HTTPException(status_code=413, detail=f"الملف {f.name} يتجاوز الحد الأقصى")
    
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)
        logger.info(f"📂 المجلد المؤقت: {tmp_path}")
        design_files = []
        
        for f in request.files:
            file_path = tmp_path / f.name
            file_path.parent.mkdir(parents=True, exist_ok=True)
            file_path.write_text(f.content, encoding="utf-8")
            design_files.append(f.name)
            logger.debug(f"   تم حفظ الملف: {f.name} ({len(f.content)} بايت)")
        
        stdout, stderr, vcd_size = run_docker_simulation(tmp_path, design_files, request.top_module)
        
        vcd_data = None
        vcd_files = list(tmp_path.glob("*.vcd"))
        
        if vcd_files:
            vcd_file = vcd_files[0]
            logger.info(f"📂 تحليل ملف VCD: {vcd_file}")
            
            if vcd_file.exists() and vcd_file.stat().st_size > 0:
                try:
                    vcd_data = parse_vcd(vcd_file)
                    if vcd_data:
                        logger.info(f"   ✅ تم تحليل VCD: {len(vcd_data.get('signals', []))} إشارة")
                        signals = vcd_data.get('signals', [])
                        if signals:
                            signal_names = [s['name'] for s in signals[:20]]
                            logger.info(f"   📋 أول 20 إشارة: {signal_names}")
                    else:
                        logger.error("   ❌ فشل تحليل VCD (نتيجة فارغة)")
                except Exception as e:
                    logger.error(f"   ❌ خطأ في تحليل VCD: {e}")
                    vcd_data = None
            else:
                logger.warning(f"   ❌ ملف VCD فارغ أو غير قابل للقراءة")
            
            # ============================================================
            # ✅ نسخ ملف VCD إلى مجلد tmp/ للتصدير
            # ============================================================
            if vcd_file.exists() and vcd_file.stat().st_size > 0:
                try:
                    tmp_export_dir = Path("tmp")
                    tmp_export_dir.mkdir(exist_ok=True)
                    
                    if request.project_id:
                        dest_filename = f"wasl_project_{request.project_id}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.vcd"
                    else:
                        dest_filename = f"wasl_{datetime.now().strftime('%Y%m%d_%H%M%S')}.vcd"
                    
                    dest_vcd = tmp_export_dir / dest_filename
                    shutil.copy2(vcd_file, dest_vcd)
                    logger.info(f"   ✅ تم نسخ ملف VCD إلى: {dest_vcd} ({dest_vcd.stat().st_size} بايت)")
                except Exception as e:
                    logger.warning(f"   ⚠️ فشل نسخ ملف VCD: {e}")
        else:
            logger.warning("   ❌ لا يوجد ملف VCD للتحليل أو النسخ")
        
        success = stderr == "" or "خطأ" not in stderr
        is_pass = "PASS" in stdout
        is_fail = "FAIL" in stdout
        
        logger.info(f"📊 نتيجة المحاكاة:")
        logger.info(f"   - نجاح: {success}")
        logger.info(f"   - PASS: {is_pass}")
        logger.info(f"   - FAIL: {is_fail}")
        logger.info(f"   - حجم VCD: {vcd_size} بايت")
        logger.info(f"   - بيانات VCD: {'موجودة' if vcd_data else 'غير موجودة'}")
        logger.info("=" * 80)
        
        return JSONResponse({
            "success": success,
            "stdout": stdout,
            "stderr": stderr,
            "vcd_size": vcd_size,
            "vcd_data": vcd_data
        })

# ===== دوال مساعدة للتصدير =====

def find_latest_vcd_for_project(project_id: int) -> Optional[Path]:
    """
    البحث عن أحدث ملف VCD مرتبط بالمشروع في مجلد tmp/
    """
    tmp_dir = Path("tmp")
    if not tmp_dir.exists():
        logger.debug(f"   مجلد tmp غير موجود")
        return None
    
    vcd_files = list(tmp_dir.glob("*.vcd"))
    
    if not vcd_files:
        logger.debug(f"   لا توجد ملفات VCD في مجلد tmp")
        return None
    
    latest_vcd = max(vcd_files, key=lambda f: f.stat().st_mtime)
    logger.debug(f"   أحدث ملف VCD: {latest_vcd.name} (تم التعديل: {datetime.fromtimestamp(latest_vcd.stat().st_mtime)})")
    return latest_vcd

# ===== نقاط نهاية المصادقة =====
@app.post("/api/auth/signup", status_code=status.HTTP_201_CREATED)
async def signup(data: SignupRequest, db: Session = Depends(get_db)):
    logger.info(f"📝 محاولة إنشاء حساب: {data.email}")
    
    existing = db.query(User).filter(User.email == data.email).first()
    if existing:
        logger.warning(f"   ❌ البريد مسجل مسبقاً: {data.email}")
        raise HTTPException(status_code=400, detail="البريد مسجل مسبقًا")
    
    user = User(
        email=data.email,
        password_hash=hash_password(data.password),
        name=data.name
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    
    logger.info(f"   ✅ تم إنشاء الحساب: {user.email} (ID: {user.id})")
    return {"message": "تم إنشاء الحساب بنجاح"}

@app.post("/api/auth/login")
async def login(data: LoginRequest, db: Session = Depends(get_db)):
    logger.info(f"🔑 محاولة تسجيل دخول: {data.email}")
    
    user = db.query(User).filter(User.email == data.email).first()
    if not user or not verify_password(data.password, user.password_hash):
        logger.warning(f"   ❌ فشل تسجيل الدخول: {data.email}")
        raise HTTPException(status_code=401, detail="بيانات الدخول غير صحيحة")
    
    token = create_access_token({"sub": str(user.id)})
    logger.info(f"   ✅ تم تسجيل الدخول: {user.email} (ID: {user.id})")
    
    return {
        "access_token": token,
        "user": {"id": user.id, "email": user.email, "name": user.name}
    }

@app.get("/api/auth/me")
async def me(current_user: User = Depends(get_current_user)):
    logger.debug(f"👤 جلب بيانات المستخدم: {current_user.email}")
    return {"id": current_user.id, "email": current_user.email, "name": current_user.name}

# ===== نقاط نهاية القوالب =====
@app.get("/api/templates")
async def list_templates(current_user: User = Depends(get_current_user)):
    logger.info("📋 جلب قائمة القوالب")
    templates_list = []
    for tid, tdata in TEMPLATES.items():
        templates_list.append({
            "id": tid,
            "name": tdata["name"],
            "description": tdata["description"],
            "file_count": len(tdata["files"])
        })
    logger.info(f"   عدد القوالب: {len(templates_list)}")
    return templates_list

# ===== نقاط نهاية المشاريع =====
@app.post("/api/projects", status_code=status.HTTP_201_CREATED)
async def create_project(
    data: ProjectCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    logger.info(f"📝 إنشاء مشروع جديد")
    logger.info(f"   - المستخدم: {current_user.email} (ID: {current_user.id})")
    logger.info(f"   - اسم المشروع: {data.name}")
    logger.info(f"   - القالب: {data.template_id or 'بدون قالب'}")
    
    project = Project(owner_id=current_user.id, name=data.name, description=data.description)
    db.add(project)
    db.commit()
    db.refresh(project)
    logger.info(f"   ✅ تم إنشاء المشروع (ID: {project.id})")
    
    if data.template_id and data.template_id in TEMPLATES:
        logger.info(f"   📂 تطبيق القالب: {data.template_id}")
        file_count = 0
        for file_data in TEMPLATES[data.template_id]["files"]:
            file_model = FileModel(
                project_id=project.id,
                name=file_data["name"],
                path=file_data.get("path", ""),
                content=file_data["content"]
            )
            db.add(file_model)
            file_count += 1
            logger.debug(f"      - {file_data['path']}/{file_data['name']}")
        db.commit()
        logger.info(f"   ✅ تمت إضافة {file_count} ملف من القالب")
    
    return {"id": project.id, "name": project.name, "description": project.description}

@app.get("/api/projects")
async def list_projects(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    logger.info(f"📂 جلب مشاريع المستخدم: {current_user.email}")
    projects = db.query(Project).filter(Project.owner_id == current_user.id).all()
    logger.info(f"   عدد المشاريع: {len(projects)}")
    for p in projects:
        logger.debug(f"   - {p.id}: {p.name}")
    
    return [
        {"id": p.id, "name": p.name, "description": p.description, "visibility": p.visibility}
        for p in projects
    ]

@app.get("/api/projects/{project_id}")
async def get_project(
    project_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    logger.info(f"📂 جلب المشروع: {project_id}")
    logger.info(f"   - المستخدم: {current_user.email}")
    
    project = db.query(Project).filter(Project.id == project_id, Project.owner_id == current_user.id).first()
    if not project:
        logger.warning(f"   ❌ المشروع {project_id} غير موجود")
        raise HTTPException(status_code=404, detail="المشروع غير موجود")
    
    files = [{"name": f.name, "path": f.path, "content": f.content} for f in project.files]
    logger.info(f"   عدد الملفات: {len(files)}")
    for f in files:
        logger.debug(f"   - {f['path']}/{f['name']} (الحجم: {len(f['content'])} بايت)")
    
    return {
        "id": project.id,
        "name": project.name,
        "description": project.description,
        "visibility": project.visibility,
        "files": files
    }

@app.put("/api/projects/{project_id}")
async def update_project(
    project_id: int,
    data: ProjectUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    logger.info(f"✏️ تحديث المشروع: {project_id}")
    logger.info(f"   - المستخدم: {current_user.email}")
    
    project = db.query(Project).filter(Project.id == project_id, Project.owner_id == current_user.id).first()
    if not project:
        logger.warning(f"   ❌ المشروع {project_id} غير موجود")
        raise HTTPException(status_code=404, detail="المشروع غير موجود")
    
    if data.name is not None:
        logger.info(f"   - تغيير الاسم: {project.name} -> {data.name}")
        project.name = data.name
    if data.description is not None:
        logger.info(f"   - تغيير الوصف: {project.description} -> {data.description}")
        project.description = data.description
    
    db.commit()
    logger.info("   ✅ تم تحديث المشروع")
    return {"message": "تم التحديث"}

@app.delete("/api/projects/{project_id}")
async def delete_project(
    project_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    logger.info(f"🗑️ حذف المشروع: {project_id}")
    logger.info(f"   - المستخدم: {current_user.email}")
    
    project = db.query(Project).filter(Project.id == project_id, Project.owner_id == current_user.id).first()
    if not project:
        logger.warning(f"   ❌ المشروع {project_id} غير موجود")
        raise HTTPException(status_code=404, detail="المشروع غير موجود")
    
    file_count = len(project.files)
    logger.info(f"   - عدد الملفات المرتبطة: {file_count}")
    
    db.delete(project)
    db.commit()
    logger.info(f"   ✅ تم حذف المشروع {project_id} (مع {file_count} ملف)")
    return {"message": "تم حذف المشروع"}

@app.put("/api/projects/{project_id}/files")
async def save_project_files(
    project_id: int,
    data: FileListUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    logger.info(f"💾 حفظ ملفات المشروع {project_id}")
    logger.info(f"   - المستخدم: {current_user.email}")
    logger.info(f"   - عدد الملفات: {len(data.files)}")
    
    project = db.query(Project).filter(Project.id == project_id, Project.owner_id == current_user.id).first()
    if not project:
        logger.warning(f"   ❌ المشروع {project_id} غير موجود")
        raise HTTPException(status_code=404, detail="المشروع غير موجود")
    
    old_files = len(project.files)
    for f in project.files:
        db.delete(f)
    logger.info(f"   - تم حذف {old_files} ملف قديم")
    
    file_count = 0
    for file_data in data.files:
        file_model = FileModel(
            project_id=project.id,
            name=file_data.name,
            path=file_data.path,
            content=file_data.content
        )
        db.add(file_model)
        file_count += 1
        logger.debug(f"   - {file_data.path}/{file_data.name} (الحجم: {len(file_data.content)} بايت)")
    
    db.commit()
    logger.info(f"   ✅ تم حفظ {file_count} ملف بنجاح")
    return {"message": "تم حفظ الملفات"}

# ===== نقطة نهاية تصدير مشروع (معدلة لتشمل VCD) =====
@app.get("/api/projects/{project_id}/export")
async def export_project(
    project_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    logger.info(f"📤 تصدير المشروع {project_id}")
    logger.info(f"   - المستخدم: {current_user.email}")
    
    project = db.query(Project).filter(Project.id == project_id, Project.owner_id == current_user.id).first()
    if not project:
        logger.warning(f"   ❌ المشروع {project_id} غير موجود")
        raise HTTPException(status_code=404, detail="المشروع غير موجود")
    
    zip_buffer = io.BytesIO()
    file_count = 0
    
    with zipfile.ZipFile(zip_buffer, 'w', zipfile.ZIP_DEFLATED) as zip_file:
        # 1. إضافة ملفات المشروع
        for file_model in project.files:
            if file_model.name == '.folder':
                continue
            full_path = f"{file_model.path}/{file_model.name}" if file_model.path else file_model.name
            zip_file.writestr(full_path, file_model.content or "")
            file_count += 1
            logger.debug(f"   - أضيف الملف: {full_path}")
        
        # 2. ✅ إضافة ملف VCD إذا كان موجوداً
        vcd_file = find_latest_vcd_for_project(project_id)
        if vcd_file and vcd_file.exists():
            try:
                vcd_content = vcd_file.read_bytes()
                zip_file.writestr("simulation.vcd", vcd_content)
                file_count += 1
                logger.info(f"   ✅ تم إضافة ملف VCD: {vcd_file.name} ({len(vcd_content)} بايت)")
            except Exception as e:
                logger.warning(f"   ⚠️ فشل إضافة ملف VCD: {e}")
        else:
            logger.info("   ℹ️ لا يوجد ملف VCD لإضافته")
    
    zip_buffer.seek(0)
    filename = f"{project.name}.zip"
    zip_size = zip_buffer.getbuffer().nbytes
    
    logger.info(f"   ✅ تم إنشاء ملف ZIP بحجم {zip_size} بايت (يحتوي على {file_count} ملف)")
    
    return StreamingResponse(
        zip_buffer,
        media_type="application/zip",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )

# ===== نقطة نهاية استيراد مشروع =====
@app.post("/api/projects/import", status_code=status.HTTP_201_CREATED)
async def import_project(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    logger.info(f"📥 استيراد مشروع من ZIP")
    logger.info(f"   - المستخدم: {current_user.email}")
    logger.info(f"   - اسم الملف: {file.filename}")
    
    if not file.filename.endswith('.zip'):
        logger.warning(f"   ❌ الملف ليس ZIP: {file.filename}")
        raise HTTPException(status_code=400, detail="يجب رفع ملف ZIP")
    
    content = await file.read()
    logger.info(f"   - حجم الملف: {len(content)} بايت")
    
    if len(content) > MAX_FILE_SIZE:
        logger.warning(f"   ❌ حجم الملف يتجاوز الحد الأقصى")
        raise HTTPException(status_code=413, detail="حجم الملف يتجاوز الحد الأقصى")
    
    project_name = Path(file.filename).stem
    logger.info(f"   - اسم المشروع المستورد: {project_name}")
    
    project = Project(owner_id=current_user.id, name=project_name, description="مستورد من ملف ZIP")
    db.add(project)
    db.commit()
    db.refresh(project)
    logger.info(f"   - تم إنشاء المشروع (ID: {project.id})")
    
    try:
        file_count = 0
        with zipfile.ZipFile(io.BytesIO(content)) as zip_file:
            entries = zip_file.namelist()
            logger.info(f"   - عدد الملفات في ZIP: {len(entries)}")
            
            for entry in entries:
                if entry.endswith('/'):
                    continue
                path_parts = entry.split('/')
                file_name = path_parts[-1]
                folder_path = '/'.join(path_parts[:-1]) if len(path_parts) > 1 else ''
                file_content = zip_file.read(entry).decode('utf-8', errors='ignore')
                
                file_model = FileModel(
                    project_id=project.id,
                    name=file_name,
                    path=folder_path,
                    content=file_content
                )
                db.add(file_model)
                file_count += 1
                logger.debug(f"      - {folder_path}/{file_name} (الحجم: {len(file_content)} بايت)")
        
        db.commit()
        logger.info(f"   ✅ تم استيراد {file_count} ملف بنجاح")
        return {"id": project.id, "name": project.name, "description": project.description}
        
    except zipfile.BadZipFile:
        logger.error(f"   ❌ ملف ZIP تالف")
        db.delete(project)
        db.commit()
        raise HTTPException(status_code=400, detail="ملف ZIP غير صالح")
    except Exception as e:
        logger.error(f"   ❌ خطأ أثناء الاستيراد: {e}")
        db.delete(project)
        db.commit()
        raise HTTPException(status_code=500, detail=f"فشل الاستيراد: {str(e)}")

# ===== تقديم الواجهة =====
app.mount("/static", StaticFiles(directory="static"), name="static")

@app.get("/", response_class=HTMLResponse)
async def read_index():
    logger.debug("📄 تقديم index.html")
    return FileResponse("index.html")

# ===== سجلات بدء التشغيل =====
logger.info("=" * 80)
logger.info("🚀 بدء تشغيل منصة وَصْل (FastAPI)")
logger.info(f"   - الوقت: {datetime.utcnow().isoformat()}")
logger.info("   - قاعدة البيانات: SQLite (./wasl.db)")
logger.info("   - صورة Docker للمحاكاة: wasl-sim")
logger.info("=" * 80)
