'use strict';
/* =========================================================
   التخزين المحلي الكامل — كل البيانات تُحفظ داخل الجهاز:
   - على الحاسبة: ملف data.json + مجلد صور مستقل (عبر جسر النظام window.api)
   - على الجوال/المتصفح: localStorage مع بقاء الصور مضمنة
   لا Firebase ولا Supabase — لا حاجة لإنترنت إطلاقاً
   ========================================================= */

/* قاعدة IndexedDB بسيطة (مفتاح/قيمة) — للجوال والمتصفح: سعة كبيرة تتسع للصور */
const IDB = {
  _db: null,
  open() {
    return new Promise((res, rej) => {
      if (this._db) return res(this._db);
      if (typeof indexedDB === 'undefined') return rej(new Error('no idb'));
      const rq = indexedDB.open('oqood', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
      rq.onsuccess = () => { this._db = rq.result; res(this._db); };
      rq.onerror = () => rej(rq.error);
    });
  },
  async get(key) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const rq = db.transaction('kv').objectStore('kv').get(key);
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    });
  },
  async set(key, val) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(val, key);
      tx.oncomplete = () => res(true);
      tx.onerror = () => rej(tx.error);
    });
  }
};

const STORE = {
  _timer: null,

  /* تحميل كل البيانات المحفوظة */
  async load() {
    if (window.api && window.api.loadDB) {
      const d = (await window.api.loadDB()) || {};
      return { contracts: d.contracts || [], settings: d.settings || {}, counters: d.counters || {} };
    }
    /* الجوال/المتصفح: IndexedDB أولاً — مع ترحيل أي بيانات قديمة من localStorage */
    try {
      const d = await IDB.get('db');
      if (d) return { contracts: d.contracts || [], settings: d.settings || {}, counters: d.counters || {} };
    } catch (e) { /* يُجرب localStorage */ }
    try {
      const d = JSON.parse(localStorage.getItem('oqoodDB') || '{}');
      return { contracts: d.contracts || [], settings: d.settings || {}, counters: d.counters || {} };
    } catch (e) {
      return { contracts: [], settings: {}, counters: {} };
    }
  },

  /* كتابة فورية لكل البيانات */
  async saveNow() {
    const payload = { contracts: DB.contracts, settings: DB.settings, counters: DB.counters };
    if (window.api && window.api.saveDB) return window.api.saveDB(payload);
    try {
      return await IDB.set('db', JSON.parse(JSON.stringify(payload)));
    } catch (e) {
      localStorage.setItem('oqoodDB', JSON.stringify(payload));
      return true;
    }
  },

  /* حفظ مؤجل قليلاً: يجمع عدة تغييرات متتالية في كتابة واحدة */
  save() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => bgWrite(this.saveNow()), 150);
    return Promise.resolve(true);
  }
};

const IMGS = {
  /* حفظ صورة (dataURL) — كملف داخل الجهاز على الحاسبة، أو تبقى مضمنة على الجوال */
  async store(dataUrl) {
    if (typeof dataUrl !== 'string' || dataUrl.indexOf('data:image') !== 0) return dataUrl;
    if (window.api && window.api.imgSave) {
      try {
        const url = await window.api.imgSave(dataUrl);
        if (url) return url;
      } catch (e) { /* تبقى مضمنة */ }
    }
    return dataUrl;
  },

  /* هل هذه القيمة ملف صورة محفوظ داخل الجهاز؟ */
  isStored(url) {
    return typeof url === 'string' && url.toLowerCase().indexOf('file:///') === 0;
  },

  /* إرجاع الصورة dataURL للتحرير في الكانفس (ملفات file:// لا يقرأها الكانفس مباشرة) */
  async toDataUrl(url) {
    if (typeof url === 'string' && url.indexOf('data:') === 0) return url;
    if (this.isStored(url) && window.api && window.api.imgLoad) {
      try {
        const d = await window.api.imgLoad(url);
        if (d) return d;
      } catch (e) { /* يُجرب الرابط نفسه */ }
    }
    return url;
  },

  /* حذف ملف صورة محذوفة أو مستبدلة */
  remove(url) {
    if (this.isStored(url) && window.api && window.api.imgDelete) {
      return window.api.imgDelete(url);
    }
    return Promise.resolve(false);
  }
};
