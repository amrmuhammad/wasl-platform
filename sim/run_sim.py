import subprocess
import os

def run_simulation(source_dir):
    command = [
        "docker", "run", "--rm",
        "-v", f"{os.path.abspath(source_dir)}:/workdir",
        "-w", "/workdir",
        "wasl-sim",
        "sh", "-c",
        "iverilog -o sim alu.v alu_tb.v && vvp sim"
    ]
    result = subprocess.run(command, capture_output=True, text=True, timeout=60)
    return result.stdout, result.stderr

if __name__ == "__main__":
    stdout, stderr = run_simulation("src")
    print("=== STDOUT ===")
    print(stdout)
    if stderr:
        print("=== STDERR ===")
        print(stderr)
