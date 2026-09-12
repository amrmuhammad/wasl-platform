# api/services/project_service.py
from typing import List, Optional

from sqlalchemy.orm import Session

from constants import TEMPLATES
from db.models import FileModel, Project


class ProjectService:
    # --- Lookups ---
    def get_owned(
        self, db: Session, project_id: int, owner_id: int
    ) -> Optional[Project]:
        return (
            db.query(Project)
            .filter(Project.id == project_id, Project.owner_id == owner_id)
            .first()
        )

    def list_owned(self, db: Session, owner_id: int) -> List[Project]:
        return db.query(Project).filter(Project.owner_id == owner_id).all()

    # --- Mutations ---
    def create(
        self,
        db: Session,
        owner_id: int,
        name: str,
        description: Optional[str] = None,
        template_id: Optional[str] = None,
    ) -> Project:
        project = Project(owner_id=owner_id, name=name, description=description)
        db.add(project)
        db.commit()
        db.refresh(project)

        if template_id:
            self._apply_template(db, project, template_id)

        return project

    def update(
        self,
        db: Session,
        project: Project,
        name: Optional[str] = None,
        description: Optional[str] = None,
    ) -> Project:
        if name is not None:
            project.name = name
        if description is not None:
            project.description = description
        db.commit()
        db.refresh(project)
        return project

    def delete(self, db: Session, project: Project) -> None:
        db.delete(project)
        db.commit()

    def replace_files(self, db: Session, project: Project, files: list) -> int:
        """Delete all existing files of the project and insert the provided ones.

        `files` is a list of objects with `.name`, `.path`, `.content` attributes.
        Returns the number of files inserted.
        """
        for existing in list(project.files):
            db.delete(existing)

        count = 0
        for f in files:
            db.add(
                FileModel(
                    project_id=project.id,
                    name=f.name,
                    path=getattr(f, "path", "") or "",
                    content=getattr(f, "content", "") or "",
                )
            )
            count += 1

        db.commit()
        return count

    # --- Private helpers ---
    def _apply_template(
        self, db: Session, project: Project, template_id: str
    ) -> int:
        """Insert the template files into the project. No-op if template unknown."""
        template = TEMPLATES.get(template_id)
        if not template:
            return 0

        count = 0
        for file_data in template["files"]:
            db.add(
                FileModel(
                    project_id=project.id,
                    name=file_data["name"],
                    path=file_data.get("path", ""),
                    content=file_data["content"],
                )
            )
            count += 1
        db.commit()
        return count


# Singleton
project_service = ProjectService()
