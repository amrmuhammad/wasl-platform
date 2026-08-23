import os
import re
import subprocess
import tempfile
import json
import logging
import zipfile
import io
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
    $dumpvars(0, cpu_tb);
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

def parse_vcd(vcd_path: Path) -> dict:
    """تحليل ملف VCD واستخراج الإشارات والقيم مع سجلات تفصيلية"""
    logger.info(f"📂 بدء تحليل ملف VCD: {vcd_path}")
    
    try:
        file_size = vcd_path.stat().st_size
        logger.info(f"   حجم الملف: {file_size} بايت")
    except Exception as e:
        logger.warning(f"   لا يمكن قراءة حجم الملف: {e}")
    
    signals = {}
    current_time = 0
    max_time = 0
    var_defs = {}
    line_count = 0
    signal_count = 0
    value_count = 0
    
    try:
        with open(vcd_path, 'r', encoding='utf-8', errors='ignore') as f:
            logger.debug("   بدء قراءة الملف...")
            
            for line in f:
                line_count += 1
                line = line.strip()
                
                # تسجيل الأسطر الأولى للتشخيص
                if line_count <= 20:
                    logger.debug(f"   السطر {line_count}: {line[:100]}")
                
                if not line:
                    continue
                
                # قراءة تعريفات الإشارات
                if line.startswith('$var'):
                    parts = line.split()
                    if len(parts) >= 5:
                        try:
                            width = int(parts[2])
                            code = parts[3]
                            # اسم الإشارة قد يحتوي على أجزاء متعددة
                            name_parts = []
                            j = 4
                            while j < len(parts) and parts[j] != '$end':
                                name_parts.append(parts[j])
                                j += 1
                            name = ''.join(name_parts)
                            
                            var_defs[code] = (name, width)
                            signals[name] = {'name': name, 'width': width, 'values': []}
                            signal_count += 1
                            
                            if signal_count <= 50:
                                logger.debug(f"   ✅ تعريف إشارة: {name} (ID: {code}, العرض: {width})")
                            elif signal_count == 51:
                                logger.debug("   ... والمزيد من الإشارات (تم إيقاف التسجيل للاختصار)")
                            
                        except Exception as e:
                            logger.warning(f"   ⚠️ خطأ في قراءة تعريف الإشارة: {e} (السطر: {line[:100]})")
                    continue
                
                # تجاهل سطور $end
                if line.startswith('$end'):
                    continue
                
                # قراءة الزمن
                if line.startswith('#'):
                    try:
                        current_time = int(line[1:])
                        if current_time > max_time:
                            max_time = current_time
                    except ValueError:
                        logger.warning(f"   ⚠️ خطأ في قراءة الزمن: {line}")
                    continue
                
                # قراءة قيم الإشارات
                if line and not line.startswith('$'):
                    tokens = line.split()
                    for token in tokens:
                        if not token:
                            continue
                        # آخر حرف هو معرف الإشارة
                        if len(token) >= 2:
                            code = token[-1]
                            value_str = token[:-1]
                            
                            if code in var_defs:
                                name, width = var_defs[code]
                                # معالجة القيمة
                                if value_str.startswith(('b', 'B')):
                                    value_str = value_str[1:]
                                if value_str.startswith(('r', 'R')):
                                    value_str = value_str[1:]
                                # padding إذا لزم الأمر
                                if len(value_str) < width and all(c in '01xz' for c in value_str):
                                    value_str = value_str.rjust(width, '0')
                                signals[name]['values'].append((current_time, value_str))
                                value_count += 1
                            else:
                                # قد تكون إشارة لم تُعرّف بعد
                                if value_count < 100:
                                    logger.debug(f"   ⚠️ معرف غير معروف: {code} (القيمة: {value_str})")
                        else:
                            # قد تكون قيمة مفردة بدون معرف (نادراً)
                            pass
        
        # ترتيب القيم حسب الزمن
        for name, data in signals.items():
            data['values'].sort(key=lambda x: x[0])
        
        logger.info(f"📊 إحصاءات تحليل VCD:")
        logger.info(f"   - عدد الأسطر المعالجة: {line_count}")
        logger.info(f"   - الإشارات المعرفة: {signal_count}")
        logger.info(f"   - قيم الإشارات المسجلة: {value_count}")
        logger.info(f"   - أقصى زمن: {max_time}")
        
        # طباعة عينات من الإشارات المستهدفة للتشخيص
        target_signals = ['pc_reg', 'instruction', 'alu_result', 'write_data', 'reg_write']
        logger.info("🔍 عينات الإشارات المستهدفة:")
        found_targets = []
        for target in target_signals:
            if target in signals:
                values = signals[target]['values']
                if values:
                    logger.info(f"   - {target}: {len(values)} عينة")
                    for idx, (t, v) in enumerate(values[:5]):
                        logger.info(f"     [{idx}] t={t}, v='{v}' (طول: {len(v)})")
                    found_targets.append(target)
                else:
                    logger.info(f"   - {target}: موجودة ولكن لا توجد عينات")
            else:
                logger.info(f"   - {target}: غير موجودة في ملف VCD")
        
        if not found_targets:
            logger.warning("⚠️ لم يتم العثور على أي من الإشارات المستهدفة في ملف VCD")
            # طباعة بعض الإشارات المتوفرة
            sample_signals = list(signals.keys())[:20]
            logger.info(f"   الإشارات المتوفرة (أول 20): {sample_signals}")
        
        # بناء قائمة الإشارات النهائية
        signal_list = []
        for name, data in signals.items():
            width = data.get('width', 1)
            signal_list.append({
                'name': name,
                'width': width,
                'values': data['values']
            })
            # إضافة الإشارات الفرعية للـ multi-bit
            if width > 1:
                for bit_idx in range(width):
                    bit_name = f"{name}[{bit_idx}]"
                    bit_values = []
                    for t, val in data['values']:
                        if len(val) >= width:
                            bit_val = val[width - 1 - bit_idx] if val[width - 1 - bit_idx] in '01xz' else '0'
                        else:
                            bit_val = '0'
                        bit_values.append((t, bit_val))
                    signal_list.append({
                        'name': bit_name,
                        'width': 1,
                        'values': bit_values
                    })
        
        logger.info(f"✅ اكتمل تحليل VCD بنجاح (إجمالي الإشارات: {len(signal_list)})")
        return {
            'signals': signal_list,
            'max_time': max_time
        }
        
    except Exception as e:
        logger.error(f"❌ خطأ في تحليل ملف VCD: {str(e)}")
        import traceback
        logger.error(traceback.format_exc())
        return None

def run_docker_simulation(design_dir: Path, design_files: List[str], top_module: str):
    """تشغيل المحاكاة داخل حاوية Docker مع سجلات تفصيلية"""
    logger.info("=" * 60)
    logger.info("🔄 بدء تشغيل المحاكاة (Docker)")
    logger.info(f"   عدد الملفات: {len(design_files)}")
    logger.info(f"   المجلد: {design_dir}")
    logger.info(f"   الوحدة العليا: {top_module}")
    
    # تسجيل الملفات
    for f in design_files:
        file_path = design_dir / f
        if file_path.exists():
            logger.debug(f"   - {f} ({file_path.stat().st_size} بايت)")
        else:
            logger.warning(f"   - {f} (غير موجود)")
    
    # التحقق من Docker
    try:
        docker_version = subprocess.run(["docker", "--version"], capture_output=True, text=True)
        logger.debug(f"   Docker: {docker_version.stdout.strip()}")
    except Exception as e:
        logger.warning(f"   ⚠️ لا يمكن التحقق من Docker: {e}")
    
    # تحديد نوع المحاكاة
    vhdl_extensions = {".vhd", ".vhdl"}
    is_vhdl = any(Path(f).suffix.lower() in vhdl_extensions for f in design_files)
    logger.info(f"   نوع الملفات: {'VHDL' if is_vhdl else 'Verilog'}")
    
    # بناء أمر المحاكاة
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
        compile_cmd = f"iverilog -o sim " + " ".join(design_files) + " && vvp sim"
    
    logger.info(f"🛠️ أمر المحاكاة: {compile_cmd}")
    
    # تشغيل Docker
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
        
        # تسجيل مخرجات المحاكاة (أول 500 حرف)
        if stdout:
            logger.debug(f"   stdout (أول 500 حرف):\n{stdout[:500]}")
        if stderr:
            logger.debug(f"   stderr (أول 500 حرف):\n{stderr[:500]}")
        
        # البحث عن ملفات VCD
        vcd_files = list(design_dir.glob("*.vcd"))
        vcd_size = 0
        for vcd in vcd_files:
            vcd_size += vcd.stat().st_size
            logger.info(f"   ✅ ملف VCD موجود: {vcd.name} (حجمه: {vcd.stat().st_size} بايت)")
        
        if not vcd_files:
            logger.warning("   ❌ لم يتم العثور على أي ملف VCD")
            # البحث في المجلد بأكمله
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
    """نقطة نهاية تشغيل المحاكاة مع سجلات تفصيلية"""
    logger.info("=" * 80)
    logger.info("🔧 طلب محاكاة جديد")
    logger.info(f"   - عدد الملفات: {len(request.files)}")
    
    # تسجيل أسماء الملفات
    file_names = [f.name for f in request.files]
    logger.info(f"   - الملفات: {file_names}")
    
    # تسجيل محتوى الملف الأول للتشخيص
    if request.files:
        first_file = request.files[0]
        logger.info(f"   - الملف الأول: {first_file.name}")
        content_preview = first_file.content[:200] if len(first_file.content) > 200 else first_file.content
        logger.info(f"   - محتوى الملف الأول (200 حرف):\n{content_preview}...")
    
    if not request.files:
        logger.error("❌ لا توجد ملفات في الطلب")
        raise HTTPException(status_code=400, detail="يجب إرسال ملف واحد على الأقل")
    
    # التحقق من الامتدادات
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
            # إنشاء المجلدات الفرعية إذا لزم الأمر
            file_path.parent.mkdir(parents=True, exist_ok=True)
            file_path.write_text(f.content, encoding="utf-8")
            design_files.append(f.name)
            logger.debug(f"   تم حفظ الملف: {f.name} ({len(f.content)} بايت)")
        
        # تشغيل المحاكاة
        stdout, stderr, vcd_size = run_docker_simulation(tmp_path, design_files, request.top_module)
        
        # البحث عن ملف VCD وتحليله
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
                        # طباعة أسماء الإشارات الأولى للتشخيص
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
        else:
            logger.warning("   ❌ لا يوجد ملف VCD للتحليل")
        
        # تسجيل النتيجة النهائية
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
    
    # حذف الملفات القديمة
    old_files = len(project.files)
    for f in project.files:
        db.delete(f)
    logger.info(f"   - تم حذف {old_files} ملف قديم")
    
    # إضافة الملفات الجديدة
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

# ===== نقطة نهاية تصدير مشروع =====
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
        for file_model in project.files:
            if file_model.name == '.folder':
                continue
            full_path = f"{file_model.path}/{file_model.name}" if file_model.path else file_model.name
            zip_file.writestr(full_path, file_model.content or "")
            file_count += 1
            logger.debug(f"   - أضيف الملف: {full_path}")
    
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
