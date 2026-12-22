'use strict';
/* ================= إدارة البيانات =================
   تسجيل الدخول عبر Firebase (حسابات لوحة الإدارة) —
   وكل البيانات والصور تُحفظ محلياً داخل الجهاز */
let DB = { settings: {}, contracts: [], counters: {}, clients: [], vehicles: [], suggest: {} };
let currentType = null;   // نوع العقد الحالي
let currentId = null;     // معرف العقد عند التعديل
let settingsTab = 'goods-sale';
let settingsPicked = null;  // الجوال: العقد المفتوحة إعداداته — null = شاشة اختيار العقد
let saving = false;       // منع الحفظ المزدوج
let uid = null;           // معرف الحساب الحالي (للدخول فقط)

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));

const MONEY_LINK = { price: 1, paid: 1, remaining: 1 }; // حقول مرتبطة بحساب الباقي

/* مجموعات الأطراف: اختيار الاسم يملأ باقي حقول الشخص */
const PARTY_GROUPS = [
  { name: 'sellerName', id: 'sellerId', address: 'sellerAddress', phone: 'sellerPhone' },
  { name: 'buyerName', id: 'buyerId', address: 'buyerAddress', phone: 'buyerPhone' },
  { name: 'ownName', id: 'ownId', address: 'ownAddress', phone: 'ownPhone' },
  { name: 'drvName', id: 'drvId', address: 'drvAddress', phone: 'drvPhone' },
  { name: 'legalOwner', address: 'legalOwnerAddress' },
  { name: 'ownerName', address: 'ownerAddress' }
];
const NAME_TO_GROUP = {};
PARTY_GROUPS.forEach(g => { NAME_TO_GROUP[g.name] = g; });

const VEHICLE_KEYS = ['plateNo', 'plateLetter', 'province', 'vClass', 'chassis', 'engineNo', 'vType', 'vModel', 'vColor', 'annual'];

/* إعادة بناء فهارس العملاء والمركبات والاقتراحات من العقود */
function rebuildIndexes() {
  DB.clients = [];
  DB.vehicles = [];
  DB.suggest = {};
  DB.contracts.slice().sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0))
    .forEach(c => updateIndexes(c.data));
}

/* تحميل كل البيانات من التخزين المحلي داخل الجهاز */
async function loadUserData() {
  const res = await STORE.load();
  DB = {
    settings: res.settings || {},
    contracts: res.contracts || [],
    counters: res.counters || {},
    clients: [], vehicles: [], suggest: {}
  };
  /* بناء فهارس العملاء والمركبات والاقتراحات من العقود المحفوظة سابقاً */
  rebuildIndexes();
  /* ترقيم العقود القديمة التي حُفظت قبل إضافة نظام الترقيم */
  let changed = false;
  DB.contracts.slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).forEach(c => {
    if (!c.no) {
      c.no = (DB.counters[c.type] || 0) + 1;
      DB.counters[c.type] = c.no;
      changed = true;
    } else if (c.no > (DB.counters[c.type] || 0)) {
      DB.counters[c.type] = c.no;
    }
  });
  if (changed) STORE.save();
}

/* إعدادات نموذج معيّن = الافتراضي + تعديلات المستخدم */
/* ============ تخصيص الحقول: إخفاء حقول موجودة وإضافة حقول جديدة — لكل عقد على حدة ============ */
function getFieldPrefs(type) {
  const f = ((DB.settings && DB.settings[type]) || {}).fields || {};
  return {
    hidden: Array.isArray(f.hidden) ? f.hidden : [],
    custom: Array.isArray(f.custom) ? f.custom : []
  };
}
function setFieldPrefs(type, prefs) {
  if (!DB.settings[type]) DB.settings[type] = {};
  DB.settings[type].fields = prefs;
  STORE.save();
}
/* النموذج الفعلي لعقد: الحقول الأصلية بدون المخفية + قسم الحقول المضافة في الآخر */
function effectiveForm(type) {
  const t = TEMPLATES[type];
  const p = getFieldPrefs(type);
  const base = t.form
    .map(sec => ({ title: sec.title, fields: sec.fields.filter(f => p.hidden.indexOf(f.k) === -1) }))
    .filter(sec => sec.fields.length);
  if (p.custom.length) base.push({ title: '✚ حقول إضافية', fields: p.custom.map(c => ({ k: c.k, l: c.l })) });
  return base;
}
/* الحقول المضافة تُطبع في أسفل الورقة (داخل الصفحة الأولى) بقيمها المكتوبة */
function injectCustomPrint(html, type, data) {
  const p = getFieldPrefs(type);
  const rows = p.custom.filter(c => data[c.k]).map(c =>
    '<div class="cf-row"><b>' + esc(c.l) + ':</b> ' + esc(data[c.k]) + '</div>').join('');
  if (!rows) return html;
  const block = '<div class="cf-print" style="position:absolute;right:12mm;left:12mm;bottom:12mm;font-size:11pt;line-height:1.8">' + rows + '</div>';
  return html.replace(/(<div class="sheet\b[^"]*">)/, '$1' + block);
}
/* قسم «تخصيص الحقول» داخل الإعدادات */
function fieldsPanelHTML(type) {
  const t = TEMPLATES[type];
  const p = getFieldPrefs(type);
  const list = t.form.map(sec =>
    '<div class="fv-sec">' + sec.title + '</div>' +
    sec.fields.map(f =>
      '<label class="fv-row"><input type="checkbox" data-fvis="' + f.k + '"' +
      (p.hidden.indexOf(f.k) === -1 ? ' checked' : '') + '><span>' + f.l + '</span></label>').join('')
  ).join('');
  const cust = p.custom.map((c, i) =>
    '<div class="fv-cust"><span>' + escAttr(c.l) + '</span><button class="btn small danger" data-cfdel="' + i + '">&#10006; حذف</button></div>'
  ).join('');
  return '<div class="fv-box"><div class="fv-list">' + list + '</div>' +
    '<div class="fv-add"><div class="fv-cust-h">الحقول المضافة</div>' +
    (cust || '<p class="hint">لا توجد حقول مضافة</p>') +
    '<div class="fv-new"><input type="text" id="fv-newlabel" placeholder="اسم الحقل الجديد، مثل: رقم الدار الأمني">' +
    '<button class="btn small primary" id="btn-add-field">&#10133; إضافة الحقل</button></div></div></div>';
}

function getSettings(type) {
  const t = TEMPLATES[type];
  const s = DB.settings[type] || {};
  const styles = {};
  Object.keys(t.styleDefaults || {}).forEach(k => {
    styles[k] = Object.assign({}, t.styleDefaults[k], (s.styles || {})[k] || {});
  });
  const imgSizes = {};
  (t.slots || []).forEach(sl => {
    imgSizes[sl.id] = Object.assign({ w: sl.w, h: sl.h, x: sl.x || 0, y: sl.y || 0 }, (s.imgSizes || {})[sl.id] || {});
  });
  /* أنماط مجموعات نصوص جسم العقد (البنود، الملاحظات…) = الافتراضي + تعديلات المستخدم */
  const bodyStyles = {};
  (t.bodyStyles || []).forEach(g => {
    bodyStyles[g.k] = Object.assign({}, g.def, (s.bodyStyles || {})[g.k] || {});
  });
  /* الإزاحة العمودية للعقد في الورقة (مم) */
  bodyStyles._offsetY = (s.bodyStyles && s.bodyStyles._offsetY) || 0;
  /* حجم الصورة الشخصية (مم) — للعقود التي تدعمه (عقد بيع المواد) */
  bodyStyles._photoSize = (s.bodyStyles && s.bodyStyles._photoSize) || 0;
  /* بنود العقد: المخصصة من المستخدم أو الافتراضية — تُمرَّر للعرض عبر النصوص */
  const texts = Object.assign({}, t.defaults, s.texts || {});
  texts.__clauses = (s.clauses && s.clauses.length) ? s.clauses : null;
  /* العلامة المائية: خاصة بهذا العقد وحده — لكل عقد علامته المستقلة */
  const wm = s.watermark || {};
  return {
    texts: texts,
    /* الصور الافتراضية المرفقة مع البرنامج + ما رفعه المستخدم فوقها */
    images: Object.assign({}, t.defaultImages || {}, s.images || {}),
    styles: styles,
    imgSizes: imgSizes,
    bodyStyles: bodyStyles,
    clauses: (s.clauses && s.clauses.length) ? s.clauses : (t.clausesDef || []),
    watermark: {
      image: wm.image || '',
      opacity: wm.opacity != null ? wm.opacity : 0.12,
      enabled: wm.enabled !== false
    }
  };
}

/* ================= الشهود: خيار خاص بكل عقد على حدة =================
   يُحفظ داخل إعدادات العقد نفسه (مثل العلامة المائية تماماً) — فتفعيله
   في عقد لا يمسّ بقية العقود إطلاقاً */
function getWitnesses(type) {
  const s = (DB.settings && DB.settings[type]) || {};
  return s.witnesses === true;
}
function setWitnesses(type, on) {
  if (!DB.settings[type]) DB.settings[type] = {};
  DB.settings[type].witnesses = !!on;
  STORE.save();
}

/* ترحيل: خيار الشهود العام القديم يُنسخ لكل عقد ثم يُحذف من العام —
   فلا يتغيّر شيء عند المستخدم بعد التحديث، ثم يصير لكل عقد خياره */
function migrateGlobalWitnesses() {
  const o = DB.settings && DB.settings.__opts;
  if (!o || !('witnesses' in o)) return;
  const on = !!o.witnesses;
  Object.keys(TEMPLATES).forEach(k => {
    if (!DB.settings[k]) DB.settings[k] = {};
    if (DB.settings[k].witnesses === undefined) DB.settings[k].witnesses = on;
  });
  delete o.witnesses;
  STORE.save();
}

/* العلامة المائية: تُحفظ داخل إعدادات العقد نفسه — لكل عقد علامة مخصّصة */
function setWatermark(type, mut) {
  if (!DB.settings[type]) DB.settings[type] = {};
  if (!DB.settings[type].watermark) DB.settings[type].watermark = {};
  mut(DB.settings[type].watermark);
  STORE.save();
}

/* ترحيل: العلامة المائية العامة القديمة (إن وُجدت) تُنسخ لكل عقد ثم تُحذف من العام */
function migrateGlobalWatermark() {
  const o = DB.settings && DB.settings.__opts;
  if (!o || !o.watermark || !o.watermark.image) return;
  Object.keys(TEMPLATES).forEach(k => {
    if (!DB.settings[k]) DB.settings[k] = {};
    if (!DB.settings[k].watermark || !DB.settings[k].watermark.image) {
      DB.settings[k].watermark = Object.assign({}, o.watermark);
    }
  });
  delete o.watermark;
  STORE.save();
}

/* ================= أدوات مساعدة ================= */
const AR_DAYS = ['الاحد', 'الاثنين', 'الثلاثاء', 'الاربعاء', 'الخميس', 'الجمعة', 'السبت'];

/* التاريخ بصيغة النموذج الأصلي: يوم-شهر-سنة مثل 06-07-2026 */
function nowDate() {
  const n = new Date();
  return String(n.getDate()).padStart(2, '0') + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + n.getFullYear();
}
function nowTime() {
  const n = new Date();
  let h = n.getHours() % 12; if (h === 0) h = 12;
  return String(h).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
}
function nowAmPm() { return new Date().getHours() < 12 ? 'ص' : 'م'; }
function nowDay() { return AR_DAYS[new Date().getDay()]; }

function autoValue(kind) {
  if (kind === 'date') return nowDate();
  if (kind === 'time') return nowTime();
  if (kind === 'ampm') return nowAmPm();
  if (kind === 'day') return nowDay();
  return '';
}

function escAttr(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/* الأرقام العربية (كيبورد الهاتف) تُحوَّل لإنجليزية عبر normDigits من templates.js */
function rawDigits(s) { return normDigits(s).replace(/[,٬\s]/g, ''); }
function isDigits(s) { return /^\d+$/.test(s); }

/* نافذة تأكيد داخلية — بديل احترافي عن confirm() الأصلية التي تعطّل الكتابة بالحقول في Electron */
function confirmDialog(msg) {
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'confirm-overlay no-print';
    ov.innerHTML = `
      <div class="confirm-box">
        <div class="confirm-icon">&#9888;&#65039;</div>
        <div class="confirm-msg">${escAttr(msg)}</div>
        <div class="confirm-btns">
          <button class="btn danger big" data-cf="yes">نعم</button>
          <button class="btn ghost big" data-cf="no">إلغاء</button>
        </div>
      </div>`;
    document.body.appendChild(ov);
    const done = v => {
      document.removeEventListener('keydown', onKey);
      ov.remove();
      resolve(v);
    };
    const onKey = e => {
      if (e.key === 'Escape') done(false);
      if (e.key === 'Enter') done(true);
    };
    document.addEventListener('keydown', onKey);
    ov.querySelector('[data-cf=yes]').addEventListener('click', () => done(true));
    ov.querySelector('[data-cf=no]').addEventListener('click', () => done(false));
    ov.addEventListener('mousedown', e => { if (e.target === ov) done(false); });
    ov.querySelector('[data-cf=no]').focus();
  });
}

/* ================= الطباعة الذكية =================
   أول ضغطة طباعة: تظهر قائمة الطابعات وتُحفظ المختارة على هذا الجهاز —
   وبعدها كل طباعة تتم مباشرة (صامتة) بدون أي نافذة اختيار.
   الطابعة تُغيّر أو تُمسح من قسم الطابعة في الإعدادات */
function pickPrinterDialog() {
  return new Promise(resolve => {
    window.api.printers().catch(() => []).then(printers => {
      if (!printers || !printers.length) { resolve(''); return; } // لا طابعات → نافذة النظام
      const ov = document.createElement('div');
      ov.className = 'confirm-overlay no-print';
      ov.innerHTML = `
        <div class="confirm-box printer-box">
          <div class="confirm-icon">&#128424;</div>
          <div class="confirm-msg">اختر الطابعة — تُحفظ مرة واحدة وتصبح الطباعة مباشرة دائماً</div>
          <div class="printer-list">
            ${printers.map(p => `<button type="button" class="printer-item${p.isDefault ? ' def' : ''}" data-name="${escAttr(p.name)}">
              <b>&#128424; ${escAttr(p.displayName || p.name)}</b>${p.isDefault ? '<span>طابعة النظام الافتراضية</span>' : ''}
            </button>`).join('')}
          </div>
          <div class="confirm-btns"><button class="btn ghost big" data-cf="no">إلغاء</button></div>
        </div>`;
      document.body.appendChild(ov);
      const done = v => { ov.remove(); resolve(v); };
      ov.querySelectorAll('.printer-item').forEach(b => b.addEventListener('click', () => done(b.dataset.name)));
      ov.querySelector('[data-cf=no]').addEventListener('click', () => done(null));
      ov.addEventListener('mousedown', e => { if (e.target === ov) done(null); });
    });
  });
}

/* اختيار عدد النسخ قبل الطباعة — نافذة داخلية بسيطة */
function askCopies() {
  return new Promise(resolve => {
    let n = 1;
    const ov = document.createElement('div');
    ov.className = 'confirm-overlay no-print';
    ov.innerHTML = `
      <div class="confirm-box copies-box">
        <div class="confirm-icon">&#128424;&#65039;</div>
        <div class="confirm-msg">كم نسخة تريد طباعتها؟</div>
        <div class="copies-row">
          <button type="button" class="copies-btn" data-cp="-">&#8722;</button>
          <input type="number" id="cp-n" min="1" max="20" value="1" inputmode="numeric">
          <button type="button" class="copies-btn" data-cp="+">&#43;</button>
        </div>
        <div class="confirm-btns">
          <button class="btn primary big" data-cp="ok">&#128424;&#65039; طباعة</button>
          <button class="btn ghost big" data-cp="cancel">إلغاء</button>
        </div>
      </div>`;
    document.body.appendChild(ov);
    const inp = ov.querySelector('#cp-n');
    const clamp = () => { n = Math.max(1, Math.min(20, parseInt(inp.value, 10) || 1)); inp.value = n; };
    const done = v => { document.removeEventListener('keydown', onKey); ov.remove(); resolve(v); };
    const onKey = e => { if (e.key === 'Enter') { clamp(); done(n); } if (e.key === 'Escape') done(null); };
    document.addEventListener('keydown', onKey);
    inp.addEventListener('input', clamp);
    ov.querySelector('[data-cp="-"]').addEventListener('click', () => { inp.value = Math.max(1, (parseInt(inp.value, 10) || 1) - 1); clamp(); });
    ov.querySelector('[data-cp="+"]').addEventListener('click', () => { inp.value = Math.min(20, (parseInt(inp.value, 10) || 1) + 1); clamp(); });
    ov.querySelector('[data-cp="ok"]').addEventListener('click', () => { clamp(); done(n); });
    ov.querySelector('[data-cp="cancel"]').addEventListener('click', () => done(null));
    ov.addEventListener('mousedown', e => { if (e.target === ov) done(null); });
    setTimeout(() => { inp.focus(); inp.select(); }, 50);
  });
}

async function doPrint() {
  /* أندرويد: الطباعة عبر نظام الطباعة الأصلي (يختار المستخدم عدد النسخ من واجهة أندرويد) */
  if (!window.api && window.AndroidPrint && window.AndroidPrint.print) {
    window.AndroidPrint.print();
    return;
  }
  if (!window.api) { window.print(); return; }

  /* عدد النسخ */
  const copies = await askCopies();
  if (copies === null) return; // ألغى المستخدم

  if (!window.api.printers) { window.api.print({ copies: copies }); return; }
  let name = localStorage.getItem('printerName') || '';
  if (!name) {
    const picked = await pickPrinterDialog();
    if (picked === null) return;                       // ألغى المستخدم
    if (picked === '') { window.api.print({ copies: copies }); return; } // لا طابعات → نافذة النظام
    name = picked;
    localStorage.setItem('printerName', name);
    toast('حُفظت الطابعة «' + name + '» — الطباعة القادمة مباشرة ✓');
  }
  const ok = await window.api.print({ deviceName: name, copies: copies });
  if (ok) { toast('تمت طباعة ' + copies + ' نسخة على: ' + name + ' ✓'); return; }
  /* الطابعة المحفوظة غير متاحة (مفصولة مثلاً) — يُعاد الاختيار */
  toast('تعذرت الطباعة على «' + name + '» — اختر طابعة أخرى', false);
  const again = await pickPrinterDialog();
  if (again) {
    localStorage.setItem('printerName', again);
    const ok2 = await window.api.print({ deviceName: again, copies: copies });
    toast(ok2 ? 'تمت طباعة ' + copies + ' نسخة على: ' + again + ' ✓' : 'تعذرت الطباعة — تحقق من اتصال الطابعة', !!ok2);
  }
}

let toastTimer = null;
function toast(msg, ok) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = 'show ' + (ok === false ? 'err' : 'ok');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, 2600);
}

/* ================= واجهة الجوال =================
   على الهاتف: أكشن بار ثابت + قائمة جانبية لكل الأقسام —
   لا تؤثر إطلاقاً على نسخة الحاسبة */
const IS_MOBILE = !window.api;

function setMobileActions(items) {
  const bar = $('#mob-actions');
  if (!bar) return;
  bar.innerHTML = (items || []).map(it =>
    `<button class="mob-act ${it.cls}" id="${it.id}" title="${it.l}">${it.ico}</button>`).join('');
}

/* زر الرجوع في الهاتف: يغلق النوافذ المفتوحة أولاً، ثم يرجع للواجهة الرئيسية —
   ولا يخرج من التطبيق إلا إذا كان المستخدم على الرئيسية نفسها */
window.appBack = function () {
  try {
    const pick = document.querySelector('.sheet-pick');
    if (pick) { pick.remove(); return true; }
    const cam = document.querySelector('.cam-overlay');
    if (cam) {
      const b = cam.querySelector('#cam-close');
      if (b) b.click(); else cam.remove();
      return true;
    }
    const conf = document.querySelector('.confirm-overlay');
    if (conf) {
      const no = conf.querySelector('[data-cf=no]');
      if (no) no.click(); else conf.remove();
      return true;
    }
    const drawer = $('#mob-drawer');
    if (drawer && !drawer.hidden) {
      const bd = drawer.querySelector('.drawer-backdrop');
      if (bd) bd.click();
      return true;
    }
    const home = $('#screen-home');
    if (home && home.hidden && uid) {
      /* المعاينة ترجع خطوة (للنموذج إن كانت مسودة) — وبقية الشاشات للرئيسية */
      const pv = $('#screen-preview');
      if (pv && !pv.hidden) {
        const b = $('#btn-pv-back');
        if (b) { b.click(); return true; }
      }
      /* إعدادات عقد مفتوحة → الرجوع لقائمة العقود لا للرئيسية */
      const st = $('#screen-settings');
      if (st && !st.hidden && settingsPicked) {
        settingsPicked = null;
        renderSettings();
        window.scrollTo(0, 0);
        return true;
      }
      renderHome();
      showScreen('home');
      return true;
    }
  } catch (e) { /* يسمح بالخروج الافتراضي */ }
  return false;
};

/* المعاينة: تُظهر ورقة A4 كاملة تُلائم الشاشة (عرضاً وارتفاعاً) — بلا أي قطع
   ولا إزاحة ولا حاجة للتمرير، على الحاسبة والجوال معاً.
   نستخدم zoom (وليس transform) لأنه يُصغّر صندوق الورقة فعلياً فلا تحدث
   إزاحة أفقية مع اتجاه العربية RTL ولا يُقص أي جزء من الورقة */
function fitMobilePreview() {
  const scr = $('#screen-preview');
  if (!scr || scr.hidden) return;
  const holder = scr.querySelector('.paper-holder');
  const sheets = Array.from(scr.querySelectorAll('.sheet'));
  const sheet = sheets[0];
  const area = scr.querySelector('.paper-area');
  if (!holder || !sheet || !area) return;
  const A4W = 794; // عرض A4 بالبكسل @96dpi (210مم)
  /* قياس الأبعاد الطبيعية للورقة قبل التصغير */
  sheets.forEach(s => { s.style.zoom = ''; s.style.transform = 'none'; });
  const sheetH = sheet.offsetHeight || 1119;
  const availW = Math.max(240, area.clientWidth - (IS_MOBILE ? 16 : 44));
  const topY = area.getBoundingClientRect().top;
  const availH = Math.max(320, window.innerHeight - topY - (IS_MOBILE ? 16 : 30));
  /* التصغير حتى تظهر الورقة كاملة (عرضاً وارتفاعاً) — وبحد أقصى الحجم الطبيعي.
     مع ورقة المستمسكات الثانية: نفس التصغير يُطبق على كل الأوراق وتُقرأ بالتمرير */
  const scale = Math.min(1, availW / A4W, availH / sheetH);
  sheets.forEach(s => { s.style.zoom = scale; });   // يتقلص صندوق كل ورقة كاملاً
  holder.style.width = '';               // الحاوية تلتف حول الورقة المصغّرة تلقائياً
  holder.style.height = '';
  holder.style.overflow = 'visible';
  holder.style.margin = '0 auto';
}

function initMobileUI() {
  /* ملاءمة المعاينة عند تغيير حجم النافذة — على الحاسبة والجوال معاً */
  window.addEventListener('resize', () => fitMobilePreview());
  if (!IS_MOBILE) return;
  document.body.classList.add('mobile');
  const btn = $('#mob-menu-btn');
  const drawer = $('#mob-drawer');
  if (!btn || !drawer) return;
  const open = () => {
    drawer.hidden = false;
    requestAnimationFrame(() => drawer.classList.add('open'));
  };
  const close = () => {
    drawer.classList.remove('open');
    setTimeout(() => { drawer.hidden = true; }, 220);
  };
  btn.addEventListener('click', open);
  drawer.querySelector('.drawer-backdrop').addEventListener('click', close);
  window.addEventListener('resize', () => fitMobilePreview());
  /* زر المعاينة العائم في الإعدادات: ربط مفوَّض يعمل دائماً مهما أُعيد رسم الشاشة */
  document.addEventListener('click', e => {
    if (e.target && e.target.closest && e.target.closest('#btn-msp')) {
      openMobileSettingsPreview();
    }
  });
  $$('#mob-drawer .drawer-item[data-nav]').forEach(b => b.addEventListener('click', async () => {
    close();
    const n = b.dataset.nav;
    if (!dataLoaded) { toast('جارٍ تحميل بياناتك…'); await dataReady; }
    if (n === 'home') renderHome();
    if (n === 'archive') renderArchive('');
    if (n === 'stats') renderStats();
    /* الإعدادات تبدأ دائماً من قائمة اختيار العقد */
    if (n === 'settings') { settingsPicked = null; renderSettings(); }
    showScreen(n);
  }));
  $('#drawer-logout').addEventListener('click', async () => {
    close();
    if (await confirmDialog('تسجيل الخروج من الحساب؟')) {
      appStarted = false;
      clearSession();       // خروج متعمّد: لا دخول تلقائي بعده
      await FB.signOut();
    }
  });
}

/* ================= التنقل ================= */
function showScreen(name) {
  hideSuggest();
  /* حماية قاطعة: ما دام هناك حساب مسجّل، لا يجوز لطبقة المصادقة أن تغطّي الواجهة */
  if (uid) {
    const gate = document.getElementById('auth-gate');
    const shell = document.getElementById('app-shell');
    if (gate && !gate.hidden) gate.hidden = true;
    if (shell && shell.hidden) shell.hidden = false;
  }
  $$('.screen').forEach(s => s.hidden = true);
  $('#screen-' + name).hidden = false;
  $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.nav === name));
  /* الجوال: أيقونات الأكشن بار تخص شاشة النموذج فقط */
  if (IS_MOBILE && name !== 'form') setMobileActions([]);
  window.scrollTo(0, 0);
}

/* ================= بوابة الإعدادات المخفية =================
   الإعدادات لا تظهر للموظفين: زرّها مخفي في الحاسبة والجوال معاً —
   والنقر على اسم البرنامج (أعلى الشاشة أو رأس القائمة الجانبية بالجوال)
   10 مرات متتالية يُظهرها لهذه الجلسة فقط، وتعود مخفية عند إعادة الفتح */
let settingsUnlocked = false;

function setSettingsVisibility(on) {
  $$('#topbar .nav-btn[data-nav="settings"], #mob-drawer .drawer-item[data-nav="settings"]')
    .forEach(b => { b.hidden = !on; });
}

function initSettingsGate() {
  setSettingsVisibility(false);
  let taps = 0, lastTap = 0;
  const onTap = async () => {
    if (settingsUnlocked) return;
    const now = Date.now();
    if (now - lastTap > 2500) taps = 0;   // توقّف طويل بين النقرات يُصفّر العد
    lastTap = now;
    taps++;
    if (taps >= 10) {
      settingsUnlocked = true;
      setSettingsVisibility(true);
      toast('تم إظهار الإعدادات ✓');
      if (!dataLoaded) await dataReady;
      settingsPicked = null;
      renderSettings();
      showScreen('settings');
    } else if (taps >= 7) {
      toast('بقيت ' + (10 - taps) + ' نقرات لإظهار الإعدادات');
    }
  };
  /* أهداف النقر: زر «الرئيسية» (حاسبة وجوال) + اسم البرنامج + رأس القائمة الجانبية */
  [
    '#topbar .nav-btn[data-nav="home"]',
    '#mob-drawer .drawer-item[data-nav="home"]',
    '#topbar .brand',
    '#mob-drawer .drawer-head'
  ].forEach(sel => {
    const el = document.querySelector(sel);
    if (el) { el.style.cursor = 'pointer'; el.addEventListener('click', onTap); }
  });
}

/* ================= الشاشة الرئيسية ================= */
function renderHome() {
  const cards = Object.keys(TEMPLATES).map(id => {
    const t = TEMPLATES[id];
    return `
      <div class="card ${t.accent}" data-type="${id}">
        <div class="card-icon">${t.icon}</div>
        <div class="card-title">${t.title}</div>
        <div class="card-desc">${t.desc}</div>
        <div class="card-go">إنشاء عقد جديد +</div>
      </div>`;
  }).join('');
  $('#screen-home').innerHTML = `
    <div class="home-hero">
      <h1>اختر نوع العقد</h1>
      <p>اضغط على البطاقة لفتح نموذج تعبئة البيانات ثم عايِن واحفظ واطبع</p>
    </div>
    <div class="cards-grid">${cards}</div>`;
  $$('#screen-home .card').forEach(c => c.addEventListener('click', async () => {
    /* حماية: لا يُفتح عقد جديد قبل اكتمال تحميل البيانات (يضمن صحة الترقيم والاقتراحات) */
    if (!dataLoaded) {
      toast('جارٍ تحميل بياناتك…');
      await dataReady;
    }
    openForm(c.dataset.type);
  }));
}

/* ================= نموذج التعبئة ================= */
let formPhotos = {}; // صور الأطراف المرفوعة في النموذج الحالي

function openForm(type, contract) {
  currentType = type;
  currentId = contract && contract.id ? contract.id : null;
  const t = TEMPLATES[type];
  const form = effectiveForm(type);
  const data = contract ? (contract.data || {}) : {};
  /* تهيئة صور الأطراف من العقد المفتوح */
  formPhotos = {};
  form.forEach(sec => sec.fields.forEach(f => {
    if (f.t === 'photo' && data[f.k]) formPhotos[f.k] = data[f.k];
  }));

  const sections = form.map(sec => {
    const fields = sec.fields.map(f => {
      const val = contract
        ? (data[f.k] != null ? data[f.k] : (f.auto ? autoValue(f.auto) : ''))
        : (f.auto ? autoValue(f.auto) : (f.t === 'select' ? f.options[0] : ''));
      const span = f.w ? ' style="grid-column: span ' + f.w + '"' : '';
      if (f.t === 'area') {
        return `<label class="fld"${span}><span>${f.l}</span><textarea id="f_${f.k}" rows="2">${escAttr(val)}</textarea></label>`;
      }
      if (f.t === 'ampm') {
        return `<label class="fld"${span}><span>${f.l}</span>
          <select id="f_${f.k}">
            <option value="ص"${val === 'ص' ? ' selected' : ''}>ص</option>
            <option value="م"${val === 'م' ? ' selected' : ''}>م</option>
          </select></label>`;
      }
      if (f.t === 'select') {
        const base = f.options;
        /* قيمة قديمة غير موجودة بالخيارات (مثل «دولار» قبل تحديثها) تُعرض كخيار إضافي */
        const list = val && base.indexOf(val) === -1 ? base.concat(val) : base;
        /* القوائم الطويلة (رمز اللوحة، المحافظة): قائمة منسدلة ببحث وسكرول —
           مثل حقل «اختر الحرف» في استمارة التسجيل الرسمية تماماً */
        if (base.length > 8) {
          return `<label class="fld"${span}><span>${f.l}</span>
            <div class="combo">
              <input type="text" id="f_${f.k}" value="${escAttr(val)}" placeholder="اختر أو اكتب للبحث…" autocomplete="off" data-combo="${f.k}" data-options="${escAttr(JSON.stringify(list))}">
              <span class="combo-arrow">&#9662;</span>
              <div class="combo-list" hidden></div>
            </div></label>`;
        }
        const opts = list.map(o => `<option value="${escAttr(o)}"${val === o ? ' selected' : ''}>${o === '' ? '— بدون —' : escAttr(o)}</option>`).join('');
        return `<label class="fld"${span}><span>${f.l}</span><select id="f_${f.k}">${opts}</select></label>`;
      }
      if (f.t === 'photo') {
        const src = formPhotos[f.k];
        return `<div class="fld photo-fld${f.doc ? ' doc-fld' : ''}"${span}><span>${f.l}</span>
          <div class="pf-box" id="pfbox_${f.k}">${src ? '<img src="' + src + '">' : '<span class="pf-empty">لا توجد صورة</span>'}</div>
          <div class="pf-btns">
            <button type="button" class="btn small primary" data-camera="${f.k}" title="فتح كاميرا الجهاز والتقاط الصورة مباشرة">&#128247; كاميرا</button>
            <label class="btn small" title="رفع صورة من ملف">&#128228; ملف<input type="file" accept="image/*" data-photo="${f.k}" hidden></label>
            <button type="button" class="btn small" data-editphoto="${f.k}"${src ? '' : ' hidden'} title="تعديل الصورة الحالية">&#9998; تعديل</button>
            <button type="button" class="btn small danger" data-rmphoto="${f.k}"${src ? '' : ' hidden'}>&#10006; إزالة</button>
          </div>
        </div>`;
      }
      if (f.t === 'items') {
        return itemsEditorHTML(f, Array.isArray(val) ? val : []);
      }
      if (f.money) {
        return `<label class="fld"${span}><span>${f.l}</span>
          <input type="text" id="f_${f.k}" class="money" inputmode="numeric" value="${escAttr(val)}" autocomplete="off"${f.ro ? ' readonly' : ''}>
          <span class="money-words" id="w_${f.k}"></span></label>`;
      }
      const auto = f.auto ? ' data-auto="1"' : '';
      const latin = f.latin ? ' data-latin="1"' : '';
      const ph = f.ph ? ' placeholder="' + escAttr(f.ph) + '"' : '';
      /* حقول الهوية: تظهر كلمة «وطنية» تحت الحقل عند كتابة رقم البطاقة الوطنية (12 رقماً) */
      const idw = f.k.endsWith('Id') ? `<span class="money-words" id="w_${f.k}"></span>` : '';
      return `<label class="fld"${span}><span>${f.l}</span><input type="text" id="f_${f.k}" data-key="${f.k}"${auto}${latin}${ph} value="${escAttr(val)}" autocomplete="off">${idw}</label>`;
    }).join('');
    return `<div class="form-section"><h3>${sec.title}</h3><div class="fields-grid">${fields}</div></div>`;
  }).join('');

  $('#screen-form').innerHTML = `
    <div class="form-head">
      <button class="btn ghost" id="btn-form-back">&#8594; رجوع</button>
      <h2>${t.icon} ${t.title} ${currentId ? '<span class="edit-badge">تعديل</span>' : ''}</h2>
    </div>
    <div class="form-body">${sections}</div>
    <div class="form-actions">
      <button class="btn big" id="btn-preview">&#128065; معاينة</button>
      <button class="btn primary big" id="btn-save">&#128190; حفظ</button>
      <button class="btn success big" id="btn-print">&#128424; طباعة</button>
    </div>`;

  $('#btn-form-back').addEventListener('click', () => showScreen('home'));
  /* معاينة فقط — لا تحفظ العقد. رقم العقد المعروض هو الرقم المتوقع عند الحفظ */
  $('#btn-preview').addEventListener('click', () => {
    const draftNo = currentId
      ? (DB.contracts.find(c => c.id === currentId) || {}).no
      : (DB.counters[currentType] || 0) + 1;
    openPreview({ id: currentId, type: currentType, data: collectForm(), no: draftNo }, true);
  });
  $('#btn-save').addEventListener('click', async () => { await saveContract(); });
  $('#btn-print').addEventListener('click', async () => {
    const c = await saveContract();
    if (!c) return;
    openPreview(c, false);
    /* الحاسبة: تفتح الطابعة مباشرة بعد رسم العقد —
       الجوال: تبقى المعاينة داخل التطبيق، والطباعة من أيقونتها داخل المعاينة */
    if (!IS_MOBILE) setTimeout(() => doPrint(), 450);
  });

  /* عند فتح عقد محفوظ لا نستبدل ملاحظته — وعند عقد جديد تبدأ التوليد التلقائي */
  autoNoteLast = '';
  paidWarnOn = false;
  /* إصلاح ذاتي: أي ملاحظة قديمة رقمها ملتصق بالعملة (84,500دينار) تُفصل بفراغ */
  const notesFix = $('#f_notes');
  if (notesFix && /\d(دينار|دولار)/.test(notesFix.value)) {
    notesFix.value = notesFix.value.replace(/(\d)(دينار|دولار)/g, '$1 $2');
  }
  wireCombos();
  wireLatinFields();
  wireIdFields();
  wireMoneyFields();
  wireItemsEditor();
  wireSuggest();
  wireArrowNav();
  wirePartyPhotos();
  /* الجوال: معاينة وحفظ وطباعة أيقونات ملونة صغيرة في الأكشن بار */
  if (IS_MOBILE) {
    setMobileActions([
      { id: 'ma-preview', ico: '&#128065;&#65039;', cls: 'ma-blue', l: 'معاينة' },
      { id: 'ma-save', ico: '&#128190;', cls: 'ma-green', l: 'حفظ' },
      { id: 'ma-print', ico: '&#128424;&#65039;', cls: 'ma-orange', l: 'طباعة' }
    ]);
    $('#ma-preview').addEventListener('click', () => $('#btn-preview').click());
    $('#ma-save').addEventListener('click', () => $('#btn-save').click());
    $('#ma-print').addEventListener('click', () => $('#btn-print').click());
  }
  showScreen('form');
}


/* ================= القائمة المنسدلة بالبحث والسكرول =================
   مثل حقل «اختر الحرف» في استمارة التسجيل الرسمية (ter.moi.gov.iq):
   اضغط فتنفتح القائمة كاملة وتتصفحها بالسكرول، أو اكتب حرفاً فتُفلتر فوراً —
   بالعربي أو الإنجليزي. تُطبق تلقائياً على القوائم الطويلة (رمز اللوحة والمحافظة) */
function wireCombos() {
  const norm = s => String(s == null ? '' : s).toLowerCase()
    .replace(/[أإآ]/g, 'ا').replace(/هـ/g, 'ه').replace(/\s|-/g, '');
  $$('#screen-form input[data-combo]').forEach(inp => {
    const wrap = inp.closest('.combo');
    const listEl = wrap.querySelector('.combo-list');
    let options = [];
    try { options = JSON.parse(inp.dataset.options || '[]'); } catch (e) { /* تجاهل */ }
    let active = -1;
    let shown = [];
    /* تحديث خيارات القائمة من الخارج (تبديل طريقة رمز اللوحة) بلا إعادة رسم الحقل */
    inp.reloadCombo = () => {
      try { options = JSON.parse(inp.dataset.options || '[]'); } catch (e) { options = []; }
      if (!listEl.hidden) render(inp.value);
    };

    const close = () => { listEl.hidden = true; active = -1; };
    const render = filter => {
      const q = norm(filter);
      shown = options.filter(o => o !== '' && (!q || norm(o).indexOf(q) > -1));
      const blank = options.indexOf('') > -1 && !q
        ? '<div class="combo-item combo-blank" data-v="">— بدون —</div>' : '';
      listEl.innerHTML = blank + shown.map((o, i) =>
        `<div class="combo-item${o === inp.value ? ' selected' : ''}" data-i="${i}" data-v="${escAttr(o)}">${escAttr(o)}</div>`).join('');
      listEl.hidden = false;
      active = -1;
      /* الاختيار الحالي يظهر أمامك مباشرة عند الفتح */
      const cur = listEl.querySelector('.combo-item.selected');
      if (cur) cur.scrollIntoView({ block: 'nearest' });
    };
    const pick = v => {
      inp.value = v;
      close();
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    };

    /* الضغط أو التركيز يفتح القائمة كاملة — والكتابة تفلترها */
    inp.addEventListener('focus', () => render(''));
    inp.addEventListener('click', () => { if (listEl.hidden) render(''); });
    inp.addEventListener('input', () => render(inp.value));
    wrap.querySelector('.combo-arrow').addEventListener('mousedown', e => {
      e.preventDefault();
      if (listEl.hidden) { inp.focus(); render(''); } else close();
    });
    /* اختيار بالفأرة/اللمس — mousedown حتى لا يسبقه فقدان التركيز */
    listEl.addEventListener('mousedown', e => {
      const it = e.target.closest('.combo-item');
      if (it) { e.preventDefault(); pick(it.dataset.v); }
    });
    /* أسهم لوحة المفاتيح داخل القائمة + Enter للاختيار + Esc للإغلاق */
    inp.addEventListener('keydown', e => {
      if (listEl.hidden && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        render(inp.value); e.preventDefault(); return;
      }
      if (listEl.hidden) return;
      const items = Array.from(listEl.querySelectorAll('.combo-item'));
      if (!items.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        active = e.key === 'ArrowDown'
          ? Math.min(items.length - 1, active + 1)
          : Math.max(0, active - 1);
        items.forEach((el, i) => el.classList.toggle('active', i === active));
        items[active].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (active > -1) pick(items[active].dataset.v);
        else if (items.length === 1 || (items.length === 2 && items[0].classList.contains('combo-blank'))) {
          pick(items[items.length - 1].dataset.v); // نتيجة وحيدة = اختيار مباشر
        } else close();
      } else if (e.key === 'Escape') { close(); }
    });
    /* النقر خارج القائمة يغلقها */
    document.addEventListener('mousedown', e => {
      if (!wrap.contains(e.target)) close();
    });
  });
}

/* حقول الهوية: 12 رقماً = بطاقة وطنية — كلمة «وطنية» تظهر تحت الحقل
   (مثل كتابة المبلغ) وتُطبع بجانب الرقم في العقد تلقائياً */
function wireIdFields() {
  $$('#screen-form input[data-key$="Id"]').forEach(inp => {
    const w = $('#w_' + inp.dataset.key);
    if (!w) return;
    const upd = () => {
      w.textContent = /^\d{12}$/.test(inp.value.replace(/\s/g, '')) ? 'وطنية' : '';
    };
    inp.addEventListener('input', upd);
    upd();
  });
}

/* حقول إنجليزية فقط (مثل رقم الشاصي): كيبورد إنجليزي تلقائي —
   من يكتب بالكيبورد العربي يتحول الحرف إلى الحرف الإنجليزي الموجود على نفس الزر
   (ش = A، س = S، ي = D…) وكأن الكيبورد انقلب إنجليزياً بأحرف كبيرة،
   وبمجرد الانتقال لأي حقل آخر يرجع الكيبورد طبيعياً لأن التحويل خاص بهذا الحقل */
const AR_KEY_TO_EN = {
  'ض': 'Q', 'ص': 'W', 'ث': 'E', 'ق': 'R', 'ف': 'T', 'غ': 'Y', 'ع': 'U', 'ه': 'I', 'خ': 'O', 'ح': 'P',
  'ش': 'A', 'س': 'S', 'ي': 'D', 'ب': 'F', 'ل': 'G', 'ا': 'H', 'أ': 'H', 'إ': 'H', 'آ': 'H', 'ت': 'J', 'ن': 'K', 'م': 'L',
  'ئ': 'Z', 'ء': 'X', 'ؤ': 'C', 'ر': 'V', 'ى': 'N', 'ة': 'M'
};

function latinClean(s) {
  return String(s == null ? '' : s)
    .replace(/ل[اأإآ]/g, 'B')                                  /* زر B على الكيبورد العربي = لا */
    .replace(/[ءآأإئابةتثحخذرزسشصضطظعغفقكلمنهوىي]/g, c => AR_KEY_TO_EN[c] || '')
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .toUpperCase()
    .replace(/[^A-Z0-9\- ]/g, '');
}

function wireLatinFields() {
  $$('#screen-form input[data-latin]').forEach(input => {
    input.addEventListener('input', () => {
      const before = input.value;
      const clean = latinClean(before);
      if (clean === before) return;
      const pos = input.selectionStart;
      const cleanHead = latinClean(before.slice(0, pos));
      input.value = clean;
      input.setSelectionRange(cleanHead.length, cleanHead.length);
    });
  });
}

/* صور الأطراف داخل النموذج: كاميرا + ملف + تعديل + إزالة */
function wirePartyPhotos() {
  /* كاميرا: كشف تلقائي لكاميرات الجهاز (لابتوب أو USB) وفتح البث مباشرة */
  $$('#screen-form [data-camera]').forEach(b => b.addEventListener('click', () => {
    openPhotoStudio(b.dataset.camera, 'camera');
  }));
  /* ملف: تمر الصورة عبر المحرر لتصحيحها قبل الاعتماد */
  $$('#screen-form input[data-photo]').forEach(inp => inp.addEventListener('change', () => {
    const file = inp.files[0];
    if (!file) return;
    const k = inp.dataset.photo;
    const reader = new FileReader();
    reader.onload = () => { openPhotoStudio(k, 'edit', reader.result); };
    reader.onerror = () => toast('تعذر قراءة الملف', false);
    reader.readAsDataURL(file);
    inp.value = '';
  }));
  /* تعديل الصورة الحالية */
  $$('#screen-form [data-editphoto]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.editphoto;
    if (formPhotos[k]) openPhotoStudio(k, 'edit', formPhotos[k]);
  }));
  $$('#screen-form [data-rmphoto]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.rmphoto;
    delete formPhotos[k];
    const box = $('#pfbox_' + k);
    if (box) box.innerHTML = '<span class="pf-empty">لا توجد صورة</span>';
    b.hidden = true;
    const ed = $('#screen-form [data-editphoto="' + k + '"]');
    if (ed) ed.hidden = true;
  }));
}

/* تثبيت الصورة المعتمدة في حقلها داخل النموذج */
function setPartyPhoto(k, url) {
  formPhotos[k] = url;
  const box = $('#pfbox_' + k);
  if (box) box.innerHTML = '<img src="' + url + '">';
  const rm = $('#screen-form [data-rmphoto="' + k + '"]');
  if (rm) rm.hidden = false;
  const ed = $('#screen-form [data-editphoto="' + k + '"]');
  if (ed) ed.hidden = false;
}

/* ================= استوديو الصورة: كاميرا + محرر =================
   يكشف كاميرات الجهاز تلقائياً (المدمجة أو USB) ويفتح البث مباشرة،
   ثم محرر لتصحيح الانحراف والتدوير والتكبير والإضاءة قبل اعتماد الصورة */
let camStream = null;

function stopCamStream() {
  if (camStream) {
    camStream.getTracks().forEach(t => t.stop());
    camStream = null;
  }
}

function openPhotoStudio(k, mode, initialSrc) {
  const ov = document.createElement('div');
  ov.className = 'cam-overlay no-print';
  ov.innerHTML = `
    <div class="cam-box">
      <div class="cam-head">
        <b id="cam-title">${mode === 'camera' ? '&#128247; التقاط صورة بالكاميرا' : '&#9998; تعديل الصورة'}</b>
        <button type="button" class="btn small ghost" id="cam-close">&#10006; إغلاق</button>
      </div>
      <div id="cam-stage" class="cam-stage">
        <div class="cam-vid-wrap">
          <video id="cam-video" autoplay playsinline muted></video>
          <div class="cam-msg" id="cam-msg"><div class="spinner"></div><div>جارٍ البحث عن الكاميرا وتشغيلها…</div></div>
        </div>
        <div class="cam-bar">
          <label class="cam-pick" id="cam-pick-wrap" hidden><span>الكاميرا</span><select id="cam-select"></select></label>
          <button type="button" class="btn primary big" id="cam-shot" disabled>&#128248; التقاط الصورة</button>
        </div>
      </div>
      <div id="ed-stage" class="ed-stage" hidden>
        <div class="ed-canvas-wrap">
          <canvas id="ed-canvas" width="600" height="600"></canvas>
          <div class="ed-hint">اسحب الصورة داخل الإطار لضبط موضعها — وعجلة الفأرة للتكبير والتصغير</div>
        </div>
        <div class="ed-controls">
          <div class="ed-row ed-btns">
            <button type="button" class="btn small" id="ed-rot-r" title="تدوير 90 درجة يميناً">&#8635; تدوير يمين</button>
            <button type="button" class="btn small" id="ed-rot-l" title="تدوير 90 درجة يساراً">&#8634; تدوير يسار</button>
            <button type="button" class="btn small" id="ed-flip" title="قلب الصورة أفقياً">&#8646; قلب</button>
            <button type="button" class="btn small ghost" id="ed-reset" title="إلغاء كل التعديلات">&#8635; إعادة الضبط</button>
          </div>
          <label class="ed-row"><span>تصحيح الانحراف (الميلان) <b id="ed-tilt-v">0&deg;</b></span><input type="range" id="ed-tilt" min="-30" max="30" step="0.5" value="0"></label>
          <label class="ed-row"><span>التكبير <b id="ed-zoom-v">100%</b></span><input type="range" id="ed-zoom" min="1" max="3" step="0.01" value="1"></label>
          <label class="ed-row"><span>الإضاءة <b id="ed-bright-v">100%</b></span><input type="range" id="ed-bright" min="50" max="160" step="1" value="100"></label>
          <label class="ed-row"><span>التباين <b id="ed-contrast-v">100%</b></span><input type="range" id="ed-contrast" min="50" max="160" step="1" value="100"></label>
        </div>
        <div class="ed-actions">
          <button type="button" class="btn success big" id="ed-apply">&#10004; اعتماد الصورة</button>
          <button type="button" class="btn ghost" id="ed-retake"${mode === 'camera' ? '' : ' hidden'}>&#128247; إعادة الالتقاط</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(ov);

  const q = s => ov.querySelector(s);
  const canvas = q('#ed-canvas');
  const ctx = canvas.getContext('2d');
  /* حقول المستمسكات (doc): إطار قص أفقي بقياس البطاقة الحقيقي 85.6×54مم
     وبدقة أعلى حتى تبقى النصوص مقروءة في الطباعة */
  let isDoc = false;
  try {
    const tf = TEMPLATES[currentType];
    if (tf) tf.form.forEach(s => s.fields.forEach(f => { if (f.k === k && f.doc) isDoc = true; }));
  } catch (e) { /* تجاهل */ }
  if (isDoc) { canvas.width = 950; canvas.height = 599; canvas.classList.add('doc'); }
  const ed = { img: null, rot: 0, tilt: 0, zoom: 1, x: 0, y: 0, flip: false, bright: 100, contrast: 100 };
  let camFacingFront = false; // كاميرا أمامية (سيلفي)؟ يحدد المرآة والالتقاط المطابق

  const close = () => {
    stopCamStream();
    document.removeEventListener('keydown', onKey);
    ov.remove();
  };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  q('#cam-close').addEventListener('click', close);

  /* ---- رسم الصورة داخل إطار المحرر المربع (مثل الصورة الشخصية 1:1) ---- */
  function drawEdit() {
    if (!ed.img) return;
    ctx.save();
    ctx.filter = 'none';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.filter = 'brightness(' + ed.bright + '%) contrast(' + ed.contrast + '%)';
    ctx.translate(canvas.width / 2 + ed.x, canvas.height / 2 + ed.y);
    ctx.rotate((ed.rot + ed.tilt) * Math.PI / 180);
    ctx.scale(ed.flip ? -ed.zoom : ed.zoom, ed.zoom);
    const iw = ed.img.width, ih = ed.img.height;
    const rotated = ((ed.rot % 180) + 180) % 180 !== 0;
    const fw = rotated ? ih : iw, fh = rotated ? iw : ih;
    const base = Math.max(canvas.width / fw, canvas.height / fh);
    ctx.drawImage(ed.img, -iw * base / 2, -ih * base / 2, iw * base, ih * base);
    ctx.restore();
  }

  function resetEdit() {
    ed.rot = 0; ed.tilt = 0; ed.zoom = 1; ed.x = 0; ed.y = 0;
    ed.flip = false; ed.bright = 100; ed.contrast = 100;
    q('#ed-tilt').value = 0; q('#ed-tilt-v').innerHTML = '0&deg;';
    q('#ed-zoom').value = 1; q('#ed-zoom-v').textContent = '100%';
    q('#ed-bright').value = 100; q('#ed-bright-v').textContent = '100%';
    q('#ed-contrast').value = 100; q('#ed-contrast-v').textContent = '100%';
    drawEdit();
  }

  function showEditor(src) {
    stopCamStream();
    q('#cam-stage').hidden = true;
    q('#ed-stage').hidden = false;
    q('#cam-title').innerHTML = '&#9998; تعديل الصورة';
    const img = new Image();
    img.onload = () => { ed.img = img; resetEdit(); };
    img.onerror = () => { toast('تعذر تحميل الصورة للتعديل', false); close(); };
    /* الصور المحفوظة كملفات داخل الجهاز تُقرأ dataURL حتى يقبلها الكانفس */
    IMGS.toDataUrl(src).then(u => { img.src = u; });
  }

  /* ---- الكاميرا: تشغيل تلقائي + قائمة بكل الكاميرات المتصلة ---- */
  function cameraErrorText(err) {
    const n = err && err.name;
    if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError')
      return '&#128247; لم يتم العثور على كاميرا بالجهاز<br><small>وصّل كاميرا USB أو استخدم زر «ملف» لرفع صورة جاهزة</small>';
    if (n === 'NotAllowedError' || n === 'PermissionDeniedError')
      return '&#9940; الوصول للكاميرا مرفوض<br><small>فعّل السماح للتطبيقات باستخدام الكاميرا من إعدادات الخصوصية في ويندوز</small>';
    if (n === 'NotReadableError' || n === 'TrackStartError')
      return '&#9888;&#65039; الكاميرا مشغولة من برنامج آخر<br><small>أغلق أي برنامج يستخدم الكاميرا ثم أعد فتح النافذة</small>';
    return '&#9888;&#65039; تعذر تشغيل الكاميرا<br><small>' + escAttr((err && err.message) || '') + '</small>';
  }

  async function startCamera(deviceId) {
    stopCamStream();
    const video = q('#cam-video'), msg = q('#cam-msg'), shot = q('#cam-shot');
    msg.hidden = false;
    msg.innerHTML = '<div class="spinner"></div><div>جارٍ البحث عن الكاميرا وتشغيلها…</div>';
    shot.disabled = true;
    try {
      /* بدون تحديد: الكاميرا الخلفية أولاً على الجوال (أوضح للتصوير) — ويُتجاهل على الحاسبة */
      const cam = deviceId
        ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
        : { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } };
      camStream = await navigator.mediaDevices.getUserMedia({ video: cam, audio: false });
      video.srcObject = camStream;
      await video.play().catch(() => {});
      /* كشف الكاميرا الأمامية: المعاينة تظهر كالمرآة لها فقط —
         والالتقاط يطابق المعاينة تماماً فلا تنقلب الصورة أبداً */
      const track = camStream.getVideoTracks()[0];
      const ts = track && track.getSettings ? track.getSettings() : {};
      const lbl = ((track && track.label) || '').toLowerCase();
      camFacingFront = ts.facingMode === 'user' ||
        (!ts.facingMode && (lbl.indexOf('front') > -1 || lbl.indexOf('user') > -1 || lbl.indexOf('أمامية') > -1));
      video.classList.toggle('cam-mirror', camFacingFront);
      msg.hidden = true;
      shot.disabled = false;
      /* بعد أول تشغيل تظهر أسماء الكاميرات — تُعرض القائمة عند وجود أكثر من كاميرا */
      const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
      const sel = q('#cam-select');
      if (devs.length > 1 && !sel.options.length) {
        sel.innerHTML = devs.map((d, i) =>
          '<option value="' + escAttr(d.deviceId) + '">' + escAttr(d.label || ('كاميرا ' + (i + 1))) + '</option>').join('');
        const cur = camStream.getVideoTracks()[0].getSettings().deviceId;
        if (cur) sel.value = cur;
        q('#cam-pick-wrap').hidden = false;
      }
    } catch (err) {
      msg.hidden = false;
      msg.innerHTML = cameraErrorText(err);
      const pick = document.createElement('label');
      pick.className = 'btn ghost cam-msg-file';
      pick.innerHTML = '&#128228; اختيار صورة من ملف<input type="file" accept="image/*" hidden>';
      pick.querySelector('input').addEventListener('change', e => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => showEditor(reader.result);
        reader.readAsDataURL(file);
      });
      msg.appendChild(pick);
    }
  }

  q('#cam-select').addEventListener('change', () => startCamera(q('#cam-select').value));

  /* الالتقاط: لقطة بدقة البث الكاملة ثم الانتقال للمحرر */
  q('#cam-shot').addEventListener('click', () => {
    const video = q('#cam-video');
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return;
    const c = document.createElement('canvas');
    c.width = vw; c.height = vh;
    const cx = c.getContext('2d');
    if (camFacingFront) { cx.translate(vw, 0); cx.scale(-1, 1); } // الصورة = المعاينة تماماً
    cx.drawImage(video, 0, 0);
    showEditor(c.toDataURL('image/png'));
  });

  /* ---- أدوات المحرر ---- */
  function wireSlider(id, key, fmt) {
    const el = q('#' + id);
    el.addEventListener('input', () => {
      ed[key] = parseFloat(el.value);
      q('#' + id + '-v').innerHTML = fmt(ed[key]);
      drawEdit();
    });
  }
  wireSlider('ed-tilt', 'tilt', v => v + '&deg;');
  wireSlider('ed-zoom', 'zoom', v => Math.round(v * 100) + '%');
  wireSlider('ed-bright', 'bright', v => v + '%');
  wireSlider('ed-contrast', 'contrast', v => v + '%');

  q('#ed-rot-r').addEventListener('click', () => { ed.rot += 90; drawEdit(); });
  q('#ed-rot-l').addEventListener('click', () => { ed.rot -= 90; drawEdit(); });
  q('#ed-flip').addEventListener('click', () => { ed.flip = !ed.flip; drawEdit(); });
  q('#ed-reset').addEventListener('click', resetEdit);
  q('#ed-retake').addEventListener('click', () => {
    q('#ed-stage').hidden = true;
    q('#cam-stage').hidden = false;
    q('#cam-title').innerHTML = '&#128247; التقاط صورة بالكاميرا';
    startCamera(q('#cam-select').value || undefined);
  });

  /* سحب الصورة داخل الإطار + عجلة الفأرة للتكبير */
  let dragging = false, lx = 0, ly = 0;
  canvas.addEventListener('pointerdown', e => {
    dragging = true; lx = e.clientX; ly = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (!dragging) return;
    const f = canvas.width / canvas.getBoundingClientRect().width;
    ed.x += (e.clientX - lx) * f;
    ed.y += (e.clientY - ly) * f;
    lx = e.clientX; ly = e.clientY;
    drawEdit();
  });
  canvas.addEventListener('pointerup', () => { dragging = false; });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const z = q('#ed-zoom');
    const nv = Math.min(3, Math.max(1, parseFloat(z.value) + (e.deltaY < 0 ? 0.08 : -0.08)));
    z.value = nv;
    ed.zoom = nv;
    q('#ed-zoom-v').textContent = Math.round(nv * 100) + '%';
    drawEdit();
  }, { passive: false });

  /* اعتماد الصورة: ضغط ذكي ثم رفع إلى التخزين وتثبيتها في النموذج */
  q('#ed-apply').addEventListener('click', async () => {
    if (!ed.img) return;
    const btn = q('#ed-apply');
    btn.disabled = true;
    btn.innerHTML = '&#8987; جارٍ الحفظ…';
    try {
      drawEdit();
      /* المستمسكات تحتاج دقة أعلى لتبقى نصوصها مقروءة عند الطباعة */
      const maxBytes = (isDoc ? 260 : 110) * 1024;
      let quality = isDoc ? 0.92 : 0.85;
      let out = canvas.toDataURL('image/jpeg', quality);
      while (out.length * 0.75 > maxBytes && quality > 0.5) {
        quality -= 0.08;
        out = canvas.toDataURL('image/jpeg', quality);
      }
      /* حفظ الصورة محلياً داخل الجهاز */
      const stored = await IMGS.store(out);
      setPartyPhoto(k, stored);
      toast('تم اعتماد الصورة ✓');
      close();
    } catch (err) {
      btn.disabled = false;
      btn.innerHTML = '&#10004; اعتماد الصورة';
      if (err && err.name === 'SecurityError') toast('لا يمكن تعديل هذه الصورة المحفوظة — التقط أو ارفع صورة جديدة', false);
      else toast('تعذر حفظ الصورة — حاول مجدداً', false);
    }
  });

  /* البدء حسب الوضع المطلوب */
  if (mode === 'camera') startCamera();
  else showEditor(initialSrc);
}

/* ---- حقول المبالغ: فواصل + تفقيط + حساب الباقي ---- */
function moneyWordsText(raw, cur) {
  const d = rawDigits(raw);
  if (!d || !isDigits(d)) return '';
  const n = parseInt(d, 10);
  if (n === 0) return 'لايوجد';
  return tafqit(n) + ' ' + (cur || 'دينار عراقي');
}

function currentCurrency() {
  const el = $('#f_currency');
  return el ? el.value : 'دينار عراقي';
}

function refreshMoneyWords() {
  const cur = currentCurrency();
  $$('#screen-form .money').forEach(inp => {
    const k = inp.id.slice(2);
    const w = $('#w_' + k);
    if (w) w.textContent = moneyWordsText(inp.value, cur);
  });
  checkPaidOverflow();
}

/* تحذير: المقدمة (الواصل) أكبر من المجموع الكلي — خطأ إدخال واضح.
   يُحمرّ الحقل وتظهر رسالة تحته + توست مرة واحدة عند حدوث الخطأ */
let paidWarnOn = false;
function checkPaidOverflow() {
  const baseEl = $('#f_price') || $('#f_total'), paidEl = $('#f_paid');
  if (!baseEl || !paidEl) return;
  const p = rawDigits(baseEl.value), q = rawDigits(paidEl.value);
  const over = isDigits(p) && isDigits(q) && parseInt(q, 10) > parseInt(p, 10);
  paidEl.classList.toggle('pay-err', over);
  if (over) {
    const w = $('#w_paid');
    if (w) w.innerHTML = '<b class="pay-err-txt">&#9888; خطأ: المقدمة أكبر من المجموع الكلي!</b>';
    if (!paidWarnOn) toast('تنبيه: المقدمة (الواصل) أكبر من المجموع الكلي — تأكد من المبلغ', false);
  }
  paidWarnOn = over;
}

function recalcRemaining() {
  /* الأساس: «ببدل قدره» في عقود المركبات — أو «المجموع الكلي» في عقد بيع المواد */
  const priceEl = $('#f_price') || $('#f_total'), paidEl = $('#f_paid'), remEl = $('#f_remaining');
  if (!priceEl || !paidEl || !remEl) return;
  const auto = priceEl.id === 'f_total'; // المجموع محسوب تلقائياً من جدول المواد
  const p = rawDigits(priceEl.value), q = rawDigits(paidEl.value);
  if (!q || !isDigits(q)) return;             // لا يُحسب إلا إذا كُتب الواصل رقمياً
  if (!isDigits(p)) {
    /* أُفرغ جدول المواد: يُمسح الباقي بدل بقاء رقم قديم خاطئ */
    if (auto) remEl.value = '';
    return;
  }
  const rem = parseInt(p, 10) - parseInt(q, 10);
  if (rem < 0) {
    /* الواصل أكبر من المجموع: في عقد المواد يُصفَّر الباقي بدل بقائه قديماً */
    if (auto) remEl.value = '0';
    return;
  }
  remEl.value = rem === 0 ? '0' : fmtNum(String(rem));
}

function wireMoneyFields() {
  $$('#screen-form .money').forEach(inp => {
    inp.addEventListener('input', () => {
      /* إن كان المدخل رقمياً تُضاف الفواصل تلقائياً — وإن كتب نصاً (مثل: واصل نقدا) يُترك كما هو */
      const raw = rawDigits(inp.value).replace(/\./g, '');
      if (raw !== '' && isDigits(raw)) inp.value = fmtNum(raw);
      if (inp.id === 'f_price' || inp.id === 'f_paid') recalcRemaining();
      refreshMoneyWords();
      refreshAutoNote();
    });
  });
  const cur = $('#f_currency');
  if (cur) cur.addEventListener('change', () => { refreshMoneyWords(); refreshAutoNote(); });
  refreshMoneyWords();
  refreshAutoNote();
}

/* ================= محرر جدول المواد (عقد بيع المواد) =================
   أسطر: المادة والتفاصيل | العدد | سعر المفرد | المجموع — مجموع كل سطر
   والمجموع الكلي يُحسبان تلقائياً مع كل كتابة، ويُنقل المجموع الكلي
   لحقل «المجموع الكلي» فيُحسب الباقي من الواصل تلقائياً */
function itemsEditorHTML(f, items) {
  const rows = (items && items.length ? items : [{ name: '', qty: '', price: '' }])
    .map(it => itemRowHTML(it)).join('');
  return `<div class="fld items-fld" style="grid-column: 1 / -1">
    <div class="items-editor" id="items-ed">
      <div class="it-row it-head"><span>ت</span><span>المادة والتفاصيل</span><span>العدد</span><span>سعر المفرد</span><span>المجموع</span><span></span></div>
      <div id="it-rows">${rows}</div>
      <div class="it-foot">
        <button type="button" class="btn small primary" id="it-add">&#10133; إضافة مادة</button>
        <div class="it-grand">المجموع الكلي: <b id="it-total">0</b><span class="it-words" id="it-words"></span></div>
      </div>
    </div>
  </div>`;
}

function itemRowHTML(it) {
  it = it || {};
  return `<div class="it-row">
    <span class="it-num"></span>
    <input type="text" class="it-name" placeholder="اسم المادة وتفاصيلها…" value="${escAttr(it.name || '')}" autocomplete="off">
    <input type="text" class="it-qty" inputmode="numeric" placeholder="1" value="${escAttr(it.qty || '')}" autocomplete="off">
    <input type="text" class="it-price" inputmode="numeric" placeholder="سعر المفرد" value="${escAttr(it.price || '')}" autocomplete="off">
    <span class="it-sum"></span>
    <button type="button" class="it-del" title="حذف هذه المادة">&#10006;</button>
  </div>`;
}

/* قراءة أسطر المواد من المحرر — الأسطر الفارغة كلياً تُهمل */
function readItemsRows() {
  return $$('#it-rows .it-row').map(r => ({
    name: r.querySelector('.it-name').value.trim(),
    qty: rawDigits(r.querySelector('.it-qty').value),
    price: r.querySelector('.it-price').value.trim()
  })).filter(it => it.name || it.qty || it.price);
}

/* إعادة حساب مجاميع الأسطر والمجموع الكلي + نقله لحقل «المجموع الكلي» */
function recalcItems() {
  const box = $('#it-rows');
  if (!box) return;
  const cur = currentCurrency();
  const sym = cur.indexOf('دولار') > -1 ? '$' : '';
  let total = 0;
  $$('#it-rows .it-row').forEach((r, i) => {
    r.querySelector('.it-num').textContent = i + 1;
    const rt = goodsRowTotal({
      qty: r.querySelector('.it-qty').value,
      price: r.querySelector('.it-price').value
    });
    total += rt;
    r.querySelector('.it-sum').textContent = rt ? sym + fmtNum(String(rt)) : '0';
  });
  const tEl = $('#it-total'), wEl = $('#it-words');
  if (tEl) tEl.textContent = total ? sym + fmtNum(String(total)) : '0';
  if (wEl) wEl.textContent = total ? moneyWordsText(String(total), cur) : '';
  const totEl = $('#f_total');
  if (totEl) {
    const nv = total ? fmtNum(String(total)) : '';
    /* «الباقي» لا يُلمس إلا إذا تغيّر المجموع فعلاً — ففتح عقد محفوظ
       أو تبديل العملة لا يغيّر باقياً عدّله المستخدم يدوياً */
    if (totEl.value !== nv) { totEl.value = nv; recalcRemaining(); }
  }
  refreshMoneyWords();
  refreshAutoNote();
}

function wireItemsEditor() {
  const ed = $('#items-ed');
  if (!ed) return;
  const wireRow = row => {
    const qty = row.querySelector('.it-qty'), price = row.querySelector('.it-price');
    row.querySelectorAll('input').forEach(inp => inp.addEventListener('input', () => {
      /* سعر المفرد: فواصل آلاف تلقائية — والعدد أرقام فقط */
      if (inp === price) {
        const raw = rawDigits(inp.value).replace(/\./g, '');
        if (raw !== '' && isDigits(raw)) inp.value = fmtNum(raw);
      }
      if (inp === qty) inp.value = normDigits(inp.value).replace(/[^\d]/g, '');
      recalcItems();
    }));
    row.querySelector('.it-del').addEventListener('click', () => {
      const rows = $$('#it-rows .it-row');
      if (rows.length <= 1) {
        /* آخر سطر لا يُحذف — يُفرَّغ فقط */
        row.querySelectorAll('input').forEach(inp => { inp.value = ''; });
      } else {
        row.remove();
      }
      recalcItems();
    });
  };
  $$('#it-rows .it-row').forEach(wireRow);
  $('#it-add').addEventListener('click', () => {
    /* حد أقصى 14 مادة — أكثر من ذلك لا يتسع في ورقة A4 الواحدة */
    if ($$('#it-rows .it-row').length >= 14) {
      toast('الحد الأقصى 14 مادة في العقد الواحد — أنشئ عقداً آخر لبقية المواد', false);
      return;
    }
    const holder = document.createElement('div');
    holder.innerHTML = itemRowHTML({});
    const row = holder.firstElementChild;
    $('#it-rows').appendChild(row);
    wireRow(row);
    recalcItems();
    row.querySelector('.it-name').focus();
  });
  /* تغيير العملة يحدّث رمز $ والتفقيط في الجدول */
  const cur = $('#f_currency');
  if (cur) cur.addEventListener('change', recalcItems);
  recalcItems();
}

/* ================= الملاحظة التلقائية =================
   تُبنى على المبلغ المتبقي بذمة المشتري — وتاريخ التسديد يُترك فارغاً بمسافة
   (بدون خطوط) يكتب فيها صاحب المكتب اليوم والشهر والسنة يدوياً:
   "يجب ان يدفع المبلغ المتبقي وقدره 1,300دولار يوم   /  /   وقبلت السيارة علا كل عيب" */
let autoNoteLast = '';

function buildAutoNote() {
  const t = TEMPLATES[currentType];
  if (!t || !t.noteWord) return null; // نموذج لا يدعم الملاحظة التلقائية
  const val = id => { const el = $('#f_' + id); return el ? el.value : ''; };
  const rem = rawDigits(val('remaining'));
  const inst = rawDigits(val('installment'));
  const cur = currentCurrency();
  if (!isDigits(rem) || parseInt(rem, 10) <= 0) return '';
  let txt = 'يجب ان يدفع المبلغ المتبقي وقدره ' + fmtNum(rem) + ' ' + cur;
  if (isDigits(inst) && parseInt(inst, 10) > 0) {
    txt += ' اقساط كل شهر ' + fmtNum(inst) + ' ' + cur;
  }
  txt += ' يوم          /          /           وقبلت ' + t.noteWord + ' علا كل عيب';
  return txt;
}

function refreshAutoNote() {
  const notesEl = $('#f_notes');
  if (!notesEl) return;
  const generated = buildAutoNote();
  if (generated === null) return;
  /* لا نلمس النص إذا كتبه المستخدم يدوياً — نحدّث فقط الفارغ أو المولّد سابقاً */
  if (notesEl.value.trim() !== '' && notesEl.value !== autoNoteLast) return;
  notesEl.value = generated;
  autoNoteLast = generated;
}

/* ================= الاقتراحات الذكية ================= */
let sgBox = null, sgItems = [], sgActive = -1, sgInput = null, sgKey = null;

function initSuggest() {
  sgBox = document.createElement('div');
  sgBox.id = 'suggest-box';
  sgBox.hidden = true;
  document.body.appendChild(sgBox);
  window.addEventListener('scroll', hideSuggest, true);
  window.addEventListener('resize', hideSuggest);
  document.addEventListener('mousedown', e => {
    if (!sgBox.contains(e.target) && e.target !== sgInput) hideSuggest();
  });
}

function hideSuggest() {
  if (sgBox) { sgBox.hidden = true; sgBox.innerHTML = ''; }
  sgItems = []; sgActive = -1; sgInput = null; sgKey = null;
}

/* توحيد النص المكتوب للمقارنة (عربي أو إنجليزي، همزات، تاء مربوطة، أرقام عربية) */
function plateTermNorm(s) {
  return String(s == null ? '' : s).trim().toUpperCase()
    .replace(/ـ/g, '')                                  // إزالة التطويل ـ
    .replace(/[أإآ]/g, 'ا')                             // توحيد الهمزات
    .replace(/ة/g, 'ه')                                 // تاء مربوطة = هاء
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));  // أرقام عربية = إنجليزية
}

/* قائمة رموز اللوحة المطابقة للحرف المكتوب — وكل الرموز عند عدم الكتابة */
function plateLetterItems(qText) {
  const t = plateTermNorm(qText);
  return PLATE_LETTERS.filter(o => {
    if (!o) return false;
    if (!t) return true;
    const n = plateTermNorm(o);
    return n.startsWith(t) || n.split('-').some(p => p.startsWith(t));
  }).map(o => ({ label: o }));
}

/* قائمة المحافظات المطابقة للاسم أو الرمز المكتوب — وكلها عند عدم الكتابة */
function provinceItems(qText) {
  const t = plateTermNorm(qText).replace(/^ال/, '');
  return PROVINCES.filter(o => {
    if (!t) return true;
    const n = plateTermNorm(o);
    const parts = n.split('-').map(p => p.trim().replace(/^ال/, ''));
    return n.startsWith(t) || parts.some(p => p.startsWith(t));
  }).map(o => ({ label: o }));
}

function getSuggestItems(key, q) {
  q = (q || '').trim();
  /* رمز اللوحة والمحافظة: قوائم ثابتة تُفلتر بالمكتوب — وتظهر كاملة عند النقر على الحقل */
  if (key === 'plateLetter') return plateLetterItems(q);
  if (key === 'province') return provinceItems(q);
  if (!q) return []; // لا اقتراحات قبل الكتابة — تظهر فقط حسب النص المكتوب
  const match = s => (s && String(s).includes(q));
  let items = [];
  if (NAME_TO_GROUP[key]) {
    items = DB.clients.filter(c => match(c.name))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .map(c => ({
        label: c.name,
        sub: [c.id ? 'هوية: ' + c.id : '', c.phone ? 'هاتف: ' + c.phone : '', c.address || ''].filter(Boolean).join(' • '),
        kind: 'client', obj: c
      }));
  } else if (key === 'plateNo' || key === 'chassis') {
    items = DB.vehicles.filter(v => v[key] && match(v[key]))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .map(v => ({
        label: v[key],
        sub: [v.vType, v.vModel, v.vColor].filter(Boolean).join(' — '),
        kind: 'vehicle', obj: v
      }));
  } else {
    items = (DB.suggest[key] || []).filter(match).map(v => ({ label: v }));
  }
  return items.slice(0, 8);
}

function applySuggest(item) {
  if (!sgInput) return;
  sgInput.value = item.label;
  if (item.kind === 'client') {
    const g = NAME_TO_GROUP[sgKey];
    ['id', 'address', 'phone'].forEach(p => {
      const fk = g[p];
      if (fk && item.obj[p]) {
        const el = $('#f_' + fk);
        if (el) el.value = item.obj[p];
      }
    });
  } else if (item.kind === 'vehicle') {
    VEHICLE_KEYS.forEach(k => {
      if (item.obj[k]) {
        const el = $('#f_' + k);
        if (el) el.value = item.obj[k];
      }
    });
  }
  hideSuggest();
}

function showSuggest(input, key) {
  sgItems = getSuggestItems(key, input.value);
  if (!sgItems.length) { hideSuggest(); return; }
  sgInput = input; sgKey = key; sgActive = -1;
  const r = input.getBoundingClientRect();
  sgBox.style.top = (r.bottom + 4) + 'px';
  sgBox.style.left = r.left + 'px';
  sgBox.style.width = r.width + 'px';
  sgBox.innerHTML = sgItems.map((it, i) => `
    <div class="sg-item" data-i="${i}">
      <div class="sg-label">${escAttr(it.label)}</div>
      ${it.sub ? '<div class="sg-sub">' + escAttr(it.sub) + '</div>' : ''}
    </div>`).join('');
  sgBox.hidden = false;
  $$('#suggest-box .sg-item').forEach(el => {
    el.addEventListener('mousedown', e => {
      e.preventDefault();
      applySuggest(sgItems[parseInt(el.dataset.i, 10)]);
    });
  });
}

function markActive() {
  $$('#suggest-box .sg-item').forEach((el, i) => el.classList.toggle('active', i === sgActive));
}

function wireSuggest() {
  $$('#screen-form input[data-key]').forEach(input => {
    if (input.dataset.auto) return; // حقول التاريخ والوقت لا تحتاج اقتراحات
    const key = input.dataset.key;
    /* الاقتراحات تظهر فقط أثناء الكتابة (لا تظهر بمجرد النقر على الحقل)
       وتُفلتر حسب النص المكتوب — فلا تغطّي الحقول الأخرى.
       باستثناء رمز اللوحة والمحافظة: قائمتهما تبقى ظاهرة حتى عند مسح النص */
    const fixedList = key === 'plateLetter' || key === 'province';
    input.addEventListener('input', () => {
      if (fixedList || input.value.trim()) showSuggest(input, key);
      else hideSuggest();
    });
    input.addEventListener('blur', () => setTimeout(() => { if (sgInput === input) hideSuggest(); }, 180));
    input.addEventListener('keydown', e => {
      if (sgBox.hidden || sgInput !== input) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); sgActive = (sgActive + 1) % sgItems.length; markActive(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sgActive = (sgActive - 1 + sgItems.length) % sgItems.length; markActive(); }
      else if (e.key === 'Enter') { if (sgActive > -1) { e.preventDefault(); applySuggest(sgItems[sgActive]); } }
      else if (e.key === 'Escape') hideSuggest();
    });
    /* رقم السيارة أو الشاصي: تطابق تام يملأ مواصفات المركبة تلقائياً */
    if (key === 'plateNo' || key === 'chassis') {
      input.addEventListener('change', () => {
        const val = input.value.trim();
        if (!val) return;
        const v = DB.vehicles.find(x => x[key] === val);
        if (v) VEHICLE_KEYS.forEach(k => {
          const el = $('#f_' + k);
          if (el && !el.value.trim() && v[k]) el.value = v[k];
        });
      });
    }
    /* رمز اللوحة والمحافظة: على الجوال قائمة منبثقة للبحث والاستعراض (مثل قائمة الصنف) —
       وعلى الحاسبة القائمة تظهر بمجرد النقر ويُستكمل المكتوب تلقائياً */
    if (fixedList) {
      if (IS_MOBILE) {
        input.readOnly = true;
        input.addEventListener('click', async () => {
          const v = await mobilePickList(
            key === 'province' ? 'اختر المحافظة' : 'اختر رمز اللوحة (الفئة)',
            key === 'province' ? provinceItems : plateLetterItems,
            input.value.trim());
          if (v !== null) input.value = v;
        });
      } else {
        input.addEventListener('focus', () => showSuggest(input, key));
        input.addEventListener('change', () => {
          const v = input.value.trim();
          const list = key === 'province' ? PROVINCES : PLATE_LETTERS;
          if (!v || list.indexOf(v) > -1) return;
          const m = key === 'province' ? provinceItems(v) : plateLetterItems(v);
          if (m.length) input.value = m[0].label;
        });
      }
    }
  });
}

/* قائمة اختيار منبثقة للجوال: بحث + استعراض كامل — للفئة والمحافظة */
function mobilePickList(title, itemsFn, current) {
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'sheet-pick no-print';
    ov.innerHTML = `
      <div class="sp-back"></div>
      <div class="sp-panel">
        <div class="sp-grip"></div>
        <div class="sp-title">${title}</div>
        <input type="text" class="sp-search" placeholder="&#128269; اكتب للبحث...">
        <div class="sp-list"></div>
      </div>`;
    document.body.appendChild(ov);
    const listEl = ov.querySelector('.sp-list');
    const done = v => { ov.remove(); resolve(v); };
    const paint = term => {
      const items = itemsFn(term || '');
      listEl.innerHTML =
        `<button type="button" class="sp-item sp-clear">&#10006; بدون — مسح الاختيار</button>` +
        (items.length
          ? items.map(it =>
              `<button type="button" class="sp-item${it.label === current ? ' cur' : ''}">${escAttr(it.label)}</button>`).join('')
          : '<div class="sp-none">لا نتائج مطابقة</div>');
      listEl.querySelector('.sp-clear').addEventListener('click', () => done(''));
      listEl.querySelectorAll('.sp-item:not(.sp-clear)').forEach(b =>
        b.addEventListener('click', () => done(b.textContent)));
    };
    ov.querySelector('.sp-back').addEventListener('click', () => done(null));
    ov.querySelector('.sp-search').addEventListener('input', e => paint(e.target.value));
    paint('');
    requestAnimationFrame(() => ov.classList.add('open'));
  });
}

/* ================= التنقل بين الحقول بأسهم الكيبورد =================
   سهم أسفل = الحقل التالي، وسهم أعلى = السابق — وفي الحقول النصية
   يمين/يسار ينقلان أيضاً عندما يكون المؤشر في طرف النص */
function wireArrowNav() {
  const els = $$('#screen-form input, #screen-form select, #screen-form textarea')
    .filter(el => el.type !== 'file' && el.type !== 'checkbox' && el.type !== 'hidden');
  els.forEach((el, i) => {
    el.addEventListener('keydown', e => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (sgBox && !sgBox.hidden && sgInput === el) return; // الأسهم تتنقل بقائمة الاقتراحات
      const isArea = el.tagName === 'TEXTAREA';
      const isText = el.tagName === 'INPUT';
      let dir = 0;
      if (e.key === 'ArrowDown') {
        if (isArea && el.selectionEnd < el.value.length) return; // ما زال داخل نص الملاحظات
        dir = 1;
      } else if (e.key === 'ArrowUp') {
        if (isArea && el.selectionStart > 0) return;
        dir = -1;
      } else if (isText) {
        /* يمين/يسار: الانتقال فقط عندما يكون المؤشر في نهاية أو بداية النص */
        const rtl = getComputedStyle(el).direction !== 'ltr';
        const atStart = el.selectionStart === 0 && el.selectionEnd === 0;
        const atEnd = el.selectionStart === el.value.length && el.selectionEnd === el.value.length;
        if (e.key === 'ArrowLeft') dir = rtl ? (atEnd ? 1 : 0) : (atStart ? -1 : 0);
        else dir = rtl ? (atStart ? -1 : 0) : (atEnd ? 1 : 0);
      } else {
        return; // القوائم المنسدلة: يمين/يسار تبقى لتغيير الخيار
      }
      if (!dir) return;
      const target = els[i + dir];
      if (!target) return;
      e.preventDefault();
      hideSuggest();
      target.focus();
      if (target.tagName !== 'SELECT' && target.select) target.select();
    });
  });
}

/* ================= جمع البيانات والحفظ ================= */
function collectForm() {
  const form = effectiveForm(currentType);
  const data = {};
  form.forEach(sec => sec.fields.forEach(f => {
    if (f.t === 'photo') { data[f.k] = formPhotos[f.k] || ''; return; }
    if (f.t === 'items') { data[f.k] = readItemsRows(); return; }
    const el = $('#f_' + f.k);
    if (el) data[f.k] = el.value.trim();
  }));
  return data;
}

/* تحديث فهارس العملاء والمركبات والاقتراحات */
function updateIndexes(data) {
  if (!data) return;
  const now = Date.now();
  PARTY_GROUPS.forEach(g => {
    const name = (data[g.name] || '').trim();
    if (!name) return;
    let c = DB.clients.find(x => x.name === name);
    if (!c) { c = { name: name, id: '', address: '', phone: '' }; DB.clients.push(c); }
    if (g.id && data[g.id]) c.id = data[g.id];
    if (g.address && data[g.address]) c.address = data[g.address];
    if (g.phone && data[g.phone]) c.phone = data[g.phone];
    c.updatedAt = now;
  });
  const plate = (data.plateNo || '').trim(), chas = (data.chassis || '').trim();
  if (plate || chas) {
    let v = DB.vehicles.find(x => (plate && x.plateNo === plate) || (chas && x.chassis === chas));
    if (!v) { v = {}; DB.vehicles.push(v); }
    VEHICLE_KEYS.forEach(k => { if (data[k]) v[k] = data[k]; });
    v.updatedAt = now;
  }
  const skip = { notes: 1, currency: 1, plateLetter: 1, province: 1, vClass: 1, ampm: 1, date: 1, time: 1, headerDate: 1, day: 1, price: 1, paid: 1, remaining: 1, rent: 1, installment: 1, monthlyRent: 1, advance: 1, dailyLate: 1, fromDate: 1, toDate: 1, items: 1, total: 1 };
  Object.keys(data).forEach(k => {
    if (skip[k]) return;
    if (typeof data[k] !== 'string') return; // جدول المواد وأمثاله لا يدخل الاقتراحات
    const val = (data[k] || '').trim();
    if (!val) return;
    if (val.indexOf('data:') === 0) return; // الصور لا تدخل الاقتراحات
    if (k.endsWith('Photo')) return;        // روابط صور الأطراف لا تدخل الاقتراحات
    const arr = DB.suggest[k] = DB.suggest[k] || [];
    const i = arr.indexOf(val);
    if (i > -1) arr.splice(i, 1);
    arr.unshift(val);
    if (arr.length > 50) arr.length = 50;
  });
}

async function saveContract(dataOverride) {
  if (saving) return null;
  saving = true;
  try {
    const data = dataOverride || collectForm();
    const now = Date.now();
    let contract = null;
    let oldData = null;
    /* تعديل: تحديث نفس العقد دون تكرار */
    if (currentId) {
      contract = DB.contracts.find(c => c.id === currentId);
      if (contract) { oldData = contract.data; contract.data = data; contract.updatedAt = now; }
    }
    /* حماية من التكرار: عقد بنفس النوع ونفس البيانات = تحديث لا إنشاء */
    if (!contract) {
      const json = JSON.stringify(data);
      contract = DB.contracts.find(c => c.type === currentType && JSON.stringify(c.data) === json);
      if (contract) { contract.updatedAt = now; currentId = contract.id; }
    }
    if (!contract) {
      contract = { id: 'c' + now + Math.floor(Math.random() * 1000), type: currentType, createdAt: now, updatedAt: now, data: data };
      DB.contracts.push(contract);
      currentId = contract.id;
    }
    /* رقم العقد التسلسلي: يُمنح مرة واحدة عند أول حفظ ولا يتغير عند التعديل */
    let counterChanged = false;
    if (!contract.no) {
      contract.no = (DB.counters[currentType] || 0) + 1;
      DB.counters[currentType] = contract.no;
      counterChanged = true;
    }
    updateIndexes(data);
    /* الصور المحذوفة أو المستبدلة تُحذف من مجلد الصور أيضاً */
    cleanupRemovedPhotos(oldData, data);
    /* حفظ محلي فوري داخل الجهاز */
    STORE.save();
    toast('تم حفظ العقد بنجاح ✓');
    return contract;
  } finally {
    saving = false;
  }
}

/* إعادة حساب عدّاد الترقيم لنوع معيّن = أعلى رقم متبقٍ بعد الحذف (0 إن لم يبقَ عقد) */
function recomputeCounter(type) {
  let max = 0;
  DB.contracts.forEach(c => { if (c.type === type && typeof c.no === 'number' && c.no > max) max = c.no; });
  DB.counters[type] = max;
}

/* صور الأطراف التي أُزيلت أو استُبدلت في العقد تُحذف من مجلد الصور المحلي */
function cleanupRemovedPhotos(oldData, newData) {
  if (!oldData) return;
  Object.keys(oldData).forEach(k => {
    if (!k.endsWith('Photo')) return;
    const oldV = oldData[k];
    const newV = (newData || {})[k];
    if (oldV && oldV !== newV && IMGS.isStored(oldV)) {
      bgWrite(IMGS.remove(oldV));
    }
  });
}

/* ترحيل الأرقام القديمة: أي رقم هاتف قديم (من الافتراضيات السابقة) محفوظ
   في إعدادات أي عقد يُستبدل تلقائياً بالرقم الجديد — مرة واحدة على كل جهاز */
function migrateOldContacts() {
  if (localStorage.getItem('contactsMigrated1')) return;
  const NEW_PHONE = '077825042956';
  const OLD = ['07801742940', '07725674085', '07800858532', '0780174294'];
  let changed = false;
  Object.keys(DB.settings || {}).forEach(type => {
    const texts = (DB.settings[type] || {}).texts;
    if (!texts) return;
    ['phones', 'sidePhone'].forEach(k => {
      const v = texts[k];
      if (typeof v === 'string' && OLD.some(p => v.indexOf(p) > -1)) {
        texts[k] = NEW_PHONE;
        changed = true;
      }
    });
  });
  localStorage.setItem('contactsMigrated1', '1');
  if (changed) {
    STORE.save();
    toast('تم تحديث أرقام الهواتف في إعدادات العقود ✓');
  }
}

/* ترحيل: فراغ بين الرقم والعملة في ملاحظات العقود المحفوظة سابقاً
   (84,500دينار → 84,500 دينار) — مرة واحدة على كل جهاز */
function migrateGluedCurrency() {
  if (localStorage.getItem('currencySpaced1')) return;
  let changed = false;
  DB.contracts.forEach(c => {
    const n = c.data && c.data.notes;
    if (typeof n === 'string' && /\d(دينار|دولار)/.test(n)) {
      c.data.notes = n.replace(/(\d)(دينار|دولار)/g, '$1 $2');
      changed = true;
    }
  });
  localStorage.setItem('currencySpaced1', '1');
  if (changed) STORE.save();
}

/* ترحيل: الملاحظة التلقائية القديمة في عقود بيع المواد تُمسح مرة واحدة —
   حقل «ملاحظات أخرى» صار فارغاً يُكتب يدوياً، والنص المولّد سابقاً يُحذف */
function migrateAutoNotes() {
  if (localStorage.getItem('goodsNotesCleared1')) return;
  let changed = false;
  DB.contracts.forEach(c => {
    if (c.type !== 'goods-sale') return;
    const n = c.data && c.data.notes;
    if (typeof n === 'string' && n.trim().indexOf('يجب ان يدفع المبلغ المتبقي وقدره') === 0) {
      c.data.notes = '';
      changed = true;
    }
  });
  localStorage.setItem('goodsNotesCleared1', '1');
  if (changed) STORE.save();
}

/* ترحيل تلقائي: أي صورة مضمنة نصياً داخل البيانات (من النسخ القديمة)
   تُحفظ كملف مستقل داخل الجهاز ويُستبدل بها المسار — فيبقى ملف البيانات صغيراً */
let imgMigrating = false;
async function migrateEmbeddedImages() {
  if (imgMigrating || !window.api || !window.api.imgSave) return;
  imgMigrating = true;
  try {
    let changed = false;
    for (const c of DB.contracts) {
      for (const k of Object.keys(c.data || {})) {
        if (!k.endsWith('Photo')) continue;
        const v = c.data[k];
        if (typeof v === 'string' && v.indexOf('data:image') === 0) {
          const url = await IMGS.store(v);
          if (url !== v) { c.data[k] = url; changed = true; }
        }
      }
    }
    for (const type of Object.keys(DB.settings)) {
      const imgs = (DB.settings[type] || {}).images || {};
      for (const slot of Object.keys(imgs)) {
        const v = imgs[slot];
        if (typeof v === 'string' && v.indexOf('data:image') === 0) {
          const url = await IMGS.store(v);
          if (url !== v) { imgs[slot] = url; changed = true; }
        }
      }
    }
    if (changed) STORE.save();
  } finally {
    imgMigrating = false;
  }
}

/* كتابة في الخلفية: لا تُوقف الواجهة، والأخطاء تُسجّل فقط */
function bgWrite(promise) {
  Promise.resolve(promise).catch(e => console.warn('save error:', e));
}

/* ================= المعاينة والطباعة ================= */
function openPreview(contract, isDraft) {
  const t = TEMPLATES[contract.type];
  const s = getSettings(contract.type);
  /* رقم العقد يُمرر للتصميم — وقبل الحفظ الأول يظهر مكانه فارغاً بين القوسين */
  /* الشهود والعلامة المائية كلاهما خاص بهذا العقد وحده */
  const opts = { witnesses: getWitnesses(contract.type), watermark: s.watermark };
  /* __wit يمرَّر للتصميم لأن عقد إيجار البيت يرسم شاهديه داخل صف تواقيعه */
  const renderData = Object.assign({}, contract.data, {
    contractNo: contract.no != null ? String(contract.no) : '',
    __wit: opts.witnesses
  });
  /* الحقول المخفية تُفرغ قيمها بالطباعة — والمضافة تُكتب أسفل الورقة */
  getFieldPrefs(contract.type).hidden.forEach(k => { renderData[k] = ''; });
  const sheetHTML = injectCustomPrint(applyGlobalLayers(
    t.render(renderData, s.texts, s.images, s.styles, s.imgSizes),
    contract.type, renderData, opts
  ), contract.type, renderData) + BODY_CSS(t, s.bodyStyles);

  $('#screen-preview').innerHTML = `
    <div class="preview-bar no-print">
      <button class="btn ghost" id="btn-pv-back">&#8594; ${isDraft ? 'رجوع للنموذج' : 'الرئيسية'}</button>
      <span class="pv-title">${t.icon} معاينة — ${t.title} ${isDraft ? '<span class="edit-badge">غير محفوظ</span>' : ''}</span>
      <span class="pv-spacer"></span>
      <button class="btn" id="btn-pv-edit">&#9998; تعديل البيانات</button>
      ${isDraft ? '<button class="btn primary" id="btn-pv-save">&#128190; حفظ</button>' : ''}
      ${window.api ? '<button class="btn" id="btn-pv-pdf">&#128462; حفظ PDF</button>' : ''}
      <button class="btn primary" id="btn-pv-print">&#128424; طباعة</button>
    </div>
    <div class="paper-area"><div class="paper-holder">${sheetHTML}</div></div>`;

  $('#btn-pv-back').addEventListener('click', () => {
    if (isDraft) openForm(contract.type, contract);
    else showScreen('home');
  });
  $('#btn-pv-edit').addEventListener('click', () => openForm(contract.type, contract));
  const saveBtn = $('#btn-pv-save');
  if (saveBtn) saveBtn.addEventListener('click', async () => {
    const c = await saveContract(contract.data);
    if (c) openPreview(c, false);
  });
  $('#btn-pv-print').addEventListener('click', () => doPrint());
  const pdfBtn = $('#btn-pv-pdf');
  if (pdfBtn) pdfBtn.addEventListener('click', () => {
    const name = t.title + ' - ' + (t.summary(contract.data) || nowDate()).replace(/[\\/:*?"<>|]/g, '-');
    window.api.exportPDF(name);
  });
  showScreen('preview');

  /* الجوال: المعاينة ورقة واحدة داخل التطبيق وأزرارها أيقونات في الأكشن بار */
  if (IS_MOBILE) {
    const acts = [
      { id: 'ma-pv-back', ico: '&#8594;', cls: 'ma-grey', l: 'رجوع' },
      { id: 'ma-pv-edit', ico: '&#9998;', cls: 'ma-blue', l: 'تعديل البيانات' }
    ];
    if (isDraft) acts.push({ id: 'ma-pv-save', ico: '&#128190;', cls: 'ma-green', l: 'حفظ' });
    acts.push({ id: 'ma-pv-print', ico: '&#128424;&#65039;', cls: 'ma-orange', l: 'طباعة' });
    setMobileActions(acts);
    $('#ma-pv-back').addEventListener('click', () => $('#btn-pv-back').click());
    $('#ma-pv-edit').addEventListener('click', () => $('#btn-pv-edit').click());
    const ms = $('#ma-pv-save');
    if (ms) ms.addEventListener('click', () => { const b = $('#btn-pv-save'); if (b) b.click(); });
    $('#ma-pv-print').addEventListener('click', () => doPrint());
  }
  /* المعاينة تُظهر الورقة كاملة (حاسبة وجوال) — بعد رسمها بإطارين للتأكد من القياس */
  requestAnimationFrame(() => { fitMobilePreview(); setTimeout(fitMobilePreview, 60); });
}

/* ================= الإحصائيات ================= */
/* مجموعات الفلترة (السيارات/الدراجات… للفصل قبل التصدير) */
const STAT_GROUPS = [
  { k: 'all', l: 'الكل', icon: '&#128203;', types: null },
  { k: 'cars', l: 'السيارات', icon: '&#128663;', types: ['car-sale', 'car-drive'] },
  { k: 'bikes', l: 'الدراجات', icon: '&#127949;', types: ['bike-sale', 'bike-drive'] },
  { k: 'estate', l: 'العقارات', icon: '&#127968;', types: ['estate-sale'] },
  { k: 'rent', l: 'إيجار البيوت', icon: '&#127969;', types: ['house-rent'] },
  { k: 'goods', l: 'بيع المواد', icon: '&#128722;', types: ['goods-sale'] }
].filter(g => !g.types || g.types.some(t => TEMPLATES[t])); /* تبويبات العقود الفعّالة فقط */
const STAT_PERIODS = [
  { k: 'day', l: 'اليوم' },
  { k: 'week', l: 'الأسبوع' },
  { k: 'month', l: 'الشهر' },
  { k: 'year', l: 'السنة' },
  { k: 'all', l: 'الكل' },
  { k: 'custom', l: 'تخصيص' }
];
let statPeriod = 'day';
let statGroup = 'all';
let statFrom = '';   // yyyy-mm-dd
let statTo = '';

function statDayStart(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }

/* مدى الفترة الزمنية [from, to] بالمللي ثانية حسب الاختيار */
function statRange() {
  const now = new Date();
  const dayStart = statDayStart(now);
  const DAY = 86400000;
  if (statPeriod === 'day') return { from: dayStart, to: dayStart + DAY - 1 };
  if (statPeriod === 'week') {
    /* الأسبوع يبدأ السبت (العُرف العراقي) */
    const back = (now.getDay() + 1) % 7;
    return { from: dayStart - back * DAY, to: dayStart + DAY - 1 };
  }
  if (statPeriod === 'month') return { from: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), to: dayStart + DAY - 1 };
  if (statPeriod === 'year') return { from: new Date(now.getFullYear(), 0, 1).getTime(), to: dayStart + DAY - 1 };
  if (statPeriod === 'custom') {
    const f = statFrom ? new Date(statFrom + 'T00:00:00').getTime() : -Infinity;
    const t = statTo ? new Date(statTo + 'T23:59:59').getTime() : Infinity;
    return { from: f, to: t };
  }
  return { from: -Infinity, to: Infinity }; // الكل
}

/* استخراج صف موحّد من أي عقد (يختلف تعيين الحقول حسب نوع العقد)
   المبالغ بصيغة العقد نفسها: فواصل + رمز $ للدولار — وعقود القيادة يوضع
   بدل إيجارها في عمود المبلغ، وإيجار البيت: الشهري بالمبلغ والمقدمة بالواصل */
function contractStatRow(c) {
  const t = TEMPLATES[c.type];
  const d = c.data || {};
  const M = v => MONEY_NUM(v, d.currency);
  let owner = '', seller = '', buyer = '', plate = '', chassis = '', vType = '',
      color = '', model = '', sale = '', paid = '', remain = '', inst = '';
  switch (c.type) {
    case 'car-sale':
      owner = d.legalOwner; seller = d.sellerName; buyer = d.buyerName; plate = PLATE(d);
      chassis = d.chassis; vType = d.vType; color = d.vColor; model = d.vModel;
      sale = M(d.price); paid = M(d.paid); remain = M(d.remaining); inst = M(d.installment); break;
    case 'bike-sale':
      owner = d.ownerName; seller = d.sellerName; buyer = d.buyerName; plate = '';
      chassis = d.chassis; vType = d.vType; color = d.vColor; model = d.vModel;
      sale = M(d.price); paid = M(d.paid); remain = M(d.remaining); inst = M(d.installment); break;
    case 'car-drive':
      owner = d.legalOwner; seller = d.ownName; buyer = d.drvName; plate = PLATE(d);
      chassis = d.chassis; vType = d.vType; color = d.vColor; model = d.vModel;
      sale = M(d.rent); break;
    case 'bike-drive':
      owner = d.ownerName; seller = d.ownName; buyer = d.drvName; plate = PLATE(d);
      chassis = d.chassis; vType = d.vType; color = d.vColor; model = d.vModel;
      sale = M(d.rent); break;
    case 'estate-sale':
      owner = d.sellerName; seller = d.sellerName; buyer = d.buyerName; plate = d.propNo;
      chassis = ''; vType = d.propType;
      sale = M(d.price); paid = M(d.paid); remain = M(d.remaining); inst = M(d.installment); break;
    case 'house-rent':
      owner = d.lessorName; seller = d.lessorName; buyer = d.lesseeName; plate = d.propNo;
      chassis = ''; vType = d.propType;
      sale = M(d.monthlyRent); paid = M(d.advance); break;
    case 'goods-sale': {
      /* عمود النوع = أول مادة (+ عدد بقية المواد) — والمبلغ = المجموع الكلي المحسوب */
      const its = goodsItems(d);
      buyer = d.buyerName;
      vType = its.length ? (its[0].name || '') + (its.length > 1 ? ' +' + (its.length - 1) : '') : '';
      const gt = goodsTotal(its);
      sale = gt ? M(String(gt)) : '';
      paid = M(d.paid); remain = M(d.remaining); inst = M(d.installment); break;
    }
  }
  const dt = new Date(c.createdAt || Date.now());
  const dateStr = (d.date || d.headerDate || (dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate())));
  return {
    id: c.id, type: c.type, typeName: t ? t.title : '', icon: t ? t.icon : '', accent: t ? t.accent : '',
    no: c.no != null ? c.no : '', owner: owner || '', seller: seller || '', buyer: buyer || '',
    plate: plate || '', chassis: chassis || '', vType: vType || '',
    color: color || '', model: model || '', sale: sale || '', paid: paid || '', remain: remain || '', inst: inst || '',
    ts: c.createdAt || 0, dateStr: dateStr
  };
}

/* العقود ضمن الفترة والمجموعة المختارتين (مرتبة من الأحدث) */
function statFiltered() {
  const { from, to } = statRange();
  const grp = STAT_GROUPS.find(g => g.k === statGroup);
  const types = grp ? grp.types : null;
  return DB.contracts
    .filter(c => (c.createdAt || 0) >= from && (c.createdAt || 0) <= to)
    .filter(c => !types || types.indexOf(c.type) > -1)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .map(contractStatRow);
}

function statPeriodLabel() {
  const p = STAT_PERIODS.find(x => x.k === statPeriod);
  if (statPeriod === 'custom') return 'من ' + (statFrom || '…') + ' إلى ' + (statTo || '…');
  return p ? p.l : '';
}

function renderStats() {
  const periodBtns = STAT_PERIODS.map(p =>
    `<button class="stt-per${statPeriod === p.k ? ' active' : ''}" data-per="${p.k}">${p.l}</button>`).join('');

  const custom = statPeriod === 'custom' ? `
    <div class="stt-custom">
      <label>من <input type="date" id="stt-from" value="${escAttr(statFrom)}"></label>
      <label>إلى <input type="date" id="stt-to" value="${escAttr(statTo)}"></label>
    </div>` : '';

  /* الفلاتر تُرسم مرة واحدة، والنتائج في حاوية مستقلة —
     فالكتابة في حقلي التاريخ تحدّث النتائج فقط ولا تُعيد رسم الحقول
     (إعادة رسمها كانت تسرق التركيز فيتعذّر إكمال كتابة السنة) */
  $('#screen-stats').innerHTML = `
    <div class="stt-head">
      <h2>&#128202; الإحصائيات</h2>
      <button class="btn success stt-export" id="stt-export">&#128229; تصدير Excel</button>
    </div>
    <div class="stt-periods">${periodBtns}</div>
    ${custom}
    <div id="stt-results"></div>`;

  $$('#screen-stats .stt-per').forEach(b => b.addEventListener('click', () => {
    statPeriod = b.dataset.per; renderStats();
  }));
  /* تحديث حي أثناء الكتابة أو الاختيار من التقويم — دون لمس الحقلين */
  const f = $('#stt-from'), tt = $('#stt-to');
  const onDate = () => {
    statFrom = f ? f.value : statFrom;
    statTo = tt ? tt.value : statTo;
    renderStatsResults();
  };
  if (f) { f.addEventListener('input', onDate); f.addEventListener('change', onDate); }
  if (tt) { tt.addEventListener('input', onDate); tt.addEventListener('change', onDate); }
  $('#stt-export').addEventListener('click', () => exportStatsExcel());

  renderStatsResults();
}

/* النتائج (المجموعات + الملخص + الجدول) — تُحدَّث وحدها عند تغيير التاريخ أو المجموعة */
function renderStatsResults() {
  const holder = $('#stt-results');
  if (!holder) return;
  const rows = statFiltered();
  /* عدّاد لكل نوع عقد ضمن الفترة (بلا فلترة المجموعة) */
  const { from, to } = statRange();
  const inPeriod = DB.contracts.filter(c => (c.createdAt || 0) >= from && (c.createdAt || 0) <= to);
  const typeCounts = {};
  Object.keys(TEMPLATES).forEach(k => { typeCounts[k] = inPeriod.filter(c => c.type === k).length; });

  const groupTabs = STAT_GROUPS.map(g =>
    `<button class="stt-grp${statGroup === g.k ? ' active' : ''}" data-grp="${g.k}">${g.icon} ${g.l}
      <span class="stt-gc">${g.types ? inPeriod.filter(c => g.types.indexOf(c.type) > -1).length : inPeriod.length}</span>
    </button>`).join('');

  /* بطاقات ملخّص لكل نوع عقد */
  const cards = Object.keys(TEMPLATES).map(k => {
    const t = TEMPLATES[k];
    return `<div class="stt-card ${t.accent}">
      <div class="stt-card-ico">${t.icon}</div>
      <div class="stt-card-n">${typeCounts[k]}</div>
      <div class="stt-card-l">${t.title}</div>
    </div>`;
  }).join('');

  /* جدول مفصّل — نفس أعمدة ملف Excel المطلوب تماماً
     (أيقونة النوع تبقى داخل خلية رقم العقد ليُعرف نوع كل صف في تبويب «الكل») */
  const tableRows = rows.map((r, i) => `
    <tr title="${escAttr(r.typeName)}">
      <td class="stt-seq">${i + 1}</td>
      <td class="stt-no">${r.icon} ${r.no !== '' ? '(' + r.no + ')' : '—'}</td>
      <td>${escAttr(r.buyer) || '—'}</td>
      <td>${escAttr(r.vType) || '—'}</td>
      <td>${escAttr(r.color) || '—'}</td>
      <td>${escAttr(r.model) || '—'}</td>
      <td class="stt-chassis">${escAttr(r.chassis) || '—'}</td>
      <td class="stt-money">${escAttr(r.sale) || '—'}</td>
      <td class="stt-money">${escAttr(r.paid) || '—'}</td>
      <td class="stt-money">${escAttr(r.remain) || '—'}</td>
      <td class="stt-money">${escAttr(r.inst) || '—'}</td>
      <td>${escAttr(r.dateStr)}</td>
    </tr>`).join('');

  const curGrp = STAT_GROUPS.find(g => g.k === statGroup);
  holder.innerHTML = `
    <div class="stt-grps">${groupTabs}</div>
    <div class="stt-summary">
      <div class="stt-total">
        <div class="stt-total-n">${rows.length}</div>
        <div class="stt-total-l">معاملة — ${statPeriodLabel()}${curGrp && curGrp.k !== 'all' ? ' • ' + curGrp.l : ''}</div>
      </div>
      <div class="stt-cards">${cards}</div>
    </div>
    ${rows.length ? `
    <div class="table-wrap stt-wrap"><table class="stt-table">
      <thead><tr>
        <th>ت</th><th>رقم العقد</th><th>اسم المشتري</th><th>نوع السيارة</th><th>اللون</th>
        <th>الموديل</th><th>الشاصي</th><th>مبلغ البيع</th><th>مبلغ الواصل</th><th>الباقي</th><th>القسط</th><th>التاريخ</th>
      </tr></thead>
      <tbody>${tableRows}</tbody>
    </table></div>` : '<div class="empty-state">لا توجد معاملات في هذه الفترة — غيّر الفترة أو المجموعة</div>'}`;

  $$('#stt-results .stt-grp').forEach(b => b.addEventListener('click', () => {
    statGroup = b.dataset.grp; renderStatsResults();
  }));
}

/* تصدير الإحصائيات المعروضة حالياً إلى ملف Excel */
async function exportStatsExcel() {
  const rows = statFiltered();
  if (!rows.length) { toast('لا توجد معاملات لتصديرها', false); return; }
  const grp = STAT_GROUPS.find(g => g.k === statGroup);
  const data = rows.map((r, i) => [
    i + 1, r.no !== '' ? r.no : '', r.buyer, r.vType, r.color, r.model, r.chassis,
    r.sale, r.paid, r.remain, r.inst, r.dateStr
  ]);
  const bytes = XLSX.build({
    sheetName: (grp && grp.k !== 'all' ? grp.l : 'المعاملات'),
    title: 'إحصائيات المعاملات — ' + statPeriodLabel() + (grp && grp.k !== 'all' ? ' — ' + grp.l : ''),
    headers: ['ت', 'رقم العقد', 'اسم المشتري', 'نوع السيارة', 'اللون', 'الموديل', 'الشاصي',
      'مبلغ البيع', 'مبلغ الواصل', 'الباقي', 'القسط', 'التاريخ'],
    rows: data,
    widths: [5, 10, 20, 20, 20, 20, 20, 20, 20, 20, 20, 14]
  });
  const stamp = new Date();
  const nameBase = 'احصائيات_' + (grp ? grp.l : 'الكل') + '_' + stamp.getFullYear() + '-' + pad2(stamp.getMonth() + 1) + '-' + pad2(stamp.getDate());
  await saveBinaryFile(nameBase + '.xlsx', bytes,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

/* حفظ ملف ثنائي: الحاسبة عبر حوار الحفظ، الجوال عبر جسر أندرويد، وإلا تنزيل المتصفح */
async function saveBinaryFile(fileName, bytes, mime) {
  try {
    if (window.api && window.api.saveFile) {
      const ok = await window.api.saveFile({ name: fileName, base64: XLSX.toBase64(bytes) });
      toast(ok ? 'تم تصدير الملف ✓' : 'أُلغي التصدير', ok !== false);
      return;
    }
    if (window.AndroidFile && window.AndroidFile.save) {
      const res = window.AndroidFile.save(fileName, XLSX.toBase64(bytes));
      toast(res ? 'حُفظ في مجلد التنزيلات: ' + fileName + ' ✓' : 'تعذّر الحفظ', !!res);
      return;
    }
    const blob = new Blob([bytes], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    toast('تم تنزيل الملف ✓');
  } catch (e) {
    toast('تعذّر تصدير الملف', false);
  }
}

/* ================= النسخة الاحتياطية الكاملة =================
   ملف واحد يحمل كل شيء: العقود بأرقامها وتواريخها وصور أطرافها،
   وإعدادات كل نموذج (النصوص والألوان والأحجام والبنود والشعارات
   والعلامات المائية)، وعدادات الترقيم، وخيار الشهود، واسم الطابعة.
   والإحصائيات تعود تلقائياً لأنها محسوبة من العقود نفسها.

   نقطة جوهرية: على الحاسبة تُحفظ الصور كملفات مستقلة ويُخزَّن مسارها
   (file:///…) داخل البيانات — فنسخة تحمل المسارات وحدها تصل الجهاز الآخر
   بصور مكسورة. لذلك تُقرأ كل صورة وتُدمج داخل الملف عند التصدير،
   وتُعاد كتابتها ملفات عند الاستعادة. لا يُنسخ الحساب ولا ربط الجهاز
   (لأن لكل جهاز حسابه الواحد) — البيانات فقط */
const BACKUP_TAG = 'oqood-backup';

/* مرور شامل على البيانات لتحويل كل قيمة صورة — بذاكرة تمنع تكرار التحويل */
async function mapDeepImages(value, conv, cache) {
  if (typeof value === 'string') {
    if (cache.has(value)) return cache.get(value);
    const out = await conv(value);
    cache.set(value, out);
    return out;
  }
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i++) out.push(await mapDeepImages(value[i], conv, cache));
    return out;
  }
  if (value && typeof value === 'object') {
    const out = {};
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i++) out[keys[i]] = await mapDeepImages(value[keys[i]], conv, cache);
    return out;
  }
  return value;
}

/* عدّ الصور داخل النسخة — لعرضه للمستخدم قبل الاستعادة */
function countImages(value, seen) {
  seen = seen || new Set();
  let n = 0;
  const walk = v => {
    if (typeof v === 'string') {
      if (v.indexOf('data:image') === 0 && !seen.has(v)) { seen.add(v); n++; }
      return;
    }
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (v && typeof v === 'object') Object.keys(v).forEach(k => walk(v[k]));
  };
  walk(value);
  return n;
}

function backupStamp(ts) {
  const d = new Date(ts || Date.now());
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
    '_' + pad2(d.getHours()) + '-' + pad2(d.getMinutes());
}

/* تصدير: يجمع كل شيء ويدمج الصور ثم يحفظ الملف */
async function exportBackup(btn) {
  const setBusy = on => { if (btn) { btn.disabled = on; btn.classList.toggle('busy', on); } };
  setBusy(true);
  try {
    toast('جارٍ تجهيز النسخة — قد يستغرق قليلاً مع الصور…');
    const raw = { settings: DB.settings, contracts: DB.contracts, counters: DB.counters };
    /* الصور المحفوظة كملفات تُقرأ وتُدمج داخل النسخة */
    const data = await mapDeepImages(JSON.parse(JSON.stringify(raw)),
      async s => (IMGS.isStored(s) ? (await IMGS.toDataUrl(s)) : s), new Map());
    const payload = {
      app: BACKUP_TAG,
      formatVersion: 1,
      appVersion: appVersion() || '',
      createdAt: Date.now(),
      createdAtText: new Date().toLocaleString('ar-IQ'),
      stats: {
        contracts: (data.contracts || []).length,
        types: Object.keys(data.settings || {}).filter(k => TEMPLATES[k]).length,
        images: countImages(data)
      },
      prefs: { printerName: localStorage.getItem('printerName') || '' },
      data: data
    };
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    await saveBinaryFile('نسخة-احتياطية-العقود_' + backupStamp() + '.json', bytes, 'application/json');
  } catch (e) {
    toast('تعذّر إنشاء النسخة الاحتياطية', false);
  } finally {
    setBusy(false);
  }
}

/* قراءة الملف المختار نصاً */
function readFileText(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || ''));
    fr.onerror = () => reject(fr.error || new Error('read'));
    fr.readAsText(file);
  });
}

/* استعادة: تستبدل كل البيانات الحالية بما في الملف — بعد تأكيد صريح */
async function importBackup(file, btn) {
  const setBusy = on => { if (btn) { btn.disabled = on; btn.classList.toggle('busy', on); } };
  let payload;
  try {
    payload = JSON.parse(await readFileText(file));
  } catch (e) {
    toast('الملف غير صالح — اختر ملف نسخة احتياطية بصيغة .json', false);
    return;
  }
  if (!payload || payload.app !== BACKUP_TAG || !payload.data) {
    toast('هذا ليس ملف نسخة احتياطية لهذا البرنامج', false);
    return;
  }
  const st = payload.stats || {};
  const ok = await confirmDialog(
    'استعادة النسخة الاحتياطية: ' + (st.contracts || 0) + ' عقداً و' + (st.images || 0) + ' صورة — ' +
    'محفوظة بتاريخ ' + (payload.createdAtText || '') + '. ' +
    'ستُستبدل كل العقود والإعدادات الموجودة حالياً على هذا الجهاز. هل تتابع؟');
  if (!ok) return;

  setBusy(true);
  try {
    toast('جارٍ الاستعادة…');
    const d = payload.data || {};
    /* الصور المضمّنة تُعاد ملفات على الحاسبة، وتبقى مضمّنة على الجوال */
    const restored = await mapDeepImages({
      settings: d.settings || {}, contracts: d.contracts || [], counters: d.counters || {}
    }, async s => (s.indexOf('data:image') === 0 ? await IMGS.store(s) : s), new Map());

    DB.settings = restored.settings;
    DB.contracts = restored.contracts;
    DB.counters = restored.counters;
    /* عدادات الترقيم تُصحَّح من العقود نفسها حتى لا يتكرر رقم عقد بعد الاستعادة */
    DB.contracts.forEach(c => {
      if (c && c.no && c.no > (DB.counters[c.type] || 0)) DB.counters[c.type] = c.no;
    });
    rebuildIndexes();
    await STORE.saveNow();
    if (payload.prefs && payload.prefs.printerName) {
      localStorage.setItem('printerName', payload.prefs.printerName);
    }
    migrateGlobalWatermark();
    migrateGlobalWitnesses();
    toast('تمت الاستعادة: ' + DB.contracts.length + ' عقداً ✓');
    settingsPicked = null;
    renderSettings();
    window.scrollTo(0, 0);
  } catch (e) {
    toast('تعذّرت الاستعادة — الملف قد يكون ناقصاً', false);
  } finally {
    setBusy(false);
  }
}

/* بطاقة النسخ الاحتياطي — تظهر في الإعدادات على الحاسبة والجوال */
function backupCardHtml() {
  const imgs = countImages({ s: DB.settings, c: DB.contracts });
  return `
    <div class="backup-card">
      <div class="bk-head">
        <span class="bk-ico">&#128190;</span>
        <div class="bk-ttl">
          <b>النسخة الاحتياطية الكاملة</b>
          <small>كل شيء في ملف واحد: العقود وصورها والإعدادات والشعارات والعلامات المائية والبنود وعدادات الترقيم — والإحصائيات تعود معها</small>
        </div>
      </div>
      <div class="bk-stats">
        <span><b>${DB.contracts.length}</b> عقد</span>
        <span><b>${Object.keys(DB.settings || {}).filter(k => TEMPLATES[k]).length}</b> نموذج معدَّل</span>
        <span><b>${imgs}</b> صورة</span>
      </div>
      <div class="bk-btns">
        <button class="btn primary" id="btn-backup-export">&#128229; حفظ نسخة احتياطية الآن</button>
        <label class="btn success bk-import">&#128228; استعادة من ملف
          <input type="file" id="bk-file" accept="*/*" hidden></label>
      </div>
      <small class="bk-note">&#9888;&#65039; الاستعادة تستبدل كل البيانات الحالية على هذا الجهاز. حساب الدخول وربط الجهاز لا يدخلان النسخة (لكل جهاز حسابه الخاص).</small>
    </div>`;
}

function wireBackupCard() {
  const ex = $('#btn-backup-export');
  if (ex) ex.addEventListener('click', () => exportBackup(ex));
  const fi = $('#bk-file');
  if (fi) fi.addEventListener('change', async () => {
    const f = fi.files && fi.files[0];
    fi.value = '';
    if (f) await importBackup(f, fi.closest('.bk-import'));
  });
}

/* ================= سجل العقود ================= */
let archiveType = 'all'; // القسم المعروض حالياً

function renderArchive(filter) {
  const q = (filter || '').trim();

  /* عدّاد العقود لكل قسم */
  const counts = { all: DB.contracts.length };
  Object.keys(TEMPLATES).forEach(k => {
    counts[k] = DB.contracts.filter(c => c.type === k).length;
  });
  if (archiveType !== 'all' && !TEMPLATES[archiveType]) archiveType = 'all';

  let list = DB.contracts.slice().sort((a, b) => b.updatedAt - a.updatedAt);
  if (archiveType !== 'all') list = list.filter(c => c.type === archiveType);
  if (q) {
    list = list.filter(c => {
      const t = TEMPLATES[c.type];
      /* أسماء المواد (عقد بيع المواد) تدخل البحث أيضاً */
      const hay = (t ? t.title : '') + ' ' + Object.values(c.data).map(v =>
        typeof v === 'string' ? v :
        (Array.isArray(v) ? v.map(x => (x && x.name) || '').join(' ') : '')
      ).join(' ');
      return hay.includes(q);
    });
  }

  /* تبويبات الأقسام */
  const tabs = `
    <div class="arc-tabs">
      <button class="arc-tab all${archiveType === 'all' ? ' active' : ''}" data-arct="all">
        &#128450; الكل <span class="arc-count">${counts.all}</span>
      </button>
      ${Object.keys(TEMPLATES).map(id => {
        const t = TEMPLATES[id];
        return `<button class="arc-tab ${t.accent}${archiveType === id ? ' active' : ''}" data-arct="${id}">
          ${t.icon} ${t.title} <span class="arc-count">${counts[id]}</span>
        </button>`;
      }).join('')}
    </div>`;

  const showTypeCol = archiveType === 'all';
  const rows = list.map(c => {
    const t = TEMPLATES[c.type];
    if (!t) return '';
    const d = new Date(c.updatedAt);
    const when = d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    return `
      <tr>
        <td class="td-no">${c.no != null ? '( ' + c.no + ' )' : '—'}</td>
        ${showTypeCol ? `<td><span class="type-chip ${t.accent}">${t.icon} ${t.title}</span></td>` : ''}
        <td class="td-summary">${escAttr(t.summary(c.data)) || '—'}</td>
        <td>${escAttr(c.data.date || c.data.headerDate || '—')}</td>
        <td class="td-when">${when}</td>
        <td class="td-actions">
          <button class="btn small" data-act="preview" data-id="${c.id}">&#128065; معاينة</button>
          <button class="btn small" data-act="edit" data-id="${c.id}">&#9998; تعديل</button>
          <button class="btn small danger" data-act="del" data-id="${c.id}">&#128465; حذف</button>
        </td>
      </tr>`;
  }).join('');

  const sectionTitle = archiveType === 'all'
    ? 'سجل العقود المحفوظة'
    : 'سجل ' + TEMPLATES[archiveType].title;
  const emptyMsg = archiveType === 'all'
    ? 'لا توجد عقود محفوظة بعد — أنشئ عقداً جديداً من الشاشة الرئيسية'
    : 'لا توجد عقود محفوظة في قسم "' + TEMPLATES[archiveType].title + '" بعد';

  $('#screen-archive').innerHTML = `
    <div class="archive-head">
      <h2>&#128451; ${sectionTitle} <span class="count-badge">${list.length}</span></h2>
      <input type="text" id="archive-search" placeholder="&#128269; بحث بالاسم أو النوع أو رقم الشاصي..." value="${escAttr(q)}">
    </div>
    ${tabs}
    ${list.length ? `
    <div class="table-wrap"><table class="archive-table">
      <thead><tr><th>رقم العقد</th>${showTypeCol ? '<th>نوع العقد</th>' : ''}<th>الأطراف</th><th>تاريخ العقد</th><th>آخر حفظ</th><th>إجراءات</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>` : '<div class="empty-state">' + emptyMsg + '</div>'}`;

  /* التنقل بين الأقسام */
  $$('#screen-archive .arc-tab').forEach(b => b.addEventListener('click', () => {
    archiveType = b.dataset.arct;
    renderArchive($('#archive-search') ? $('#archive-search').value : '');
  }));

  const search = $('#archive-search');
  search.addEventListener('input', () => {
    const pos = search.selectionStart;
    renderArchive(search.value);
    const s2 = $('#archive-search');
    s2.focus(); s2.setSelectionRange(pos, pos);
  });

  $$('#screen-archive [data-act]').forEach(b => b.addEventListener('click', async () => {
    const c = DB.contracts.find(x => x.id === b.dataset.id);
    if (!c) return;
    if (b.dataset.act === 'preview') openPreview(c, false);
    else if (b.dataset.act === 'edit') openForm(c.type, c);
    else if (b.dataset.act === 'del') {
      if (await confirmDialog('هل أنت متأكد من حذف هذا العقد نهائياً؟')) {
        DB.contracts = DB.contracts.filter(x => x.id !== c.id);
        recomputeCounter(c.type);
        cleanupRemovedPhotos(c.data, {}); // صور العقد المحذوف تُحذف من مجلد الصور
        STORE.save();
        toast('تم حذف العقد');
        renderArchive($('#archive-search') ? $('#archive-search').value : '');
      }
    }
  }));
}

/* قسم الطابعة في الإعدادات: اختيار الطابعة المعتمدة للطباعة المباشرة (خاص بهذا الجهاز) */
async function fillPrinterCard() {
  const card = $('#printer-card');
  if (!card || !window.api || !window.api.printers) return;
  let printers = [];
  try { printers = await window.api.printers(); } catch (e) { printers = []; }
  const saved = localStorage.getItem('printerName') || '';
  const opts = ['<option value="">لم تُحدد — سيُطلب الاختيار عند أول طباعة ثم تُحفظ تلقائياً</option>']
    .concat(printers.map(p =>
      `<option value="${escAttr(p.name)}"${p.name === saved ? ' selected' : ''}>${escAttr(p.displayName || p.name)}${p.isDefault ? ' (طابعة النظام الافتراضية)' : ''}</option>`));
  card.innerHTML = `
    <div class="printer-row">
      <span class="printer-ico">&#128424;</span>
      <label class="fld printer-fld"><span>الطابعة المعتمدة — تُطبع العقود عليها مباشرة بدون نافذة اختيار</span>
        <select id="printer-select">${opts.join('')}</select></label>
      <button class="btn small ghost" id="printer-clear" title="مسح الطابعة المحفوظة">&#8635; مسح</button>
    </div>
    <p class="hint">${saved
      ? 'الطابعة المحفوظة: <b>' + escAttr(saved) + '</b> — كل ضغطة طباعة ترسل العقد فوراً ✓'
      : (printers.length ? 'اختر طابعة من القائمة أو اترك الأمر لأول طباعة — بعدها تصبح الطباعة مباشرة بضغطة واحدة' : 'لا توجد طابعات مكتشفة على هذا الجهاز حالياً')}</p>`;
  card.hidden = false;
  $('#printer-select').addEventListener('change', () => {
    const v = $('#printer-select').value;
    if (v) {
      localStorage.setItem('printerName', v);
      toast('حُفظت الطابعة «' + v + '» — الطباعة الآن مباشرة ✓');
    } else {
      localStorage.removeItem('printerName');
      toast('أُلغيت الطابعة المحفوظة');
    }
    fillPrinterCard();
  });
  $('#printer-clear').addEventListener('click', () => {
    localStorage.removeItem('printerName');
    toast('مُسحت الطابعة المحفوظة — سيُطلب الاختيار عند الطباعة القادمة');
    fillPrinterCard();
  });
}

/* ================= الإعدادات ================= */
/* ============ الجوال فقط: الإعدادات على مستويين ============
   الشريط الأفقي للعقود كان متعباً ومشوّهاً (السحب يُفسّر ضغطاً فيرجع لأول عقد).
   البديل: شاشة تختار منها العقد، ثم شاشة كاملة لإعدادات ذلك العقد، ثم رجوع.
   نسخة الحاسبة تبقى كما هي تماماً بشريط التبويبات والمعاينة الجانبية. */
function renderSettingsPicker() {
  const cards = Object.keys(TEMPLATES).map(id => {
    const t = TEMPLATES[id];
    return `<button class="set-card ${t.accent}" data-set="${id}">
      <span class="sc-icon">${t.icon}</span>
      <span class="sc-txt"><b>${t.title}</b><small>${t.desc}</small></span>
      <span class="sc-go">&#10094;</span>
    </button>`;
  }).join('');

  $('#screen-settings').innerHTML = `
    <div class="settings-head">
      <h2>&#9881; الإعدادات</h2>
      ${appVersion() ? '<span class="ver-chip">&#128230; الإصدار ' + escAttr(appVersion()) + '</span>' : ''}
    </div>
    <p class="hint set-hint">اختر العقد الذي تريد ضبط إعداداته — تُفتح إعداداته بشاشة كاملة</p>
    <div class="set-cards">${cards}</div>
    ${backupCardHtml()}
    <div class="printer-card" id="printer-card" hidden></div>`;

  $$('#screen-settings [data-set]').forEach(b => b.addEventListener('click', () => {
    settingsTab = b.dataset.set;
    settingsPicked = b.dataset.set;
    renderSettings();
    window.scrollTo(0, 0);
  }));
  wireBackupCard();
  fillPrinterCard();
}

function renderSettings() {
  /* حماية: إن كان التبويب المحفوظ لعقد معطّل يُفتح أول عقد فعّال */
  if (!TEMPLATES[settingsTab]) settingsTab = Object.keys(TEMPLATES)[0];
  /* الجوال: تُعرض قائمة العقود أولاً — ولا يُفتح أي عقد إلا باختياره */
  if (IS_MOBILE && !settingsPicked) { renderSettingsPicker(); return; }

  const tabs = Object.keys(TEMPLATES).map(id => {
    const t = TEMPLATES[id];
    return `<button class="stab ${id === settingsTab ? 'active' : ''}" data-tab="${id}">${t.icon} ${t.title}</button>`;
  }).join('');

  const t = TEMPLATES[settingsTab];
  const s = getSettings(settingsTab);

  /* الشهود: خيار خاص بهذا العقد وحده — لا يمسّ بقية العقود */
  const witnessInner = `
    <div class="gopt-box">
      <label class="gopt-toggle">
        <input type="checkbox" id="opt-witness"${getWitnesses(settingsTab) ? ' checked' : ''}>
        <span><b>&#128100; إظهار الشهود في «${escAttr(t.title)}»</b> — شاهدان تحت التواقيع، لهذا العقد وحده دون بقية العقود. تُكتب أسماؤهما من نموذج العقد.</span>
      </label>
    </div>`;

  /* العلامة المائية: مخصّصة لهذا العقد وحده — لكل عقد علامته المستقلة */
  const wmPct = Math.round(s.watermark.opacity * 100);
  const wmInner = `
    <div class="gopt-box">
      <div class="gopt-wm">
        <div class="gopt-wm-head">&#128504;&#65039; العلامة المائية الخاصة بـ «${t.title}» — لا تؤثر على بقية العقود</div>
        <div class="gopt-wm-row">
          <div class="wm-preview" id="wm-preview">${s.watermark.image ? '<img src="' + escAttr(s.watermark.image) + '">' : '<span>لا توجد علامة مائية لهذا العقد</span>'}</div>
          <div class="gopt-wm-ctrls">
            <div class="wm-btns">
              <label class="btn small primary">&#128228; اختيار صورة العلامة<input type="file" accept="image/*" id="wm-file" hidden></label>
              <button class="btn small danger" id="wm-remove"${s.watermark.image ? '' : ' hidden'}>&#10006; إزالة العلامة</button>
            </div>
            <label class="wm-op">
              <span>الوضوح / الشفافية <b id="wm-op-v">${wmPct}%</b> <small>(كلما قلّ الرقم كانت أشفّ)</small></span>
              <input type="range" id="wm-opacity" min="3" max="60" step="1" value="${wmPct}">
            </label>
          </div>
        </div>
      </div>
    </div>`;

  const textFields = t.settingsDef.map(f => {
    const st = s.styles[f.k];
    const styleControls = st ? `
      <label class="sf-color"><span>اللون</span><input type="color" id="sc_${f.k}" value="${escAttr(st.color || '#000000')}"></label>
      <label class="sf-size"><span>حجم الخط</span><input type="number" id="ss_${f.k}" step="0.5" min="6" max="80" value="${st.size != null ? st.size : ''}"></label>
      <label class="sf-bold" title="خط غامق / عادي"><span>غامق</span><input type="checkbox" id="sb_${f.k}"${st.bold !== false ? ' checked' : ''}><b>B</b></label>
      <button class="btn small ghost sf-reset" data-reset="${f.k}" title="استعادة اللون والحجم والغامق الافتراضي">&#8635;</button>`
      : '<span></span><span></span><span></span><span></span>';
    return `<div class="sfield-row">
      <label class="fld"><span>${f.l}</span><input type="text" id="s_${f.k}" value="${escAttr(s.texts[f.k] != null ? s.texts[f.k] : '')}"></label>
      ${styleControls}
    </div>`;
  }).join('');

  /* التحكم بالإزاحة العمودية للعقد كله في الورقة (رفع/إنزال) */
  const offY = s.bodyStyles._offsetY || 0;
  const offsetRow = t.bodyBoxSel ? `
    <div class="body-offset">
      <span class="bo-lbl">&#8597; رفع / إنزال العقد في الورقة (مم) — سالب = للأعلى، موجب = للأسفل</span>
      <input type="number" id="body_offset" step="0.5" min="-30" max="30" value="${offY || ''}" placeholder="0">
      <button class="btn small ghost" id="body_offset_reset" title="استعادة الوضع الافتراضي">&#8635;</button>
    </div>` : '';

  /* حجم الصورة الشخصية للمشتري (مم) — لعقد بيع المواد */
  const ppSize = s.bodyStyles._photoSize || 0;
  const photoRow = t.photoSel ? `
    <div class="body-offset">
      <span class="bo-lbl">&#128100; حجم الصورة الشخصية ومربع البصمة في العقد (مم) — الافتراضي ${t.photoDef}</span>
      <input type="number" id="photo_size" step="1" min="12" max="45" value="${ppSize || ''}" placeholder="${t.photoDef}">
      <button class="btn small ghost" id="photo_size_reset" title="استعادة الحجم الافتراضي">&#8635;</button>
    </div>` : '';

  /* مجموعات نصوص جسم العقد: البنود، الملاحظات، الأطراف… — لون + حجم + مسافة + غامق */
  const bodyRows = offsetRow + photoRow + (t.bodyStyles || []).map(g => {
    const st = s.bodyStyles[g.k];
    return `<div class="body-card">
      <div class="body-card-title">${g.l}</div>
      <div class="body-card-ctrls">
        <label class="bcc"><span>اللون</span><input type="color" id="bc_${g.k}" value="${escAttr(st.color || '#000000')}"></label>
        <label class="bcc"><span>حجم الخط</span><input type="number" id="bz_${g.k}" step="0.5" min="6" max="80" value="${st.size != null ? st.size : ''}"></label>
        <label class="bcc"><span>المسافة (مم)</span><input type="number" id="bg_${g.k}" step="0.5" min="0" max="15" value="${st.gap != null && st.gap !== 0 ? st.gap : ''}" placeholder="0"></label>
        <label class="sf-bold" title="خط غامق / عادي"><span>غامق</span><input type="checkbox" id="bb_${g.k}"${st.bold ? ' checked' : ''}><b>B</b></label>
        <button class="btn small ghost sf-reset" data-breset="${g.k}" title="استعادة الافتراضي">&#8635;</button>
      </div>
    </div>`;
  }).join('');

  /* بنود/شروط العقد — قابلة للتعديل والإضافة والحذف */
  const clauseRows = s.clauses.map((c, i) => `
    <div class="clause-row" data-ci="${i}">
      <span class="clause-num">${i + 1}</span>
      <textarea class="clause-ta" rows="2">${escAttr(c)}</textarea>
      <button class="btn small danger clause-del" data-cdel="${i}" title="حذف هذا البند">&#10006;</button>
    </div>`).join('');

  const slots = t.slots.map(sl => {
    const img = s.images[sl.id];
    const size = s.imgSizes[sl.id] || {};
    return `
      <div class="slot-box">
        <div class="slot-preview">${img ? '<img src="' + img + '">' : '<span class="slot-empty">لا توجد صورة<br>سيظهر مكانها فارغاً في العقد</span>'}</div>
        <div class="slot-label">${sl.l}</div>
        <div class="slot-size">
          <label><span>العرض (مم)</span><input type="number" id="sw_${sl.id}" step="1" min="5" max="${sl.maxW || 62}" value="${size.w != null ? size.w : ''}"></label>
          <label><span>الارتفاع (مم)</span><input type="number" id="sh_${sl.id}" step="1" min="5" max="${sl.maxH || 48}" value="${size.h != null ? size.h : ''}"></label>
          <button class="btn small ghost" data-szreset="${sl.id}" title="استعادة الحجم والموضع الافتراضي">&#8635;</button>
        </div>
        <div class="slot-size">
          <label title="موجب = يمين، سالب = يسار"><span>تحريك يمين/يسار</span><input type="number" id="sx_${sl.id}" step="0.5" min="-40" max="40" value="${size.x ? size.x : ''}" placeholder="0"></label>
          <label title="موجب = أسفل، سالب = أعلى"><span>تحريك فوق/تحت</span><input type="number" id="sy_${sl.id}" step="0.5" min="-40" max="40" value="${size.y ? size.y : ''}" placeholder="0"></label>
          <span></span>
        </div>
        <div class="slot-btns">
          <label class="btn small">&#128228; رفع صورة<input type="file" accept="image/*" data-slot="${sl.id}" hidden></label>
          ${img ? '<button class="btn small danger" data-rmslot="' + sl.id + '">&#10006; إزالة</button>' : ''}
        </div>
      </div>`;
  }).join('');

  /* على الجوال: كل قسم يُطوى ويُفتح عند الحاجة — فتبقى الإعدادات صفحة قصيرة مرتبة */
  const sec = (title, hint, inner, open) => IS_MOBILE
    ? `<details class="m-sec"${open ? ' open' : ''}><summary>${title}</summary><p class="hint">${hint}</p>${inner}</details>`
    : `<h3>${title}</h3><p class="hint">${hint}</p>${inner}`;

  /* الجوال: ترويسة العقد المفتوح + زر رجوع لقائمة العقود — بلا أي شريط أفقي */
  const head = IS_MOBILE
    ? `<div class="settings-head mob">
         <button class="btn ghost set-back" id="btn-set-back" title="رجوع لقائمة العقود">&#8594;</button>
         <h2>${t.icon} ${t.title}</h2>
       </div>`
    : `<div class="settings-head">
         <h2>&#9881; الإعدادات — لكل نموذج إعداداته الخاصة</h2>
         ${appVersion() ? '<span class="ver-chip">&#128230; الإصدار ' + escAttr(appVersion()) + '</span>' : ''}
       </div>`;

  $('#screen-settings').innerHTML = `
    ${head}
    ${IS_MOBILE ? '' : backupCardHtml()}
    <div class="printer-card" id="printer-card" hidden></div>
    <div class="settings-layout">
      ${IS_MOBILE ? '' : '<div class="settings-tabs">' + tabs + '</div>'}
      <div class="settings-panel">
        ${sec('&#128100; الشهود — لكل العقود',
          'مفتاح واحد يُطبَّق على جميع النماذج معاً — يُحفظ فور تغييره',
          witnessInner, false)}
        ${sec('&#128504;&#65039; العلامة المائية — خاصة بـ ' + t.title,
          'لكل عقد علامته المائية المستقلة — اختر صورة وتحكّم بوضوحها، وتظهر في هذا العقد وحده',
          wmInner, false)}
        ${sec('&#128221; بيانات الترويسة — ' + t.title,
          'غيّر النص واللون وحجم الخط والغامق <b>B</b> لكل سطر في ترويسة العقد — وزر &#8635; يعيد الافتراضي',
          '<div class="s-rows">' + textFields + '</div>', true)}
        ${sec('&#128396;&#65039; نصوص جسم العقد',
          'كل مجموعة نصوص (البنود، الملاحظات، الأطراف، التواقيع…) لها تحكم واحد بحجم الخط واللون والغامق <b>B</b>',
          '<div class="s-rows">' + bodyRows + '</div>', false)}
        ${sec('&#128220; شروط العقد (البنود)',
          'عدّل نص كل بند، أو احذفه، أو أضف بنداً جديداً — رقّم بنودك كما تريد (١، ٢، ٣…) وستُطبع كما تكتبها',
          '<div class="clauses-box">' + clauseRows + '</div>' +
          '<button class="btn small" id="btn-add-clause">&#10133; إضافة بند جديد</button>' +
          '<button class="btn small ghost" id="btn-reset-clauses" style="margin-right:8px">&#8635; استعادة البنود الافتراضية</button>', false)}
        ${sec('&#9998;&#65039; تخصيص الحقول: إخفاء أو إضافة',
          'أزل العلامة من أي حقل لإخفائه من النموذج والعقد المطبوع، وأضف حقلاً جديداً يُطبع في أسفل العقد — لهذا العقد وحده',
          fieldsPanelHTML(settingsTab), false)}
        ${sec('&#128444; صور الترويسة',
          'ارفع الشعار وصور المركبات وتحكم بالحجم بالمليمتر وحرّكها يمين/يسار وفوق/تحت',
          '<div class="slots-grid">' + slots + '</div>', false)}
        <div class="settings-actions">
          <button class="btn primary big" id="btn-settings-save">&#128190; حفظ الإعدادات</button>
          <button class="btn ghost" id="btn-settings-reset">&#8635; استعادة الافتراضي لهذا النموذج</button>
        </div>
      </div>
      ${IS_MOBILE ? '<button class="msp-fab" id="btn-msp" title="معاينة حية">&#128065;&#65039;</button>' : ''}
      <div class="settings-preview">
        <h3>&#128065; معاينة حية</h3>
        <p class="hint">تتحدّث فوراً مع كل تغيير — اضغط "حفظ الإعدادات" للتثبيت</p>
        <div class="sp-clip"><div class="sp-inner" id="sp-sheet"></div></div>
      </div>
    </div>`;

  $$('.stab').forEach(b => b.addEventListener('click', () => { settingsTab = b.dataset.tab; renderSettings(); }));

  /* الجوال: الرجوع لقائمة العقود */
  const setBack = $('#btn-set-back');
  if (setBack) setBack.addEventListener('click', () => {
    settingsPicked = null;
    renderSettings();
    window.scrollTo(0, 0);
  });

  wireBackupCard();
  fillPrinterCard();

  /* المعاينة الحية: أي تغيير في النصوص أو الألوان أو الأحجام يظهر فوراً */
  $$('#screen-settings .settings-panel input').forEach(el => {
    if (el.type !== 'file') el.addEventListener('input', updateSettingsPreview);
  });
  $$('#screen-settings .clause-ta').forEach(el => el.addEventListener('input', updateSettingsPreview));
  updateSettingsPreview();

  /* ===== الشهود والعلامة المائية — كلاهما خاص بهذا العقد، يُحفظ فور تغييره ===== */
  const witToggle = $('#opt-witness');
  if (witToggle) witToggle.addEventListener('change', () => {
    /* يُحفظ باسم العقد المعروض وقتها فلا يتسرّب إلى غيره */
    const type = settingsTab;
    setWitnesses(type, witToggle.checked);
    updateSettingsPreview();
    const nm = TEMPLATES[type] ? TEMPLATES[type].title : '';
    toast(witToggle.checked
      ? 'تم تفعيل الشهود في «' + nm + '» ✓'
      : 'تم إخفاء الشهود من «' + nm + '»');
  });
  const curWm = () => ((DB.settings[settingsTab] || {}).watermark || {}).image || '';
  const wmFile = $('#wm-file');
  if (wmFile) wmFile.addEventListener('change', async () => {
    const file = wmFile.files[0];
    if (!file) return;
    const dataUrl = await prepareImage(file, false);      // PNG بشفافية مثل الشعار
    const stored = await IMGS.store(dataUrl);
    const prev = curWm();
    if (prev && prev !== stored && IMGS.isStored(prev)) bgWrite(IMGS.remove(prev));
    setWatermark(settingsTab, w => { w.image = stored; w.enabled = true; });
    toast('تم حفظ العلامة المائية لعقد «' + t.title + '» ✓');
    renderSettings();
  });
  const wmRemove = $('#wm-remove');
  if (wmRemove) wmRemove.addEventListener('click', () => {
    const prev = curWm();
    if (prev && IMGS.isStored(prev)) bgWrite(IMGS.remove(prev));
    setWatermark(settingsTab, w => { w.image = ''; });
    toast('تمت إزالة العلامة المائية من عقد «' + t.title + '»');
    renderSettings();
  });
  const wmOpacity = $('#wm-opacity');
  if (wmOpacity) wmOpacity.addEventListener('input', () => {
    const v = parseInt(wmOpacity.value, 10);
    const lbl = $('#wm-op-v'); if (lbl) lbl.textContent = v + '%';
    setWatermark(settingsTab, w => { w.opacity = v / 100; });
    updateSettingsPreview();
  });

  /* بنود العقد: إضافة / حذف / استعادة الافتراضي */
  const readClauses = () => $$('#screen-settings .clause-ta').map(ta => ta.value);
  const rerenderClauses = list => {
    if (!DB.settings[settingsTab]) DB.settings[settingsTab] = {};
    DB.settings[settingsTab].clauses = list;
    renderSettings();
    /* أبقِ قسم الشروط مفتوحاً بعد إعادة الرسم */
    const secs = $$('#screen-settings .m-sec');
    if (secs.length) { const cl = secs.find(x => x.querySelector('.clauses-box')); if (cl) cl.open = true; }
  };
  const addBtn = $('#btn-add-clause');
  if (addBtn) addBtn.addEventListener('click', () => rerenderClauses(readClauses().concat([''])));
  $$('#screen-settings [data-cdel]').forEach(b => b.addEventListener('click', () => {
    const i = parseInt(b.dataset.cdel, 10);
    rerenderClauses(readClauses().filter((_, idx) => idx !== i));
  }));
  const rstBtn = $('#btn-reset-clauses');
  if (rstBtn) rstBtn.addEventListener('click', async () => {
    if (await confirmDialog('استعادة البنود الافتراضية لهذا العقد؟')) {
      if (DB.settings[settingsTab]) delete DB.settings[settingsTab].clauses;
      renderSettings();
    }
  });

  /* تخصيص الحقول: الإخفاء يُحفظ فور تغييره، والإضافة والحذف يعيدان رسم القسم */
  $$('#screen-settings [data-fvis]').forEach(cb => cb.addEventListener('change', () => {
    const p = getFieldPrefs(settingsTab);
    const k = cb.dataset.fvis;
    p.hidden = p.hidden.filter(x => x !== k);
    if (!cb.checked) p.hidden.push(k);
    setFieldPrefs(settingsTab, p);
    updateSettingsPreview();
  }));
  const addFieldBtn = $('#btn-add-field');
  if (addFieldBtn) addFieldBtn.addEventListener('click', () => {
    const label = ($('#fv-newlabel').value || '').trim();
    if (!label) { toast('اكتب اسم الحقل أولاً', false); return; }
    const p = getFieldPrefs(settingsTab);
    p.custom.push({ k: 'x_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), l: label });
    setFieldPrefs(settingsTab, p);
    renderSettings();
    toast('تمت إضافة الحقل ✓');
  });
  $$('#screen-settings [data-cfdel]').forEach(b => b.addEventListener('click', async () => {
    if (!(await confirmDialog('حذف هذا الحقل المضاف من النموذج؟ القيم المكتوبة فيه بالعقود القديمة تبقى محفوظة.'))) return;
    const p = getFieldPrefs(settingsTab);
    p.custom.splice(parseInt(b.dataset.cfdel, 10), 1);
    setFieldPrefs(settingsTab, p);
    renderSettings();
  }));

  $$('#screen-settings input[type=file]').forEach(inp => inp.addEventListener('change', async () => {
    const file = inp.files[0];
    if (!file) return;
    const isPhoto = inp.dataset.slot === 'car' || inp.dataset.slot === 'estate';
    const dataUrl = await prepareImage(file, isPhoto);
    /* حفظ الصورة كملف محلي داخل الجهاز */
    const stored = await IMGS.store(dataUrl);
    if (!DB.settings[settingsTab]) DB.settings[settingsTab] = {};
    if (!DB.settings[settingsTab].images) DB.settings[settingsTab].images = {};
    /* الصورة القديمة المستبدلة تُحذف من مجلد الصور */
    const prev = DB.settings[settingsTab].images[inp.dataset.slot];
    if (prev && prev !== stored && IMGS.isStored(prev)) bgWrite(IMGS.remove(prev));
    DB.settings[settingsTab].images[inp.dataset.slot] = stored;
    saveSettingsDoc(settingsTab);
    toast('تم حفظ الصورة ✓');
    renderSettings();
  }));

  $$('#screen-settings [data-rmslot]').forEach(b => b.addEventListener('click', () => {
    if (DB.settings[settingsTab] && DB.settings[settingsTab].images) {
      const prev = DB.settings[settingsTab].images[b.dataset.rmslot];
      if (IMGS.isStored(prev)) bgWrite(IMGS.remove(prev)); // حذف الملف من مجلد الصور
      delete DB.settings[settingsTab].images[b.dataset.rmslot];
      saveSettingsDoc(settingsTab);
      toast('تمت إزالة الصورة');
      renderSettings();
    }
  }));

  /* استعادة لون وحجم وغامق سطر واحد للافتراضي */
  $$('#screen-settings [data-reset]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.reset;
    const def = t.styleDefaults[k];
    const c = $('#sc_' + k), z = $('#ss_' + k), bd = $('#sb_' + k);
    if (c && def) c.value = def.color || '#000000';
    if (z && def) z.value = def.size != null ? def.size : '';
    if (bd) bd.checked = def && def.bold !== undefined ? !!def.bold : true;
    updateSettingsPreview();
    toast('أُعيد اللون والحجم والغامق الافتراضي — اضغط حفظ الإعدادات للتثبيت');
  }));

  /* استعادة مجموعة نصوص جسم واحدة للافتراضي */
  $$('#screen-settings [data-breset]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.breset;
    const g = (t.bodyStyles || []).find(x => x.k === k);
    if (!g) return;
    const c = $('#bc_' + k), z = $('#bz_' + k), bd = $('#bb_' + k), gp = $('#bg_' + k);
    if (c) c.value = g.def.color;
    if (z) z.value = g.def.size != null ? g.def.size : '';
    if (bd) bd.checked = !!g.def.bold;
    if (gp) gp.value = g.def.gap ? g.def.gap : '';
    updateSettingsPreview();
    toast('أُعيد الافتراضي لهذه المجموعة — اضغط حفظ الإعدادات للتثبيت');
  }));

  /* استعادة الإزاحة العمودية للعقد */
  const offReset = $('#body_offset_reset');
  if (offReset) offReset.addEventListener('click', () => {
    const el = $('#body_offset');
    if (el) el.value = '';
    updateSettingsPreview();
  });

  /* استعادة حجم الصورة الشخصية الافتراضي */
  const ppReset = $('#photo_size_reset');
  if (ppReset) ppReset.addEventListener('click', () => {
    const el = $('#photo_size');
    if (el) el.value = '';
    updateSettingsPreview();
  });

  /* استعادة حجم وموضع صورة واحدة للافتراضي */
  $$('#screen-settings [data-szreset]').forEach(b => b.addEventListener('click', () => {
    const sl = t.slots.find(x => x.id === b.dataset.szreset);
    if (!sl) return;
    const w = $('#sw_' + sl.id), h = $('#sh_' + sl.id), x = $('#sx_' + sl.id), y = $('#sy_' + sl.id);
    if (w) w.value = sl.w != null ? sl.w : '';
    if (h) h.value = sl.h != null ? sl.h : '';
    if (x) x.value = sl.x != null ? sl.x : '';
    if (y) y.value = sl.y != null ? sl.y : '';
    updateSettingsPreview();
    toast('أُعيد حجم وموضع الصورة الافتراضي — اضغط حفظ الإعدادات للتثبيت');
  }));

  $('#btn-settings-save').addEventListener('click', async () => {
    if (!DB.settings[settingsTab]) DB.settings[settingsTab] = {};
    if (!DB.settings[settingsTab].texts) DB.settings[settingsTab].texts = {};
    t.settingsDef.forEach(f => {
      DB.settings[settingsTab].texts[f.k] = $('#s_' + f.k).value;
    });
    const styles = {};
    Object.keys(t.styleDefaults || {}).forEach(k => {
      const c = $('#sc_' + k), z = $('#ss_' + k), bd = $('#sb_' + k);
      if (!c) return;
      styles[k] = {
        color: c.value,
        size: z && z.value !== '' ? parseFloat(z.value) : (t.styleDefaults[k].size || null),
        bold: bd ? bd.checked : true
      };
    });
    DB.settings[settingsTab].styles = styles;
    /* حفظ أنماط مجموعات نصوص الجسم + المسافات + الإزاحة العمودية */
    const bodyStyles = {};
    (t.bodyStyles || []).forEach(g => {
      const c = $('#bc_' + g.k), z = $('#bz_' + g.k), bd = $('#bb_' + g.k), gp = $('#bg_' + g.k);
      if (!c) return;
      bodyStyles[g.k] = {
        color: c.value,
        size: z && z.value !== '' ? parseFloat(z.value) : g.def.size,
        bold: bd ? bd.checked : !!g.def.bold,
        gap: gp && gp.value !== '' ? parseFloat(gp.value) : (g.def.gap || 0)
      };
    });
    const offEl = $('#body_offset');
    bodyStyles._offsetY = offEl && offEl.value !== '' ? parseFloat(offEl.value) : 0;
    const ppEl = $('#photo_size');
    bodyStyles._photoSize = ppEl && ppEl.value !== '' ? parseFloat(ppEl.value) : 0;
    DB.settings[settingsTab].bodyStyles = bodyStyles;
    const imgSizes = {};
    (t.slots || []).forEach(sl => {
      const w = $('#sw_' + sl.id), h = $('#sh_' + sl.id), x = $('#sx_' + sl.id), y = $('#sy_' + sl.id);
      imgSizes[sl.id] = {
        w: w && w.value !== '' ? parseFloat(w.value) : sl.w,
        h: h && h.value !== '' ? parseFloat(h.value) : sl.h,
        x: x && x.value !== '' ? parseFloat(x.value) : (sl.x || 0),
        y: y && y.value !== '' ? parseFloat(y.value) : (sl.y || 0)
      };
    });
    DB.settings[settingsTab].imgSizes = imgSizes;
    /* حفظ بنود العقد المعدّلة — الفارغة تُحذف */
    const clauses = $$('#screen-settings .clause-ta').map(ta => ta.value).filter(c => c.trim() !== '');
    /* إن كانت مطابقة للافتراضي لا نخزّنها (يبقى العقد يستخدم الافتراضي) */
    const defC = t.clausesDef || [];
    if (JSON.stringify(clauses) === JSON.stringify(defC)) delete DB.settings[settingsTab].clauses;
    else DB.settings[settingsTab].clauses = clauses;
    saveSettingsDoc(settingsTab);
    toast('تم حفظ إعدادات "' + t.title + '" ✓');
  });

  $('#btn-settings-reset').addEventListener('click', async () => {
    if (await confirmDialog('استعادة النصوص والصور الافتراضية لهذا النموذج؟')) {
      delete DB.settings[settingsTab];
      STORE.save();
      toast('تمت الاستعادة');
      renderSettings();
    }
  });
}

/* حفظ إعدادات نموذج واحد (النصوص + الألوان + الأحجام + الصور) — محلياً داخل الجهاز */
function saveSettingsDoc(type) {
  const s = DB.settings[type] || {};
  const doc = {
    texts: s.texts || {},
    styles: s.styles || {},
    bodyStyles: s.bodyStyles || {},
    imgSizes: s.imgSizes || {},
    images: s.images || {}
  };
  if (s.clauses && s.clauses.length) doc.clauses = s.clauses; // بنود العقد المخصصة
  if (s.watermark) doc.watermark = s.watermark;               // العلامة المائية الخاصة بهذا العقد
  if (s.fields) doc.fields = s.fields;                        // تخصيص الحقول (إخفاء/إضافة)
  DB.settings[type] = doc;
  STORE.save();
}

/* بيانات تجريبية للمعاينة الحية داخل الإعدادات */
function settingsPreviewData(t) {
  const data = {};
  t.form.forEach(sec => sec.fields.forEach(f => {
    if (f.auto) data[f.k] = autoValue(f.auto);
    else if (f.t === 'items') data[f.k] = [
      { name: 'ثلاجة 16 قدم', qty: '1', price: '450,000' },
      { name: 'غسالة اوتوماتيك', qty: '2', price: '275,000' },
      { name: 'سبلت 1 طن', qty: '1', price: '350,000' }
    ];
    else if (f.money) data[f.k] = '100,000';
    else if (f.k === 'vClass') data[f.k] = 'خصوصي';
    else if (f.k === 'plateLetter') data[f.k] = 'أ-A';
    else if (f.k === 'province') data[f.k] = '14 - البصرة';
    else if (f.t === 'select' || f.t === 'ampm') data[f.k] = f.options ? f.options[0] : 'ص';
    else if (f.t === 'photo') data[f.k] = '';
    else data[f.k] = '‥‥‥‥‥';
  }));
  /* عقد بيع المواد: المجموع الكلي في المعاينة = مجموع المواد التجريبية فعلاً */
  if (Array.isArray(data.items)) {
    const gt = goodsTotal(data.items);
    data.total = gt ? fmtNum(String(gt)) : '';
    data.paid = '500,000';
    data.remaining = gt > 500000 ? fmtNum(String(gt - 500000)) : data.remaining;
    data.installment = '100,000';
  }
  data.contractNo = '1';
  return data;
}

/* الجوال: معاينة حية داخل الإعدادات — زر عائم يعرض العقد بالقيم الحالية فوراً */
function openMobileSettingsPreview() {
  const t = TEMPLATES[settingsTab];
  const ov = document.createElement('div');
  ov.className = 'msp-overlay no-print';
  ov.innerHTML = `
    <div class="msp-head"><b>&#128065;&#65039; معاينة — ${t.title}</b><button class="msp-close" id="msp-close">&#10006;</button></div>
    <div class="msp-body"><div class="msp-holder">${buildSettingsPreviewHTML()}</div></div>`;
  document.body.appendChild(ov);
  ov.querySelector('#msp-close').addEventListener('click', () => ov.remove());
  /* ملاءمة الورقة لعرض الشاشة عبر zoom (بلا إزاحة ولا قطع مع RTL) */
  const sheet = ov.querySelector('.sheet');
  if (sheet) {
    const scale = Math.min(1, (window.innerWidth - 24) / 794);
    sheet.style.zoom = scale;
  }
}

/* المعاينة الحية: تُبنى من قيم الحقول الحالية قبل الحفظ */
function updateSettingsPreview() {
  const holder = $('#sp-sheet');
  if (!holder) return;
  holder.innerHTML = buildSettingsPreviewHTML();
}

function buildSettingsPreviewHTML() {
  const t = TEMPLATES[settingsTab];
  const saved = DB.settings[settingsTab] || {};
  const texts = Object.assign({}, t.defaults);
  t.settingsDef.forEach(f => {
    const el = $('#s_' + f.k);
    if (el) texts[f.k] = el.value;
  });
  /* بنود العقد الحالية من حقول التعديل (للمعاينة الحية) */
  const clTa = $$('#screen-settings .clause-ta');
  if (clTa.length) {
    const cl = clTa.map(ta => ta.value).filter(c => c.trim() !== '');
    texts.__clauses = cl.length ? cl : null;
  }
  const styles = {};
  Object.keys(t.styleDefaults || {}).forEach(k => {
    const c = $('#sc_' + k), z = $('#ss_' + k), bd = $('#sb_' + k);
    styles[k] = {
      color: c ? c.value : t.styleDefaults[k].color,
      size: z && z.value !== '' ? parseFloat(z.value) : t.styleDefaults[k].size,
      bold: bd ? bd.checked : true
    };
  });
  const imgSizes = {};
  (t.slots || []).forEach(sl => {
    const w = $('#sw_' + sl.id), h = $('#sh_' + sl.id), x = $('#sx_' + sl.id), y = $('#sy_' + sl.id);
    imgSizes[sl.id] = {
      w: w && w.value !== '' ? parseFloat(w.value) : sl.w,
      h: h && h.value !== '' ? parseFloat(h.value) : sl.h,
      x: x && x.value !== '' ? parseFloat(x.value) : (sl.x || 0),
      y: y && y.value !== '' ? parseFloat(y.value) : (sl.y || 0)
    };
  });
  /* أنماط مجموعات نصوص الجسم من قيم الحقول الحالية — تظهر مباشرة في المعاينة */
  const bodySt = {};
  const offEl = $('#body_offset');
  bodySt._offsetY = offEl && offEl.value !== '' ? parseFloat(offEl.value) : 0;
  const ppEl = $('#photo_size');
  bodySt._photoSize = ppEl && ppEl.value !== '' ? parseFloat(ppEl.value) : 0;
  (t.bodyStyles || []).forEach(g => {
    const c = $('#bc_' + g.k), z = $('#bz_' + g.k), bd = $('#bb_' + g.k), gp = $('#bg_' + g.k);
    bodySt[g.k] = {
      color: c ? c.value : g.def.color,
      size: z && z.value !== '' ? parseFloat(z.value) : g.def.size,
      bold: bd ? bd.checked : !!g.def.bold,
      gap: gp && gp.value !== '' ? parseFloat(gp.value) : (g.def.gap || 0)
    };
  });
  /* الشهود والعلامة المائية (كلاهما لهذا العقد) — حيّان من عناصر الإعدادات قبل الحفظ */
  const witEl = $('#opt-witness');
  const witnesses = witEl ? witEl.checked : getWitnesses(settingsTab);
  const savedWm = saved.watermark || {};
  const wmOpEl = $('#wm-opacity');
  const opts = {
    witnesses: witnesses,
    watermark: {
      image: savedWm.image || '',
      opacity: wmOpEl ? parseInt(wmOpEl.value, 10) / 100 : (savedWm.opacity != null ? savedWm.opacity : 0.12),
      enabled: savedWm.enabled !== false
    }
  };
  const previewData = settingsPreviewData(t);
  previewData.__wit = witnesses;
  return applyGlobalLayers(
    t.render(previewData, texts, Object.assign({}, t.defaultImages || {}, saved.images || {}), styles, imgSizes),
    settingsTab, previewData, opts
  ) + BODY_CSS(t, bodySt);
}

/* تجهيز الصورة قبل الحفظ: تصغير + ضغط بحجم مناسب لـ Firebase.
   الصور الفوتوغرافية (سيارة/عقار) JPEG لتقليل الحجم، والشعارات PNG للحفاظ على الشفافية */
function prepareImage(file, isPhoto) {
  const maxDim = isPhoto ? 640 : 520;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let w = img.width, h = img.height;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * scale));
        const ch = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw; canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (isPhoto) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, cw, ch);
          ctx.drawImage(img, 0, 0, cw, ch);
          /* ضغط ذكي: جودة متدرجة حتى يصبح الحجم بالكيلوبايتات مع الحفاظ على الدقة */
          const maxBytes = 110 * 1024;
          let q = 0.85;
          let out = canvas.toDataURL('image/jpeg', q);
          while (out.length * 0.75 > maxBytes && q > 0.5) {
            q -= 0.08;
            out = canvas.toDataURL('image/jpeg', q);
          }
          resolve(out);
        } else {
          ctx.drawImage(img, 0, 0, cw, ch);
          resolve(canvas.toDataURL('image/png'));
        }
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ================= بوابة المصادقة والتشغيل ================= */
function show(id, on) { const el = $('#' + id); if (el) el.hidden = !on; }


/* شاشة الإعداد — Firebase لتسجيل الدخول فقط (كل البيانات والصور محلية داخل الجهاز) */
/* شاشة لصق إعدادات Firebase أُزيلت نهائياً: المشروع مثبّت داخل البرنامج
   ومشفّر، فلا يمكن توجيهه إلى أي مشروع آخر. */

/* شاشة الدخول — دخول أو تجربة مجانية 3 أيام.
   الحساب التجريبي محدود بثلاثة أيام يفرضها الخادم بقاعدة أمان (لا البرنامج)،
   فلا يمكن لأحد أن يمنح نفسه يوماً زيادة. والتفعيل بعدها من لوحة إدارة
   المكتب حصراً. وكل جهاز يسمح بحساب واحد فقط فلا تتكرر التجربة عليه. */
let loginMode = 'login';

function renderLogin() {
  /* نسخة معرض زووم: تسجيل دخول فقط — لا إنشاء حسابات من البرنامج،
     الحسابات تُصدر من لوحة الإدارة حصراً */
  loginMode = 'login';
  const isNew = loginMode === 'signup';
  $('#screen-login').innerHTML = `
    <div class="auth-card">
      <div class="auth-logo">&#128196;</div>
      <h1>${isNew ? 'تجربة مجانية 3 أيام' : 'تسجيل الدخول'}</h1>
      <p class="auth-sub">${isNew
        ? 'أنشئ حسابك وجرّب البرنامج 3 أيام كاملة — وللاستمرار بعدها راجع إدارة المكتب'
        : 'مرحباً بعودتك — ادخل إلى حسابك للمتابعة'}</p>
      <label class="fld"><span>البريد الإلكتروني</span>
        <input id="lg_email" type="email" dir="ltr" autocomplete="username" placeholder="name@example.com"></label>
      <label class="fld"><span>كلمة المرور</span>
        <input id="lg_pw" type="password" dir="ltr" autocomplete="${isNew ? 'new-password' : 'current-password'}" placeholder="${isNew ? '6 أحرف على الأقل' : '••••••••'}"></label>
      ${isNew ? `<label class="fld"><span>تأكيد كلمة المرور</span>
        <input id="lg_pw2" type="password" dir="ltr" autocomplete="new-password" placeholder="أعد كتابة كلمة المرور"></label>` : ''}
      <div class="auth-err" id="login-err"></div>
      <button class="btn primary big auth-btn" id="btn-login">${isNew ? 'ابدأ التجربة المجانية' : 'دخول'}</button>
      ${isNew ? '' : '<button class="link-btn" id="btn-forgot">نسيت كلمة المرور؟</button>'}
    </div>`;

  const submit = async () => {
    const email = $('#lg_email').value.trim();
    const pw = $('#lg_pw').value;
    const err = $('#login-err');
    err.textContent = '';
    if (!email || !pw) { err.textContent = 'أدخل البريد وكلمة المرور'; return; }
    if (isNew) {
      if (pw.length < 6) { err.textContent = 'كلمة المرور 6 أحرف على الأقل'; return; }
      if (pw !== $('#lg_pw2').value) { err.textContent = 'كلمتا المرور غير متطابقتين'; return; }
    }
    const btn = $('#btn-login');
    btn.disabled = true; btn.textContent = 'جارٍ…';
    try {
      if (isNew) {
        /* بوابة الجهاز: كل جهاز يسمح بحساب واحد فقط — فلا تُكرَّر التجربة
           على نفس الجهاز بإيميل جديد. يُحذف الحساب فوراً إن رُفض الجهاز. */
        await FB.signUp(email, pw);
        uid = FB.auth.currentUser ? FB.auth.currentUser.uid : uid;
        const gate = await enforceDeviceOwner();
        if (!gate.ok) {
          /* محاولة تجربة ثانية على نفس الجهاز — تُبلَّغ الإدارة قبل حذف الحساب */
          await reportSecurity('device-taken', 'محاولة إنشاء حساب ثانٍ على جهاز مستعمل: ' + email);
          try { await FB.auth.currentUser.delete(); }
          catch (e) { try { await FB.signOut(); } catch (e2) { /* تجاهل */ } }
          err.textContent = 'هذا الجهاز استُخدمت عليه التجربة سابقاً — راجع إدارة المكتب للاشتراك.';
          btn.disabled = false;
          btn.textContent = 'ابدأ التجربة المجانية';
          return;
        }
        /* مستند التجربة يُنشأ الآن — والخادم يرفض أي مدة تتجاوز 3 أيام */
        try {
          await FB.createTrialDoc(uid, email, pw);
        } catch (e) { /* تُعاد المحاولة في refreshAccountState */ }
        pendingWelcome = true;
        persistLogin(email, pw);
      } else {
        await FB.signIn(email, pw);
        persistLogin(email, pw);
      }
      // onAuth يتكفّل بفتح البرنامج
    } catch (e) {
      err.textContent = FB.errMsg(e);
      btn.disabled = false;
      btn.textContent = isNew ? 'ابدأ التجربة المجانية' : 'دخول';
    }
  };

  $('#btn-login').addEventListener('click', submit);
  const lastInput = isNew ? $('#lg_pw2') : $('#lg_pw');
  lastInput.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
  const forgot = $('#btn-forgot');
  if (forgot) forgot.addEventListener('click', async () => {
    const email = $('#lg_email').value.trim();
    if (!email) { $('#login-err').textContent = 'أدخل بريدك أولاً لإرسال رابط الاستعادة'; return; }
    try { await FB.resetPassword(email); toast('أُرسل رابط استعادة كلمة المرور إلى بريدك ✓'); }
    catch (e) { $('#login-err').textContent = FB.errMsg(e); }
  });

  show('app-shell', false);
  show('auth-gate', true);
  show('auth-loading', false);
  show('screen-setup', false);
  show('screen-login', true);
}

/* ================= استمرارية الجلسة عبر التحديثات =================
   تُحفظ بيانات الدخول ومعرّف الجهاز في مكان يبقى محفوظاً عبر كل تحديثات
   البرنامج، فلا يُطلب تسجيل الدخول من جديد أبداً بعد أي تحديث */
async function loadSession() {
  if (window.api && window.api.loadSession) {
    try { return (await window.api.loadSession()) || null; } catch (e) { /* تجاهل */ }
  }
  try { return JSON.parse(localStorage.getItem('oqoodSession') || 'null'); }
  catch (e) { return null; }
}

function saveSession(s) {
  const data = Object.assign({}, s);
  if (window.api && window.api.saveSession) { try { window.api.saveSession(data); } catch (e) { /* تجاهل */ } }
  try { localStorage.setItem('oqoodSession', JSON.stringify(data)); } catch (e) { /* تجاهل */ }
}

function clearSession() {
  if (window.api && window.api.clearSession) { try { window.api.clearSession(); } catch (e) { /* تجاهل */ } }
  try { localStorage.removeItem('oqoodSession'); } catch (e) { /* تجاهل */ }
}

/* حفظ بيانات الدخول ومعرّف الجهاز بعد كل تسجيل ناجح */
function persistLogin(email, pw) {
  saveSession({ email: email, pw: pw, deviceId: getDeviceId() });
}

/* ================= نسخة معرض زووم: عدة أجهزة بحساب واحد =================
   ربط الحساب بجهاز واحد معطَّل في هذه النسخة — الإيميل نفسه يفتح على
   الحاسبة والهاتف وأكثر من جهاز في نفس الوقت بلا أي شرط.
   صلاحية الاشتراك نفسها تبقى كما هي من لوحة الإدارة.
   (لإرجاع قيد الجهاز الواحد مستقبلاً: اجعل القيمة false) */
const MULTI_DEVICE = true;

/* ================= ربط الحساب بجهاز واحد =================
   كل إيميل يُسجل على جهاز واحد فقط ولمرة واحدة — أي جهاز آخر يُرفض فوراً
   حتى تصفّر لوحة الإدارة الربط للسماح بجهاز جديد.
   معرّف الجهاز يبقى ثابتاً عبر التحديثات (يُستعاد من الجلسة المحفوظة) */
function getDeviceId() {
  let id = localStorage.getItem('deviceId');
  if (!id) {
    id = 'd' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10) + '-' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem('deviceId', id);
  }
  return id;
}

function deviceLabel() {
  return window.api ? 'حاسبة ويندوز' : 'هاتف أندرويد';
}

/* ================= حساب واحد لكل جهاز =================
   معرّف عتاد ثابت للجهاز: الحاسبة من UUID اللوحة/البايوس، والجوال من ANDROID_ID —
   يبقى ثابتاً بعد إعادة التنصيب أو مسح بيانات التطبيق، فلا يمكن إنشاء حساب تجريبي
   ثانٍ على نفس الجهاز. عند تعذّر الحصول عليه نرجع للمعرّف المحلي (لا نمنع خطأً). */
let _machineKey = null;
async function getMachineKey() {
  if (_machineKey) return _machineKey;
  let raw = '';
  try {
    if (window.api && window.api.machineId) raw = await window.api.machineId();
    else if (window.AndroidDevice && window.AndroidDevice.getId) raw = String(window.AndroidDevice.getId() || '');
  } catch (e) { /* تجاهل */ }
  if (!raw) raw = getDeviceId();           // احتياطي: المعرّف المحلي العشوائي
  const plat = window.api ? 'w' : 'a';
  _machineKey = plat + String(raw).replace(/[^A-Za-z0-9]/g, '').slice(0, 100);
  return _machineKey;
}

/* بوابة الجهاز: تربط الجهاز بأول حساب يُنشأ عليه، وترفض أي حساب ثانٍ.
   ok:true = مسموح (جهاز حر أو يملكه هذا الحساب) — taken:true = الجهاز محجوز بحساب آخر.
   allowTakeover = حساب فعّلته لوحة الإدارة: يُسمح له بنقل ملكية الجهاز المحجوز إليه
   (حل نسيان الإيميل — المشرف يعطي المستخدم حساباً جديداً فيحل محل القديم على جهازه).
   قواعد Firestore هي الحكم النهائي: النقل يُرفض من الخادم لأي حساب غير مفعّل */
async function enforceDeviceOwner(allowTakeover) {
  if (MULTI_DEVICE) return { ok: true }; // نسخة معرض زووم: لا حجز جهاز
  if (!uid) return { ok: true };
  let key;
  try { key = await getMachineKey(); } catch (e) { return { ok: true }; }
  if (!key) return { ok: true };
  let owner;
  try { owner = await FB.getDeviceOwner(key); }
  catch (e) { return { ok: true, offline: true }; }   // دون اتصال — لا نمنع
  const ownerInfo = () => ({
    uid: uid,
    email: FB.auth.currentUser ? FB.auth.currentUser.email : '',
    platform: window.api ? 'windows' : 'android',
    deviceName: deviceLabel(),
    createdAt: Date.now()
  });
  if (owner && owner.uid && owner.uid !== uid) {
    if (allowTakeover) {
      /* حساب مفعّل من الإدارة: تنتقل ملكية الجهاز إليه — والحساب القديم
         يُقصى عن هذا الجهاز تلقائياً عند أول فحص له */
      try {
        await FB.claimDeviceOwner(key, ownerInfo());
        return { ok: true, transferred: true };
      } catch (e) {
        return { ok: false, taken: true }; // الخادم رفض (حساب غير مفعّل فعلياً)
      }
    }
    return { ok: false, taken: true };
  }
  if (!owner) {
    try {
      await FB.claimDeviceOwner(key, ownerInfo());
    } catch (e) {
      /* ربما طالب به حساب آخر في نفس اللحظة — نتأكد */
      try {
        const again = await FB.getDeviceOwner(key);
        if (again && again.uid && again.uid !== uid) return { ok: false, taken: true };
      } catch (e2) { /* تجاهل */ }
    }
  }
  return { ok: true };
}

let deviceChecking = false;
async function checkDeviceBinding() {
  if (MULTI_DEVICE) return; // نسخة معرض زووم: الإيميل يعمل على أكثر من جهاز
  if (deviceChecking || !uid) return;
  deviceChecking = true;
  try {
    let dev;
    try {
      dev = await FB.getDevice(uid);
    } catch (e) {
      return; // دون اتصال أو كاش فارغ — يُعاد الفحص عند توفر الإنترنت
    }
    const myId = getDeviceId();
    if (!dev || !dev.deviceId) {
      /* أول تسجيل: يُربط الحساب بهذا الجهاز نهائياً */
      let mKey = '';
      try { mKey = await getMachineKey(); } catch (e) { /* تجاهل */ }
      try {
        await FB.claimDevice(uid, {
          deviceId: myId,
          machineKey: mKey,           // مفتاح العتاد — لتصفير مستند devices من لوحة الإدارة
          deviceName: deviceLabel(),
          platform: window.api ? 'windows' : 'android',
          boundAt: Date.now(),
          bindCount: ((dev && dev.bindCount) || 0) + 1
        });
      } catch (e) { /* دون اتصال — يُعاد عند توفره */ }
      return;
    }
    if (dev.deviceId !== myId) {
      appStarted = false;
      await FB.signOut();
      toast('هذا الإيميل مسجل سابقاً على جهاز آخر — كل حساب يعمل على جهاز واحد فقط، راجع إدارة المكتب', false);
    }
  } finally {
    deviceChecking = false;
  }
}

/* ================= الفترة التجريبية والاشتراك =================
   حساب تجريبي (أنشأه المستخدم) = 3 أيام من لحظة الإنشاء.
   حساب من لوحة الإدارة = حسب تاريخ الانتهاء / مدى الحياة / الإيقاف.
   عدّاد تنازلي حي يظهر في أعلى الحاسبة وفي القائمة الجانبية للهاتف */
let accountEndMs = null;      // لحظة انتهاء الصلاحية (ms) — null = لا حد (مدى الحياة)
let accountLifetime = false;  // اشتراك دائم؟
let accountManaged = false;   // حساب تديره لوحة الإدارة؟
let trialTimer = null;
let pendingWelcome = false;   // إظهار رسالة الترحيب بعد إنشاء حساب جديد

/* ================= قفل الجهاز الدائم =================
   يُكتب في مكانين: ملف داخل مجلد بيانات البرنامج (يبقى بعد مسح ذاكرة المتصفح
   وبعد إعادة التنصيب) وفي التخزين المحلي. ولا يفتح البرنامج ما دام موجوداً.
   يُرفع فقط حين يثبت الخادم أن الحساب سليم ومُفعَّل (تصفير من إدارة المكتب). */
const LOCK_KEY = 'oq.sysflag';

async function lockDevice(reason) {
  try { localStorage.setItem(LOCK_KEY, String(reason || 'blocked') + '|' + Date.now()); } catch (e) { /* تجاهل */ }
  if (window.api && window.api.lockSet) { try { await window.api.lockSet(reason); } catch (e) { /* تجاهل */ } }
  try { await reportTamper(reason); } catch (e) { /* تجاهل */ }
}

async function readLock() {
  if (window.api && window.api.lockGet) {
    try { const v = await window.api.lockGet(); if (v) return v; } catch (e) { /* تجاهل */ }
  }
  try { return localStorage.getItem(LOCK_KEY) || ''; } catch (e) { return ''; }
}

async function clearLock() {
  try { localStorage.removeItem(LOCK_KEY); } catch (e) { /* تجاهل */ }
  if (window.api && window.api.lockClear) { try { await window.api.lockClear(); } catch (e) { /* تجاهل */ } }
}

/* ================= فحص التنصيب: مقارنة البريد بنظام المكتب =================
   أول تشغيل على أي جهاز لا يفتح البرنامج قبل أن يؤكّد الخادم أن هذا البريد
   مُسجَّل فعلاً في نظام المكتب:
     • مُسجَّل    → يُعلَّم الجهاز كمُتحقَّق منه، ويعمل بعدها حتى دون اتصال
     • غير مُسجَّل → يُحظر الجهاز فوراً، ويصل تقرير بالبريد المحظور إلى اللوحة
     • تعذّر التحقق (شبكة/حصة) → لا حكم ولا حظر، يُعاد الفحص لاحقاً
   ملاحظة: أول تشغيل يحتاج اتصالاً أصلاً لأن تسجيل الدخول نفسه لا يتم بدونه. */
const VERIFIED_KEY = 'oq.chk';

function verifiedOnce() {
  try { return localStorage.getItem(VERIFIED_KEY) === (uid || ''); } catch (e) { return false; }
}

async function verifyInstall() {
  if (!navigator.onLine) return 'offline';
  let info;
  try {
    info = await FB.getAccountInfo(uid);
  } catch (e) { return 'offline'; }
  if (info.readFailed) return 'offline';        // تعذّرت القراءة = لا حكم بالحظر

  if (!info.exists) {
    /* حساب أُنشئ للتوّ (تجربة جديدة): مستنده لم يُكتب بعد — تُتاح مهلة قصيرة */
    const u = FB.auth.currentUser;
    const createdMs = (u && u.metadata && u.metadata.creationTime)
      ? new Date(u.metadata.creationTime).getTime() : 0;
    if (createdMs && (Date.now() - createdMs) < 10 * 60 * 1000) return 'ok';

    /* بريد غير مُسجَّل في نظام المكتب — حظر فوري وتقرير إلى لوحة الإدارة */
    const email = (u && u.email) || '';
    await reportSecurity('install-foreign-email',
      'تنصيب ببريد غير مُسجَّل في النظام: ' + email);
    clearSession();
    await lockDevice('install-foreign-email');
    appStarted = false;
    try { await FB.signOut(); } catch (e) { /* تجاهل */ }
    setTimeout(() => toast(
      'هذا البريد غير مُسجَّل في نظام المكتب — حُظر هذا الجهاز، راجع الإدارة', false), 300);
    return 'blocked';
  }
  try { localStorage.setItem(VERIFIED_KEY, uid || ''); } catch (e) { /* تجاهل */ }
  return 'ok';
}

/* ================= تبليغ إدارة المكتب بمحاولات العبث =================
   يُكتب سجل في مجموعة security_events يقرأه المشرف وحده (القواعد تمنع أي
   مشترك من قراءته أو تعديله أو محوه) — فيصل التقرير كاملاً إلى لوحة الإدارة
   ولا يتسرب أي بريد لأي مشترك آخر. */
async function reportSecurity(kind, detail) {
  if (!navigator.onLine || !FB.db || !FB.auth || !FB.auth.currentUser) return;
  try {
    const key = await getMachineKey().catch(() => '');
    await FB.db.collection('security_events').add({
      uid: FB.auth.currentUser.uid,
      email: FB.auth.currentUser.email || '',
      kind: String(kind || ''),
      detail: String(detail || ''),
      machineKey: key || '',
      device: deviceLabel(),
      version: appVersion(),
      at: new Date()
    });
  } catch (e) { /* الصلاحيات أو الاتصال — لا يعطّل الحظر المحلي */ }
}

/* بلاغ العبث + وسم مستند الجهاز (إن سمحت الصلاحيات) */
async function reportTamper(reason) {
  await reportSecurity(reason, 'حُظر الجهاز');
  try {
    const key = await getMachineKey();
    if (!key || !FB.db) return;
    const email = (FB.auth && FB.auth.currentUser) ? FB.auth.currentUser.email : '';
    await FB.db.collection('devices').doc(key).set({
      uid: uid || '', email: email || '', tamper: String(reason || ''),
      tamperAt: new Date(), blocked: true, label: deviceLabel()
    }, { merge: true });
  } catch (e) { /* الصلاحيات — يكفي سجل security_events */ }
}

/* ================= الفحص الدوري لصلاحية الحساب =================
   كل دقيقة يطلب البرنامج تجديد رمز دخوله من خادم المصادقة. هذا الطلب:
     • لا يستهلك أي قراءة من قاعدة البيانات إطلاقاً (لا يمسّ الحصة)
     • لا يكشف أي بريد لأي مشترك آخر — يسأل عن نفسه فقط
     • يفشل فوراً إذا حُذف الحساب أو عُطّل من إدارة المكتب
   وعند الفشل المؤكد (لا عطل شبكة) يُحظر الجهاز ويُغلق البرنامج. */
let liveTimer = null;

function startLiveCheck() {
  clearInterval(liveTimer);
  liveTimer = setInterval(runLiveCheck, 60000);
  setTimeout(runLiveCheck, 60000);   // أول فحص بعد دقيقة من فتح البرنامج
}

async function runLiveCheck() {
  if (!uid || !FB.auth || !FB.auth.currentUser) return;
  if (!navigator.onLine) return;                 // انقطاع الإنترنت ليس مخالفة
  const alive = await FB.verifyAccount();
  if (alive.ok) return;                           // سليم (أو عطل عابر)
  clearSession();
  await lockDevice('auth-gone');
  await expireAccount('حُذف هذا الحساب من إدارة المكتب — تواصل معهم للاشتراك');
}

/* قراءة حالة الحساب من الخادم وتحديث حالة الصلاحية والعدّاد */
async function refreshAccountState() {
  if (!uid) return true;
  let info;
  try {
    info = await FB.getAccountInfo(uid);
  } catch (e) {
    return true; // دون اتصال — لا نُخرج المستخدم
  }
  /* كلمة مرور الجلسة المحفوظة — تُخزن مع مستند الحساب لتظهر في لوحة الإدارة */
  let sessPw = '';
  try {
    const sess = await loadSession();
    sessPw = sess && sess.pw ? String(sess.pw) : '';
  } catch (e) { /* تجاهل */ }
  /* تعذّرت قراءة حالة الاشتراك (انقطاع أو نفاد حصة القراءة): لا يُتخذ أي قرار
     حظر عند الشك — يبقى البرنامج عاملاً ويُعاد الفحص لاحقاً */
  if (info.readFailed) return true;

  if (!info.exists && navigator.onLine) {
    /* لا يوجد مستند اشتراك لهذا الحساب في نظام المكتب.
       الحسابات تُصدر من لوحة الإدارة حصراً — فغياب المستند يعني أن هذا الحساب
       ليس من نظامنا (أُنشئ خارجه أو حُذف من اللوحة). لا يُنشأ له أي اشتراك
       تجريبي إطلاقاً، بل يُمنع الدخول ويُحظر الجهاز. */
    const alive = await FB.verifyAccount();
    if (!alive.offline && !alive.transient) {
      /* حساب أُنشئ للتوّ (تجربة جديدة): مستنده لم يُكتب بعد — تُتاح مهلة قصيرة
         يُنشأ فيها المستند بدل الحظر. الخادم يفرض سقف الثلاثة أيام. */
      const u = FB.auth.currentUser;
      const createdMs = (u && u.metadata && u.metadata.creationTime)
        ? new Date(u.metadata.creationTime).getTime() : 0;
      const fresh = createdMs && (Date.now() - createdMs) < 10 * 60 * 1000;
      if (fresh) {
        try {
          await FB.createTrialDoc(uid, u ? u.email : '', sessPw);
          info = await FB.getAccountInfo(uid);
        } catch (e) { return true; }   // يُعاد لاحقاً — لا حظر عند الشك
      } else {
        /* حساب قديم بلا مستند = ليس من نظام المكتب (خارجي أو محذوف) */
        clearSession();
        await lockDevice('no-account');
        await expireAccount('هذا الحساب غير مُسجَّل في نظام المكتب — راجع الإدارة للاشتراك');
        return false;
      }
    }
  } else if (info.exists && sessPw && navigator.onLine) {
    /* حساب قديم أُنشئ قبل حفظ كلمة المرور — تُستكمل تلقائياً بعد الدخول */
    try { await FB.syncPassword(uid, sessPw); } catch (e) { /* تجاهل — تتطلب نشر القواعد المحدثة */ }
  }
  accountManaged = info.managed;
  accountLifetime = info.lifetime;
  accountEndMs = info.lifetime ? null : info.endMs;
  /* تخزين الحالة محلياً ليعمل العدّاد حتى دون اتصال */
  try {
    localStorage.setItem('acctState', JSON.stringify({
      uid: uid, managed: accountManaged, lifetime: accountLifetime, endMs: accountEndMs
    }));
  } catch (e) { /* تجاهل */ }
  startTrialCountdown();
  if (info.suspended) {
    expireAccount('هذا الحساب موقوف — راجع إدارة المكتب');
    return false;
  }
  if (!info.lifetime && info.endMs && Date.now() >= info.endMs) {
    expireAccount(info.managed
      ? 'انتهى اشتراكك — راجع إدارة المكتب للتجديد'
      : 'انتهى اشتراكك — راجع إدارة المكتب للتجديد');
    return false;
  }
  /* الحساب سليم ومُسجَّل في نظام المكتب — يُرفع أي حظر سابق عن الجهاز
     (هكذا يُصفَّر الجهاز من اللوحة: يُعاد إصدار حساب صحيح فيُفتح تلقائياً) */
  await clearLock();
  return true;
}

/* إيقاف التطبيق وإخراج المستخدم عند انتهاء الصلاحية */
async function expireAccount(msg) {
  appStarted = false;
  clearInterval(trialTimer);
  try { await FB.signOut(); } catch (e) { /* تجاهل */ }
  setTimeout(() => toast(msg, false), 300);
}

/* العدّاد التنازلي الحي — يُحدَّث كل ثانية */
/* رقم الإصدار الحالي — يُولَّد آلياً عند البناء، ويُعرض في القائمة الجانبية
   وفي الإعدادات حتى يتأكد المستخدم بنظرة أنه يشغّل النسخة الجديدة */
function appVersion() { return window.APP_VERSION || ''; }

function showAppVersion() {
  const el = $('#app-ver');
  if (el && appVersion()) el.textContent = 'الإصدار ' + appVersion();
}

function startTrialCountdown() {
  clearInterval(trialTimer);
  updateTrialDisplay();
  trialTimer = setInterval(updateTrialDisplay, 1000);
}

function pad2(n) { return String(n).padStart(2, '0'); }

function updateTrialDisplay() {
  const top = $('#trial-timer');
  const drw = $('#drawer-timer');
  const set = (el, html, cls) => {
    if (!el) return;
    el.hidden = false;
    el.className = (el.id === 'drawer-timer' ? 'drawer-timer ' : 'trial-timer ') + (cls || '');
    el.innerHTML = html;
  };
  if (accountLifetime) {
    set(top, '&#128081; مُفعّل مدى الحياة', 'ok');
    set(drw, '&#128081; تم تفعيل مدى الحياة', 'ok');
    return;
  }
  if (!accountEndMs) {
    if (top) top.hidden = true;
    if (drw) drw.hidden = true;
    return;
  }
  const rem = accountEndMs - Date.now();
  if (rem <= 0) {
    set(top, '&#9203; انتهت الصلاحية', 'danger');
    set(drw, '&#9203; انتهت الصلاحية', 'danger');
    clearInterval(trialTimer);
    /* الإيقاف الفعلي يتم عبر refreshAccountState — نستدعيه فوراً */
    if (uid) refreshAccountState();
    return;
  }
  const d = Math.floor(rem / 86400000);
  const h = Math.floor((rem % 86400000) / 3600000);
  const m = Math.floor((rem % 3600000) / 60000);
  const s = Math.floor((rem % 60000) / 1000);
  const urgent = rem < 24 * 3600000 ? ' urgent' : '';
  /* كل وحدة زمنية معزولة داخل <bdi> — فيبقى ترتيبها ثابتاً تماماً مهما كانت لغة
     نظام الحاسبة (عربي أو إنجليزي) ولا تنقلب الأرقام ولا تتبدل أماكن الوحدات */
  const U = (n, unit) => '<bdi class="tu"><b>' + n + '</b> ' + unit + '</bdi>';
  const S = (n, sym) => '<bdi class="ts"><b>' + n + '</b>' + sym + '</bdi>';
  /* الحاسبة: بالكلمات كاملة — 2 يوم و 23 ساعة و 59 دقيقة و 59 ثانية */
  set(top, '&#9203; ' + U(d, 'يوم') + ' و ' + U(pad2(h), 'ساعة') +
    ' و ' + U(pad2(m), 'دقيقة') + ' و ' + U(pad2(s), 'ثانية'), 'clock' + urgent);
  /* الجوال والقائمة الجانبية: مستطيل صغير بالرموز فقط (ي/س/د/ث) — بلا أي نص
     طويل، فالنص الطويل كان يزاحم الأرقام في الشاشات الضيقة فتختفي الثواني */
  set(drw, '<span class="dt-val">&#9203;' +
    S(d, 'ي') + S(pad2(h), 'س') + S(pad2(m), 'د') + S(pad2(s), 'ث') + '</span>',
    'mini' + urgent);
}

/* رسالة ترحيب متحركة تظهر بعد إنشاء حساب تجريبي جديد ثم تُغلق ويفتح البرنامج */
function showWelcome() {
  const email = FB.auth.currentUser ? FB.auth.currentUser.email : '';
  const ov = $('#welcome-overlay');
  if (!ov) return;
  ov.hidden = false;
  ov.innerHTML = `
    <div class="wl-card">
      <div class="wl-burst"></div>
      <div class="wl-emoji">&#127881;</div>
      <h2 class="wl-title">مرحباً بك!</h2>
      <p class="wl-sub">تم تفعيل حسابك التجريبي بنجاح</p>
      <div class="wl-badge">&#127873; 3 أيام مجاناً — استمتع بكل الميزات</div>
      <p class="wl-email" dir="ltr">${escAttr(email)}</p>
      <button class="btn primary big wl-btn" id="wl-go">🚀 ابدأ الآن</button>
    </div>`;
  const close = () => { ov.hidden = true; ov.innerHTML = ''; };
  const btn = $('#wl-go');
  if (btn) btn.addEventListener('click', close);
  setTimeout(() => { if (!ov.hidden) close(); }, 6000); // إغلاق تلقائي احتياطي
}

/* ================= التنفيذ اللحظي لأوامر لوحة الإدارة =================
   مستمع مباشر على مستند حساب المشترك: الإيقاف أو الحذف أو التمديد أو
   مدى الحياة يصل إلى البرنامج في نفس اللحظة — لا انتظار للفحص الدوري */
let acctUnsub = null;
let acctWatchBusy = false;

function stopAccountWatch() {
  if (acctUnsub) { try { acctUnsub(); } catch (e) { /* تجاهل */ } acctUnsub = null; }
}

function startAccountWatch() {
  stopAccountWatch();
  if (!uid) return;
  acctUnsub = FB.watchAccount(uid, async d => {
    if (!uid || acctWatchBusy) return;
    acctWatchBusy = true;
    try {
      if (d === null) {
        /* المستند غير موجود: حذف من لوحة الإدارة، أو حساب جديد لم يُنشأ
           مستنده بعد — يُسأل الخادم فوراً للتمييز بلا أي تخمين */
        if (!navigator.onLine) return;
        const alive = await FB.verifyAccount();
        if (!alive.ok) {
          stopAccountWatch();
          clearSession();
          await expireAccount('حُذف هذا الحساب من إدارة المكتب');
          return;
        }
        if (!alive.offline && !alive.transient) await refreshAccountState();
        return;
      }
      if (d.isSuspended === true) {
        /* إيقاف (دائم أو مؤقت) من لوحة الإدارة — خروج في نفس اللحظة */
        stopAccountWatch();
        await expireAccount('هذا الحساب موقوف — راجع إدارة المكتب');
        return;
      }
      /* أي تعديل آخر (تمديد/تفعيل/مدى الحياة/إلغاء إيقاف): تحديث الحالة والعدّاد فوراً */
      await refreshAccountState();
    } catch (e) { /* أي خلل عابر يتكفل به الفحص الدوري */ }
    finally { acctWatchBusy = false; }
  });
}

/* التحقق أن الحساب لم يُحذف من Firebase وأن الاشتراك/التجريبي ساري — لا يمنع عند انقطاع الإنترنت */
let checking = false;
async function checkAccountAlive() {
  if (checking || !uid || !navigator.onLine) return;
  checking = true;
  try {
    const r = await FB.verifyAccount();
    if (!r.ok && !r.offline) {
      appStarted = false;
      clearSession();                   // تُمسح بيانات الدخول المحفوظة — لا دخول تلقائي لحساب محذوف
      await FB.signOut();               // onAuth(null) سيعرض شاشة الدخول
      toast('انتهت الجلسة — تم حذف الحساب أو تعطيله', false);
      return;
    }
    /* الصلاحية (تجريبي أو اشتراك) + العدّاد */
    const ok = await refreshAccountState();
    if (ok) {
      /* ربط الجهاز: يُرفض أي جهاز غير الجهاز المسجل الأول */
      await checkDeviceBinding();
    }
  } catch (e) { /* تجاهل */ }
  finally { checking = false; }
}

/* تشغيل التطبيق بعد تسجيل الدخول */
let appWired = false;
let appStarted = false;
let dataReady = Promise.resolve(); // وعد اكتمال تحميل بيانات الحساب
let dataLoaded = false;

async function startApp() {
  /* فحص التنصيب: لا يفتح البرنامج أول مرة على أي جهاز قبل أن يتأكد الخادم
     أن هذا البريد مُسجَّل في نظام المكتب — وإلا حُظر الجهاز فوراً وأُبلغت الإدارة */
  if (!verifiedOnce()) {
    const v = await verifyInstall();
    if (v === 'blocked') return;                 // حُظر الجهاز وأُرسل التقرير
    if (v === 'offline') {
      appStarted = false;
      show('app-shell', false);
      show('auth-loading', false);
      show('auth-gate', true);
      show('screen-login', true);
      $('#screen-login').innerHTML =
        '<div class="auth-card"><div class="auth-logo">&#128246;</div>' +
        '<h1>يلزم اتصال بالإنترنت</h1>' +
        '<p class="auth-sub">أول تشغيل يحتاج اتصالاً للتحقق من اشتراكك — ' +
        'اتصل بالإنترنت ثم أعد فتح البرنامج</p></div>';
      return;
    }
  }

  /* دائماً: أخفِ طبقة المصادقة وأظهر الواجهة (يمنع بقاء الطبقة فوق الحقول) */
  show('auth-gate', false);
  show('app-shell', true);
  const email = FB.auth.currentUser ? FB.auth.currentUser.email : '';
  $('#account-email').textContent = email;
  const de = $('#drawer-email');
  if (de) de.textContent = email;

  /* إذا سبق التشغيل لنفس الجلسة، لا نُعيد تحميل البيانات ولا نُخرج المستخدم من نموذجه */
  if (appStarted) return;
  appStarted = true;

  if (!appWired) {
    appWired = true;
    $$('.nav-btn').forEach(b => b.addEventListener('click', async () => {
      const n = b.dataset.nav;
      if (!dataLoaded && (n === 'archive' || n === 'settings' || n === 'stats')) {
        toast('جارٍ تحميل بياناتك…');
        await dataReady;
      }
      if (n === 'home') renderHome();
      if (n === 'archive') renderArchive('');
      if (n === 'stats') renderStats();
      if (n === 'settings') renderSettings();
      showScreen(n);
    }));
    $('#btn-logout').addEventListener('click', async () => {
      if (await confirmDialog('تسجيل الخروج من الحساب؟')) {
        appStarted = false;
        clearSession();       // خروج متعمّد: لا دخول تلقائي بعده
        await FB.signOut();
      }
    });
    window.addEventListener('online', () => { checkAccountAlive(); });
    window.addEventListener('focus', () => checkAccountAlive());
    /* فحص دوري: إن حُذف الحساب من Firebase يُسجَّل الخروج تلقائياً (فقط عند وجود إنترنت) */
    setInterval(checkAccountAlive, 4 * 60 * 1000);
    /* الإعدادات مخفية — تُفتح بالنقر على اسم البرنامج 10 مرات */
    initSettingsGate();
  }

  /* الواجهة تُرسم فوراً — أيقونات العقود تظهر بلا أي انتظار */
  if (!sgBox) initSuggest();
  renderHome();
  showScreen('home');

  /* تحميل البيانات المحلية من داخل الجهاز */
  dataLoaded = false;
  dataReady = (async () => {
    try {
      await loadUserData();
    } catch (e) {
      toast('تعذّرت قراءة ملف البيانات — سيبدأ البرنامج بملف جديد', false);
    }
    dataLoaded = true;
    migrateOldContacts();     // تحديث الأرقام القديمة في الإعدادات المحفوظة
    migrateGlobalWatermark(); // العلامة المائية العامة القديمة → علامة خاصة بكل عقد
    migrateGlobalWitnesses(); // خيار الشهود العام القديم → خيار خاص بكل عقد
    migrateEmbeddedImages();  // ترحيل الصور المضمنة القديمة إلى ملفات محلية
    migrateGluedCurrency();   // فراغ بين الرقم والعملة في ملاحظات العقود القديمة
    migrateAutoNotes();       // مسح الملاحظة التلقائية القديمة — الحقل صار يدوياً
  })();

  /* رسالة الترحيب بعد إنشاء حساب تجريبي جديد */
  if (pendingWelcome) {
    pendingWelcome = false;
    setTimeout(showWelcome, 350);
  }

  /* جهاز محظور سابقاً: لا يفتح البرنامج إطلاقاً حتى يثبت الخادم أن الحساب سليم */
  const lock = await readLock();
  if (lock) {
    appStarted = false;
    const alive = navigator.onLine ? await FB.verifyAccount() : { ok: false, offline: true };
    const info = (alive.ok && !alive.offline) ? await FB.getAccountInfo(uid).catch(() => null) : null;
    /* تعذّر التحقق (انقطاع/حصة) ≠ حساب مخالف — يبقى الحظر قائماً بلا فتح،
       لكن لا يُحكم بالمخالفة، ويُعاد الفحص عند الاتصال التالي */
    if (info && info.readFailed) {
      toast('تعذّر التحقق من الاشتراك — تأكد من الإنترنت', false);
      try { await FB.signOut(); } catch (e) { /* تجاهل */ }
      return;
    }
    if (!info || !info.exists || info.suspended) {
      try { await FB.signOut(); } catch (e) { /* تجاهل */ }
      toast('هذا الجهاز محظور — راجع إدارة المكتب لتصفيره', false);
      return;
    }
    await clearLock();     // الحساب صار سليماً (صُفِّر من اللوحة) — يُرفع الحظر
    appStarted = true;
  }

  /* العدّاد يبدأ فوراً من الحالة المخزّنة محلياً (يعمل حتى دون اتصال) */
  loadCachedAccount();
  startTrialCountdown();
  startLiveCheck();
  showAppVersion();

  /* المراقبة اللحظية: إيقاف/حذف/تمديد من لوحة الإدارة يُنفَّذ في نفس اللحظة */
  startAccountWatch();

  /* الصلاحية (تجريبي/اشتراك) + العدّاد + ربط الجهاز في الخلفية — لا يؤخر الواجهة */
  (async () => {
    if (!navigator.onLine) return;
    try {
      const ok = await refreshAccountState();
      if (ok) await checkDeviceBinding();
      /* بوابة الجهاز أيضاً عند كل إقلاع: الجهاز المحجوز بحساب آخر يُرفض —
         إلا حساباً فعّلته لوحة الإدارة فتنتقل ملكية الجهاز إليه (حل نسيان الإيميل)
         ثم تنطبق عليه نفس الشروط: جهاز واحد، ولا حساب ثانٍ على الجهاز */
      if (ok) {
        const gate = await enforceDeviceOwner(accountManaged || accountLifetime);
        if (!gate.ok) {
          appStarted = false;
          await FB.signOut();
          await reportSecurity('device-mismatch', 'محاولة تشغيل حساب على جهاز مملوك لحساب آخر');
          toast('هذا الجهاز مُسجَّل بحساب آخر — كل جهاز يعمل بحساب واحد فقط، راجع إدارة المكتب', false);
        } else if (gate.transferred) {
          toast('تم ربط هذا الجهاز بحسابك الجديد ✓');
        }
      }
    } catch (e) { /* تجاهل */ }
  })();
}

/* تحميل حالة الحساب المخزّنة محلياً (لعمل العدّاد دون اتصال) */
function loadCachedAccount() {
  try {
    const c = JSON.parse(localStorage.getItem('acctState') || 'null');
    if (c && c.uid === uid) {
      accountManaged = !!c.managed;
      accountLifetime = !!c.lifetime;
      accountEndMs = c.endMs || null;
    }
  } catch (e) { /* تجاهل */ }
}

/* قراءة إعدادات ربط Firebase — على الحاسبة من ملف البرنامج، وعلى الجوال
   من التخزين المحلي ثم من الملف المرفق داخل التطبيق */
/* المشروع الوحيد المسموح — أي إعداد لمشروع آخر يُرفض، فلا يستطيع أحد توجيه
   البرنامج إلى مشروع Firebase خاص به ليمنح نفسه اشتراكاً */
const EXPECTED_PROJECT = 'car2026-87e3d';

/* فكّ الملف المشفّر (AES-256-GCM + PBKDF2) داخل الجوال عبر WebCrypto —
   نفس الصيغة التي تفكّها نواة الحاسبة، فالملف واحد للجهازين */
async function decryptConfigBytes(buf) {
  const b = new Uint8Array(buf);
  const magic = String.fromCharCode.apply(null, b.subarray(0, 6));
  if (magic !== 'OQCFG2') throw new Error('bad magic');
  const salt = b.subarray(6, 22), iv = b.subarray(22, 34);
  const tagAndData = b.subarray(34);            // WebCrypto يتوقع البصمة في نهاية البيانات
  const tag = tagAndData.subarray(0, 16), data = tagAndData.subarray(16);
  const joined = new Uint8Array(data.length + tag.length);
  joined.set(data, 0); joined.set(tag, data.length);
  const enc = new TextEncoder();
  const secret = 'oqood.car2026.cfg.v1::9fD1x74902195c8a98aab47df76f49ee';
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt, iterations: 150000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const out = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, joined);
  return JSON.parse(new TextDecoder().decode(out));
}

async function loadAppConfig() {
  let cfg = null;
  if (window.api && window.api.loadConfig) {
    cfg = await window.api.loadConfig();
  } else {
    /* الجوال: الملف المشفّر المرفق داخل التطبيق هو المصدر الوحيد —
       لا قراءة من التخزين المحلي (كان يسمح بتوجيه البرنامج لمشروع آخر) */
    try {
      const r = await fetch('firebase-config.dat');
      if (r.ok) cfg = await decryptConfigBytes(await r.arrayBuffer());
    } catch (e) { /* يُجرب النصّي للتوافق مع نسخ التطوير */ }
    if (!cfg) {
      try {
        const r = await fetch('firebase-config.json');
        if (r.ok) cfg = await r.json();
      } catch (e) { /* لا يوجد */ }
    }
  }
  /* تثبيت المشروع — الحاجز الذي يمنع الاختراق بمشروع خارجي */
  if (!cfg || cfg.projectId !== EXPECTED_PROJECT) return null;
  return cfg;
}

/* حفظ إعدادات الربط لم يعد متاحاً للعميل — المشروع مثبّت داخل البرنامج */
function saveAppConfig() { return Promise.resolve(false); }

/* الإقلاع: تحميل الإعدادات ثم بوابة المصادقة */
let mobileWired = false;
async function boot() {
  if (!mobileWired) { mobileWired = true; initMobileUI(); }
  show('auth-loading', true);
  show('screen-setup', false);
  show('screen-login', false);
  show('app-shell', false);
  show('auth-gate', true);

  /* إعدادات الربط مثبّتة داخل البرنامج ومشفّرة — لا شاشة لصق إعدادات بعد اليوم،
     فلا يمكن توجيه البرنامج إلى مشروع آخر. أي عبث بالملف يوقف البرنامج. */
  const cfg = await loadAppConfig();
  if (!cfg || !cfg.apiKey) {
    show('auth-loading', false);
    show('screen-login', true);
    $('#screen-login').innerHTML =
      '<div class="auth-card"><div class="auth-logo">&#9888;</div>' +
      '<h1>نسخة غير سليمة</h1>' +
      '<p class="auth-sub">تعذّر التحقق من ملفات البرنامج — أعد تنصيب النسخة الأصلية من إدارة المكتب</p></div>';
    return;
  }

  try {
    FB.init(cfg);
  } catch (e) {
    show('auth-loading', false);
    show('screen-login', true);
    $('#screen-login').innerHTML =
      '<div class="auth-card"><div class="auth-logo">&#9888;</div>' +
      '<h1>تعذّر تشغيل البرنامج</h1>' +
      '<p class="auth-sub">أعد تنصيب النسخة الأصلية من إدارة المكتب</p></div>';
    return;
  }

  /* استعادة الجلسة المحفوظة: يُثبَّت معرّف الجهاز نفسه فلا يُرفض بعد التحديث */
  const sess = await loadSession();
  if (sess && sess.deviceId && !localStorage.getItem('deviceId')) {
    localStorage.setItem('deviceId', sess.deviceId);
  }
  let autoTried = false;

  FB.onAuth(async user => {
    if (user) {
      uid = user.uid;
      startApp();
    } else {
      uid = null;
      appStarted = false;
      stopAccountWatch();   // لا مراقبة بلا مستخدم مسجّل
      clearInterval(trialTimer);
      accountEndMs = null; accountLifetime = false; accountManaged = false;
      const tt = $('#trial-timer'); if (tt) tt.hidden = true;
      /* دخول تلقائي من الجلسة المحفوظة (مرة واحدة) — يحافظ على الدخول بعد كل تحديث */
      if (!autoTried && sess && sess.email && sess.pw && navigator.onLine) {
        autoTried = true;
        try {
          await FB.signIn(sess.email, sess.pw);
          return; // onAuth سيُستدعى ثانية بمستخدم مسجّل
        } catch (e) {
          /* الحساب محذوف أو كلمة المرور تغيّرت — تُمسح الجلسة فلا يتكرر الفشل */
          const c = (e && e.code) || '';
          if (c === 'auth/user-not-found' || c === 'auth/invalid-credential' ||
              c === 'auth/wrong-password' || c === 'auth/user-disabled' ||
              c === 'auth/invalid-login-credentials') clearSession();
        }
      }
      renderLogin();
    }
  });
}

document.addEventListener('DOMContentLoaded', boot);
