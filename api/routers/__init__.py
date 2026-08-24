from .auth import router as auth_router
from .projects import router as projects_router
from .templates import router as templates_router
from .simulation import router as simulation_router
from .export_import import router as export_import_router
from .animation import router as animation_router   # ✅ هذا السطر مهم

__all__ = [
    'auth_router',
    'projects_router',
    'templates_router',
    'simulation_router',
    'export_import_router',
    'animation_router',   # ✅ هذا السطر مهم
]
