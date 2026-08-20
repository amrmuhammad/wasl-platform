# صورة أساسية خفيفة
FROM ubuntu:22.04

# تحديث النظام وتثبيت الأدوات المطلوبة
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        iverilog \
        ghdl \
        gtkwave \
        ca-certificates \
        && rm -rf /var/lib/apt/lists/*

# إنشاء مجلد عمل
WORKDIR /workdir

# الأمر الافتراضي عند تشغيل الحاوية
CMD ["bash"]
