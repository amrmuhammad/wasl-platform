import os

# Only look for these extensions
TARGET_EXTENSIONS = ('.js', '.py', '.html', '.css', '.tex')

# Folders to ignore (common dependency/cache folders)
IGNORE_DIRS = {'node_modules', '.git', '__pycache__', 'venv', 'dist', 'build', '.vscode', 'idea'}

OUTPUT_FILE = 'project_dump.txt'

print(f"Scanning project... Output will be saved to {OUTPUT_FILE}")

with open(OUTPUT_FILE, 'w', encoding='utf-8') as out_file:
    out_file.write("=" * 60 + "\n")
    out_file.write("Project File Concatenator (for .js .py .html .css)\n")
    out_file.write("=" * 60 + "\n\n")

    for root, dirs, files in os.walk('.'):
        # Skip ignored directories
        dirs[:] = [d for d in dirs if d not in IGNORE_DIRS]
        
        for file in files:
            if file.endswith(TARGET_EXTENSIONS):
                file_path = os.path.join(root, file)
                display_path = file_path[2:] if file_path.startswith('./') else file_path
                
                out_file.write(f"----- {display_path} -----\n")
                try:
                    with open(file_path, 'r', encoding='utf-8') as f:
                        content = f.read()
                        out_file.write(content)
                        if content and not content.endswith('\n'):
                            out_file.write('\n')  # Ensure newline after file content
                except Exception as e:
                    out_file.write(f"[ERROR: Could not read file - {e}]\n")
                out_file.write("--------------------------------------------------------\n\n")

    out_file.write("=" * 60 + "\n")
    out_file.write("Concatenation complete!\n")
    out_file.write("=" * 60 + "\n")

print(f"Done! All matching files have been saved to '{OUTPUT_FILE}'")
