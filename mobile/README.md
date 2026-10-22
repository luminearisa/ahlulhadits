# أهل الحديث — تطبيق أندرويد (Expo / React Native)

Aplikasi Android resmi (React Native + Expo) yang memakai backend yang sama dengan
versi web: **`https://hadits.alwafi.ac.id`**. Semua fitur «أهل الحديث» tersedia.

## Fitur (paritas dengan versi web)

- **Login wajib** (tanpa pendaftaran — akun dibuat admin); token disimpan aman di SecureStore.
- **التشجير (شجرة الكتب):** وضعان — `كتب المتون` و`الكتب الخدمية`، تصفية الكتب، فتح الأبواب والأحاديث.
- **القارئ:** عرض الحديث مع التشكيل الكامل، مع علامات الصفحة/الجزء ورقم الحديث، وخط عربي (Amiri).
- **روابط داخل النص:** الرواة (أزرق)، الغريب (برتقالي)، الآيات (أخضر)، الأعلام (بنفسجي) — كلها قابلة للنقر.
- **الخدمات (dock):** التخريج، الأحكام، الأسانيد، المتون المقارنة، الشواهد، الموضوعات، المتون المجمعة، وكل الخدمات.
- **بحث في النصوص** و**بحث في الرواة**.
- **تراجم الرواة** (الأقوال، الجرح والتعديل، الشيوخ، التلاميذ، الكتب).
- **الآيات** مع التفسير والقراءات، **شرح الغريب**، **الأعلام**، **الموضوعات**.
- **مقارنة الكتب** (المشترك/الزوائد)، **عرض الصفحة المطبوعة**، **معلومات الطبعة**، **تعريفات الكتب**، **إحصائيات البرنامج**.
- **مكتبتي:** المفضلة، الملاحظات (إضافة/تعديل/حذف)، سجل القراءة — مع زر ★ لكل عنصر.
- **إعدادات:** إظهار التشكيل، ترقيم الأحاديث، الجزء/الصفحة، التعليقات والحواشي، حجم الخط (تُحفظ محليًا).

## Struktur

```
mobile/
  App.tsx                     # providers + gate + font loading
  app.json                    # إعدادات Expo (name, package: com.alwafi.ahlulhadits)
  assets/fonts/Amiri-*.ttf    # خط عربي للمتن
  src/
    config.ts                 # API_BASE
    api.ts                    # fetch + token (SecureStore)
    auth.tsx                  # AuthProvider
    store.tsx                 # حالة التطبيق: تنقّل، كتب، خدمات، مفضلة، نوافذ
    render.tsx                # مُحوّل markup الأحاديث إلى مكوّنات React Native
    theme.ts / ui.tsx         # الثيم وعناصر الواجهة
    components/
      LoginScreen.tsx  Shell.tsx  Drawer.tsx  Reader.tsx
      ServiceDock.tsx  Modals.tsx
```

## البناء

يتطلب الخروج إلى APK بيئة x86_64 (Android `aapt2` غير متوفر لـ ARM). ابنِ محليًا:

```bash
cd mobile
npx expo prebuild -p android
cd android && ./gradlew :app:assembleRelease
# الناتج: android/app/build/outputs/apk/release/app-release.apk
```

أو عبر GitHub Actions: سير العمل `.github/workflows/android-apk.yml` يبني الـ APK ويرفعه
كـ artifact + ويصدره في Release باسم `apk-latest` عند أي تعديل على `mobile/`.

## التطوير

```bash
cd mobile
npm ci
npx expo start        # Expo Go / dev client
npx tsc --noEmit      # فحص الأنواع
```
