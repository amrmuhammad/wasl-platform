# api/models.py
# Compatibility shim. Import from db.models going forward.
from db.models import User, Project, FileModel

__all__ = ["User", "Project", "FileModel"]
