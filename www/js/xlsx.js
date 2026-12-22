'use strict';
/* =========================================================
   مولّد ملفات Excel (.xlsx) حقيقية — بلا أي مكتبة خارجية.
   ZIP بطريقة التخزين (STORE) + CRC32 + XML مطابق لمواصفة OOXML،
   فيفتحه Excel وGoogle Sheets وLibreOffice بلا أي تحذير.
   يدعم: العربية (UTF-8)، ترويسة ملوّنة غامقة، حدوداً، عرض أعمدة، RTL.
   الاستخدام:
     const bytes = XLSX.build({ sheetName, title, headers, rows, widths });
   يُرجع Uint8Array جاهزاً للحفظ.
   ========================================================= */
const XLSX = (function () {
  /* --- CRC32 --- */
  const CRC = (function () {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(b) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  const ENC = new TextEncoder();
  const bytesOf = s => ENC.encode(s);

  function concat(list) {
    let len = 0;
    list.forEach(a => len += a.length);
    const out = new Uint8Array(len);
    let p = 0;
    list.forEach(a => { out.set(a, p); p += a.length; });
    return out;
  }
  const u16 = n => new Uint8Array([n & 255, (n >>> 8) & 255]);
  const u32 = n => new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);

  /* --- ZIP (store، بلا ضغط) — أبسط وأضمن، وأحجام العقود صغيرة --- */
  function zip(files) {
    const parts = [];
    const central = [];
    let offset = 0;
    files.forEach(f => {
      const nameB = bytesOf(f.name);
      const data = f.data;
      const crc = crc32(data);
      const size = data.length;
      const local = concat([
        u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0),
        u32(crc), u32(size), u32(size), u16(nameB.length), u16(0), nameB
      ]);
      parts.push(local, data);
      central.push(concat([
        u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0),
        u32(crc), u32(size), u32(size),
        u16(nameB.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), nameB
      ]));
      offset += local.length + size;
    });
    const cd = concat(central);
    const end = concat([
      u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length),
      u32(cd.length), u32(offset), u16(0)
    ]);
    return concat([...parts, cd, end]);
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      /* إزالة المحارف التي يرفضها XML (تحكمية) */
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  }
  /* الأرقام الصرفة تُكتب كأرقام في Excel، والباقي نصاً */
  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function cell(ref, v, styleIdx) {
    const s = styleIdx ? ' s="' + styleIdx + '"' : '';
    if (isNum(v)) return '<c r="' + ref + '"' + s + '><v>' + v + '</v></c>';
    const txt = esc(v);
    if (txt === '') return '<c r="' + ref + '"' + s + '/>';
    return '<c r="' + ref + '"' + s + ' t="inlineStr"><is><t xml:space="preserve">' + txt + '</t></is></c>';
  }

  function colLetter(i) { // 0 -> A
    let s = '';
    i++;
    while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }

  /* build({ sheetName, title, headers:[..], rows:[[..],..], widths:[..] }) -> Uint8Array */
  function build(opt) {
    const sheetName = (opt.sheetName || 'الإحصائيات').slice(0, 31).replace(/[\\/?*\[\]:]/g, ' ');
    const headers = opt.headers || [];
    const rows = opt.rows || [];
    const widths = opt.widths || [];
    const ncols = Math.max(headers.length, ...rows.map(r => r.length), 1);

    /* أنماط: 0 افتراضي، 1 عنوان كبير، 2 ترويسة الأعمدة (غامق أبيض على أزرق)، 3 خلية بحدود */
    const styles =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<fonts count="4">' +
        '<font><sz val="11"/><name val="Arial"/></font>' +
        '<font><b/><sz val="16"/><color rgb="FF14357E"/><name val="Arial"/></font>' +
        '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>' +
        '<font><sz val="11"/><name val="Arial"/></font>' +
      '</fonts>' +
      '<fills count="3">' +
        '<fill><patternFill patternType="none"/></fill>' +
        '<fill><patternFill patternType="gray125"/></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FF2B55B8"/><bgColor indexed="64"/></patternFill></fill>' +
      '</fills>' +
      '<borders count="2">' +
        '<border><left/><right/><top/><bottom/><diagonal/></border>' +
        '<border><left style="thin"><color rgb="FFBFcCE0"/></left><right style="thin"><color rgb="FFBFCCE0"/></right><top style="thin"><color rgb="FFBFCCE0"/></top><bottom style="thin"><color rgb="FFBFCCE0"/></bottom><diagonal/></border>' +
      '</borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="4">' +
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
        '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment horizontal="center" vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
        '<xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '</cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>';

    /* الأعمدة (العرض) */
    let colsXml = '<cols>';
    for (let i = 0; i < ncols; i++) {
      const w = widths[i] || 16;
      colsXml += '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>';
    }
    colsXml += '</cols>';

    /* الصفوف */
    const sheetRows = [];
    let r = 1;
    const hasTitle = !!opt.title;
    if (hasTitle) {
      /* عنوان مدموج فوق الجدول */
      let c = '<row r="1" ht="26" customHeight="1">' + cell('A1', opt.title, 1);
      sheetRows.push(c + '</row>');
      r = 2;
      /* صف فاصل صغير */
    }
    const headerRowNum = r;
    let hx = '<row r="' + r + '" ht="20" customHeight="1">';
    headers.forEach((h, i) => { hx += cell(colLetter(i) + r, h, 2); });
    sheetRows.push(hx + '</row>');
    r++;
    rows.forEach(row => {
      let rx = '<row r="' + r + '">';
      for (let i = 0; i < ncols; i++) rx += cell(colLetter(i) + r, row[i] != null ? row[i] : '', 3);
      sheetRows.push(rx + '</row>');
      r++;
    });

    const lastCol = colLetter(ncols - 1);
    const dim = 'A1:' + lastCol + (r - 1);
    const mergeTitle = hasTitle ? '<mergeCells count="1"><mergeCell ref="A1:' + lastCol + '1"/></mergeCells>' : '';

    const sheetXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<dimension ref="' + dim + '"/>' +
      '<sheetViews><sheetView rightToLeft="1" workbookViewId="0">' +
      '<pane ySplit="' + headerRowNum + '" topLeftCell="A' + (headerRowNum + 1) + '" activePane="bottomLeft" state="frozen"/>' +
      '</sheetView></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="16"/>' +
      colsXml +
      '<sheetData>' + sheetRows.join('') + '</sheetData>' +
      mergeTitle +
      '</worksheet>';

    const contentTypes =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '</Types>';

    const rootRels =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>';

    const workbook =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="' + esc(sheetName) + '" sheetId="1" r:id="rId1"/></sheets>' +
      '</workbook>';

    const wbRels =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>';

    return zip([
      { name: '[Content_Types].xml', data: bytesOf(contentTypes) },
      { name: '_rels/.rels', data: bytesOf(rootRels) },
      { name: 'xl/workbook.xml', data: bytesOf(workbook) },
      { name: 'xl/_rels/workbook.xml.rels', data: bytesOf(wbRels) },
      { name: 'xl/styles.xml', data: bytesOf(styles) },
      { name: 'xl/worksheets/sheet1.xml', data: bytesOf(sheetXml) }
    ]);
  }

  /* تحويل Uint8Array إلى base64 (للحفظ عبر جسر أندرويد أو رابط تنزيل) */
  function toBase64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  return { build: build, toBase64: toBase64, _zip: zip, _crc32: crc32 };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = XLSX;
