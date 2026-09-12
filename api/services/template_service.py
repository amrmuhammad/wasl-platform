# api/services/template_service.py
from typing import Dict, List

from constants import TEMPLATES


class TemplateService:
    def list_all(self) -> List[Dict]:
        """Return a summary of every available project template."""
        return [
            {
                "id": tid,
                "name": tdata["name"],
                "description": tdata["description"],
                "file_count": len(tdata["files"]),
            }
            for tid, tdata in TEMPLATES.items()
        ]

    def get(self, template_id: str) -> Dict | None:
        """Return a template by id, or None if unknown."""
        return TEMPLATES.get(template_id)


# Singleton
template_service = TemplateService()
