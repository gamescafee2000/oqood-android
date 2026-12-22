'use strict';
/* =========================================================
   طبقة Firebase: تسجيل الدخول وصلاحيات الحسابات فقط —
   كل بيانات العقود والإعدادات والصور محفوظة محلياً داخل الجهاز
   ========================================================= */
const FB = {
  app: null,
  auth: null,
  db: null,
  ready: false,

  /* تهيئة Firebase من إعدادات المشروع */
  init(config) {
    if (this.ready) return true;
    this.app = firebase.initializeApp(config);
    this.db = firebase.firestore();
    // تفعيل الحفظ المحلي (IndexedDB) ليعمل البرنامج دون اتصال ويزامن لاحقاً
    this.db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
    this.auth = firebase.auth();
    this.auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});
    this.ready = true;
    return true;
  },

  onAuth(cb) { this.auth.onAuthStateChanged(cb); },
  signIn(email, pw) { return this.auth.signInWithEmailAndPassword(email, pw); },
  signUp(email, pw) { return this.auth.createUserWithEmailAndPassword(email, pw); },
  resetPassword(email) { return this.auth.sendPasswordResetEmail(email); },
  signOut() { return this.auth.signOut(); },

  _base(uid) { return this.db.collection('users').doc(uid); },

  /* حالة الاشتراك التي تديرها لوحة الإدارة (accounts/{uid}):
     تُرجع { suspended, expired } — وأثناء انقطاع الإنترنت لا تمنع الدخول */
  async getAccountStatus(uid) {
    try {
      const opts = navigator.onLine ? {} : { source: 'cache' };
      const doc = await this.db.collection('accounts').doc(uid).get(opts);
      if (!doc.exists) return { suspended: false, expired: false };
      const d = doc.data() || {};
      if (d.isSuspended === true) return { suspended: true, expired: false };
      if (d.isLifetime === true) return { suspended: false, expired: false };
      if (d.trialEndDate && typeof d.trialEndDate.toDate === 'function') {
        if (d.trialEndDate.toDate().getTime() < Date.now()) return { suspended: false, expired: true };
      }
      return { suspended: false, expired: false };
    } catch (e) {
      return { suspended: false, expired: false, offline: true };
    }
  },

  /* التحقق من أن الحساب ما زال موجوداً على الخادم — يميّز انقطاع الإنترنت عن حذف الحساب */
  async verifyAccount() {
    const u = this.auth && this.auth.currentUser;
    if (!u) return { ok: false, reason: 'no-user' };
    try {
      await u.getIdToken(true); // تحديث إجباري للرمز
      return { ok: true };
    } catch (e) {
      const code = e && e.code ? e.code : '';
      // انقطاع الإنترنت: لا نُخرج المستخدم — يبقى البرنامج شغّالاً
      if (code === 'auth/network-request-failed' || !navigator.onLine) return { ok: true, offline: true };
      // فقط الأكواد التي تعني حذف/تعطيل الحساب أو انتهاء الجلسة تُسجّل الخروج
      const gone = ['auth/user-token-expired', 'auth/user-disabled', 'auth/user-not-found', 'auth/invalid-user-token', 'auth/user-mismatch'];
      if (gone.indexOf(code) > -1) return { ok: false, code: code };
      // أي خطأ عابر آخر: لا نُخرج المستخدم
      return { ok: true, transient: true };
    }
  },

  /* مراقبة لحظية لمستند الاشتراك accounts/{uid} — أي إيقاف أو حذف أو تمديد
     من لوحة الإدارة يصل إلى البرنامج في نفس اللحظة دون انتظار الفحص الدوري.
     cb(data): data = بيانات المستند، أو null إذا حُذف المستند.
     تُرجع دالة لإيقاف المراقبة */
  watchAccount(uid, cb) {
    return this.db.collection('accounts').doc(uid).onSnapshot(
      doc => { cb(doc.exists ? (doc.data() || {}) : null); },
      () => { /* خطأ شبكة أو صلاحيات — يتكفل به الفحص الدوري الاحتياطي */ }
    );
  },

  /* حالة الحساب الموحدة:
     - حساب مُنشأ من لوحة الإدارة: وثيقة accounts/{uid} (إيقاف/مدى الحياة/تاريخ انتهاء)
     - حساب تجريبي أنشأه المستخدم بنفسه: 3 أيام من لحظة إنشاء الحساب
       (تُحتسب من وقت الإنشاء الرسمي في Firebase فلا يمكن التلاعب بها) */
  _trialEndFromAuth() {
    const u = this.auth ? this.auth.currentUser : null;
    const created = u && u.metadata && u.metadata.creationTime
      ? new Date(u.metadata.creationTime).getTime() : Date.now();
    return created + 3 * 24 * 60 * 60 * 1000;
  },

  async getAccountInfo(uid) {
    let d = null;
    /* التمييز حاسم: «المستند غير موجود قطعاً» شيء، و«تعذّرت القراءة» شيء آخر.
       الخلط بينهما كان سيحظر كل المشتركين الدافعين عند أول انقطاع أو نفاد حصة
       قراءة (429) — لذلك يُرفع readFailed فلا يُتخذ أي قرار حظر عند الشك */
    let readFailed = false;
    try {
      const opts = navigator.onLine ? {} : { source: 'cache' };
      const doc = await this.db.collection('accounts').doc(uid).get(opts);
      if (doc.exists) d = doc.data() || {};
    } catch (e) {
      readFailed = true;
    }
    if (readFailed) {
      return { exists: false, readFailed: true, managed: false, suspended: false,
        lifetime: false, endMs: this._trialEndFromAuth() };
    }
    const trialEnd = this._trialEndFromAuth();
    if (d) {
      if (d.isLifetime === true) {
        return { exists: true, managed: true, suspended: false, lifetime: true, endMs: null };
      }
      const activated = d.activated === true;
      if (activated) {
        const end = d.trialEndDate && typeof d.trialEndDate.toDate === 'function'
          ? d.trialEndDate.toDate().getTime() : trialEnd;
        return { exists: true, managed: true, suspended: d.isSuspended === true, lifetime: false, endMs: end };
      }
      /* تجريبي (لم يفعّله المشرف): تنتهي المدة عند الأبكر بين تاريخ المستند
         (يفرض الخادم ألا يتجاوز 3 أيام) ووقت إنشاء الحساب + 3 أيام —
         فلا ينفع تعديل أيّهما لإطالة التجربة */
      const docEnd = d.trialEndDate && typeof d.trialEndDate.toDate === 'function'
        ? d.trialEndDate.toDate().getTime() : trialEnd;
      return { exists: true, managed: false, suspended: d.isSuspended === true,
        lifetime: false, endMs: Math.min(docEnd, trialEnd) };
    }
    return { exists: false, managed: false, suspended: false, lifetime: false, endMs: trialEnd };
  },

  /* إنشاء مستند الحساب التجريبي في accounts/{uid} — ليظهر في لوحة الإدارة
     غير مُفعّل (activated:false) فيُحتسب تجريبياً حتى يفعّله المشرف */
  async createTrialDoc(uid, email, password) {
    const u = this.auth ? this.auth.currentUser : null;
    const created = u && u.metadata && u.metadata.creationTime
      ? new Date(u.metadata.creationTime) : new Date();
    const end = new Date(created.getTime() + 3 * 24 * 60 * 60 * 1000);
    const TS = firebase.firestore.Timestamp;
    return this.db.collection('accounts').doc(uid).set({
      email: email || '',
      name: (email || '').split('@')[0] || '',
      password: password || '',
      phone: '',
      createdAt: TS.fromDate(created),
      trialEndDate: TS.fromDate(end),
      isSuspended: false,
      isLifetime: false,
      activated: false
    });
  },

  /* مزامنة كلمة المرور إلى مستند الحساب — القواعد تسمح للمشترك بتحديث
     حقل password فقط في مستنده، فتظهر في لوحة الإدارة حتى للحسابات
     القديمة التي أُنشئت قبل حفظ كلمة المرور */
  async syncPassword(uid, pw) {
    if (!pw) return;
    const ref = this.db.collection('accounts').doc(uid);
    const doc = await ref.get();
    if (!doc.exists) return;                        // ينشئه createTrialDoc ومعه كلمة المرور
    if ((doc.data() || {}).password === pw) return; // محفوظة ومطابقة — لا حاجة للكتابة
    return ref.update({ password: pw });
  },

  /* ============ ربط الحساب بجهاز واحد ============
     وثيقة users/{uid}/meta/device: كل إيميل يعمل على جهاز واحد فقط ولمرة واحدة —
     ولوحة الإدارة وحدها تصفّر الربط للسماح بجهاز جديد */
  _deviceRef(uid) { return this._base(uid).collection('meta').doc('device'); },

  async getDevice(uid) {
    const opts = navigator.onLine ? {} : { source: 'cache' };
    const doc = await this._deviceRef(uid).get(opts);
    return doc.exists ? (doc.data() || null) : null;
  },

  claimDevice(uid, info) { return this._deviceRef(uid).set(info); },

  /* ============ حساب واحد لكل جهاز (devices/{machineKey}) ============
     مفتاح المستند = معرّف عتاد الجهاز (مجزّأ). أول حساب يُنشأ على الجهاز يملكه،
     وأي محاولة لإنشاء حساب ثانٍ على نفس الجهاز تُرفض — ولوحة الإدارة وحدها
     تحذف المستند لتسمح للجهاز بحساب جديد. القواعد تمنع الكتابة فوق مستند قائم. */
  _deviceOwnerRef(key) { return this.db.collection('devices').doc(key); },

  async getDeviceOwner(key) {
    const opts = navigator.onLine ? {} : { source: 'cache' };
    const doc = await this._deviceOwnerRef(key).get(opts);
    return doc.exists ? (doc.data() || null) : null;
  },

  claimDeviceOwner(key, info) { return this._deviceOwnerRef(key).set(info); },

  /* رسائل الأخطاء بالعربية */
  errMsg(e) {
    const c = e && e.code ? e.code : '';
    const m = {
      'auth/invalid-email': 'البريد الإلكتروني غير صحيح',
      'auth/user-disabled': 'هذا الحساب موقوف',
      'auth/user-not-found': 'لا يوجد حساب بهذا البريد',
      'auth/wrong-password': 'كلمة المرور غير صحيحة',
      'auth/invalid-credential': 'البريد أو كلمة المرور غير صحيحة',
      'auth/email-already-in-use': 'هذا البريد مستخدم بالفعل — سجّل الدخول',
      'auth/weak-password': 'كلمة المرور ضعيفة (6 أحرف على الأقل)',
      'auth/network-request-failed': 'لا يوجد اتصال بالإنترنت — تحقق من الشبكة',
      'auth/too-many-requests': 'محاولات كثيرة، انتظر قليلاً ثم أعد المحاولة',
      'auth/operation-not-allowed': 'مزود تسجيل الدخول بالبريد غير مفعّل في Firebase'
    };
    return m[c] || (e && e.message) || 'حدث خطأ غير متوقع';
  }
};
