# api/verilog_parser.py
import os
import tempfile
import logging
import traceback
from pathlib import Path
from typing import List, Dict, Optional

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
        logger.warning("⚠️ file_contents فارغ، لا توجد ملفات لتحليلها")
        return None

    logger.info(f"📄 بدء تحليل {len(file_contents)} ملفات Verilog")
    for fc in file_contents:
        logger.debug(f"   - {fc['name']} (الحجم: {len(fc['content'])} بايت)")

    # كتابة الملفات في مجلد مؤقت
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)
        file_paths = []
        for file_data in file_contents:
            file_path = tmp_path / file_data['name']
            file_path.parent.mkdir(parents=True, exist_ok=True)
            file_path.write_text(file_data['content'], encoding='utf-8')
            file_paths.append(str(file_path))
            logger.debug(f"   ✅ تم حفظ {file_data['name']} في {file_path}")

        #breakpoint()

        # تحليل الملفات باستخدام pyverilog
        try:
            logger.info("🔄 محاولة تحليل AST باستخدام pyverilog...")
            ast, _ = parse(file_paths)
            logger.info(f"✅ تم تحليل {len(file_paths)} ملف بنجاح")
            logger.debug(f"   AST: {ast}")
        except Exception as e:
            logger.error(f"❌ فشل تحليل Verilog: {e}")
            logger.error(traceback.format_exc())
            return None

        # 1. استخراج جميع الوحدات (ModuleDef)
        modules = {}  # name -> ModuleNode
        all_instances = {}  # اسم المثيل -> (module_name, parent_module_name)

        logger.info("🔍 استخراج الوحدات من AST...")
        for node in ast.description.definitions:
            if isinstance(node, ModuleDef):
                mod_node = ModuleNode(name=node.name)
                logger.debug(f"   ✅ الوحدة: {node.name}")
                # استخراج المنافذ
                for item in node.items:
                    if isinstance(item, Ioport):
                        for child in item.children():
                            if isinstance(child, Input):
                                width = child.width if hasattr(child, 'width') else None
                                mod_node.ports.append(Port(name=child.name, direction='input', width=width))
                                logger.debug(f"      - منفذ إدخال: {child.name} (العرض: {width})")
                            elif isinstance(child, Output):
                                width = child.width if hasattr(child, 'width') else None
                                mod_node.ports.append(Port(name=child.name, direction='output', width=width))
                                logger.debug(f"      - منفذ إخراج: {child.name} (العرض: {width})")
                            elif isinstance(child, Inout):
                                width = child.width if hasattr(child, 'width') else None
                                mod_node.ports.append(Port(name=child.name, direction='inout', width=width))
                                logger.debug(f"      - منفذ ثنائي: {child.name} (العرض: {width})")
                    # استخراج المثيلات
                    elif isinstance(item, InstanceList):
                        for inst in item.instances:
                            all_instances[inst.name] = {
                                'module': inst.module,
                                'parent': node.name,
                                'portlist': inst.portlist
                            }
                            logger.debug(f"      - مثيل: {inst.name} من النوع {inst.module} (في {node.name})")
                modules[node.name] = mod_node
            else:
                logger.debug(f"   ⏭️ تخطي العقدة: {type(node).__name__}")

        logger.info(f"📊 تم اكتشاف {len(modules)} وحدة")

        # 2. بناء العلاقات بين الوحدات (الأبناء)
        logger.info("🔗 بناء العلاقات بين الوحدات...")
        for inst_name, inst_data in all_instances.items():
            parent_mod = modules.get(inst_data['parent'])
            child_mod_name = inst_data['module']
            if parent_mod and child_mod_name in modules:
                child_node = modules[child_mod_name]
                parent_mod.children.append(child_node)
                # استخراج التوصيلات (ports mapping)
                portlist = inst_data['portlist']
                for port_arg in portlist:
                    if hasattr(port_arg, 'argname') and hasattr(port_arg, 'argvalue'):
                        from_port = port_arg.argvalue if hasattr(port_arg, 'argvalue') else ''
                        to_port = port_arg.argname if hasattr(port_arg, 'argname') else ''
                        if from_port and to_port:
                            parent_mod.connections.append(Connection(from_port, to_port))
                            logger.debug(f"      - توصيل: {from_port} -> {to_port}")
            else:
                logger.warning(f"   ⚠️ لم يتم العثور على الوحدة الأم {inst_data['parent']} أو الابن {child_mod_name}")

        # 3. تحديد الوحدة العليا (Top Module)
        all_module_names = set(modules.keys())
        instantiated_modules = set()
        for inst_data in all_instances.values():
            instantiated_modules.add(inst_data['module'])

        top_candidates = all_module_names - instantiated_modules
        logger.info(f"🏷️ المرشحون للوحدة العليا: {top_candidates}")

        top_module = None
        if len(top_candidates) == 1:
            top_module = modules[list(top_candidates)[0]]
            logger.info(f"   ✅ تم اختيار الوحدة العليا: {top_module.name}")
        else:
            for mod_name in top_candidates:
                if mod_name.endswith('_tb') or 'tb' in mod_name.lower():
                    top_module = modules[mod_name]
                    logger.info(f"   ✅ تم اختيار {mod_name} كوحدة عليا (لأنها testbench)")
                    break
            if not top_module and top_candidates:
                top_module = modules[list(top_candidates)[0]]
                logger.info(f"   ✅ تم اختيار {top_module.name} كوحدة عليا (افتراضي)")

        if top_module:
            top_module.is_top = True
            if '_tb' in top_module.name.lower() or 'testbench' in top_module.name.lower():
                top_module.is_testbench = True
            logger.info(f"🏷️ الوحدة العليا: {top_module.name} (is_testbench={top_module.is_testbench})")
        else:
            logger.error("❌ لم يتم العثور على وحدة عليا!")
            return None

        logger.info("✅ اكتمل بناء الشجرة")
        return top_module
