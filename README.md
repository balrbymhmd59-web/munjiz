<div dir="rtl">

# إيون — Aeon

**وكيل ذكاء اصطناعي عربي يعمل في المتصفح.** تكتب الهدف، فيضع خطة، ثم ينفّذها خطوة بخطوة بأدوات حقيقية، وكل خطوة ظاهرة على الشاشة: القرار، الأداة، النتيجة. الردود كلها بالعربية الفصحى.

<p>
  <a href="https://balrbymhmd59-web.github.io/munjiz/"><img alt="افتح إيون" src="https://img.shields.io/badge/افتح_إيون-التطبيق-34d399?style=for-the-badge"></a>
  <a href="https://balrbymhmd59-web.github.io/munjiz/landing.html"><img alt="الصفحة التعريفية" src="https://img.shields.io/badge/الصفحة_التعريفية-Aeon-5b8cff?style=for-the-badge"></a>
  <a href="https://github.com/balrbymhmd59-web/munjiz/releases/latest"><img alt="تحميل APK" src="https://img.shields.io/badge/تحميل_APK-2.2.0-111?style=for-the-badge"></a>
</p>

- **التطبيق:** https://balrbymhmd59-web.github.io/munjiz/
- **الصفحة التعريفية:** https://balrbymhmd59-web.github.io/munjiz/landing.html
- **سياسة الخصوصية:** https://balrbymhmd59-web.github.io/munjiz/privacy.html
- **أحدث إصدار أندرويد (APK 2.2.0):** https://github.com/balrbymhmd59-web/munjiz/releases/latest

## لقطات

| قراءة جيميل داخل المحادثة | شاشة الربط (جوجل وGitHub) |
| --- | --- |
| ![محادثة](shot-chat.png) | ![الربط](shot-connectors.png) |

## المزايا

- **تنفيذ فعلي لا كلام:** أدوات حقيقية تعمل في المتصفح — حساب، بحث ويب، قراءة صفحات، تشغيل كود قصير، ملاحظات، وقت.
- **ربط التطبيقات:** جوجل (درايف، جيميل، التقويم) وGitHub (المستودعات والملفات). تربط حسابك مرة واحدة، وبعدها تطلب داخل المحادثة: «اعرض مواعيدي الأسبوع القادم» أو «اقرأ README من مستودعي».
- **معاينات حية (Artifacts):** أي صفحة HTML أو SVG يكتبها إيون تظهر شغالة جنب المحادثة.
- **تشغيل في الخلفية:** المهمة الطويلة تكمل وحدها، ويصلك إشعار عند الانتهاء.
- **تطبيق ويب (PWA):** يُثبَّت على الموبايل بضغطة، ويعمل بواجهة عربية RTL بالكامل.
- **ذاكرة وملاحظات:** يحفظ ما يهمّك ويكمّل عليه.

## كيف يعمل

```
هدف المستخدم → الموديل يضع خطة → لكل خطوة: اختيار أداة + مدخلات
             → تنفيذ الأداة فعليًا → النتيجة ترجع للسياق → جواب نهائي
```

## خريطة الملفات

| الملف | وظيفته |
| --- | --- |
| `index.html` | الهيكل: الهيدر، الشاشات، التاب بار، الشيت المنزلق. ترتيب تحميل السكربتات مهم. |
| `styles.css` | كل التنسيقات، والألوان في متغيرات `:root`. |
| `store.js` | التخزين المحلي: الإعدادات، التشغيلات، الملاحظات. |
| `tools.js` | الأدوات وتعريفاتها للموديل (function calling) وتنفيذها. |
| `llm.js` | طبقة الموديل: سلسلة المزوّدين، نداء الأدوات، فحص جودة العربي. |
| `agent.js` | حلقة التنفيذ: خطة → قرارات → تنفيذ → جواب، مع الإيقاف والحمايات. |
| `connectors.js` | قسم «الربط»: بطاقات التطبيقات وحالة الاتصال. |
| `artifacts.js` | المعاينات الحية: استخراج HTML/SVG وتجهيز مستند معزول. |
| `app.js` | الواجهة والتوجيه (`#/new`, `#/chats`, `#/connectors`, `#/c/<id>`). |
| `firebase.js` | المصادقة والمزامنة عبر Firebase. |
| `oauth.html` | صفحة العودة من مزوّد الربط. |
| `netlify/functions/` | دوال الخلفية (تشغيل في الخلفية، نسخة احتياطية من خدمة الربط). |
| `sw.js` + `manifest.webmanifest` | العمل دون اتصال، والتثبيت على الشاشة الرئيسية. |

## تشغيله محليًا

```bash
git clone https://github.com/balrbymhmd59-web/munjiz.git
cd munjiz
python3 -m http.server 8080
# افتح http://localhost:8080
```

لا يحتاج بناءً ولا حزمًا: ملفات ثابتة تُقدَّم كما هي.

## الإعدادات والأسرار

- لا يوجد أي مفتاح سري في المستودع. مفاتيح المزوّدين (جوجل، GitHub، مفتاح التشفير) تُحفظ في **متغيّرات بيئة** على خدمة الربط فقط.
- مفتاح Firebase الموجود في العميل هو مفتاح ويب عام بطبيعته (Google تنشره لكل زائر)، والحماية الفعلية من قواعد Firestore.
- رموز التطبيقات المربوطة تُحفظ **مشفّرة** في مستند المستخدم، ولا تُرسل إلى المتصفح.

## الرخصة والاستخدام

مشروع شخصي مفتوح للاطّلاع. راجع [سياسة الخصوصية](privacy.html) قبل استخدام الربط.

</div>

---

## English

**Aeon** is an Arabic-first AI agent that runs in the browser. You give it a goal, it plans, then executes step by step with real tools, showing every step (decision, tool, result). All answers are in Modern Standard Arabic.

- **App:** https://balrbymhmd59-web.github.io/munjiz/
- **Landing page:** https://balrbymhmd59-web.github.io/munjiz/landing.html
- **Privacy policy:** https://balrbymhmd59-web.github.io/munjiz/privacy.html
- **Latest Android build (APK 2.2.0):** https://github.com/balrbymhmd59-web/munjiz/releases/latest

**Highlights**

- Real tools in the browser: math, web search, page reading, short JS execution, notes, clock.
- Connectors: Google (Drive, Gmail, Calendar) and GitHub (repos and files), connected once and used inside the chat.
- Live artifacts: any HTML/SVG the agent writes runs next to the conversation.
- Background runs with a completion notification, installable PWA, full RTL Arabic UI.

**Stack:** static HTML/CSS/JS (no build step), Firebase Auth + Firestore, a small Cloudflare Worker for the connector proxy, and OpenAI-compatible model gateways (Kilo, Pollinations, optional Gemini/OpenAI keys).

**Run locally**

```bash
git clone https://github.com/balrbymhmd59-web/munjiz.git
cd munjiz && python3 -m http.server 8080
```

**Secrets:** none in the repository. Provider keys and the encryption secret live in environment variables on the connector service; connected-app tokens are stored encrypted per user.

**Screenshots**

| Chat reading Gmail | Connectors screen |
| --- | --- |
| ![chat](shot-chat.png) | ![connectors](shot-connectors.png) |

