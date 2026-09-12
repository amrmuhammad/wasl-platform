# constants.py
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
"""},
            {"name": "instruction_memory.v", "path": "rtl", "content": """// ذاكرة التعليمات: برنامج اختبار شامل مع نهاية صحيحة
module instruction_memory (
    input [31:0] address,
    output [31:0] instruction
);

reg [31:0] memory [0:127];

initial begin
    // ===== تهيئة السجلات =====
    memory[0] = 32'b001000_00000_00001_0000000000001010; // addi r1, r0, 10
    memory[1] = 32'b001000_00000_00010_0000000000000101; // addi r2, r0, 5

    // ===== اختبار R-type الأساسية =====
    memory[2] = 32'b000000_00001_00010_00011_00000_100000; // add r3, r1, r2 => 15
    memory[3] = 32'b000000_00001_00010_00100_00000_100010; // sub r4, r1, r2 => 5
    memory[4] = 32'b000000_00001_00010_00101_00000_100100; // and r5, r1, r2 => 0
    memory[5] = 32'b000000_00001_00010_00110_00000_100101; // or  r6, r1, r2 => 15
    memory[6] = 32'b000000_00001_00010_00111_00000_100110; // xor r7, r1, r2 => 15
    memory[7] = 32'b000000_00001_00010_01000_00000_101010; // slt r8, r1, r2 => 0

    // ===== اختبار I-type الجديدة =====
    memory[8]  = 32'b001100_00001_01001_0000000000001111; // andi r9, r1, 0xF => 10
    memory[9]  = 32'b001101_00001_01010_0000000000001111; // ori  r10, r1, 0xF => 15
    memory[10] = 32'b001110_00001_01011_0000000000001111; // xori r11, r1, 0xF => 5
    memory[11] = 32'b001111_00000_01100_0000000000000001; // lui r12, 0x0001 => 0x00010000

    // ===== اختبار الذاكرة =====
    memory[12] = 32'b101011_00000_00011_0000000000000000; // sw r3, 0(r0) => Mem[0] = 15
    memory[13] = 32'b100011_00000_01101_0000000000000000; // lw r13, 0(r0) => r13 = 15

    // ===== اختبار القفز الشرطي beq =====
    memory[14] = 32'b000100_00001_00001_0000000000000010; // beq r1, r1, 2 => تقفز إلى العنوان 68 (PC+8)
    memory[15] = 32'b001000_00000_01110_0000000000000000; // addi r14, r0, 0 (لن تنفذ)
    memory[16] = 32'b001000_00000_01110_0000000001100011; // addi r14, r0, 99 (تنفذ بعد القفز)

    // ===== اختبار jal و jr مع نهاية صحيحة =====
    memory[17] = 32'b000011_00000000000000000000010100; // jal 20 (يقفز إلى الكلمة 20)
    memory[18] = 32'b000010_00000000000000000000010111; // j 23 (قفزة نهائية إلى حلقة)

    // ===== الدالة عند الكلمة 20 =====
    memory[20] = 32'b001000_00000_01111_0000000000000001; // addi r15, r0, 1
    memory[21] = 32'b001000_00000_10000_0000000000000010; // addi r16, r0, 2
    memory[22] = 32'b000000_11111_00000_00000_00000_001000; // jr r31 (يعود إلى الكلمة 18)

    // ===== الحلقة النهائية =====
    memory[23] = 32'b000010_00000000000000000000010111; // j 23 (حلقة)

    $display("Instruction Memory: تمت تهيئة برنامج الاختبار الشامل");
end

assign instruction = memory[address[31:2]];

endmodule
"""},
            {"name": "data_memory.v", "path": "rtl", "content": """// ذاكرة البيانات
module data_memory (
    input clk,
    input [31:0] address,
    input [31:0] write_data,
    input mem_read,
    input mem_write,
    output [31:0] read_data
);

reg [31:0] memory [0:255];

always @(posedge clk) begin
    if (mem_write) begin
        memory[address[31:2]] <= write_data;
        $display("Data Memory: كتابة في العنوان %0d = %h", address[31:2], write_data);
    end
end

assign read_data = mem_read ? memory[address[31:2]] : 32'b0;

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
