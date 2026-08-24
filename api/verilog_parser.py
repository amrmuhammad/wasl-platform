# api/verilog_parser.py
import os
import tempfile
import logging
from pathlib import Path
from typing import List, Dict, Tuple, Optional

from pyverilog.vparser.parser import parse
from pyverilog.vparser.ast import (
    ModuleDef, Ioport, Input, Output, Inout,
    InstanceList, Instance,
    Wire, Reg, Decl, Assign, Always, IfStatement, CaseStatement,
    Source, Width, Integer, IntConst
)

from module_tree import ModuleNode, Port, Connection

logger = logging.getLogger("wasl")

def build_module_tree_from_files(file_contents: List[Dict[str, str]]) -> Optional[ModuleNode]:
    """
    بناء شجرة الوحدات من قائمة الملفات (اسم الملف ومحتواه).
    file_contents = [{'name': 'alu.v', 'content': '...'}, ...]
    """
    if not file_contents:
        return None

    # كتابة الملفات في مجلد مؤقت
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)
        file_paths = []
        for file_data in file_contents:
            file_path = tmp_path / file_data['name']
            file_path.parent.mkdir(parents=True, exist_ok=True)
            file_path.write_text(file_data['content'], encoding='utf-8')
            file_paths.append(str(file_path))

        # تحليل الملفات باستخدام pyverilog
        try:
            ast, _ = parse(file_paths)
            logger.info(f"✅ تم تحليل {len(file_paths)} ملف باستخدام pyverilog")
        except Exception as e:
            logger.error(f"❌ فشل تحليل Verilog: {e}")
            return None

        # 1. استخراج جميع الوحدات (ModuleDef)
        modules = {}  # name -> ModuleNode
        all_instances = {}  # اسم المثيل -> (module_name, parent_module_name)

        for node in ast.children():
            if isinstance(node, ModuleDef):
                mod_node = ModuleNode(name=node.name)
                # استخراج المنافذ
                for item in node.items:
                    if isinstance(item, Ioport):
                        for child in item.children():
                            if isinstance(child, Input):
                                width = child.width if hasattr(child, 'width') else None
                                mod_node.ports.append(Port(name=child.name, direction='input', width=width))
                            elif isinstance(child, Output):
                                width = child.width if hasattr(child, 'width') else None
                                mod_node.ports.append(Port(name=child.name, direction='output', width=width))
                            elif isinstance(child, Inout):
                                width = child.width if hasattr(child, 'width') else None
                                mod_node.ports.append(Port(name=child.name, direction='inout', width=width))
                    # استخراج المثيلات
                    elif isinstance(item, InstanceList):
                        for inst in item.instances:
                            all_instances[inst.name] = {
                                'module': inst.module,
                                'parent': node.name,
                                'portlist': inst.portlist
                            }
                modules[node.name] = mod_node

        # 2. بناء العلاقات بين الوحدات (الأبناء)
        for inst_name, inst_data in all_instances.items():
            parent_mod = modules.get(inst_data['parent'])
            child_mod_name = inst_data['module']
            if parent_mod and child_mod_name in modules:
                child_node = modules[child_mod_name]
                parent_mod.children.append(child_node)
                # استخراج التوصيلات (ports mapping)
                portlist = inst_data['portlist']
                for port_arg in portlist:
                    # ✅ التصحيح: استخدام hasattr بدلاً من isinstance مع NamedPortArg
                    if hasattr(port_arg, 'argname') and hasattr(port_arg, 'argvalue'):
                        # NamedPortArg: .argname(port) و .argvalue(signal)
                        from_port = port_arg.argvalue if hasattr(port_arg, 'argvalue') else ''
                        to_port = port_arg.argname if hasattr(port_arg, 'argname') else ''
                        if from_port and to_port:
                            parent_mod.connections.append(Connection(from_port, to_port))
                    elif hasattr(port_arg, 'argname') and not hasattr(port_arg, 'argvalue'):
                        # قد يكون PortArg عادي (ترتيبي) - نتجاوزه للتبسيط
                        pass

        # 3. تحديد الوحدة العليا (Top Module)
        all_module_names = set(modules.keys())
        instantiated_modules = set()
        for inst_data in all_instances.values():
            instantiated_modules.add(inst_data['module'])

        top_candidates = all_module_names - instantiated_modules

        top_module = None
        if len(top_candidates) == 1:
            top_module = modules[list(top_candidates)[0]]
        else:
            for mod_name in top_candidates:
                if mod_name.endswith('_tb') or 'tb' in mod_name.lower():
                    top_module = modules[mod_name]
                    break
            if not top_module and top_candidates:
                top_module = modules[list(top_candidates)[0]]

        if top_module:
            top_module.is_top = True
            if '_tb' in top_module.name.lower() or 'testbench' in top_module.name.lower():
                top_module.is_testbench = True

        logger.info(f"🏷️ الوحدة العليا: {top_module.name if top_module else 'غير محددة'}")
        return top_module
