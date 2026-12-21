# تطبيق Android — يلا عربي

تطبيق Android يحمّل واجهة الإنتاج المبنية من Vite داخل `WebViewAssetLoader` على
`https://appassets.androidplatform.net/assets/web/index.html`. لا يعتمد APK على
PWA أو على الموقع المحمّل من عنوان ويب خارجي. تبقى واجهة React/CSS نفسها المستخدمة
في الموقع، مع جسر Kotlin للعمليات التي ينفذها التطبيق فعلياً.

## التكاملات الفعلية

- **تثبيت LG webOS** عبر `LgTvInstaller.kt`: فحص منفذي LAN، سحب مفتاح Developer
  Mode، فك تشفيره، اتصال SSH/SFTP بالمستخدم `prisoner`، رفع IPK المضمّن، ثم
  `luna-send-pub` ومتابعة حالة التثبيت حتى النجاح أو الخطأ/انتهاء المهلة.
- **خادم الإشارة المحلي** عبر `WebRtcStreamService.kt`: WebSocket ونبضة اتصال على
  المنفذ `8080`. تشغيله لا يعني وجود التقاط شاشة أو بث فيديو؛ هذه الوظائف ليست
  منفذة في هذا الخادم.
- **وضع الكنترولر** محفوظ كتفضيل فقط. التطبيق لا يغيّر اقتران Bluetooth ولا يمرّر
  مدخلات اللعبة إلى الكونسل حالياً.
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

لا توجد ملفات Thmanyah Sans مرخّصة مضمّنة في المستودع. لذلك تستخدم الواجهة الخطوط
المتاحة حالياً ولا تدّعي تفعيل Thmanyah Sans.
