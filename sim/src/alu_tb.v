`timescale 1ns/1ps

module alu_tb;

reg [3:0] a, b;
reg [1:0] op;
wire [3:0] result;

// استدعاء الوحدة
alu uut (
    .a(a),
    .b(b),
    .op(op),
    .result(result)
);

initial begin
    $dumpfile("alu_tb.vcd");
    $dumpvars(0, alu_tb);

    a = 4'b0011; b = 4'b0001; op = 2'b00; // 3 + 1 = 4
    #10;
    a = 4'b0110; b = 4'b0010; op = 2'b01; // 6 - 2 = 4
    #10;
    a = 4'b1100; b = 4'b1010; op = 2'b10; // 12 & 10 = 8
    #10;
    a = 4'b0101; b = 4'b0011; op = 2'b11; // 5 | 3 = 7
    #10;

    $finish;
end

initial begin
    $monitor("Time=%0t | a=%b b=%b op=%b result=%b", $time, a, b, op, result);
end

endmodule
