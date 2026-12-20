# تطبيق Android الحقيقي — يلا عربي (Yalla Arabi)

هذا المشروع (`android-app/`) تطبيق Kotlin/Gradle أصلي بدون أي الاعتماد على PWA أو المتصفح.

## المزايا الحقيقية المدمجة
- **شاشة «تثبيت على تلفاز LG» (`LgTvInstallerActivity.kt` + `LgTvInstaller.kt`)**:
  تنفّذ جميع الخطوات الحقيقية من الجوال بدون كمبيوتر:
  1. فحص الوصول إلى التلفاز على الشبكة المحلية (TCP `:9991` / `:9922`).
  2. سحب مفتاح SSH الخاص من `http://<TV_IP>:9991/webos_rsa`.
  3. فك تشفير المفتاح باستخدام `Passphrase` المدخل عبر `JSch`.
  4. فتح جلسة SSH/SFTP حقيقية على المنفذ `9922` بالمستخدم `prisoner`.
  5. رفع `assets/yalla_arabi_tv.ipk` المدمج داخل موارد الـ APK إلى `/media/developer/temp/yalla_arabi_tv.ipk`.
  6. تنفيذ أمر التثبيت الرسمي عبر `luna-send` لخدمة `com.webos.appInstallService/dev/install` وعرض التقدم أو الخطأ الحقيقي.
- **مقارنة نصية (Hash/Diff) وذاكرة محلية (`TranslationHashCache.kt`)** قبل استدعاء الترجمة.
- **وضعان لليد بالبلوتوث (`RemotePlayConfig.kt`)**: مباشرة بالكونسل (`0ms` إضافي) أو التمرير عبر Android.
- **خادم إشارة ونبضة اتصال محلي (`WebRtcStreamService.kt`)** على المنفذ `:8080` مع مستهدف بث WebRTC بدقة `1080p @ 60fps` (بدون HLS).

## بناء الحزمتين (IPK + APK)
```bash
# 1) بناء yalla_arabi_tv.ipk ودمجه داخل android-app/app/src/main/assets/
./lg-webos-app/build-ipk.sh

# 2) بناء yalla-arabi.apk
cd android-app && gradle assembleDebug
cp app/build/outputs/apk/debug/app-debug.apk ../public/downloads/yalla-arabi.apk
```
أو شغّل مسار GitHub Actions: `.github/workflows/build-apk.yml`.
