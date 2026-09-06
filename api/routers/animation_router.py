# api/routers/animation.py
import logging
from typing import List, Dict, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel

from database import get_db
from auth import get_current_user
from models import Project
from verilog_parser import build_module_tree_from_files
from narrative_engine import generate_static_narrative, MODULE_DESCRIPTIONS

logger = logging.getLogger("wasl")
router = APIRouter(prefix="/api/animation", tags=["animation"])

# ─── Schemas ───────────────────────────────────────────────

class ModuleLayout(BaseModel):
    name: str
    x: float
    y: float
    width: float
    height: float
    color: str = "#58a6ff"
    description: str = ""
    ports: List[dict] = []

class WireLayout(BaseModel):
    from_module: str
    to_module: str
    from_port: str = ""
    to_port: str = ""
    path: List[Dict[str, float]] = []  # SVG path points

class LevelLayout(BaseModel):
    level: int
    name: str
    modules: List[ModuleLayout]
    wires: List[WireLayout]
    narrative: str = ""
    viewBox: str = "0 0 800 500"

class ModuleMovieResponse(BaseModel):
    top_module: str
    levels: List[LevelLayout]

# ─── Layout Engine ─────────────────────────────────────────

MODULE_COLORS = {
    "pc": "#58a6ff",
    "instruction_memory": "#58a6ff",
    "register_file": "#58a6ff",
    "alu": "#f0883e",
    "data_memory": "#58a6ff",
    "control_unit": "#a371f7",
    "cpu_top": "#1f6feb",
}

def auto_layout_modules(parent_name: str, children: List[dict]) -> List[ModuleLayout]:
    """
    Simple grid auto-layout for child modules.
    Arranges modules in a responsive grid inside an 800x500 canvas.
    """
    if not children:
        return []

    count = len(children)
    cols = min(count, 3)
    rows = (count + cols - 1) // cols

    margin_x, margin_y = 60, 80
    canvas_w, canvas_h = 800, 500

    avail_w = canvas_w - 2 * margin_x
    avail_h = canvas_h - 2 * margin_y

    cell_w = avail_w / cols
    cell_h = avail_h / rows

    mod_w = min(140, cell_w - 30)
    mod_h = min(80, cell_h - 30)

    layouts = []
    for i, child in enumerate(children):
        row = i // cols
        col = i % cols

        cx = margin_x + col * cell_w + cell_w / 2
        cy = margin_y + row * cell_h + cell_h / 2

        name = child.get("module_name", "unknown")
        base_name = name.split("_")[0]
        color = MODULE_COLORS.get(base_name, MODULE_COLORS.get(name, "#3fb950"))

        layouts.append(ModuleLayout(
            name=name,
            x=cx - mod_w / 2,
            y=cy - mod_h / 2,
            width=mod_w,
            height=mod_h,
            color=color,
            description=child.get("description", ""),
            ports=child.get("ports", [])
        ))

    return layouts

def generate_wires(modules: List[ModuleLayout], connections: List[dict]) -> List[WireLayout]:
    """Generate simple L-shaped wires between module centers."""
    mod_map = {m.name: m for m in modules}
    wires = []

    # Default wiring based on typical CPU datapath if no explicit connections
    if not connections and len(modules) >= 2:
        # Create a simple left-to-right flow
        for i in range(len(modules) - 1):
            a, b = modules[i], modules[i + 1]
            wires.append(WireLayout(
                from_module=a.name,
                to_module=b.name,
                path=[
                    {"x": a.x + a.width, "y": a.y + a.height / 2},
                    {"x": (a.x + a.width + b.x) / 2, "y": a.y + a.height / 2},
                    {"x": (a.x + a.width + b.x) / 2, "y": b.y + b.height / 2},
                    {"x": b.x, "y": b.y + b.height / 2},
                ]
            ))
    else:
        for conn in connections:
            from_mod = mod_map.get(conn.get("from"))
            to_mod = mod_map.get(conn.get("to"))
            if from_mod and to_mod:
                wires.append(WireLayout(
                    from_module=from_mod.name,
                    to_module=to_mod.name,
                    from_port=conn.get("from_port", ""),
                    to_port=conn.get("to_port", ""),
                    path=[
                        {"x": from_mod.x + from_mod.width / 2, "y": from_mod.y + from_mod.height / 2},
                        {"x": to_mod.x + to_mod.width / 2, "y": to_mod.y + to_mod.height / 2},
                    ]
                ))

    return wires

# ─── API Endpoints ─────────────────────────────────────────

@router.post("/module-movie", response_model=ModuleMovieResponse)
async def build_module_movie(
    files: List[dict],
    project_id: Optional[int] = None,
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Build a multi-level module movie layout from Verilog source files.
    Returns hierarchical levels: [TOP, Inside TOP, Inside each child, ...]
    """
    logger.info(f"🎬 Building module movie for user {current_user.id}, project {project_id}")

    if not files:
        raise HTTPException(status_code=400, detail="No files provided")

    # Parse Verilog to AST tree
    root_node = build_module_tree_from_files(files)
    if not root_node:
        raise HTTPException(status_code=422, detail="Failed to parse Verilog files")

    # Generate static narrative for the tree
    tree_data = generate_static_narrative(root_node)

    levels = []

    # ── Level 0: TOP Module ───────────────────────────────
    top_name = tree_data["module_name"]
    top_narrative = tree_data["description"]

    levels.append(LevelLayout(
        level=0,
        name=top_name,
        modules=[ModuleLayout(
            name=top_name,
            x=250, y=150,
            width=300, height=200,
            color=MODULE_COLORS.get(top_name, "#1f6feb"),
            description=top_narrative,
            ports=tree_data.get("ports", [])
        )],
        wires=[],
        narrative=top_narrative,
        viewBox="0 0 800 500"
    ))

    # ── Level 1: Inside TOP ───────────────────────────────
    children_data = tree_data.get("children", [])
    if children_data:
        child_layouts = auto_layout_modules(top_name, children_data)

        # Build connections from tree data
        connections = []
        for child in children_data:
            # Simple heuristic: connect children in order for datapath visualization
            pass

        wires = generate_wires(child_layouts, connections)

        inside_narrative = (
            f"Inside {top_name}: {len(children_data)} sub-modules. "
            f"These work together to execute each instruction cycle."
        )

        levels.append(LevelLayout(
            level=1,
            name=f"inside_{top_name}",
            modules=child_layouts,
            wires=wires,
            narrative=inside_narrative,
            viewBox="0 0 800 500"
        ))

    # ── Level 2+: Inside each child (if they have children) ──
    for child in children_data:
        grand_children = child.get("children", [])
        if grand_children:
            gc_layouts = auto_layout_modules(child["module_name"], grand_children)
            gc_wires = generate_wires(gc_layouts, [])

            levels.append(LevelLayout(
                level=2,
                name=f"inside_{child['module_name']}",
                modules=gc_layouts,
                wires=gc_wires,
                narrative=child.get("description", ""),
                viewBox="0 0 800 500"
            ))

    logger.info(f"✅ Module movie built: {len(levels)} levels")
    return ModuleMovieResponse(top_module=top_name, levels=levels)


@router.get("/project/{project_id}/module-movie", response_model=ModuleMovieResponse)
async def get_project_module_movie(
    project_id: int,
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Fetch project files and build module movie on-the-fly."""
    project = db.query(Project).filter(
        Project.id == project_id,
        Project.owner_id == current_user.id
    ).first()

    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    # Convert project files to the format expected by the parser
    files = []
    for f in project.files:
        files.append({
            "name": f.name,
            "content": f.content,
            "path": f.path
        })

    return await build_module_movie(files, project_id, current_user, db)

