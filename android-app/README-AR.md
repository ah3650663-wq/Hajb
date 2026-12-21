# تطبيق Android — يلا عربي

تطبيق Android يحمّل واجهة الإنتاج المبنية من Vite داخل `WebViewAssetLoader` على
`https://appassets.androidplatform.net/assets/web/index.html`. لا يعتمد APK على
PWA أو على الموقع المحمّل من عنوان ويب خارجي. تبقى واجهة React/CSS نفسها المستخدمة
في الموقع، مع جسر Kotlin للعمليات التي ينفذها التطبيق فعلياً.

## التكاملات الفعلية

- **تثبيت LG webOS** عبر `LgTvInstaller.kt`: فحص منفذي LAN، سحب مفتاح Developer
  Mode، فك تشفيره، اتصال SSH/SFTP بالمستخدم `prisoner`، رفع IPK المضمّن، ثم
  `luna-send-pub` ومتابعة حالة التثبيت حتى النجاح أو الخطأ/انتهاء المهلة.
- **البث المحلي الحقيقي** عبر `WebRtcStreamService.kt`: WebSocket على `:8080`
  لتبادل رمز التلفاز وSDP/ICE والنبضات، مع التقاط شاشة Android بعد موافقة
  MediaProjection وإنشاء مسار فيديو WebRTC وDataChannel للترجمة وحالة يد التلفاز.
  الإعداد يطلب `1920x1080 @ 60fps` ويفضّل H.264، مع هدف معدل بين 15 و25 Mbps؛
  الأداء الفعلي يعتمد على الهاتف والشبكة وإمكانات ترميز H.264.
- **وضع الكنترولر** محفوظ كتفضيل فقط. التطبيق لا يغيّر اقتران Bluetooth ولا يمرّر
  مدخلات اللعبة إلى الكونسل؛ حزمة webOS ترسل حالة يد التحكم المكتشفة عبر Gamepad
  API فقط.
- الترجمة تستخدم `/api/...` من خادم Vercel المضبوط في `API_BASE_URL`، ولا تُضمّن
  مفاتيح `GROQ_API_KEY` أو `GEMINI_API_KEY` في APK.

## إعداد رابط API وبناء APK

مرّر أصل موقع Vercel (دون `/api`) إلى Gradle عبر متغير البيئة أو خاصية Gradle:

```bash
export API_BASE_URL=https://your-production-domain.vercel.app
gradle assembleDebug -PAPI_BASE_URL="$API_BASE_URL"
```

يبني GitHub Actions حزمة webOS، ثم الواجهة (`npm run lint` و`npm run build`)،
وينسخ `dist/` إلى موارد APK مع استبعاد `downloads/`، وأخيراً يبني APK ويتحقق من
وجود `assets/web/index.html` و`assets/yalla_arabi_tv.ipk`.

## الخط

تستخدم CSS عائلات Thmanyah Sans ذات الأوزان الخمسة من `public/fonts/`، ويُضمّن
نسخها داخل موارد الويب وIPK. يتوقف سكربت البناء إذا كانت ملفات الخط الفعلية غائبة
أو مختلفة بين المسارين.
