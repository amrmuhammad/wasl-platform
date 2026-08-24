# api/narrative_engine.py
import logging
from typing import List, Dict, Optional
from module_tree import ModuleNode, Port, Connection

logger = logging.getLogger("wasl")

# قاموس أوصاف الوحدات الشائعة (يمكن توسيعه)
MODULE_DESCRIPTIONS = {
    'alu': 'وحدة الحساب والمنطق (ALU) - تنفذ العمليات الحسابية والمنطقية على المعاملات.',
    'register_file': 'ملف السجلات - يحتوي على مجموعة من السجلات لتخزين البيانات المؤقتة.',
    'control_unit': 'وحدة التحكم - تولد إشارات التحكم اللازمة لتوجيه المكونات الأخرى.',
    'instruction_memory': 'ذاكرة التعليمات - تخزن البرنامج وتُقرأ التعليمات بناءً على عنوان PC.',
    'data_memory': 'ذاكرة البيانات - تخزن البيانات وتدعم عمليات القراءة والكتابة.',
}

def generate_static_narrative(root_node: ModuleNode, depth: int = 0) -> dict:
    """
    توليد وصف نصي ثابت (هيكلي) للشجرة بأكملها.
    المخرجات: قاموس يحتوي على اسم الوحدة، الوصف، والأبناء.
    """
    indent = "  " * depth
    logger.debug(f"{indent}توليد وصف للوحدة: {root_node.name}")

    # بناء الوصف الأساسي
    description = f"هذه الوحدة تُسمى `{root_node.name}`. "

    # إضافة وصف مخصص إذا كان موجوداً
    base_name = root_node.name.split('_')[0]  # استخراج الاسم الأساسي
    if base_name in MODULE_DESCRIPTIONS:
        description += MODULE_DESCRIPTIONS[base_name] + " "
    else:
        description += "وحدة غير محددة الوظيفة بشكل افتراضي. "

    # وصف المنافذ
    if root_node.ports:
        inputs = [p.name for p in root_node.ports if p.direction == 'input']
        outputs = [p.name for p in root_node.ports if p.direction == 'output']
        inouts = [p.name for p in root_node.ports if p.direction == 'inout']
        if inputs:
            description += f"المدخلات: {', '.join(inputs)}. "
        if outputs:
            description += f"المخرجات: {', '.join(outputs)}. "
        if inouts:
            description += f"منافذ ثنائية الاتجاه: {', '.join(inouts)}. "

    # وصف المكونات الفرعية
    if root_node.children:
        child_names = [c.name for c in root_node.children]
        description += f"تحتوي هذه الوحدة على المكونات الفرعية التالية: {', '.join(child_names)}. "

        # وصف التوصيلات
        if root_node.connections:
            description += "التوصيلات الرئيسية: "
            for conn in root_node.connections[:5]:  # نأخذ أول 5 للاختصار
                description += f"`{conn.from_port}` → `{conn.to_port}`; "
            if len(root_node.connections) > 5:
                description += f"و {len(root_node.connections) - 5} توصيلات أخرى. "
    else:
        description += "هذه الوحدة هي وحدة طرفية (بدون مكونات فرعية). "

    # معالجة الأبناء بشكل تعاودي
    children_data = []
    for child in root_node.children:
        child_data = generate_static_narrative(child, depth + 1)
        children_data.append(child_data)

    return {
        'module_name': root_node.name,
        'description': description,
        'children': children_data,
        'ports': [p.to_dict() for p in root_node.ports],
        'is_top': root_node.is_top,
        'is_testbench': root_node.is_testbench,
    }


def extract_key_signals(vcd_data: dict) -> dict:
    """
    استخراج الإشارات المهمة من بيانات VCD.
    المخرجات: قاموس {اسم_الإشارة: قائمة (زمن, قيمة)}
    """
    if not vcd_data or 'signals' not in vcd_data:
        return {}

    target_patterns = ['pc', 'pc_reg', 'instruction', 'alu_result', 'write_data', 'reg_write', 'clk', 'reset']
    key_signals = {}
    signals = vcd_data.get('signals', [])

    for sig in signals:
        name = sig.get('name', '')
        values = sig.get('values', [])
        if not values:
            continue
        # نبحث عن تطابق تام أو تطابق جزئي (مثل uut.pc)
        for target in target_patterns:
            if name == target or name.endswith('.' + target):
                key_signals[name] = values
                break
            # أيضاً نتحقق إذا كان الاسم يحتوي على الكلمة المستهدفة
            # (لتغطية حالات مثل cpu_top.pc_reg)
            if target in name:
                key_signals[name] = values
                break

    logger.info(f"📊 تم استخراج {len(key_signals)} إشارة رئيسية من VCD")
    return key_signals


def generate_dynamic_narrative(vcd_data: dict, root_node: ModuleNode) -> List[dict]:
    """
    توليد قائمة من الخطوات الزمنية للسرد الديناميكي.
    كل خطوة تحتوي على: الزمن، النص، وقائمة المكونات المميزة.
    """
    if not vcd_data:
        return []

    key_signals = extract_key_signals(vcd_data)
    if not key_signals:
        logger.warning("⚠️ لم يتم العثور على إشارات رئيسية في VCD")
        return []

    # جمع جميع النقاط الزمنية التي تتغير فيها أي إشارة رئيسية
    time_points = set()
    for sig_name, values in key_signals.items():
        for t, _ in values:
            time_points.add(t)
    time_points = sorted(time_points)

    if not time_points:
        return []

    steps = []
    previous_values = {sig: None for sig in key_signals}

    for t in time_points:
        events = []
        highlight_components = set()

        # تجميع التغيرات عند هذا الزمن
        for sig_name, values in key_signals.items():
            # نجد آخر قيمة قبل أو عند هذا الزمن
            current_value = None
            for time_val, val in values:
                if time_val <= t:
                    current_value = val
                else:
                    break

            prev_val = previous_values.get(sig_name)
            if current_value is not None and current_value != prev_val:
                # حدث تغير!
                # تنسيق القيمة (تحويل ثنائي إلى سداسي عشري إذا كان طويلاً)
                display_val = current_value
                if len(current_value) > 8 and all(c in '01' for c in current_value):
                    try:
                        hex_val = hex(int(current_value, 2))
                        display_val = hex_val
                    except:
                        pass
                events.append(f"تغيرت `{sig_name}` إلى {display_val}")

                # تحديد المكون المتأثر (بناءً على اسم الإشارة)
                # نستخرج الجزء الأخير بعد النقطة أو الاسم نفسه
                comp_name = sig_name.split('.')[-1]
                highlight_components.add(comp_name)

                previous_values[sig_name] = current_value

        # بناء النص
        if events:
            text = f"⏱️ عند الزمن {t} ns، " + "، ".join(events) + "."
        else:
            text = f"⏱️ عند الزمن {t} ns، لم تحدث تغيرات ملحوظة في الإشارات الرئيسية."

        # إضافة معلومات عن التعليمات إذا كانت موجودة
        if 'instruction' in key_signals:
            instr_val = None
            for time_val, val in key_signals['instruction']:
                if time_val <= t:
                    instr_val = val
                else:
                    break
            if instr_val and len(instr_val) >= 8:
                # محاولة فك التعليمات (مبسط)
                try:
                    instr_int = int(instr_val, 2)
                    opcode = (instr_int >> 26) & 0x3F
                    if opcode == 0x00:
                        funct = instr_int & 0x3F
                        funct_map = {0x20: 'add', 0x22: 'sub', 0x24: 'and', 0x25: 'or', 0x26: 'xor', 0x2A: 'slt'}
                        instr_name = funct_map.get(funct, 'R-type')
                    elif opcode == 0x08:
                        instr_name = 'addi'
                    elif opcode == 0x0C:
                        instr_name = 'andi'
                    elif opcode == 0x0D:
                        instr_name = 'ori'
                    elif opcode == 0x23:
                        instr_name = 'lw'
                    elif opcode == 0x2B:
                        instr_name = 'sw'
                    elif opcode == 0x04:
                        instr_name = 'beq'
                    elif opcode == 0x02:
                        instr_name = 'j'
                    elif opcode == 0x03:
                        instr_name = 'jal'
                    else:
                        instr_name = f'opcode=0x{opcode:X}'
                    # نضيف معلومات التعليمات كـ "ملاحظة" في النص
                    text += f" (التعليمة الحالية: `{instr_name}`)"
                except:
                    pass

        steps.append({
            'time': t,
            'text': text,
            'highlight': list(highlight_components)
        })

    logger.info(f"📝 تم توليد {len(steps)} خطوة سردية")
    return steps
