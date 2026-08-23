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
