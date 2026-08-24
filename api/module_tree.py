# api/module_tree.py
from typing import List, Dict, Optional

class Port:
    """يمثل منفذاً (مدخل/مخرج) في وحدة Verilog"""
    def __init__(self, name: str, direction: str, width: int = None):
        self.name = name
        self.direction = direction  # 'input', 'output', 'inout'
        self.width = width

    def to_dict(self) -> dict:
        return {
            'name': self.name,
            'direction': self.direction,
            'width': self.width
        }

class Connection:
    """يمثل اتصالاً بين منفذين"""
    def __init__(self, from_port: str, to_port: str):
        self.from_port = from_port
        self.to_port = to_port

    def to_dict(self) -> dict:
        return {
            'from': self.from_port,
            'to': self.to_port
        }

class ModuleNode:
    """عقدة تمثل وحدة Verilog في الشجرة الهرمية"""
    def __init__(self, name: str, filepath: str = None):
        self.name = name
        self.filepath = filepath
        self.ports: List[Port] = []
        self.children: List[ModuleNode] = []      # المكونات الفرعية (مثيلات)
        self.connections: List[Connection] = []   # التوصيلات بين المكونات
        self.parent: Optional['ModuleNode'] = None
        self.is_top: bool = False
        self.is_testbench: bool = False
        self.code_snippet: str = ""              # مقتطف من الكود

    def add_child(self, child: 'ModuleNode'):
        child.parent = self
        self.children.append(child)

    def add_connection(self, conn: Connection):
        self.connections.append(conn)

    def to_dict(self, include_children: bool = True) -> dict:
        result = {
            'name': self.name,
            'filepath': self.filepath,
            'is_top': self.is_top,
            'is_testbench': self.is_testbench,
            'ports': [p.to_dict() for p in self.ports],
            'connections': [c.to_dict() for c in self.connections],
        }
        if include_children:
            result['children'] = [c.to_dict() for c in self.children]
        else:
            result['children'] = []
        return result

    def get_all_children_names(self) -> List[str]:
        """إرجاع قائمة بأسماء جميع المكونات الفرعية (مباشرة)"""
        return [c.name for c in self.children]

    def find_child_by_name(self, name: str):
        """البحث عن مكون فرعي بالاسم"""
        for child in self.children:
            if child.name == name:
                return child
        return None
