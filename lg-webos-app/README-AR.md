# تطبيق تلفاز LG webOS — يلا عربي (Yalla Arabi)

هذا المجلد يحتوي على تطبيق LG webOS حقيقي خفيف جداً (`HTML + CSS + Vanilla JS` بدون React ثقيل) لعرض بث WebRTC المحلي بدقة مستهدفة `1080p @ 60fps` مع طبقة الترجمة العربية المدمجة فوق عنصر `<video>`.

## 1) تفعيل وضع المطور على شاشة LG
1. نزّل تطبيق **Developer Mode** من متجر LG Content Store وسجّل بحساب LG Developer مجاني.
2. فعّل خيار **Dev Mode Status**.
3. فعّل خيار **Key Server** وانسخ **عنوان IP** و**Passphrase** الظاهرين على الشاشة.
4. لا تنسَ الضغط على **Extend Session** قبل انتهاء عدّاد الجلسة (تجدد عادةً كل 1000 ساعة).

## 2) تثبيت أداة webOS TV CLI على الكمبيوتر
```bash
npm install -g @webos-tools/cli
```

## 3) أوامر الربط والتغليف والتثبيت الفعلية
```bash
# ربط الكمبيوتر بالتلفاز (أدخل IP وPassphrase عند الطلب)
ares-setup-device

# جلب مفتاح SSH من Key Server على شاشة LG
ares-novacom --device lg-tv --getkey

# إنشاء حزمة .ipk حقيقية من مجلد lg-webos-app
ares-package lg-webos-app

# تثبيت الحزمة على شاشة LG
ares-install com.yallaarabi.tv_1.0.0_all.ipk -d lg-tv

# تشغيل التطبيق مباشرة على التلفاز
ares-launch com.yallaarabi.tv -d lg-tv
```
أو عبر السكربت المرفق:
```bash
chmod +x lg-webos-app/deploy-lg.sh
./lg-webos-app/deploy-lg.sh lg-tv
```

## 4) تنبيه تقني صريح
- يعمل التطبيق بربط محلي حقيقي عبر WebRTC DataChannel/WebSocket مع تطبيق Android على نفس شبكة الواي فاي.
- لا تتغير حالة الاتصال إلى «متصل» إلا عند وصول نبضة اتصال (Heartbeat) حقيقية أو مسار فيديو فعلي.
- لدعم خط ثمانية رسمياً داخل التلفاز، ضع ملفات `ThmanyahSans-Regular.woff2` و`ThmanyahSans-Bold.woff2` داخل هذا المجلد وأضف تعريف `@font-face` في `styles.css`.
