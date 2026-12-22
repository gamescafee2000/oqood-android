'use strict';
/* =========================================================
   تعريف نماذج العقود — النصوص منقولة حرفياً من النماذج الأصلية
   ========================================================= */

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

/* قيمة مدخلة داخل العقد */
function V(v, cls) {
  const s = esc(v);
  return '<b class="val' + (cls ? ' ' + cls : '') + '">' + (s || '<span class="blank"></span>') + '</b>';
}

/* صورة من الإعدادات أو مكان فارغ لإضافتها لاحقاً — بحجم وموضع قابلين للتحكم من الإعدادات
   (التحريك: x موجب لليمين وسالب لليسار، y موجب للأسفل وسالب للأعلى) */
function IMG(images, id, cls, label, sizes) {
  const sz = sizes && sizes[id];
  let style = '';
  if (sz && (sz.w || sz.h || sz.x || sz.y)) {
    style = ' style="';
    if (sz.w) style += 'width:' + sz.w + 'mm;';
    if (sz.h) style += 'height:' + sz.h + 'mm;';
    if (sz.x || sz.y) style += 'transform:translate(' + (sz.x || 0) + 'mm,' + (sz.y || 0) + 'mm);';
    style += '"';
  }
  const src = images && images[id];
  if (src) return '<img class="ph ' + cls + '"' + style + ' src="' + src + '" alt="">';
  return '<span class="ph ph-empty ' + cls + '"' + style + '><i>' + esc(label) + '</i></span>';
}

/* صورة شخصية لطرف العقد (تُرفع من نموذج التعبئة) — تظهر فوق توقيعه */
function PPHOTO(src, label) {
  if (src) return '<img class="party-photo" src="' + src + '" alt="">';
  return '<span class="party-photo pp-empty"><i>' + esc(label) + '</i></span>';
}

/* نمط مخصص (لون + حجم خط + غامق) من الإعدادات لكل نص في الترويسة
   الغامق مفعّل افتراضياً حسب تصميم العقد — وإلغاؤه من الإعدادات يجعل الخط عادياً */
function STY(st, key) {
  const s = st && st[key];
  if (!s) return '';
  let css = '';
  if (s.color) css += 'color:' + s.color + ';';
  if (s.size) css += 'font-size:' + s.size + 'pt;';
  if (s.bold === false) css += 'font-weight:400;';
  return css ? ' style="' + css + '"' : '';
}

/* ============ المبالغ: فواصل الآلاف + التفقيط العربي ============ */
function fmtNum(digits) {
  return String(digits).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

const TF_UNITS = ['', 'واحد', 'اثنان', 'ثلاثة', 'اربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة'];
const TF_TEENS = ['', 'احد عشر', 'اثنا عشر', 'ثلاثة عشر', 'اربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const TF_TENS = ['', '', 'عشرون', 'ثلاثون', 'اربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const TF_HUNDREDS = ['', 'مائة', 'مئتان', 'ثلاثمائة', 'اربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];

function tafqit3(n) {
  const parts = [];
  const h = Math.floor(n / 100), r = n % 100;
  if (h) parts.push(TF_HUNDREDS[h]);
  if (r) {
    if (r <= 10) parts.push(TF_UNITS[r]);
    else if (r < 20) parts.push(TF_TEENS[r - 10]);
    else {
      const t = Math.floor(r / 10), u = r % 10;
      parts.push(u ? TF_UNITS[u] + ' و' + TF_TENS[t] : TF_TENS[t]);
    }
  }
  return parts.join(' و');
}

function tafqitScale(g, one, two, few, many) {
  if (g === 0) return '';
  if (g === 1) return one;
  if (g === 2) return two;
  if (g >= 3 && g <= 10) return tafqit3(g) + ' ' + few;
  return tafqit3(g) + ' ' + many;
}

/* تحويل الرقم إلى كتابة عربية */
function tafqit(n) {
  n = Math.floor(Math.abs(n));
  if (n === 0) return 'صفر';
  const units = n % 1000;
  const thousands = Math.floor(n / 1000) % 1000;
  const millions = Math.floor(n / 1000000) % 1000;
  const billions = Math.floor(n / 1000000000);
  const parts = [];
  if (billions) parts.push(tafqitScale(billions, 'مليار', 'ملياران', 'مليارات', 'مليار'));
  if (millions) parts.push(tafqitScale(millions, 'مليون', 'مليونان', 'ملايين', 'مليون'));
  if (thousands) parts.push(tafqitScale(thousands, 'الف', 'الفان', 'آلاف', 'الف'));
  if (units) parts.push(tafqit3(units));
  return parts.join(' و');
}

/* نص المبلغ داخل العقد: رقم بفواصل (+ رمز $ للدولار) + كتابة + عملة — والباقي صفر = لايوجد */
function MONEY(raw, cur) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  const digits = s.replace(/[,٬\s]/g, '');
  if (!/^\d+$/.test(digits)) return s;
  const n = parseInt(digits, 10);
  if (n === 0) return 'لايوجد';
  const sym = String(cur || '').indexOf('دولار') > -1 ? '$' : '';
  return fmtNum(digits) + sym + ' ' + tafqit(n) + ' ' + (cur || 'دينار عراقي');
}

/* المبلغ رقماً فقط (رمز $ قبل الرقم للدولار) — لعمود الأرقام المحاذى في عقد بيع السيارة */
function MONEY_NUM(raw, cur) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  const digits = s.replace(/[,٬\s]/g, '');
  if (!/^\d+$/.test(digits)) return '';
  const n = parseInt(digits, 10);
  if (n === 0) return '';
  const sym = String(cur || '').indexOf('دولار') > -1 ? '$' : '';
  return sym + fmtNum(digits);
}

/* كتابة المبلغ فقط (التفقيط + العملة) — لعمود الكتابة المقابل */
function MONEY_WORDS(raw, cur) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  const digits = s.replace(/[,٬\s]/g, '');
  if (!/^\d+$/.test(digits)) return s;
  const n = parseInt(digits, 10);
  if (n === 0) return 'لايوجد';
  return tafqit(n) + ' ' + (cur || 'دينار عراقي');
}

/* ص/م كما تُكتب في العقد */
function AMPM_WORD(v) {
  return v === 'م' ? 'مساءً' : v === 'ص' ? 'صباحاً' : (v || '');
}

/* رقم الهوية: 12 رقماً = بطاقة وطنية — تُضاف كلمة «وطنية» بجانب الرقم في العقد تلقائياً */
function IDCARD(v) {
  const s = String(v == null ? '' : v).trim();
  if (/^\d{12}$/.test(s.replace(/\s/g, ''))) return s + ' وطنية';
  return s;
}

const CURRENCY_FIELD = { k: 'currency', l: 'العملة', t: 'select', options: ['دينار عراقي', 'دولار أمريكي'] };

/* تحويل الأرقام العربية (٠-٩) والفارسية (۰-۹) إلى إنجليزية —
   حتى تُحسب المبالغ المكتوبة بكيبورد الهاتف العربي بشكل صحيح */
function normDigits(s) {
  return String(s == null ? '' : s)
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
}

/* ============ عقد بيع المواد: المواد المستلمة وحساب مجاميعها ============
   كل مادة: { name, qty, price } — المجموع = العدد × سعر المفرد،
   والمجموع الكلي يُحسب تلقائياً من كل الأسطر */
function goodsItems(d) {
  const arr = Array.isArray(d && d.items) ? d.items : [];
  return arr.filter(it => it && (
    String(it.name == null ? '' : it.name).trim() !== '' ||
    String(it.qty == null ? '' : it.qty).trim() !== '' ||
    String(it.price == null ? '' : it.price).trim() !== ''
  ));
}

/* عدد المادة: رقم صحيح — وإن تُرك فارغاً مع وجود سعر يُعتبر 1 */
function goodsQty(it) {
  const q = normDigits(it && it.qty != null ? it.qty : '').replace(/[,٬\s]/g, '');
  if (/^\d+$/.test(q)) return parseInt(q, 10);
  const p = normDigits(it && it.price != null ? it.price : '').replace(/[,٬\s]/g, '');
  return /^\d+$/.test(p) ? 1 : 0;
}

/* مجموع سطر واحد = العدد × سعر المفرد (صفر إن لم يُكتب سعر رقمي) */
function goodsRowTotal(it) {
  const p = normDigits(it && it.price != null ? it.price : '').replace(/[,٬\s]/g, '');
  if (!/^\d+$/.test(p)) return 0;
  return goodsQty(it) * parseInt(p, 10);
}

/* المجموع الكلي لكل المواد */
function goodsTotal(items) {
  return (Array.isArray(items) ? items : []).reduce((s, it) => s + goodsRowTotal(it), 0);
}

/* ============ صفحة المستمسكات (ورقة ثانية تُطبع مع عقد بيع المواد) ============
   كل مستمسك: وجه + ظهر — تُطبع فقط المستمسكات التي رُفعت صورها */
const GOODS_DOCS = [
  { f: 'natFrontPhoto', b: 'natBackPhoto', l: 'البطاقة الوطنية الموحدة' },
  { f: 'workFrontPhoto', b: 'workBackPhoto', l: 'هوية العمل' },
  { f: 'houseFrontPhoto', b: 'houseBackPhoto', l: 'بطاقة السكن' },
  { f: 'rationFrontPhoto', b: 'rationBackPhoto', l: 'البطاقة التموينية الإلكترونية' }
];

/* ================= رمز لوحة السيارة (الفئة) =================
   قائمة واحدة من قسمين:

   1) الرموز الرسمية — منقولة حرفياً من قاعدة استمارة التسجيل الرسمية
      لمديرية المرور العامة (ter.moi.gov.iq/api/lettertype) بلا زيادة ولا نقصان:
      17 رمزاً بحرفه العربي مع اللاتيني «أ-A» (ومنها الزوج الغريب E-ي كما هو).
      ولم يُخترع أي حرف عربي لحرف لاتيني لا مقابل له في الاستمارة، لأن ذلك
      يطبع على العقد رمزاً لا وجود له على اللوحة.

   2) الأبجدية اللاتينية كاملة A…Z بلا أي حرف عربي — فأي لوحة مكتوبة
      بالإنكليزي وحده تُكتب كما هي تماماً، ولا ينقص حرف مهما كانت اللوحة. */
const PLATE_OFFICIAL = [
  ['أ', 'A'], ['ب', 'B'], ['د', 'D'], ['ي', 'E'], ['ف', 'F'],
  ['هـ', 'H'], ['ج', 'J'], ['ك', 'K'], ['ل', 'L'], ['م', 'M'],
  ['ن', 'N'], ['ق', 'Q'], ['ر', 'R'], ['س', 'S'], ['ط', 'T'],
  ['و', 'W'], ['ز', 'Z']
];
const PLATE_EN_ALL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

/* صيغة عرض الرمز الرسمي: «أ-A» */
function plateLabel(pair) { return pair[0] + '-' + pair[1]; }

/* القائمة الواحدة المعتمدة في كل العقود: الرسمية أولاً ثم اللاتينية كاملة */
const PLATE_LETTERS = [''].concat(PLATE_OFFICIAL.map(plateLabel), PLATE_EN_ALL);

/* قائمة منسدلة لرمز اللوحة (الفئة) — بحث وسكرول مثل الاستمارة الرسمية */
const PLATE_LETTER_FIELD = {
  k: 'plateLetter', l: 'رمز اللوحة (الفئة)', t: 'select', options: PLATE_LETTERS,
  hint: 'الرموز الرسمية بالعربي والإنكليزي (أ-A) ثم الأبجدية الإنكليزية كاملة بلا عربي (A…Z) — اكتب الحرف ليظهر فوراً'
};

/* المحافظات العراقية ورموزها المعتمدة في مديرية المرور العامة (اللوحات الجديدة) */
const PROVINCES = [
  '11 - بغداد',
  '12 - نينوى',
  '13 - ميسان',
  '14 - البصرة',
  '15 - الأنبار',
  '16 - القادسية',
  '17 - المثنى',
  '18 - بابل',
  '19 - كربلاء المقدسة',
  '20 - ديالى',
  '21 - السليمانية',
  '22 - أربيل',
  '23 - حلبجة',
  '24 - دهوك',
  '25 - كركوك',
  '26 - صلاح الدين',
  '27 - ذي قار',
  '28 - النجف الأشرف',
  '29 - واسط'
];

/* حقل بحث: اكتب اسم المحافظة أو رمزها فيظهر الرمز والاسم معاً */
/* قائمة منسدلة للمحافظة — تماماً مثل حقل صنف المركبة (مع خيار «بدون» أولاً) */
const PROVINCE_FIELD = { k: 'province', l: 'المحافظة', t: 'select', options: [''].concat(PROVINCES) };

/* صنف المركبة كما يُثبت في اللوحة والسنوية */
const VCLASS_FIELD = { k: 'vClass', l: 'صنف المركبة', t: 'select', options: ['', 'خصوصي', 'أجرة', 'حمل', 'زراعية', 'إنشائية'] };

/* أجزاء رقم السيارة كما في النموذج الأصلي بالضبط:
   [الرقم مع الفئة معاً: 93898 أ-A] ثم [المحافظة: النجف - 28] ثم [الصنف: خصوصي] */
function plateParts(d) {
  const parts = [];
  const no = String(d.plateNo == null ? '' : d.plateNo).trim();
  const letter = String(d.plateLetter == null ? '' : d.plateLetter).trim();
  const provRaw = String(d.province == null ? '' : d.province).trim();
  const pm = provRaw.match(/^(\d+)\s*-\s*(.+)$/);
  const prov = pm ? pm[2] + ' - ' + pm[1] : provRaw;
  const cls = String(d.vClass == null ? '' : d.vClass).trim();
  if (no || letter) parts.push((no + ' ' + letter).trim());
  if (prov) parts.push(prov);
  if (cls) parts.push(cls);
  return parts;
}

/* نص بسيط (للملخصات والفهارس) */
function PLATE(d) {
  return plateParts(d).join(' ');
}

/* رقم السيارة داخل العقد: كل جزء معزول باتجاهه الخاص وبينها فراغ ثابت —
   حتى لا تندمج الأرقام أو تنتقل للجهة الثانية في المعاينة والطباعة */
function PLATEV(d, cls) {
  const parts = plateParts(d);
  if (!parts.length) return '<b class="val' + (cls ? ' ' + cls : '') + '"><span class="blank"></span></b>';
  return '<b class="val plate-val' + (cls ? ' ' + cls : '') + '">' +
    parts.map(p => '<bdi>' + esc(p) + '</bdi>').join('') + '</b>';
}

/* ============ أنماط مجموعات نصوص جسم العقد ============
   كل مجموعة (البنود، الملاحظات، الأطراف…) لها تحكم واحد بالحجم واللون والغامق.
   تُبنى كقواعد CSS داخل العقد — ولا يُصدر إلا ما غيّره المستخدم عن الافتراضي
   حتى يبقى شكل العقد الأصلي كما هو تماماً قبل أي تعديل */
function BODY_CSS(tpl, bodySt) {
  const defs = tpl.bodyStyles || [];
  let css = '';
  defs.forEach(g => {
    const s = (bodySt || {})[g.k];
    if (!s) return;
    let props = '';
    if (s.color && String(s.color).toLowerCase() !== String(g.def.color).toLowerCase())
      props += 'color:' + s.color + ' !important;';
    if (s.size != null && s.size !== '' && parseFloat(s.size) !== g.def.size)
      props += 'font-size:' + parseFloat(s.size) + 'pt !important;';
    if (s.bold != null && s.bold !== g.def.bold)
      props += 'font-weight:' + (s.bold ? '800' : '400') + ' !important;';
    if (props) css += g.sel + '{' + props + '}';
    /* المسافة/الإزاحة:
       - التواقيع (gapMode='bottom'): margin-bottom فقط على صف التواقيع كاملاً،
         فيرتفع البلوك (الأسماء + الصور معاً) دون إلغاء تثبيته في أسفل الورقة
       - بقية المجموعات: مسافة أعلى وأسفل بين الأسطر — مم */
    const gapDef = g.def.gap || 0;
    if (s.gap != null && s.gap !== '' && parseFloat(s.gap) !== gapDef) {
      const gt = g.gapSel || g.sel;
      const v = parseFloat(s.gap);
      if (g.gapMode === 'bottom')
        css += gt + '{margin-bottom:' + v + 'mm !important;}';
      else
        css += gt + '{margin-top:' + v + 'mm !important;margin-bottom:' + v + 'mm !important;}';
    }
  });
  /* الإزاحة العمودية للعقد: رفعه أو إنزاله في الورقة (مم) */
  const off = (bodySt || {})._offsetY;
  if (tpl.bodyBoxSel && off != null && off !== '' && parseFloat(off) !== 0)
    css += tpl.bodyBoxSel + '{position:relative !important;top:' + parseFloat(off) + 'mm !important;}';
  /* حجم الصورة الشخصية (مم) — للعقود التي تعرّف photoSel (عقد بيع المواد)
     ومربع البصمة يأخذ نفس الأبعاد تماماً ليبقى متناسقاً مع الصورة */
  const pp = (bodySt || {})._photoSize;
  if (tpl.photoSel && pp != null && pp !== '' && parseFloat(pp) > 0) {
    css += tpl.photoSel + '{width:' + parseFloat(pp) + 'mm !important;height:' + parseFloat(pp) + 'mm !important;}';
    if (tpl.photoThumbSel) css += tpl.photoThumbSel + '{width:' + parseFloat(pp) + 'mm !important;height:' + parseFloat(pp) + 'mm !important;}';
  }
  return css ? '<style>' + css + '</style>' : '';
}

/* ============ بنود/شروط العقود — قابلة للتغيير من الإعدادات ============
   كل عقد له قائمة بنوده الافتراضية، والمستخدم يعدّلها أو يضيف/يحذف منها
   من الإعدادات، وتُطبع كما يكتبها (مع أرقامها) */

/* بنود عقد الغرض القيادة فقط (2-5) — لعقدي إيجار السيارة والدراجة */
const DRIVE_CLAUSES = [
  '2- الطرفان متعارفان ومتفقان خارج المكتب ودور المكتب ينحصرفقط بتدوين الاتفاق الحاصل بينهما',
  '3- يتعهد الطرف الثاني السائق بل لأالتزام بقواعد المرور العامة وخلافه يتحمل كافة التبعات القانونية المترتبة على ذالك',
  '4- يكون الطرف الثاني السائق ملزماً باعادة المركبة الى صاحبها الشرعي الطرف الأول بعدالأنتهاء من العمل',
  '5- لايعتبرهذا العقد كعقد بيع وشراء انما هو عقد يخول السائق بقيادة المركبة من قبل المالك الحالي'
];

/* بنود عقد بيع السيارة */
const CAR_SALE_CLAUSES = [
  '1. البائع مسؤول عن الغرامات وسلامة أوراق السيارة فقط ويتحمل المشتري كافة الرسوم وتسجيلها لدى المرور .',
  '2. باع الطرف الأول الطرف الثاني السيارة المدرجة اوصافها أعلاه بالمبلغ المحرر وقبلها بعد الكشف عليها واصبح منذ الان مسؤول عنها ولايحق له النكول في الشراء وكذلك لايحق للبائع بعد استلامه المبلغ بعد الموافقة على البيع والتوقيع على العقد النكول و الرجوع في البيع.',
  '3. استلم الطرف الثاني السيارة وتصرف بها وقبلها على كل عيب بعد الفحص و الاطلاع واصبح منذ الان مسؤول عن كل مبلغ يترتب على السيارة وتعهد بعدم بيعها و اخرجها من حوزته ما لم يسدد الدين المتبقي بذمته وتسجيلها باسمه لدى المرور.',
  '4. لا يحق لأي من الطرفيين النكول عن أي بند من بنود هذا العقد ومن ينكل يدفع مبلغ وقدره 20% من قيمة السيارة و البائع مسؤول عن الرسوم والغرامات التي تتعلق بالبيع و الشراء.'
];

/* بنود عقد بيع الدراجة (بعد المبالغ) */
const BIKE_SALE_CLAUSES = [
  '2- تم فحص الشاصي من قبل المشتري وقبل الدراجة على كل عيب',
  '3- اذانكل احد الطرفين يدفع تضمينات وقدرها ٣٠% من قيمة الدراجة',
  '4-الطرفان متعارفان ومتفقان خارج المكتب ودور المكتب ينحصرفقط بتدوين الاتفاق الحاصل بينهما'
];

/* تعهد عقد بيع المواد (تحت جدول المواد) — منقول من النموذج الأصلي.
   سطر «من السيد فلان صاحب المعرض» يُبنى تلقائياً من اسم المالك في الإعدادات
   ويُطبع قبل هذا التعهد مباشرة */
const GOODS_CLAUSES = [
  'على أن أسدد ما فيه من مستحقات مالية إلى المعرض بدون إنذار أو تبليغ يوجه لي ، وبعد مرور شهر عن تأخير تسديد أي قسط في المدة المقررة له بدون علم مدير المعرض تصبح جميع الأقساط واجبة الدفع نقداً دفعة واحدة وبخلافه أتحمل كافة التبعات القانونية والمالية والمصاريف المترتبة عن إقامة الدعوى وأجور المحامين ولأجله وقعت .'
];

/* بنود عقد بيع العقار (بعد المبالغ) */
const ESTATE_CLAUSES = [
  '2- البائع مسؤول عن صحة صدور اوراق العقار ويتحمل المشتري كافة رسوم التسجيل لدى الدوائر المختصة',
  '3- استلم الطرف الثاني العقار المدرجة اوصافه اعلاه بالمبلغ المحرر وقبله بعد الكشف عليه واصبح منذ الان مسؤولاً عنه',
  '4- لايحق لاي من الطرفين النكول عن اي بند من بنود هذا العقد ومن ينكل يدفع مبلغ وقدره 20% من قيمة العقار',
  '5- الطرفان متعارفان ومتفقان خارج المكتب ودور المكتب ينحصر فقط بتدوين الاتفاق الحاصل بينهما'
];

/* توليد أسطر البنود من القائمة (المخصصة من الإعدادات أو الافتراضية) */
function CLAUSES(list, def, cls) {
  const arr = (list && list.length) ? list : def;
  return arr.filter(c => String(c).trim() !== '')
    .map(c => '<div class="' + cls + '">' + esc(c) + '</div>').join('');
}

/* ============ الشهود + العلامة المائية (خيارات عامة تُطبَّق على كل العقود) ============
   الشهود: صف تحت التواقيع مباشرة (الصف الثاني) — يظهر فقط إذا فُعّل من الإعدادات.
     في عقد بيع السيارة يتوسّطان الورقة، وفي بقية العقود يمتدّان على عرض الورقة.
     يُطبع اسم الشاهد إن كُتب في النموذج، وإلا يبقى سطراً فارغاً للتوقيع اليدوي.
   العلامة المائية: صورة شفافة أمام نص العقد كله بوضوح قابل للتحكم من الإعدادات. */
const WITNESS_SECTION = { title: 'الشهود (يظهران في العقد عند تفعيلهما من الإعدادات)', fields: [
  { k: 'witness1', l: 'اسم الشاهد الأول' },
  { k: 'witness2', l: 'اسم الشاهد الثاني' }
]};

/* صف الشهود المستقل — يوضع فوق صف الطرفين داخل كتلة التواقيع نفسها،
   فيكوّنان سطرين (سطر للشهود وسطر للبائع والمشتري) يرتفعان وينزلان سوياً
   بنفس إعداد مسافة التواقيع، ويأخذان نفس أنماط أسطر التواقيع (اللون/الحجم/الغامق).
   يظهر فقط عند تفعيل الشهود من الإعدادات */
function WROW(d) {
  if (!d || !d.__wit) return '';
  return '<div class="sig-row wit-row">' +
    '<div class="sig wit-sig"><div class="sig-txt"><div class="sig-name">' + V(d.witness1) + '</div><div class="sig-label">الشاهد الأول</div></div></div>' +
    '<div class="sig wit-sig"><div class="sig-txt"><div class="sig-name">' + V(d.witness2) + '</div><div class="sig-label">الشاهد الثاني</div></div></div>' +
    '</div>';
}

/* طبقة العلامة المائية تُضاف إلى ناتج العرض (render) في مكاني الاستدعاء فقط —
   أمام نص العقد. (الشهود صاروا جزءاً من سطر التواقيع داخل كل تصميم عبر WSIGS) */
function applyGlobalLayers(html, type, data, opts) {
  opts = opts || {};
  const wm = opts.watermark;
  if (wm && wm.image && wm.enabled !== false) {
    const op = wm.opacity != null ? wm.opacity : 0.12;
    const layer = '<div class="wm-layer"><img class="wm-img" src="' + String(wm.image) +
      '" style="opacity:' + op + '" alt=""></div>';
    html = html.replace(/(<div class="sheet\b[^"]*">)/, '$1' + layer);
  }
  return html;
}

const TEMPLATES = {

  /* ============ 1) عقد بيع سيارة ============ */
  'car-sale': {
    title: 'عقد بيع سيارة',
    desc: 'بيع وشراء السيارات',
    icon: '\u{1F697}',
    accent: 'c-blue',
    defaults: {
      officeName: 'مكتب علي المبرمج',
      line1: 'التنظيم عقود المرورية لسيارت',
      line2: 'مجاز رسمي – رقم الاجازة 48867',
      address: 'كربلاء حي الولاء – الشارع العام',
      phones: '077825042956'
    },
    styleDefaults: {
      officeName: { color: '#1e4fd8', size: 30 },
      line1: { color: '#000000', size: 15 },
      line2: { color: '#000000', size: 12 },
      address: { color: '#000000', size: 11.5 },
      phones: { color: '#000000', size: 12 }
    },
    settingsDef: [
      { k: 'officeName', l: 'اسم المكتب' },
      { k: 'line1', l: 'السطر الأول (نوع النشاط)' },
      { k: 'line2', l: 'السطر الثاني (الإجازة)' },
      { k: 'address', l: 'العنوان' },
      { k: 'phones', l: 'أرقام الهواتف' }
    ],
    bodyBoxSel: '.t-car-sale .cs-body',
    clausesDef: CAR_SALE_CLAUSES,
    bodyStyles: [
      { k: 'dateLine', l: 'سطر التاريخ ورقم العقد', sel: '.t-car-sale .cs-date-line', def: { color: '#000000', size: 12, bold: true } },
      { k: 'legal', l: 'سطر المالك الشرعي', sel: '.t-car-sale .cs-legal', def: { color: '#000000', size: 13, bold: false } },
      { k: 'parties', l: 'بيانات الطرفين (البائع والمشتري)', sel: '.t-car-sale .cs-parties .pf', def: { color: '#000000', size: 12.5, bold: false } },
      { k: 'lines', l: 'أسطر السيارة والمبالغ', sel: '.t-car-sale .cs-line', def: { color: '#000000', size: 12.5, bold: false } },
      { k: 'agree', l: 'سطر (عقدت هذه الاتفاقية)', sel: '.t-car-sale .cs-agree', def: { color: '#d00000', size: 12, bold: true } },
      { k: 'clauses', l: 'بنود العقد (التعليمات كلها)', sel: '.t-car-sale .cs-cl', def: { color: '#000000', size: 10, bold: true } },
      { k: 'org', l: 'سطر (نظم هذا العقد بتاريخ)', sel: '.t-car-sale .cs-org', def: { color: '#d00000', size: 12.5, bold: true } },
      { k: 'notes', l: 'الملاحظات', sel: '.t-car-sale .cs-notes', def: { color: '#000000', size: 11, bold: false } },
      { k: 'sigs', l: 'أسطر التواقيع (الأسماء والصور)', sel: '.t-car-sale .sig-name, .t-car-sale .sig-label', gapSel: '.t-car-sale .cs-sigs', gapMode: 'bottom', def: { color: '#000000', size: 14, bold: true } }
    ],
    defaultImages: { car: 'img/header-car.png', logo: 'img/header-logo.png' },
    slots: [
      { id: 'car', l: 'صورة السيارة (يسار الترويسة)', w: 52, h: 34, x: -5, maxW: 62, maxH: 46 },
      { id: 'logo', l: 'شعار المديرية (يمين الترويسة)', w: 50, h: 40, x: 6, maxW: 55, maxH: 48 }
    ],
    form: [
      { title: 'معلومات العقد', fields: [
        { k: 'date', l: 'التاريخ', auto: 'date' },
        { k: 'time', l: 'الساعة', auto: 'time' },
        { k: 'ampm', l: 'صباحاً / مساءً', t: 'ampm', auto: 'ampm' },
        { k: 'day', l: 'اليوم', auto: 'day' }
      ]},
      { title: 'المالك الشرعي', fields: [
        { k: 'legalOwner', l: 'اسم مالك السيارة الشرعي', w: 2 },
        { k: 'legalOwnerAddress', l: 'عنوانه' }
      ]},
      { title: 'الطرف الأول (البائع)', fields: [
        { k: 'sellerName', l: 'الاسم' },
        { k: 'sellerId', l: 'رقم الهوية' },
        { k: 'sellerAddress', l: 'عنوان السكن' },
        { k: 'sellerPhone', l: 'موبايل' },
        { k: 'sellerPhoto', l: 'صورة البائع', t: 'photo' }
      ]},
      { title: 'الطرف الثاني (المشتري)', fields: [
        { k: 'buyerName', l: 'الاسم' },
        { k: 'buyerId', l: 'رقم الهوية' },
        { k: 'buyerAddress', l: 'عنوان السكن' },
        { k: 'buyerPhone', l: 'موبايل' },
        { k: 'buyerPhoto', l: 'صورة المشتري', t: 'photo' }
      ]},
      { title: 'معلومات السيارة', fields: [
        { k: 'plateNo', l: 'رقم السيارة' },
        PLATE_LETTER_FIELD,
        PROVINCE_FIELD,
        VCLASS_FIELD,
        { k: 'annual', l: 'بموجب السنوية' },
        { k: 'vType', l: 'من نوع' },
        { k: 'vModel', l: 'موديل' },
        { k: 'vColor', l: 'اللون' },
        { k: 'chassis', l: 'رقم الشاصي (كيبورد انكليزي تلقائي)', latin: true },
        { k: 'engineNo', l: 'رقم المحرك' }
      ]},
      { title: 'المبالغ', fields: [
        CURRENCY_FIELD,
        { k: 'price', l: 'ببدل قدره', money: true },
        { k: 'paid', l: 'الواصل (وقد قبض البائع مبلغ قدره)', money: true },
        { k: 'remaining', l: 'والباقي (يُحسب تلقائياً)', money: true },
        { k: 'installment', l: 'القسط الشهري (اختياري)', money: true }
      ]},
      { title: 'الملاحظات', fields: [
        { k: 'notes', l: 'ملاحظات أخرى (تُكتب تلقائياً من المبالغ ويمكن تعديلها)', t: 'area', w: 3 }
      ]}
    ],
    noteWord: 'السيارة',
    summary: d => (d.sellerName || '') + ' ← ' + (d.buyerName || '') + (d.vType ? ' | ' + d.vType : ''),
    render(d, t, img, st, sz) {
      return `
<div class="sheet t-car-sale">
  <div class="cs-head">
    <div class="cs-h-left">${IMG(img, 'car', 'cs-car', 'صورة السيارة', sz)}</div>
    <div class="cs-h-mid">
      <div class="cs-office"${STY(st, 'officeName')}>${esc(t.officeName)}</div>
      <div class="cs-sub1"${STY(st, 'line1')}>${esc(t.line1)}</div>
      <div class="cs-sub2"${STY(st, 'line2')}>${esc(t.line2)}</div>
      <div class="cs-adr"${STY(st, 'address')}>${esc(t.address)}</div>
      <div class="cs-phones"${STY(st, 'phones')}>${esc(t.phones)}</div>
    </div>
    <div class="cs-h-right">
      ${IMG(img, 'logo', 'cs-logo', 'الشعار', sz)}
    </div>
  </div>
  <div class="cs-rule"></div>
  <div class="cs-date-line"><span>التاريخ/ ${V(d.date)}</span><span class="cs-no">الرقم التسلسلي: ${V(d.contractNo)}</span></div>
  <div class="cs-legal"><span>اسم مالك السيارة الشرعي: ${V(d.legalOwner)}</span><span>(عنــوانه: ${V(d.legalOwnerAddress)})</span></div>
  <div class="parties cs-parties">
    <div class="party">
      <div class="party-title red">الطرف الأول (البائع)</div>
      <div class="pf"><span class="pl">الاسم</span><span class="pc">:</span>${V(d.sellerName)}</div>
      <div class="pf"><span class="pl">رقم الهـويـة</span><span class="pc">:</span>${V(IDCARD(d.sellerId))}</div>
      <div class="pf"><span class="pl">عنوان السكن</span><span class="pc">:</span>${V(d.sellerAddress)}</div>
      <div class="pf"><span class="pl">موبايــل</span><span class="pc">:</span>${V(d.sellerPhone)}</div>
    </div>
    <div class="party">
      <div class="party-title red">الطرف الثاني (المشتري)</div>
      <div class="pf"><span class="pl">الاسم</span><span class="pc">:</span>${V(d.buyerName)}</div>
      <div class="pf"><span class="pl">رقم الهـويـة</span><span class="pc">:</span>${V(IDCARD(d.buyerId))}</div>
      <div class="pf"><span class="pl">عنوان السكن</span><span class="pc">:</span>${V(d.buyerAddress)}</div>
      <div class="pf"><span class="pl">موبايــل</span><span class="pc">:</span>${V(d.buyerPhone)}</div>
    </div>
  </div>
  <div class="cs-body">
    <div class="cs-line cs-plate-line"><span class="cs-pl-l">باع الطرف الاول الطرف الثاني السيارة المرقمة:</span>${PLATEV(d)}</div>
    <div class="cs-line cs-annual"><span class="cs-an-l">بموجب السنوية :</span>${V(d.annual)}<span>من نوع: ${V(d.vType)}</span><span>موديل: ${V(d.vModel)}</span></div>
    <div class="cs-line cs-veh"><span>اللون: ${V(d.vColor)}</span><span>رقم الشاصي: ${V(d.chassis)}</span><span>رقم المحرك: ${V(d.engineNo)}</span></div>
    <div class="cs-line cs-money"><span class="cs-mo-l">ببدل قدره :</span>${V(MONEY_NUM(d.price, d.currency), 'cs-mo-n')}${V(MONEY_WORDS(d.price, d.currency))}</div>
    <div class="cs-line cs-money"><span class="cs-mo-l">وقد قبض البائع مبلغ قدره:</span>${V(MONEY_NUM(d.paid, d.currency), 'cs-mo-n')}${V(MONEY_WORDS(d.paid, d.currency))}</div>
    <div class="cs-line cs-money"><span class="cs-mo-l">و الباقي قدره :</span>${V(MONEY_NUM(d.remaining, d.currency), 'cs-mo-n')}${V(MONEY_WORDS(d.remaining, d.currency))}</div>
    <div class="cs-agree">عقدت هذه الاتفاقية حسب مايأتي:</div>
    ${CLAUSES(t.__clauses, CAR_SALE_CLAUSES, 'cs-cl')}
    <div class="cs-org"><span>نظم هذا العقد بتاريخ/ ${V(d.date, 'inh')}</span><span>الساعة( ${V(d.time, 'inh')}${d.ampm ? ' ' + esc(AMPM_WORD(d.ampm)) : ''} )</span><span>من يوم( ${V(d.day, 'inh')} )</span></div>
    <div class="cs-notes">ملاحظات أخرى: ${V(d.notes)}</div>
  </div>
  <div class="sigs-block cs-sigs">
    ${WROW(d)}
    <div class="sig-row">
      <div class="sig">${PPHOTO(d.sellerPhoto, 'صورة البائع')}<div class="sig-txt"><div class="sig-name">${V(d.sellerName)}</div><div class="sig-label">الطرف الأول(البائع)</div></div></div>
      <div class="sig">${PPHOTO(d.buyerPhoto, 'صورة المشتري')}<div class="sig-txt"><div class="sig-name">${V(d.buyerName)}</div><div class="sig-label">الطرف الثاني (المشتري)</div></div></div>
    </div>
  </div>
</div>`;
    }
  },

  /* ============ 2) عقد بيع دراجة ============ */
  'bike-sale': {
    title: 'عقد بيع دراجة',
    desc: 'توك توك – شننك – موتور – دايوان',
    icon: '\u{1F3CD}️',
    accent: 'c-orange',
    defaults: {
      officeName: 'مكتب علي المبرمج',
      line1: 'لتنظيم العقود المرورية للستوتات والدراجات',
      line2: 'توك توك – شننك – موتور – دايوان',
      phones: '077825042956',
      line3: 'مجاز- رسمي',
      shortName: 'علي المبرمج'
    },
    styleDefaults: {
      officeName: { color: '#e00000', size: 34 },
      line1: { color: '#1230a0', size: 14 },
      line2: { color: '#1230a0', size: 13 },
      phones: { color: '#000000', size: 14 },
      line3: { color: '#000000', size: 12 },
      shortName: { color: '#d00000', size: 13 }
    },
    settingsDef: [
      { k: 'officeName', l: 'اسم المكتب' },
      { k: 'line1', l: 'السطر الأول (نوع النشاط)' },
      { k: 'line2', l: 'السطر الثاني (الأنواع)' },
      { k: 'phones', l: 'أرقام الهواتف' },
      { k: 'line3', l: 'السطر الثالث (مجاز رسمي)' },
      { k: 'shortName', l: 'اسم المكتب داخل سطر (حرر هذا العقد في مكتب ...)' }
    ],
    bodyBoxSel: '.t-bike-sale .bs-details',
    clausesDef: BIKE_SALE_CLAUSES,
    bodyStyles: [
      { k: 'ownerLine', l: 'سطر اسم المالك وعنوانه', sel: '.t-bike-sale .bs-owner-line', def: { color: '#000000', size: 14, bold: true } },
      { k: 'parties', l: 'بيانات الطرفين (البائع والمشتري)', sel: '.t-bike-sale .bs-parties .pf', def: { color: '#000000', size: 12.5, bold: false } },
      { k: 'dtTitle', l: 'عنوان (التفاصيل)', sel: '.t-bike-sale .dt-title', def: { color: '#d00000', size: 16, bold: true } },
      { k: 'details', l: 'أسطر التفاصيل والبنود كلها', sel: '.t-bike-sale .bs-details .dl:not(.red-line)', def: { color: '#000000', size: 13, bold: false } },
      { k: 'redLine', l: 'سطر (حرر هذا العقد في مكتب)', sel: '.t-bike-sale .red-line', def: { color: '#d00000', size: 13, bold: true } },
      { k: 'sigs', l: 'أسطر التواقيع (الأسماء والصور)', sel: '.t-bike-sale .sig-name, .t-bike-sale .sig-label', gapSel: '.t-bike-sale .bs-sigs', gapMode: 'bottom', def: { color: '#000000', size: 14, bold: true } }
    ],
    defaultImages: { light: 'img/header-light.png', tuktuk: 'img/header-tuktuk.png', logo: 'img/header-logo.png', moto: 'img/header-moto.png' },
    slots: [
      { id: 'light', l: 'إشارة المرور (يسار أعلى)', w: 20, h: 27, maxW: 42, maxH: 42 },
      { id: 'tuktuk', l: 'صورة التوك توك (يسار)', w: 36, h: 24, maxW: 42, maxH: 36 },
      { id: 'logo', l: 'شعار المديرية (يمين أعلى)', w: 26, h: 26, maxW: 42, maxH: 40 },
      { id: 'moto', l: 'صورة الدراجة (يمين)', w: 37, h: 25, maxW: 42, maxH: 36 }
    ],
    form: [
      { title: 'المالك', fields: [
        { k: 'ownerName', l: 'اسم المالك', w: 2 },
        { k: 'ownerAddress', l: 'عنوان' }
      ]},
      { title: 'البائع', fields: [
        { k: 'sellerName', l: 'الاسم' },
        { k: 'sellerId', l: 'رقم الهوية' },
        { k: 'sellerAddress', l: 'عنوان السكن' },
        { k: 'sellerPhone', l: 'الهاتف' },
        { k: 'sellerPhoto', l: 'صورة البائع', t: 'photo' }
      ]},
      { title: 'المشتري', fields: [
        { k: 'buyerName', l: 'الاسم' },
        { k: 'buyerId', l: 'رقم الهوية' },
        { k: 'buyerAddress', l: 'عنوان السكن' },
        { k: 'buyerPhone', l: 'الهاتف' },
        { k: 'buyerPhoto', l: 'صورة المشتري', t: 'photo' }
      ]},
      { title: 'معلومات الدراجة', fields: [
        { k: 'vType', l: 'من نوع' },
        { k: 'vModel', l: 'موديل' },
        { k: 'vColor', l: 'اللون' },
        { k: 'chassis', l: 'رقم الشاصي (كيبورد انكليزي تلقائي)', latin: true, w: 3 }
      ]},
      { title: 'المبالغ', fields: [
        CURRENCY_FIELD,
        { k: 'price', l: 'ببدل وقدره', money: true },
        { k: 'paid', l: 'الواصل (وقد قبض البائع مبلغا وقدره)', money: true },
        { k: 'remaining', l: 'والباقي (يُحسب تلقائياً)', money: true },
        { k: 'installment', l: 'القسط الشهري (اختياري)', money: true }
      ]},
      { title: 'الملاحظات والتاريخ', fields: [
        { k: 'notes', l: 'الملاحظات (تُكتب تلقائياً من المبالغ ويمكن تعديلها)', t: 'area', w: 3 },
        { k: 'date', l: 'تاريخ التحرير', auto: 'date' },
        { k: 'time', l: 'الساعة', auto: 'time' },
        { k: 'ampm', l: 'صباحاً / مساءً', t: 'ampm', auto: 'ampm' }
      ]}
    ],
    noteWord: 'الدراجة',
    summary: d => (d.sellerName || '') + ' ← ' + (d.buyerName || '') + (d.vType ? ' | ' + d.vType : ''),
    render(d, t, img, st, sz) {
      return `
<div class="sheet t-bike-sale">
  <div class="bs-head">
    <div class="bs-h-left">
      ${IMG(img, 'light', 'bs-light', 'إشارة المرور', sz)}
      ${IMG(img, 'tuktuk', 'bs-tuk', 'توك توك', sz)}
    </div>
    <div class="bs-h-mid">
      <div class="bs-office"${STY(st, 'officeName')}>${esc(t.officeName)}</div>
      <div class="bs-sub1"${STY(st, 'line1')}>${esc(t.line1)}</div>
      <div class="bs-sub2"${STY(st, 'line2')}>${esc(t.line2)}</div>
      <div class="bs-phones"${STY(st, 'phones')}>${esc(t.phones)}</div>
      <div class="bs-sub3"${STY(st, 'line3')}>${esc(t.line3)}</div>
    </div>
    <div class="bs-h-right">
      ${IMG(img, 'logo', 'bs-logo', 'الشعار', sz)}
      ${IMG(img, 'moto', 'bs-moto', 'الدراجة', sz)}
    </div>
  </div>
  <div class="bs-owner-line"><span><span class="red">اسـم المالك:</span> ${V(d.ownerName)}</span><span class="bs-owner-adr"><span class="red">عنوان:</span> ${V(d.ownerAddress)}</span><span class="bs-no">رقم العقد ( ${V(d.contractNo)} )</span></div>
  <div class="parties bs-parties">
    <div class="party">
      <div class="party-title blue">البائع</div>
      <div class="pf">الاسم: ${V(d.sellerName)}</div>
      <div class="pf">رقم الهوية: ${V(IDCARD(d.sellerId))}</div>
      <div class="pf">عنوان السكن: ${V(d.sellerAddress)}</div>
      <div class="pf">الها تــف:${V(d.sellerPhone)}</div>
    </div>
    <div class="party">
      <div class="party-title red">المشتري</div>
      <div class="pf">الاسم: ${V(d.buyerName)}</div>
      <div class="pf">رقم الهوية: ${V(IDCARD(d.buyerId))}</div>
      <div class="pf">عنوان السكن: ${V(d.buyerAddress)}</div>
      <div class="pf">الهاتــف:${V(d.buyerPhone)}</div>
    </div>
  </div>
  <div class="details bs-details">
    <div class="dt-title">التفاصيــــل</div>
    <div class="dl">1- باع الطرف الاول للطرف الثاني الدراجة المرقمة</div>
    <div class="dl">من نوع: ${V(d.vType)} &nbsp;&nbsp; موديل: ${V(d.vModel)} &nbsp;&nbsp; اللون: ${V(d.vColor)}</div>
    <div class="dl">رقم الشاصي: ${V(d.chassis, 'ltr big')}</div>
    <div class="dl">ببدل وقدره: ${V(MONEY(d.price, d.currency))}</div>
    <div class="dl">وقد قبض البائع مبلغا وقدره: ${V(MONEY(d.paid, d.currency))}</div>
    <div class="dl">والباقي: ${V(MONEY(d.remaining, d.currency))}</div>
    ${CLAUSES(t.__clauses, BIKE_SALE_CLAUSES, 'dl')}
    <div class="dl"><b>الملاحظات:</b> ${V(d.notes)}</div>
    <div class="dl red-line">حررهذا العقد في مكتب <span${STY(st, 'shortName')}>${esc(t.shortName)}</span> في يوم/ ${V(d.date)} /الساعة / ${V(d.time)} ${V(d.ampm)}</div>
  </div>
  <div class="sigs-block bs-sigs">
    ${WROW(d)}
    <div class="sig-row">
      <div class="sig">${PPHOTO(d.sellerPhoto, 'صورة البائع')}<div class="sig-txt"><div class="sig-name">${V(d.sellerName)}</div><div class="sig-label">توقيع الطرف الاول البائع</div></div></div>
      <div class="sig">${PPHOTO(d.buyerPhoto, 'صورة المشتري')}<div class="sig-txt"><div class="sig-name">${V(d.buyerName)}</div><div class="sig-label">توقيع الطرف الثاني المشتري</div></div></div>
    </div>
  </div>
</div>`;
    }
  },

  /* ============ 3) عقد إيجار سيارة (الغرض القيادة فقط) ============ */
  'car-drive': {
    title: 'عقد إيجار سيارة',
    desc: 'عقد الغرض القيادة فقط',
    icon: '\u{1F699}',
    accent: 'c-green',
    defaults: {
      officeName: 'مكتب علي المبرمج',
      line1: 'لتنظيم عقود السيارات المرورية',
      line2: 'مجاز رسمي',
      address: 'كربلاء – حي الولاء – الشارع العام',
      phones: '077825042956',
      shortName: 'علي المبرمج'
    },
    styleDefaults: {
      officeName: { color: '#d00000', size: 30 },
      line1: { color: '#000000', size: 16 },
      line2: { color: '#000000', size: 12 },
      address: { color: '#000000', size: 12 },
      phones: { color: '#000000', size: 13 },
      shortName: { color: '#d00000', size: 13 }
    },
    settingsDef: [
      { k: 'officeName', l: 'اسم المكتب' },
      { k: 'line1', l: 'السطر الأول (نوع النشاط)' },
      { k: 'line2', l: 'السطر الثاني (مجاز رسمي)' },
      { k: 'address', l: 'العنوان' },
      { k: 'phones', l: 'أرقام الهواتف' },
      { k: 'shortName', l: 'اسم المكتب داخل سطر (حرر هذا العقد في مكتب ...)' }
    ],
    bodyBoxSel: '.t-car-drive .drive-body',
    clausesDef: DRIVE_CLAUSES,
    bodyStyles: [
      { k: 'dateLine', l: 'سطر التاريخ ورقم العقد', sel: '.t-car-drive .cd-date-line', def: { color: '#d00000', size: 13, bold: true } },
      { k: 'legal', l: 'سطر المالك الشرعي', sel: '.t-car-drive .cd-legal', def: { color: '#000000', size: 13.5, bold: false } },
      { k: 'parties', l: 'بيانات الطرفين (المالك والسائق)', sel: '.t-car-drive .cd-parties .pf', def: { color: '#000000', size: 12.5, bold: false } },
      { k: 'driveTitle', l: 'عنوان (عقد الغرض القيادة فقط)', sel: '.t-car-drive .drive-title', def: { color: '#e00000', size: 21, bold: true } },
      { k: 'body', l: 'أسطر التفاصيل والبنود كلها', sel: '.t-car-drive .drive-body .dl:not(.red-line)', def: { color: '#000000', size: 13, bold: false } },
      { k: 'redLine', l: 'سطر (حرر هذا العقد في مكتب)', sel: '.t-car-drive .red-line', def: { color: '#d00000', size: 13, bold: true } },
      { k: 'sigs', l: 'أسطر التواقيع (الأسماء والصور)', sel: '.t-car-drive .sig-name, .t-car-drive .sig-label', gapSel: '.t-car-drive .cd-sigs', gapMode: 'bottom', def: { color: '#000000', size: 14, bold: true } }
    ],
    defaultImages: { car: 'img/header-car.png', logo: 'img/header-logo.png' },
    slots: [
      { id: 'car', l: 'صورة السيارة (يسار الترويسة)', w: 55, h: 36, x: -5, maxW: 62, maxH: 46 },
      { id: 'logo', l: 'شعار المديرية (يمين الترويسة)', w: 50, h: 40, x: 6, maxW: 55, maxH: 48 }
    ],
    form: [
      { title: 'معلومات العقد', fields: [
        { k: 'headerDate', l: 'التاريخ (أعلى العقد)', auto: 'date' }
      ]},
      { title: 'المالك الشرعي', fields: [
        { k: 'legalOwner', l: 'اسم مالك السيارة الشرعي', w: 2 },
        { k: 'legalOwnerAddress', l: 'عنوانه' }
      ]},
      { title: 'المالك الحالي (الطرف الأول)', fields: [
        { k: 'ownName', l: 'الاسم' },
        { k: 'ownId', l: 'رقم الهوية' },
        { k: 'ownAddress', l: 'عنوان السكن' },
        { k: 'ownPhone', l: 'هاتف' },
        { k: 'ownPhoto', l: 'صورة المالك الحالي', t: 'photo' }
      ]},
      { title: 'السائق (الطرف الثاني)', fields: [
        { k: 'drvName', l: 'اسم السائق' },
        { k: 'drvId', l: 'رقم الهوية / اجازة سوق' },
        { k: 'drvAddress', l: 'عنوان السكن' },
        { k: 'drvPhone', l: 'هاتف' },
        { k: 'drvPhoto', l: 'صورة السائق', t: 'photo' }
      ]},
      { title: 'معلومات المركبة', fields: [
        { k: 'plateNo', l: 'رقم المركبة' },
        PLATE_LETTER_FIELD,
        PROVINCE_FIELD,
        VCLASS_FIELD,
        { k: 'vType', l: 'من نوع' },
        { k: 'vModel', l: 'موديل' },
        { k: 'vColor', l: 'اللون' },
        { k: 'chassis', l: 'رقم الشاصي (كيبورد انكليزي تلقائي)', latin: true, w: 2 }
      ]},
      { title: 'بدل الإيجار', fields: [
        { k: 'rent', l: 'بدل الأيجار', money: true, w: 2 },
        CURRENCY_FIELD
      ]},
      { title: 'الملاحظات والتاريخ', fields: [
        { k: 'notes', l: 'ملاحظات أخرى', t: 'area', w: 3 },
        { k: 'date', l: 'تاريخ التحرير', auto: 'date' },
        { k: 'time', l: 'الساعة', auto: 'time' },
        { k: 'ampm', l: 'صباحاً / مساءً', t: 'ampm', auto: 'ampm' }
      ]}
    ],
    summary: d => (d.ownName || '') + ' ← ' + (d.drvName || '') + (d.vType ? ' | ' + d.vType : ''),
    render(d, t, img, st, sz) {
      return `
<div class="sheet t-car-drive">
  <div class="cd-head">
    <div class="cd-h-left">${IMG(img, 'car', 'cd-car', 'صورة السيارة', sz)}</div>
    <div class="cd-h-mid">
      <div class="cd-office"${STY(st, 'officeName')}>${esc(t.officeName)}</div>
      <div class="cd-sub1"${STY(st, 'line1')}>${esc(t.line1)}</div>
      <div class="cd-sub2"${STY(st, 'line2')}>${esc(t.line2)}</div>
      <div class="cd-adr"${STY(st, 'address')}>${esc(t.address)}</div>
      <div class="cd-phones"${STY(st, 'phones')}>${esc(t.phones)}</div>
    </div>
    <div class="cd-h-right">${IMG(img, 'logo', 'cd-logo', 'الشعار', sz)}</div>
  </div>
  <div class="cd-rule"></div>
  <div class="cd-date-line with-no"><span>التاريخ: ${V(d.headerDate)}</span><span>رقم العقد ( ${V(d.contractNo)} )</span></div>
  <div class="cd-legal"><span>اسم مالك السيارة الشرعي: ${V(d.legalOwner)}</span><span>عنوانه: ${V(d.legalOwnerAddress)}</span></div>
  <div class="parties cd-parties">
    <div class="party">
      <div class="pf">اسم المالك الحالي: ${V(d.ownName)}</div>
      <div class="pf">رقم الهوية:${V(IDCARD(d.ownId))}</div>
      <div class="pf">عنوان السكن: ${V(d.ownAddress)}</div>
      <div class="pf">هاتــف:${V(d.ownPhone)}</div>
    </div>
    <div class="party">
      <div class="pf">اسم السائق: ${V(d.drvName)}</div>
      <div class="pf">رقم الهوية:${V(IDCARD(d.drvId))}</div>
      <div class="pf">عنوان السكن: ${V(d.drvAddress)}</div>
      <div class="pf">هاتـف:${V(d.drvPhone)}</div>
    </div>
  </div>
  <div class="drive-title">عقد الغرض القيادة فقط</div>
  <div class="drive-body">
    <div class="dl">1- خول الطرف الأول مالك السيارة الطرف الثاني السائق قيادة المركبة المرقمة: ${PLATEV(d, 'big')}</div>
    <div class="dl">من نوع: ${V(d.vType)} &nbsp;&nbsp; موديل: ${V(d.vModel)} &nbsp;&nbsp; اللون: ${V(d.vColor)}</div>
    <div class="dl">رقم الشاصي: ${V(d.chassis, 'ltr big')}</div>
    <div class="dl rent-line">بدل الأيجار: ${V(MONEY(d.rent, d.currency))}</div>
    ${CLAUSES(t.__clauses, DRIVE_CLAUSES, 'dl')}
    <div class="dl"><b>ملاحظات أخرى:</b> ${V(d.notes)}</div>
    <div class="dl red-line">حررهذا العقد في مكتب <span${STY(st, 'shortName')}>${esc(t.shortName)}</span> في يوم/${V(d.date)} /الساعة / ${V(d.time)} ${V(d.ampm)}</div>
  </div>
  <div class="sigs-block cd-sigs">
    ${WROW(d)}
    <div class="sig-row">
      <div class="sig">${PPHOTO(d.ownPhoto, 'صورة المالك الحالي')}<div class="sig-txt"><div class="sig-name">${V(d.ownName)}</div><div class="sig-label">توقيع الطرف الاول المالك الحلي</div></div></div>
      <div class="sig">${PPHOTO(d.drvPhoto, 'صورة السائق')}<div class="sig-txt"><div class="sig-name">${V(d.drvName)}</div><div class="sig-label">توقيع الطرف الثاني السائـق</div></div></div>
    </div>
  </div>
</div>`;
    }
  },

  /* ============ 4) عقد إيجار دراجة (الغرض القيادة فقط) ============ */
  'bike-drive': {
    title: 'عقد إيجار دراجة',
    desc: 'عقد الغرض القيادة فقط',
    icon: '\u{1F6F5}',
    accent: 'c-purple',
    defaults: {
      officeName: 'مكتب علي المبرمج',
      phones: '077825042956',
      line1: 'لتنظيم العقود المرورية للستوتات والدراجات',
      line2: 'توك توك – شننك – موتور – دايوان',
      license: 'رقم الاجازة (42)',
      address: 'كربلاء – حي الولاء- الشارع العام',
      shortName: 'علي المبرمج'
    },
    styleDefaults: {
      officeName: { color: '#e00000', size: 26 },
      phones: { color: '#000000', size: 13 },
      line1: { color: '#ffffff', size: 13 },
      line2: { color: '#1230a0', size: 12.5 },
      license: { color: '#ffffff', size: 12 },
      address: { color: '#000000', size: 12 },
      shortName: { color: '#d00000', size: 13 }
    },
    settingsDef: [
      { k: 'officeName', l: 'اسم المكتب' },
      { k: 'phones', l: 'أرقام الهواتف' },
      { k: 'line1', l: 'السطر الأول (نوع النشاط)' },
      { k: 'line2', l: 'السطر الثاني (الأنواع)' },
      { k: 'license', l: 'رقم الاجازة' },
      { k: 'address', l: 'العنوان' },
      { k: 'shortName', l: 'اسم المكتب داخل سطر (حرر هذا العقد في مكتب ...)' }
    ],
    bodyBoxSel: '.t-bike-drive .bd-details',
    clausesDef: DRIVE_CLAUSES,
    bodyStyles: [
      { k: 'ownerLine', l: 'سطر اسم المالك وعنوانه', sel: '.t-bike-drive .bd-owner-line', def: { color: '#000000', size: 13.5, bold: true } },
      { k: 'parties', l: 'بيانات الطرفين (المالك والسائق)', sel: '.t-bike-drive .bd-parties .pf', def: { color: '#000000', size: 12.5, bold: false } },
      { k: 'driveTitle', l: 'عنوان (عقد الغرض القيادة فقط)', sel: '.t-bike-drive .bd-title', def: { color: '#e00000', size: 19, bold: true } },
      { k: 'dtTitle', l: 'عنوان (التفاصيل)', sel: '.t-bike-drive .dt-title', def: { color: '#d00000', size: 16, bold: true } },
      { k: 'details', l: 'أسطر التفاصيل والبنود كلها', sel: '.t-bike-drive .bd-details .dl:not(.red-line)', def: { color: '#000000', size: 13, bold: false } },
      { k: 'redLine', l: 'سطر (حرر هذا العقد في مكتب)', sel: '.t-bike-drive .red-line', def: { color: '#d00000', size: 13, bold: true } },
      { k: 'sigs', l: 'أسطر التواقيع (الأسماء والصور)', sel: '.t-bike-drive .sig-name, .t-bike-drive .sig-label', gapSel: '.t-bike-drive .bd-sigs', gapMode: 'bottom', def: { color: '#000000', size: 14, bold: true } }
    ],
    defaultImages: { light: 'img/header-light.png', tuktuk: 'img/header-tuktuk.png', logo: 'img/header-logo.png', moto: 'img/header-moto.png' },
    slots: [
      { id: 'light', l: 'إشارة المرور (يسار أعلى)', w: 20, h: 27, maxW: 42, maxH: 42 },
      { id: 'tuktuk', l: 'صورة التوك توك (يسار)', w: 36, h: 24, maxW: 42, maxH: 36 },
      { id: 'logo', l: 'شعار المديرية (يمين أعلى)', w: 26, h: 26, maxW: 42, maxH: 40 },
      { id: 'moto', l: 'صورة الدراجة (يمين)', w: 37, h: 25, maxW: 42, maxH: 36 }
    ],
    form: [
      { title: 'المالك', fields: [
        { k: 'ownerName', l: 'اسم المالك', w: 2 },
        { k: 'ownerAddress', l: 'عنوان' }
      ]},
      { title: 'المالك الحالي (الطرف الأول)', fields: [
        { k: 'ownName', l: 'اسم المالك الحالي' },
        { k: 'ownId', l: 'رقم الهوية' },
        { k: 'ownAddress', l: 'عنوان السكن' },
        { k: 'ownPhone', l: 'الهاتف' },
        { k: 'ownPhoto', l: 'صورة المالك الحالي', t: 'photo' }
      ]},
      { title: 'السائق (الطرف الثاني)', fields: [
        { k: 'drvName', l: 'اسم السائق' },
        { k: 'drvId', l: 'رقم الهوية' },
        { k: 'drvAddress', l: 'عنوان السكن' },
        { k: 'drvPhone', l: 'الهاتف' },
        { k: 'drvPhoto', l: 'صورة السائق', t: 'photo' }
      ]},
      { title: 'معلومات المركبة', fields: [
        { k: 'plateNo', l: 'رقم المركبة' },
        PLATE_LETTER_FIELD,
        PROVINCE_FIELD,
        VCLASS_FIELD,
        { k: 'vType', l: 'من نوع' },
        { k: 'vModel', l: 'موديل' },
        { k: 'vColor', l: 'اللون' },
        { k: 'chassis', l: 'رقم الشاصي (كيبورد انكليزي تلقائي)', latin: true, w: 2 }
      ]},
      { title: 'بدل الإيجار', fields: [
        { k: 'rent', l: 'بدل الأيجار', money: true, w: 2 },
        CURRENCY_FIELD
      ]},
      { title: 'الملاحظات والتاريخ', fields: [
        { k: 'notes', l: 'ملاحظات أخرى', t: 'area', w: 3 },
        { k: 'date', l: 'تاريخ التحرير', auto: 'date' },
        { k: 'time', l: 'الساعة', auto: 'time' },
        { k: 'ampm', l: 'صباحاً / مساءً', t: 'ampm', auto: 'ampm' }
      ]}
    ],
    summary: d => (d.ownName || '') + ' ← ' + (d.drvName || '') + (d.vType ? ' | ' + d.vType : ''),
    render(d, t, img, st, sz) {
      return `
<div class="sheet t-bike-drive">
  <div class="bd-head">
    <div class="bs-h-left">
      ${IMG(img, 'light', 'bs-light', 'إشارة المرور', sz)}
      ${IMG(img, 'tuktuk', 'bs-tuk', 'توك توك', sz)}
    </div>
    <div class="bd-h-mid">
      <div class="bd-office"${STY(st, 'officeName')}>${esc(t.officeName)}</div>
      <div class="bd-phones"${STY(st, 'phones')}>${esc(t.phones)}</div>
      <div class="bd-sub1"${STY(st, 'line1')}>${esc(t.line1)}</div>
      <div class="bd-sub2"${STY(st, 'line2')}>${esc(t.line2)}</div>
      <div class="bd-license"${STY(st, 'license')}>${esc(t.license)}</div>
      <div class="bd-adr"${STY(st, 'address')}>${esc(t.address)}</div>
    </div>
    <div class="bs-h-right">
      ${IMG(img, 'logo', 'bs-logo', 'الشعار', sz)}
      ${IMG(img, 'moto', 'bs-moto', 'الدراجة', sz)}
    </div>
  </div>
  <div class="bd-owner-line"><span><span class="red">اسم المالك:</span> ${V(d.ownerName)}</span><span class="bs-owner-adr"><span class="red">عنوان:</span> ${V(d.ownerAddress)}</span><span class="bs-no">رقم العقد ( ${V(d.contractNo)} )</span></div>
  <div class="parties bd-parties">
    <div class="party">
      <div class="pf">اسم المالك الحالي: ${V(d.ownName)}</div>
      <div class="pf">رقم الهوية: ${V(IDCARD(d.ownId))}</div>
      <div class="pf">عنوان السكن: ${V(d.ownAddress)}</div>
      <div class="pf">الها تــف: ${V(d.ownPhone)}</div>
    </div>
    <div class="party">
      <div class="pf">السائـــق: ${V(d.drvName)}</div>
      <div class="pf">رقم الهوية: ${V(IDCARD(d.drvId))}</div>
      <div class="pf">عنوان السكن: ${V(d.drvAddress)}</div>
      <div class="pf">الهاتـــف: ${V(d.drvPhone)}</div>
    </div>
  </div>
  <div class="drive-title bd-title">عقــد الغرض القيادة فــقــط</div>
  <div class="details bd-details">
    <div class="dt-title">التفاصيــــل</div>
    <div class="dl">1- خول الطرف الأول مالك الدراجة الطرف الثاني السائق قيادة المركبة المرقمة: ${PLATEV(d, 'big')}</div>
    <div class="dl">من نوع: ${V(d.vType)} &nbsp;&nbsp; موديل: ${V(d.vModel)} &nbsp;&nbsp; اللون: ${V(d.vColor)}</div>
    <div class="dl">رقم الشاصي: ${V(d.chassis, 'ltr big')}</div>
    <div class="dl">بدل الأيجار: ${V(MONEY(d.rent, d.currency))}</div>
    ${CLAUSES(t.__clauses, DRIVE_CLAUSES, 'dl')}
    <div class="dl"><b>ملاحظات أخرى:</b> ${V(d.notes)}</div>
    <div class="dl red-line">حررهذا العقد في مكتب <span${STY(st, 'shortName')}>${esc(t.shortName)}</span> في يوم/${V(d.date)} /الساعة / ${V(d.time)} ${V(d.ampm)}</div>
  </div>
  <div class="sigs-block bd-sigs">
    ${WROW(d)}
    <div class="sig-row">
      <div class="sig">${PPHOTO(d.ownPhoto, 'صورة المالك الحالي')}<div class="sig-txt"><div class="sig-name">${V(d.ownName)}</div><div class="sig-label">توقيع الطرف الاول المالك الحلي</div></div></div>
      <div class="sig">${PPHOTO(d.drvPhoto, 'صورة السائق')}<div class="sig-txt"><div class="sig-name">${V(d.drvName)}</div><div class="sig-label">توقيع الطرف الثاني السائـق</div></div></div>
    </div>
  </div>
</div>`;
    }
  },

  /* ============ 5) عقد بيع عقار ============ */
  'estate-sale': {
    title: 'عقد بيع عقار',
    desc: 'بيع وشراء العقارات',
    icon: '\u{1F3E0}',
    accent: 'c-teal',
    defaults: {
      officeName: 'مكتب علي',
      line1: 'لتنظيم عقود بيع وشراء العقارات',
      line2: 'مجاز رسمي',
      address: 'كربلاء – حي الولاء – الشارع العام',
      phones: '077825042956',
      shortName: 'علي المبرمج'
    },
    styleDefaults: {
      officeName: { color: '#d00000', size: 30 },
      line1: { color: '#000000', size: 16 },
      line2: { color: '#000000', size: 12 },
      address: { color: '#000000', size: 12 },
      phones: { color: '#000000', size: 13 },
      shortName: { color: '#d00000', size: 13 }
    },
    settingsDef: [
      { k: 'officeName', l: 'اسم المكتب' },
      { k: 'line1', l: 'السطر الأول (نوع النشاط)' },
      { k: 'line2', l: 'السطر الثاني (مجاز رسمي)' },
      { k: 'address', l: 'العنوان' },
      { k: 'phones', l: 'أرقام الهواتف' },
      { k: 'shortName', l: 'اسم المكتب داخل سطر (حرر هذا العقد في مكتب ...)' }
    ],
    bodyBoxSel: '.t-estate-sale .drive-body',
    clausesDef: ESTATE_CLAUSES,
    bodyStyles: [
      { k: 'dateLine', l: 'سطر التاريخ ورقم العقد', sel: '.t-estate-sale .cd-date-line', def: { color: '#d00000', size: 13, bold: true } },
      { k: 'parties', l: 'بيانات الطرفين (البائع والمشتري)', sel: '.t-estate-sale .cd-parties .pf', def: { color: '#000000', size: 12.5, bold: false } },
      { k: 'driveTitle', l: 'عنوان (عقد بيع عقار)', sel: '.t-estate-sale .drive-title', def: { color: '#e00000', size: 21, bold: true } },
      { k: 'body', l: 'أسطر التفاصيل والبنود كلها', sel: '.t-estate-sale .drive-body .dl:not(.red-line)', def: { color: '#000000', size: 13, bold: false } },
      { k: 'redLine', l: 'سطر (حرر هذا العقد في مكتب)', sel: '.t-estate-sale .red-line', def: { color: '#d00000', size: 13, bold: true } },
      { k: 'sigs', l: 'أسطر التواقيع (الأسماء والصور)', sel: '.t-estate-sale .sig-name, .t-estate-sale .sig-label', gapSel: '.t-estate-sale .cd-sigs', gapMode: 'bottom', def: { color: '#000000', size: 14, bold: true } }
    ],
    slots: [
      { id: 'estate', l: 'صورة العقار (يسار الترويسة)', w: 55, h: 36, maxW: 62, maxH: 46 },
      { id: 'logo', l: 'الشعار (يمين الترويسة)', w: 30, h: 28, maxW: 42, maxH: 40 }
    ],
    form: [
      { title: 'الطرف الأول (البائع)', fields: [
        { k: 'sellerName', l: 'الاسم' },
        { k: 'sellerId', l: 'رقم الهوية' },
        { k: 'sellerAddress', l: 'عنوان السكن' },
        { k: 'sellerPhone', l: 'الهاتف' }
      ]},
      { title: 'الطرف الثاني (المشتري)', fields: [
        { k: 'buyerName', l: 'الاسم' },
        { k: 'buyerId', l: 'رقم الهوية' },
        { k: 'buyerAddress', l: 'عنوان السكن' },
        { k: 'buyerPhone', l: 'الهاتف' }
      ]},
      { title: 'معلومات العقار', fields: [
        { k: 'propNo', l: 'رقم العقار / القطعة' },
        { k: 'district', l: 'المقاطعة' },
        { k: 'propType', l: 'جنس العقار' },
        { k: 'area', l: 'المساحة' },
        { k: 'propAddress', l: 'عنوان العقار', w: 2 }
      ]},
      { title: 'المبالغ', fields: [
        CURRENCY_FIELD,
        { k: 'price', l: 'ببدل قدره', money: true },
        { k: 'paid', l: 'الواصل (وقد قبض البائع مبلغ قدره)', money: true },
        { k: 'remaining', l: 'والباقي (يُحسب تلقائياً)', money: true },
        { k: 'installment', l: 'القسط الشهري (اختياري)', money: true }
      ]},
      { title: 'الملاحظات والتاريخ', fields: [
        { k: 'notes', l: 'ملاحظات أخرى', t: 'area', w: 3 },
        { k: 'date', l: 'تاريخ التحرير', auto: 'date' },
        { k: 'time', l: 'الساعة', auto: 'time' },
        { k: 'ampm', l: 'صباحاً / مساءً', t: 'ampm', auto: 'ampm' }
      ]}
    ],
    noteWord: 'العقار',
    summary: d => (d.sellerName || '') + ' ← ' + (d.buyerName || '') + (d.propType ? ' | ' + d.propType : ''),
    render(d, t, img, st, sz) {
      return `
<div class="sheet t-estate-sale">
  <div class="cd-head">
    <div class="cd-h-left">${IMG(img, 'estate', 'cd-car', 'صورة العقار', sz)}</div>
    <div class="cd-h-mid">
      <div class="cd-office"${STY(st, 'officeName')}>${esc(t.officeName)}</div>
      <div class="cd-sub1"${STY(st, 'line1')}>${esc(t.line1)}</div>
      <div class="cd-sub2"${STY(st, 'line2')}>${esc(t.line2)}</div>
      <div class="cd-adr"${STY(st, 'address')}>${esc(t.address)}</div>
      <div class="cd-phones"${STY(st, 'phones')}>${esc(t.phones)}</div>
    </div>
    <div class="cd-h-right">${IMG(img, 'logo', 'cd-logo', 'الشعار', sz)}</div>
  </div>
  <div class="cd-rule"></div>
  <div class="cd-date-line with-no"><span>التاريخ: ${V(d.date)}</span><span>رقم العقد ( ${V(d.contractNo)} )</span></div>
  <div class="parties cd-parties">
    <div class="party">
      <div class="party-title red">الطرف الأول (البائع)</div>
      <div class="pf">الاسم: ${V(d.sellerName)}</div>
      <div class="pf">رقم الهوية: ${V(IDCARD(d.sellerId))}</div>
      <div class="pf">عنوان السكن: ${V(d.sellerAddress)}</div>
      <div class="pf">الهاتــف:${V(d.sellerPhone)}</div>
    </div>
    <div class="party">
      <div class="party-title red">الطرف الثاني (المشتري)</div>
      <div class="pf">الاسم: ${V(d.buyerName)}</div>
      <div class="pf">رقم الهوية: ${V(IDCARD(d.buyerId))}</div>
      <div class="pf">عنوان السكن: ${V(d.buyerAddress)}</div>
      <div class="pf">الهاتــف:${V(d.buyerPhone)}</div>
    </div>
  </div>
  <div class="drive-title">عقد بيع عقار</div>
  <div class="drive-body">
    <div class="dl">1- باع الطرف الاول الطرف الثاني العقار المرقم: ${V(d.propNo)} &nbsp; المقاطعة: ${V(d.district)}</div>
    <div class="dl">جنس العقار: ${V(d.propType)} &nbsp;&nbsp; المساحة: ${V(d.area)}</div>
    <div class="dl">عنوان العقار: ${V(d.propAddress)}</div>
    <div class="dl">ببدل قدره: ${V(MONEY(d.price, d.currency))}</div>
    <div class="dl">وقد قبض البائع مبلغ قدره: ${V(MONEY(d.paid, d.currency))}</div>
    <div class="dl">والباقي: ${V(MONEY(d.remaining, d.currency))}</div>
    ${CLAUSES(t.__clauses, ESTATE_CLAUSES, 'dl')}
    <div class="dl"><b>ملاحظات أخرى:</b> ${V(d.notes)}</div>
    <div class="dl red-line">حررهذا العقد في مكتب <span${STY(st, 'shortName')}>${esc(t.shortName)}</span> في يوم/${V(d.date)} /الساعة / ${V(d.time)} ${V(d.ampm)}</div>
  </div>
  <div class="sigs-block cd-sigs">
    ${WROW(d)}
    <div class="sig-row">
      <div class="sig"><div class="sig-txt"><div class="sig-name">${V(d.sellerName)}</div><div class="sig-label">توقيع الطرف الاول البائع</div></div></div>
      <div class="sig"><div class="sig-txt"><div class="sig-name">${V(d.buyerName)}</div><div class="sig-label">توقيع الطرف الثاني المشتري</div></div></div>
    </div>
  </div>
</div>`;
    }
  },

  /* ============ 6) عقد إيجار بيت ============
     النصوص منقولة حرفياً من النموذج الأصلي (الصورة) — وبلا أي نقاط:
     مكان النقاط في الورقة الأصلية تُطبع فيه القيمة المُدخلة مباشرة.
     الترويسة: صورة يسار + معلومات المكتب في الوسط + صورة يمين (كعقد إيجار السيارة).
     التواقيع: المستأجر | الشاهد | الشاهد | المؤجر — كما في النموذج الأصلي. */
  'house-rent': {
    title: 'عقد إيجار بيت',
    desc: 'إيجار البيوت والعقارات',
    icon: '\u{1F3E1}',
    accent: 'c-slate',
    defaults: {
      officeName: 'مكتب علي لإيجار البيوت',
      line1: 'لتنظيم عقود إيجار البيوت والعقارات',
      line2: 'مجاز رسمي',
      address: 'كربلاء – حي الولاء – الشارع العام',
      phones: '077825042956'
    },
    styleDefaults: {
      officeName: { color: '#1230a0', size: 28 },
      line1: { color: '#000000', size: 15 },
      line2: { color: '#000000', size: 12 },
      address: { color: '#000000', size: 12 },
      phones: { color: '#000000', size: 13 }
    },
    settingsDef: [
      { k: 'officeName', l: 'اسم المكتب' },
      { k: 'line1', l: 'السطر الأول (نوع النشاط)' },
      { k: 'line2', l: 'السطر الثاني (مجاز رسمي)' },
      { k: 'address', l: 'العنوان' },
      { k: 'phones', l: 'أرقام الهواتف' }
    ],
    bodyBoxSel: '.t-house-rent .hr-body',
    clausesDef: [],
    bodyStyles: [
      { k: 'dateLine', l: 'سطر التاريخ ورقم العقد', sel: '.t-house-rent .cd-date-line', def: { color: '#1230a0', size: 13, bold: true } },
      { k: 'title', l: 'عنوان (عقد إيجار)', sel: '.t-house-rent .hr-title', def: { color: '#1230a0', size: 24, bold: true } },
      { k: 'parties', l: 'سطرا الفريقين (المؤجر والمستأجر)', sel: '.t-house-rent .hr-party', def: { color: '#000000', size: 14, bold: true } },
      { k: 'body', l: 'أسطر الشروط والتفاصيل كلها', sel: '.t-house-rent .hr-body .dl', def: { color: '#000000', size: 13, bold: false } },
      { k: 'org', l: 'سطر (حرر هذا العقد بالتراضي)', sel: '.t-house-rent .hr-org', def: { color: '#1230a0', size: 13, bold: true } },
      { k: 'notes', l: 'الفقرات الإضافية', sel: '.t-house-rent .hr-notes', def: { color: '#000000', size: 12, bold: false } },
      { k: 'sigs', l: 'أسطر التواقيع (المؤجر والشهود والمستأجر)', sel: '.t-house-rent .sig-name, .t-house-rent .sig-label', gapSel: '.t-house-rent .hr-sigs', gapMode: 'bottom', def: { color: '#1230a0', size: 13, bold: true } }
    ],
    slots: [
      { id: 'house', l: 'صورة البيت (يسار الترويسة)', w: 55, h: 36, maxW: 62, maxH: 46 },
      { id: 'logo', l: 'الشعار (يمين الترويسة)', w: 45, h: 38, maxW: 55, maxH: 48 }
    ],
    form: [
      { title: 'معلومات العقد', fields: [
        { k: 'date', l: 'تاريخ تحرير العقد', auto: 'date' }
      ]},
      { title: 'الفريق الأول (المؤجر)', fields: [
        { k: 'lessorName', l: 'اسم المؤجر', w: 3 }
      ]},
      { title: 'الفريق الثاني (المستأجر)', fields: [
        { k: 'lesseeName', l: 'اسم المستأجر', w: 3 }
      ]},
      { title: 'معلومات الملك المؤجَّر', fields: [
        { k: 'propType', l: 'نوع الملك' },
        { k: 'propNo', l: 'الرقم والتسلسل' },
        { k: 'district', l: 'المحلة' }
      ]},
      { title: 'بدل الإيجار والمبالغ', fields: [
        CURRENCY_FIELD,
        { k: 'monthlyRent', l: 'بدل الإيجار الشهري', money: true },
        { k: 'advance', l: 'المبلغ المقبوض كمقدمة إيجار', money: true },
        { k: 'dailyLate', l: 'الإيجار اليومي عند التأخر بالتخلية', money: true }
      ]},
      { title: 'مدة الإيجار', fields: [
        { k: 'duration', l: 'مدة الإيجار' },
        { k: 'fromDate', l: 'اعتباراً من' },
        { k: 'toDate', l: 'ولغاية' }
      ]},
      { title: 'الفقرات الإضافية', fields: [
        { k: 'notes', l: 'فقرات اضافية', t: 'area', w: 3 }
      ]}
    ],
    summary: d => (d.lessorName || '') + ' ← ' + (d.lesseeName || '') + (d.propType ? ' | ' + d.propType : ''),
    render(d, t, img, st, sz) {
      return `
<div class="sheet t-house-rent">
  <div class="cd-head">
    <div class="cd-h-left">${IMG(img, 'house', 'cd-car', 'صورة البيت', sz)}</div>
    <div class="cd-h-mid">
      <div class="cd-office"${STY(st, 'officeName')}>${esc(t.officeName)}</div>
      <div class="cd-sub1"${STY(st, 'line1')}>${esc(t.line1)}</div>
      <div class="cd-sub2"${STY(st, 'line2')}>${esc(t.line2)}</div>
      <div class="cd-adr"${STY(st, 'address')}>${esc(t.address)}</div>
      <div class="cd-phones"${STY(st, 'phones')}>${esc(t.phones)}</div>
    </div>
    <div class="cd-h-right">${IMG(img, 'logo', 'cd-logo', 'الشعار', sz)}</div>
  </div>
  <div class="cd-rule"></div>
  <div class="cd-date-line with-no"><span>التاريخ: ${V(d.date)}</span><span>رقم العقد ( ${V(d.contractNo)} )</span></div>
  <div class="hr-title">عقــد إيجــار</div>
  <div class="hr-body">
    <div class="hr-party"><span class="hr-l">الفريق الاول المؤجر</span><span class="hr-c">:</span>${V(d.lessorName)}</div>
    <div class="hr-party"><span class="hr-l">الفريق الثاني المستأجر</span><span class="hr-c">:</span>${V(d.lesseeName)}</div>
    <div class="dl hr-intro">تم الاتفاق بين الطرفين على عقد هذه المقاولة وبالشروط الاتية :</div>
    <div class="dl">اولاً : يعترف الفريق الاول بأنه قد أجرى الفريق الثاني الملك المفصل فيما يلي : -</div>
    <div class="dl hr-sub">نوع الملــك : ${V(d.propType)}</div>
    <div class="dl hr-sub"><span>الرقم و التسلسل : ${V(d.propNo)}</span><span class="hr-mahalla">المحلة : ${V(d.district)}</span></div>
    <div class="dl">ثانياً : ان بدل الايجار الشهري المتفق عليه هو ${V(MONEY(d.monthlyRent, d.currency))}</div>
    <div class="dl">ثالثاً : يعترف الفريق الاول بانه قبض من الفريق الثاني مبلغا قدره ${V(MONEY(d.advance, d.currency))} كمقدمة ايجار عن</div>
    <div class="dl hr-sub">مدة الايجار : ${V(d.duration)} &nbsp; اعتبارا من : ${V(d.fromDate)} &nbsp; ولغاية : ${V(d.toDate)}</div>
    <div class="dl hr-para">وعند انتهاء مدة الايجار يلزم المستأجر بتخلية المأجور وتسليمه خالياً من الشواغل واذا تأخر عن ذلك فيكون ملزماً بان يدفع ايجار يومي مبلغاً وقدره ${V(MONEY(d.dailyLate, d.currency))} عن اليوم الواحد ومن غير حاجة الى انذار رسمي</div>
    ${CLAUSES(t.__clauses, [], 'dl')}
    <div class="hr-org">حرر هذا العقد بالتراضي بين الفريقين في ${V(d.date, 'inh')}</div>
    <div class="hr-notes"><b>فقرات اضافية:</b> ${V(d.notes)}</div>
  </div>
  <div class="sigs-block hr-sigs">
    ${WROW(d)}
    <div class="sig-row">
      <div class="sig"><div class="sig-txt"><div class="sig-name">${V(d.lesseeName)}</div><div class="sig-label">المستأجر</div></div></div>
      <div class="sig"><div class="sig-txt"><div class="sig-name">${V(d.lessorName)}</div><div class="sig-label">المؤجر</div></div></div>
    </div>
  </div>
</div>`;
    }
  },

  /* ============ 7) عقد بيع مواد (إقرار استلام) ============
     النصوص منقولة من النموذج الأصلي: ترويسة (شعار يمين + بيانات الشركة وسط +
     صندوق رقم العقد والتاريخ يسار) ثم جدول بيانات المشتري ثم «م / إقرار»
     ثم جدول المواد (ت | المادة والتفاصيل | العدد | سعر المفرد | المجموع)
     والمجموع الكلي يُحسب تلقائياً — ثم نص التعهد والتواقيع والبصمة */
  'goods-sale': {
    title: 'عقد بيع مواد',
    desc: 'إقرار استلام المواد — نقداً وبالأقساط',
    icon: '\u{1F6D2}',
    accent: 'c-gold',
    defaults: {
      officeName: 'معرض زووم',
      line1: 'لبيع المواد المنزلية والكهربائية — نقداً وبالأقساط',
      line2: '✦ مجاز رسمي ✦',
      address: '📍 كربلاء المقدسة – الشارع العام',
      phones: '☎ 077825042956',
      buyerLabel: 'السيد / ة',
      declTitle: 'م / إقرار',
      declLine: 'إني الموقع أدناه أقر باستلامي المواد المدرجة أدناه',
      ownerName: 'محمود أحمد محمود',
      editorName: 'محمود'
    },
    styleDefaults: {
      officeName: { color: '#143a7b', size: 30 },
      line1: { color: '#ffffff', size: 12.5 },
      line2: { color: '#8a5a00', size: 11 },
      address: { color: '#000000', size: 11.5 },
      phones: { color: '#000000', size: 12.5 },
      declTitle: { color: '#b30000', size: 17 },
      declLine: { color: '#000000', size: 13 },
      editorName: { color: '#143a7b', size: 13 }
    },
    settingsDef: [
      { k: 'officeName', l: 'اسم المعرض / الشركة' },
      { k: 'line1', l: 'السطر الأول (نوع النشاط)' },
      { k: 'line2', l: 'السطر الثاني (مجاز رسمي)' },
      { k: 'address', l: 'عنوان الشركة (وسط الترويسة)' },
      { k: 'phones', l: 'أرقام الهواتف' },
      { k: 'buyerLabel', l: 'لقب المشتري أول الجدول (السيد / ة)' },
      { k: 'declTitle', l: 'عنوان الإقرار (م / إقرار)' },
      { k: 'declLine', l: 'سطر الإقرار (إني الموقع أدناه ...)' },
      { k: 'ownerName', l: 'اسم المالك (صاحب المعرض) — يُذكر في نص الإقرار' },
      { k: 'editorName', l: 'حررت من قبل — الاسم أسفل العقد' }
    ],
    /* الصورة الشخصية للمشتري: حجمها قابل للتحكم من الإعدادات (مم) —
       ومربع البصمة يتبع ارتفاعها تلقائياً */
    photoSel: '.t-goods-sale .party-photo',
    photoThumbSel: '.t-goods-sale .gs-thumb',
    photoDef: 26,
    bodyBoxSel: '.t-goods-sale .gs-body',
    clausesDef: GOODS_CLAUSES,
    bodyStyles: [
      { k: 'meta', l: 'صندوق رقم العقد والتاريخ (يسار الترويسة)', sel: '.t-goods-sale .gs-meta-row, .t-goods-sale .gs-meta-row > span, .t-goods-sale .gs-meta-row .val', def: { color: '#000000', size: 10.5, bold: true } },
      { k: 'infoTable', l: 'جدول بيانات المشتري', sel: '.t-goods-sale .gs-info td, .t-goods-sale .gs-info td.lbl, .t-goods-sale .gs-info .val', def: { color: '#000000', size: 12, bold: true } },
      { k: 'itemsTable', l: 'جدول المواد (الأسطر)', sel: '.t-goods-sale .gs-items td, .t-goods-sale .gs-items td.it-idx, .t-goods-sale .gs-items td.it-rt', def: { color: '#000000', size: 12.5, bold: true } },
      { k: 'itemsHead', l: 'رأس جدول المواد', sel: '.t-goods-sale .gs-items th', def: { color: '#ffffff', size: 12, bold: true } },
      { k: 'totals', l: 'سطر المجموع الكلي وكتابته', sel: '.t-goods-sale .gs-total-row td, .t-goods-sale .gs-words, .t-goods-sale .gs-words .val', def: { color: '#143a7b', size: 12.5, bold: true } },
      { k: 'pay', l: 'صناديق الواصل والباقي والقسط', sel: '.t-goods-sale .gp-box, .t-goods-sale .gp-box > span, .t-goods-sale .gp-box > b', def: { color: '#000000', size: 11.5, bold: true } },
      { k: 'clauses', l: 'نص التعهد (البنود)', sel: '.t-goods-sale .gs-cl', def: { color: '#000000', size: 12, bold: true } },
      { k: 'sigs', l: 'أسطر التواقيع والبصمة (الأسماء والصور)', sel: '.t-goods-sale .sig-name, .t-goods-sale .sig-label, .t-goods-sale .gs-editor', gapSel: '.t-goods-sale .gs-sigs', gapMode: 'bottom', def: { color: '#000000', size: 13, bold: true } }
    ],
    defaultImages: { logo: 'img/header-zoom.jpg' },
    slots: [
      { id: 'logo', l: 'شعار الشركة (يمين الترويسة)', w: 45, h: 45, maxW: 60, maxH: 60 }
    ],
    form: [
      { title: 'معلومات العقد', fields: [
        { k: 'date', l: 'التاريخ', auto: 'date' },
        { k: 'time', l: 'الساعة', auto: 'time' },
        { k: 'ampm', l: 'صباحاً / مساءً', t: 'ampm', auto: 'ampm' },
        { k: 'day', l: 'اليوم', auto: 'day' },
        { k: 'organizer', l: 'منظم العقد (اختياري — يظهر أسفل العقد)', w: 2 }
      ]},
      { title: 'معلومات المشتري (السيد/ة)', fields: [
        { k: 'buyerName', l: 'اسم المشتري (السيد/ة)' },
        { k: 'motherName', l: 'اسم الأم' },
        { k: 'birth', l: 'المواليد' },
        { k: 'work', l: 'نوع العمل' },
        { k: 'buyerAddress', l: 'العنوان' },
        { k: 'dept', l: 'الدائرة' },
        { k: 'deptAddress', l: 'عنوان الدائرة' },
        { k: 'buyerId', l: 'رقم الهوية' },
        { k: 'idIssue', l: 'محل وتاريخ الإصدار' },
        { k: 'housingCard', l: 'بطاقة السكن' },
        { k: 'housingDate', l: 'تاريخ إصدارها' },
        { k: 'securityHouseNo', l: 'رقم الدار الأمني' },
        { k: 'buyerPhone', l: 'رقم الموبايل' },
        { k: 'mobile2', l: 'رقم موبايل 2' },
        { k: 'buyerPhoto', l: 'صورة المشتري', t: 'photo' }
      ]},
      { title: 'المستمسكات — تُطبع بورقة ثانية مع العقد (اختياري)', fields: [
        { k: 'natFrontPhoto', l: 'البطاقة الوطنية — الوجه', t: 'photo', doc: true },
        { k: 'natBackPhoto', l: 'البطاقة الوطنية — الظهر', t: 'photo', doc: true },
        { k: 'workFrontPhoto', l: 'هوية العمل — الوجه', t: 'photo', doc: true },
        { k: 'workBackPhoto', l: 'هوية العمل — الظهر', t: 'photo', doc: true },
        { k: 'houseFrontPhoto', l: 'بطاقة السكن — الوجه', t: 'photo', doc: true },
        { k: 'houseBackPhoto', l: 'بطاقة السكن — الظهر', t: 'photo', doc: true },
        { k: 'rationFrontPhoto', l: 'البطاقة التموينية — الوجه', t: 'photo', doc: true },
        { k: 'rationBackPhoto', l: 'البطاقة التموينية — الظهر', t: 'photo', doc: true }
      ]},
      { title: 'المواد المستلمة (المجموع يُحسب تلقائياً)', fields: [
        { k: 'items', l: 'المواد', t: 'items', w: 3 }
      ]},
      { title: 'المبالغ والأقساط', fields: [
        CURRENCY_FIELD,
        { k: 'total', l: 'المجموع الكلي (يُحسب تلقائياً من جدول المواد)', money: true, ro: true },
        { k: 'paid', l: 'الواصل (المقدمة)', money: true },
        { k: 'remaining', l: 'والباقي (يُحسب تلقائياً)', money: true },
        { k: 'installment', l: 'القسط الشهري (اختياري)', money: true }
      ]},
      { title: 'الملاحظات', fields: [
        { k: 'notes', l: 'ملاحظات داخلية (تُحفظ مع العقد ولا تُطبع فيه)', t: 'area', w: 3 }
      ]}
    ],
    summary: d => {
      const its = goodsItems(d);
      const itxt = its.length ? its[0].name + (its.length > 1 ? ' +' + (its.length - 1) : '') : '';
      return (d.buyerName || '') + (itxt ? ' | ' + itxt : '');
    },
    render(d, t, img, st, sz) {
      const cur = d.currency || 'دينار عراقي';
      const sym = String(cur).indexOf('دولار') > -1 ? '$' : '';
      const its = goodsItems(d);
      const total = goodsTotal(its);
      /* الوضع المضغوط التلقائي: عند كثرة المواد أو تفعيل الشهود تتقارب
         الأسطر تلقائياً فلا يُقص نص التعهد أو الملاحظات من أسفل الورقة */
      const wit = !!d.__wit;
      const compact = wit || its.length >= 5;
      const tight = (wit && its.length >= 5) || its.length >= 8;
      const dense = (wit && its.length >= 9) || its.length >= 11;
      /* أسطر الجدول: المكتوبة + إكمال حتى 3 أسطر فارغة على الأقل (للكتابة اليدوية) */
      const rowsCount = Math.max(3, its.length);
      let rowsHtml = '';
      for (let i = 0; i < rowsCount; i++) {
        const it = its[i];
        if (!it) {
          rowsHtml += '<tr><td class="it-idx">' + (i + 1) + '</td><td class="it-name">&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr>';
          continue;
        }
        const q = normDigits(it.qty == null ? '' : it.qty).trim();
        const rt = goodsRowTotal(it);
        rowsHtml += '<tr>' +
          '<td class="it-idx">' + (i + 1) + '</td>' +
          '<td class="it-name">' + esc(it.name) + '</td>' +
          '<td class="it-qty num">' + esc(q || (rt ? '1' : '')) + '</td>' +
          '<td class="num it-rt">' + (rt ? sym + fmtNum(String(rt)) : '') + '</td>' +
          '</tr>';
      }
      const totalTxt = total ? sym + fmtNum(String(total)) : '';
      const totalWords = total ? tafqit(total) + ' ' + cur : '';
      /* خلية بيانات المشتري: وسم + قيمة */
      const IC = (lbl, val) => '<td class="lbl">' + lbl + '</td><td class="v">' + V(val) + '</td>';
      /* صفحة المستمسكات (ورقة ثانية): تُبنى فقط إذا رُفعت صورة واحدة على الأقل —
         الصور تُقص تلقائياً على قياس البطاقة (object-fit: cover) */
      const docRows = GOODS_DOCS.filter(dc => d[dc.f] || d[dc.b]);
      const DOCIMG = (src, cap) => '<figure class="gd-fig">' +
        (src ? '<img class="gd-img" src="' + String(src) + '" alt="">'
             : '<span class="gd-img gd-empty"><i>لا توجد صورة</i></span>') +
        '<figcaption>' + cap + '</figcaption></figure>';
      const docsHtml = docRows.length ? `
<div class="sheet t-goods-sale gs-docs">
  <div class="gs-deco"></div>
  <div class="gd-head2">
    <div class="gd-title">مستمسكات<span class="gd-sep">&#10022;</span>${V(d.buyerName)}</div>
  </div>
  <div class="gs-rule"><span>&#10022;</span></div>
  <div class="gd-grid">${docRows.map(dc => `
    <div class="gd-row">
      <div class="gd-doc-l"><span>${dc.l}</span></div>
      <div class="gd-pair">${DOCIMG(d[dc.f], 'الوجه')}${DOCIMG(d[dc.b], 'الظهر')}</div>
    </div>`).join('')}
  </div>
</div>` : '';
      return `
<div class="sheet t-goods-sale${compact ? ' gs-compact' : ''}${tight ? ' gs-tight' : ''}${dense ? ' gs-dense' : ''}">
  <div class="gs-deco"></div>
  <div class="gs-head">
    <div class="gs-h-side gs-h-left">
      <div class="gs-meta">
        <div class="gs-meta-row"><span>رقم العقد</span><b class="val">( ${esc(d.contractNo || '')} )</b></div>
        <div class="gs-meta-row"><span>التاريخ</span>${V(d.date)}</div>
        <div class="gs-meta-row"><span>الساعة</span>${V(((d.time || '') + ' ' + (d.ampm || '')).trim())}</div>
        <div class="gs-meta-row"><span>اليوم</span>${V(d.day)}</div>
      </div>
    </div>
    <div class="gs-h-mid">
      <div class="gs-office"${STY(st, 'officeName')}>${esc(t.officeName)}</div>
      ${(t.line1 || '').trim() ? '<div class="gs-sub1-wrap"><span class="gs-sub1"' + STY(st, 'line1') + '>' + esc(t.line1) + '</span></div>' : ''}
      ${(t.line2 || '').trim() ? '<div class="gs-sub2"' + STY(st, 'line2') + '>' + esc(t.line2) + '</div>' : ''}
      ${(t.address || '').trim() ? '<div class="gs-adr"' + STY(st, 'address') + '>' + esc(t.address) + '</div>' : ''}
      ${(t.phones || '').trim() ? '<div class="gs-phones"' + STY(st, 'phones') + '>' + esc(t.phones) + '</div>' : ''}
    </div>
    <div class="gs-h-side gs-h-right">${IMG(img, 'logo', 'gs-logo', 'شعار الشركة', sz)}</div>
  </div>
  <div class="gs-rule"><span>&#10022;</span></div>
  <div class="gs-title"><span>عقد بيع</span></div>
  <div class="gs-body">
    <table class="gs-info">
      <colgroup><col class="c-lbl"><col><col class="c-lbl"><col></colgroup>
      <tr>${IC(esc(t.buyerLabel), d.buyerName)}${IC('المواليد', d.birth)}</tr>
      <tr>${IC('اسم الأم', d.motherName)}${IC('العنوان', d.buyerAddress)}</tr>
      <tr>${IC('نوع العمل', d.work)}${IC('الدائرة', d.dept)}</tr>
      <tr>${IC('عنوان الدائرة', d.deptAddress)}${IC('رقم الهوية', IDCARD(d.buyerId))}</tr>
      <tr>${IC('محل وتاريخ الإصدار', d.idIssue)}${IC('بطاقة السكن', d.housingCard)}</tr>
      <tr>${IC('تاريخ إصدارها', d.housingDate)}${IC('رقم الدار الأمني', d.securityHouseNo)}</tr>
      <tr>${IC('رقم الموبايل', d.buyerPhone)}${IC('رقم موبايل 2', d.mobile2)}</tr>
    </table>
    <div class="gs-decl">
      <div class="gs-decl-t"${STY(st, 'declTitle')}>${esc(t.declTitle)}</div>
      <div class="gs-decl-l"${STY(st, 'declLine')}>${esc(t.declLine)}</div>
    </div>
    <table class="gs-items">
      <colgroup><col class="c-idx"><col><col class="c-qty"><col class="c-sum"></colgroup>
      <thead><tr><th>ت</th><th>المادة والتفاصيل</th><th>العدد</th><th>السعر</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
      <tfoot><tr class="gs-total-row"><td colspan="3">المجموع الكلي</td><td class="num">${totalTxt || '&nbsp;'}</td></tr></tfoot>
    </table>
    ${totalWords ? '<div class="gs-words">المجموع الكلي كتابةً: <b class="val">' + esc(totalWords) + '</b></div>' : ''}
    <div class="gs-cl gs-owner-line">من السيد <b class="gs-owner-n">${esc(t.ownerName)}</b> صاحب ${esc(t.officeName)}</div>
    ${CLAUSES(t.__clauses, GOODS_CLAUSES, 'gs-cl')}
  </div>
  <div class="sigs-block gs-sigs">
    ${WROW(d)}
    <div class="sig-row">
      <div class="sig">${PPHOTO(d.buyerPhoto, 'صورة المشتري')}<div class="sig-txt"><div class="sig-name">${V(d.buyerName)}</div><div class="sig-label">اسم المشتري وتوقيعه</div></div></div>
      <div class="sig gs-thumb-sig"><div class="gs-thumb">بصمة الإبهام</div><div class="sig-txt"><div class="sig-label">البصمة</div></div></div>
    </div>
    <div class="gs-editor"><span>حررت من قبل</span><span class="gs-ed-box"${STY(st, 'editorName')}>${esc(t.editorName)}</span>${(d.organizer || '').trim() ? '<span class="gs-org-l">منظم العقد</span><span class="gs-ed-box">' + esc(d.organizer) + '</span>' : ''}</div>
  </div>
</div>${docsHtml}`;
    }
  }
};

/* ================= البرنامج مخصص لمعرض زووم =================
   عقد بيع المواد وحده هو الفعّال — بقية العقود معطّلة بطلب صاحب المعرض.
   لإرجاع أي عقد لاحقاً: احذف اسمه من هذه القائمة فيعود بكل شاشاته وإعداداته */
['car-sale', 'bike-sale', 'car-drive', 'bike-drive', 'estate-sale', 'house-rent']
  .forEach(k => { delete TEMPLATES[k]; });

/* حقل الشهود (اختياري) يُضاف لنموذج كل العقود الفعّالة — يُجمع تلقائياً عبر collectForm
   ويظهر في العقد المطبوع فقط عند تفعيل الشهود من الإعدادات */
Object.keys(TEMPLATES).forEach(k => { TEMPLATES[k].form.push(WITNESS_SECTION); });

/* قسم المستمسكات: آخر أقسام نموذج عقد بيع المواد نهائياً — بعد كل البيانات والشهود */
if (TEMPLATES['goods-sale']) {
  const gf = TEMPLATES['goods-sale'].form;
  const gi = gf.findIndex(s => s.title && s.title.indexOf('المستمسكات') === 0);
  if (gi > -1) gf.push(gf.splice(gi, 1)[0]);
}
