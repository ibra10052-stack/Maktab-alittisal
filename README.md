# مكتب الاتصال

واجهة ثابتة على GitHub Pages، وخادم على Supabase: دالة واحدة (`api`)، وقاعدة PostgreSQL، ومخزن ملفات خاص، وبث فوري، وجدولة بـ `pg_cron`.

| المسار | المحتوى |
| --- | --- |
| `supabase/migrations/` | الجداول وسياسات الصلاحيات، ثم المخزن والجدولة. كلها في مخطط `maktab` غير المعروض عبر واجهة Supabase العامة |
| `server/api.js` | الدخول والصلاحيات والخطط والمشاريع والمهام والتصاميم |
| `server/live.js` | البث والتنبيهات والتذكيرات |
| `server/webpush.js` | تشفير إشعارات الجوال وتوقيعها |
| `server/files.js` | حجز الرفع، وفحص الملف المخزّن، وروابط التنزيل القصيرة |
| `web/src/dates.js` | نظام التواريخ المشترك (أم القرى + الرياض) |
| `tests/` | اختبارات الخادم والمتصفح |

لا أسرار في هذا المستودع. مفاتيح Supabase تأتي من بيئة الدالة، وبقية الأسرار في القاعدة.

## النشر

1. ضع عنوان مشروع Supabase ومسار الموقع في `site.config.json`.
2. طبّق ملفَي `supabase/migrations/` بالترتيب.
3. نفّذ مخرجات `scripts/accounts.js setup` في القاعدة (المتغيرات موضحة أعلى الملف). تُنشأ الحسابات حين يكون الجدول فارغًا فقط، ولا تُمس بعدها.
4. `npm ci && npm run build`، ثم انشر `supabase/functions/api/index.js` دالةً باسم `api` مع `verify_jwt = false`: للتطبيق جلساته، ويتحقق منها في كل طلب.
5. الدفع إلى `main` ينشر الواجهة عبر GitHub Actions.

## كلمة مرور منسية

`NEW_PASSWORD='…' node scripts/accounts.js reset <اسم المستخدم>` يطبع أمر SQL يُنفَّذ في Supabase، ويُنهي جلسات الحساب.

## النسخ الاحتياطي

الخطة المجانية في Supabase لا تأخذ نسخًا تلقائية. `scripts/backup.js` يحفظ البيانات والحسابات والملفات في مجلد واحد، ويستعيدها إلى مشروع جديد فارغ فقط. المتغيرات أعلى الملف. بعد الاستعادة انشر الدالة، وغيّر العنوان في `site.config.json`.

## الاختبارات

```sh
npm run build
TEST_DATABASE_URL=postgres://USER:PASS@localhost/postgres npm test
npx playwright install chromium && npm run test:browser
```
تشغّل الدالة المنشورة نفسها على Deno مع بديل محلي للمخزن والبث، على قواعد مؤقتة باسم `maktab_t_*` تُحذف بعدها. يحتاج المستخدم صلاحيتي CREATEDB وCREATEROLE.

## الخط

`public/zain.ttf` مشتق من الملف الأصلي عبر `scripts/font.py`: أوقف المد التلقائي للحروف فقط، ولم يتغير أي رسم.
