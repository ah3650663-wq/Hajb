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

## 4) الاقتران والبث الفعلي
- أدخل عنوان `ws://<PHONE_IP>:8080` الظاهر في تبويب Android، ثم اتصل. التلفاز يرسل رمز الاقتران ذي الست خانات؛ Android يرد بحالة الاقتران الفعلية، ثم يتبادل الطرفان SDP ومرشحي ICE عبر WebSocket.
- ابدأ مشاركة الشاشة من Android ووافق على نافذة MediaProjection. شاشة الاقتران تبقى ظاهرة حتى تتصل `RTCPeerConnection` ويصل إطار فيديو قابل للعرض إلى `<video>`؛ نبضة WebSocket وحدها لا تعني أن الفيديو حي.
- الإرسال محلي عبر WebRTC (DTLS-SRTP)، دون HLS أو خادم TURN. يتطلب ذلك أن يدعم التلفاز WebRTC وأن يكون الهاتف والتلفاز على شبكة تسمح باتصالات peer-to-peer. الدقة ومعدل الإطارات ومعدل البت أهداف إعداد وليست ضماناً لقدرات الجهاز أو الشبكة.
- الترجمة وإعداداتها تُرسل عبر DataChannel عند توفره، مع رجوع رسائلها إلى WebSocket المحلي عند تعذر فتح القناة. حالة يد التحكم تُكتشف عبر Gamepad API في التلفاز وتُرسل للقناة؛ لا يعني ذلك أن Android يمرّر مدخلات إلى الكونسل.
- ملفات Thmanyah Sans الخمسة يجب أن تكون موجودة فعلياً تحت `fonts/` قبل تغليف IPK؛ سكربت البناء يفشل إذا غابت أو لم تدخل في الحزمة.
