# vcd_parser.py
from pathlib import Path
import logging

logger = logging.getLogger("wasl")

def parse_vcd(vcd_path: Path) -> dict:
    """
    تحليل ملف VCD باستخدام محلل مخصص (بدون مكتبات خارجية)
    يستخرج الإشارات والقيم مع دعم الإشارات متعددة البت.
    """
    logger.info(f"📂 بدء تحليل ملف VCD (محلل مخصص): {vcd_path}")

    try:
        file_size = vcd_path.stat().st_size
        logger.info(f"   حجم الملف: {file_size} بايت")
    except Exception as e:
        logger.warning(f"   لا يمكن قراءة حجم الملف: {e}")

    signals = {}
    current_time = 0
    max_time = 0
    var_defs = {}          # خريطة: رمز الإشارة -> (الاسم, العرض)
    line_count = 0
    signal_count = 0
    value_count = 0

    try:
        with open(vcd_path, 'r', encoding='utf-8', errors='ignore') as f:
            logger.debug("   بدء قراءة الملف...")

            for line in f:
                line_count += 1
                line = line.strip()

                if line_count <= 20:
                    logger.debug(f"   السطر {line_count}: {line[:100]}")

                if not line:
                    continue

                # ============================================================
                # 1. معالجة تعريفات الإشارات ($var)
                # ============================================================
                if line.startswith('$var'):
                    parts = line.split()
                    if len(parts) >= 5:
                        try:
                            width = int(parts[2])
                            code = parts[3]
                            name = parts[4]   # الاسم الحقيقي للإشارة
                            var_defs[code] = (name, width)
                            signals[name] = {'name': name, 'width': width, 'values': []}
                            signal_count += 1
                            if signal_count <= 50:
                                logger.debug(f"   ✅ تعريف إشارة: {name} (رمز: {code}, العرض: {width})")
                            elif signal_count == 51:
                                logger.debug("   ... والمزيد من الإشارات (تم إيقاف التسجيل للاختصار)")
                        except Exception as e:
                            logger.warning(f"   ⚠️ خطأ في قراءة تعريف الإشارة: {e} (السطر: {line[:100]})")
                    continue

                # ============================================================
                # 2. تخطي الأوامر الأخرى ($end, $scope, $upscope, ...)
                # ============================================================
                if line.startswith('$'):
                    continue

                # ============================================================
                # 3. معالجة تغيير الزمن (#)
                # ============================================================
                if line.startswith('#'):
                    try:
                        current_time = int(line[1:])
                        if current_time > max_time:
                            max_time = current_time
                    except ValueError:
                        logger.warning(f"   ⚠️ خطأ في قراءة الزمن: {line}")
                    continue

                # ============================================================
                # 4. معالجة قيم الإشارات (القيم الفعلية)
                # ============================================================
                # نقسم السطر إلى رموز (tokens) مفصولة بمسافات.
                tokens = line.split()
                i = 0
                while i < len(tokens):
                    token = tokens[i]

                    # 4.1. إذا بدأ الرمز بـ 'b' أو 'B'، فهو قيمة متعددة البت
                    if token.startswith(('b', 'B')):
                        # القيمة هي ما بعد 'b' (مع إزالة 'b')
                        value_str = token[1:]
                        # الرمز التالي هو المعرف (identifier)
                        if i + 1 < len(tokens):
                            code = tokens[i + 1]
                            if code in var_defs:
                                name, width = var_defs[code]
                                # إذا كان طول القيمة أقل من العرض، نملأ بالأصفار من اليسار
                                if len(value_str) < width and all(c in '01xzXZ' for c in value_str):
                                    value_str = value_str.rjust(width, '0')
                                signals[name]['values'].append((current_time, value_str))
                                value_count += 1
                            else:
                                if value_count < 100:
                                    logger.debug(f"   ⚠️ معرف غير معروف: {code} (القيمة: {value_str})")
                            i += 2
                            continue
                        else:
                            i += 1
                            continue

                    # 4.2. إذا كان الرمز عبارة عن قيمة وحيدة البت (مثل "1!" أو "0!")
                    elif len(token) >= 2:
                        code = token[-1]
                        value_str = token[:-1]
                        if code in var_defs:
                            name, width = var_defs[code]
                            if width == 1:
                                signals[name]['values'].append((current_time, value_str))
                                value_count += 1
                        i += 1
                        continue

                    # 4.3. أي رمز آخر (مثل معرف وحيد) نتجاوزه
                    i += 1

        # ============================================================
        # 5. ترتيب القيم زمنياً لكل إشارة
        # ============================================================
        for name, data in signals.items():
            data['values'].sort(key=lambda x: x[0])

        logger.info(f"📊 إحصاءات تحليل VCD (المحلل المخصص):")
        logger.info(f"   - عدد الأسطر المعالجة: {line_count}")
        logger.info(f"   - الإشارات المعرفة: {signal_count}")
        logger.info(f"   - قيم الإشارات المسجلة: {value_count}")
        logger.info(f"   - أقصى زمن: {max_time}")

        # ============================================================
        # 6. التحقق من وجود الإشارات المهمة
        # ============================================================
        target_signals = ['pc', 'pc_reg', 'instruction', 'alu_result', 'write_data', 'reg_write']
        logger.info("🔍 عينات الإشارات المستهدفة:")
        found_targets = []
        for target in target_signals:
            if target in signals:
                values = signals[target]['values']
                if values:
                    logger.info(f"   - {target}: {len(values)} عينة")
                    for idx, (t, v) in enumerate(values[:5]):
                        logger.info(f"     [{idx}] t={t}, v='{v}' (طول: {len(v)})")
                    found_targets.append(target)
                else:
                    logger.info(f"   - {target}: موجودة ولكن لا توجد عينات")
            else:
                logger.info(f"   - {target}: غير موجودة في ملف VCD")

        if not found_targets:
            logger.warning("⚠️ لم يتم العثور على أي من الإشارات المستهدفة في ملف VCD")
            sample_signals = list(signals.keys())[:20]
            logger.info(f"   الإشارات المتوفرة (أول 20): {sample_signals}")

        # ============================================================
        # 7. بناء قائمة الإشارات مع تفكيك البتات (للرسم البياني)
        # ============================================================
        signal_list = []
        for name, data in signals.items():
            width = data.get('width', 1)
            signal_list.append({
                'name': name,
                'width': width,
                'values': data['values']
            })
            # إذا كان العرض > 1، نضيف إشارات منفصلة لكل بت
            if width > 1:
                for bit_idx in range(width):
                    bit_name = f"{name}[{bit_idx}]"
                    bit_values = []
                    for t, val in data['values']:
                        if len(val) >= width:
                            bit_val = val[width - 1 - bit_idx] if val[width - 1 - bit_idx] in '01xzXZ' else '0'
                        else:
                            bit_val = '0'
                        bit_values.append((t, bit_val))
                    signal_list.append({
                        'name': bit_name,
                        'width': 1,
                        'values': bit_values
                    })

        logger.info(f"✅ اكتمل تحليل VCD بنجاح (إجمالي الإشارات مع البتات: {len(signal_list)})")
        return {
            'signals': signal_list,
            'max_time': max_time
        }

    except Exception as e:
        logger.error(f"❌ خطأ في تحليل ملف VCD: {str(e)}")
        import traceback
        logger.error(traceback.format_exc())
        return None


# ============================================================
# ✅ دالة استخراج الإشارات الرئيسية (مضافة حديثاً)
# ============================================================
def extract_key_signals(vcd_data: dict) -> dict:
    """
    استخراج الإشارات المهمة من بيانات VCD.
    تستخدم هذه الدالة في توليد السرد الديناميكي للرسوم المتحركة.

    المخرجات: قاموس {اسم_الإشارة: [(زمن1, قيمة1), (زمن2, قيمة2), ...]}
    """
    if not vcd_data:
        logger.warning("⚠️ vcd_data فارغ أو غير موجود")
        return {}

    if 'signals' not in vcd_data:
        logger.warning("⚠️ لا يوجد مفتاح 'signals' في vcd_data")
        return {}

    # القائمة المستهدفة من الإشارات (الأكثر أهمية لفهم عمل المعالج)
    target_patterns = [
        'pc',           # عداد البرنامج
        'pc_reg',       # سجل عداد البرنامج
        'instruction',  # التعليمات الحالية
        'alu_result',   # نتيجة ALU
        'write_data',   # بيانات الكتابة إلى ملف السجلات
        'reg_write',    # إشارة تمكين الكتابة في ملف السجلات
        'clk',          # إشارة الساعة
        'reset',        # إشارة إعادة الضبط
        'mem_read',     # تمكين القراءة من الذاكرة
        'mem_write',    # تمكين الكتابة في الذاكرة
        'branch',       # إشارة القفز الشرطي
        'jump',         # إشارة القفز غير الشرطي
        'zero'          # إشارة صفر من ALU
    ]

    key_signals = {}
    signals = vcd_data.get('signals', [])

    for sig in signals:
        name = sig.get('name', '')
        values = sig.get('values', [])

        if not values:
            continue

        # نبحث عن تطابق تام أو تطابق جزئي مع الأنماط المستهدفة
        for target in target_patterns:
            # تطابق تام
            if name == target:
                key_signals[name] = values
                break
            # تطابق مع نهاية الاسم (مثل uut.pc)
            if name.endswith('.' + target):
                key_signals[name] = values
                break
            # تطابق جزئي (مثل cpu_top.pc_reg)
            if target in name:
                key_signals[name] = values
                break

    logger.info(f"📊 تم استخراج {len(key_signals)} إشارة رئيسية من VCD")
    if key_signals:
        logger.debug(f"   الإشارات المستخرجة: {', '.join(key_signals.keys())}")

    return key_signals


def get_signal_value_at_time(signal_values: list, time: int) -> str:
    """
    الحصول على قيمة إشارة عند زمن معين.
    تعيد آخر قيمة مسجلة قبل أو عند الزمن المطلوب.
    """
    if not signal_values:
        return "0"

    last_value = "0"
    for t, val in signal_values:
        if t <= time:
            last_value = val
        else:
            break
    return last_value


def format_vcd_value(value: str, width: int = None) -> str:
    """
    تنسيق قيمة VCD لعرضها بشكل مفهوم.
    تحول القيم الثنائية الطويلة إلى نظام سداسي عشري.
    """
    if not value:
        return "0"

    # إذا كانت القيمة تحتوي على x أو z، نعيدها كما هي
    if any(c in 'xzXZ' for c in value):
        return value

    # إذا كانت القيمة ثنائية وطولها > 4، نحولها إلى سداسي عشري
    if all(c in '01' for c in value) and len(value) > 4:
        try:
            hex_val = hex(int(value, 2))
            return hex_val
        except ValueError:
            return value

    return value
