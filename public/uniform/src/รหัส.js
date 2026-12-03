/**
 * ระบบสั่งจองเสื้อยูนิฟอร์มพนักงาน CM ประจำปี 2570
 * เชียงใหม่โฟรเซ่นฟูดส์ จำกัด (มหาชน)(Chiangmai Frozen Foods)
 * Backend Google Apps Script
 */

const ORDER_SHEET_NAME = 'UniformOrders2570';
const EMPLOYEE_SHEET_NAME = 'sh_employee';

/**
 * ID ของ Google Spreadsheet ที่เก็บข้อมูลจริง (ชีตพนักงาน + รายการสั่งจอง)
 * ระบบจะอ่าน/เขียนข้อมูลจากไฟล์นี้เท่านั้น
 */
const SOURCE_SPREADSHEET_ID = '1LKJBHouHGT4Lu4EAht7hbkocWz5BNDiHeIgjL_h1VAs';

/** สถานะล่าสุดของการเชื่อมไฟล์ข้อมูล เอาไว้ส่งกลับไปแสดงบนหน้าเว็บเมื่อข้อมูลไม่โผล่ */
var lastSourceInfo_ = {
  requestedId: '',
  openedId: '',
  openedName: '',
  sourceType: '',
  error: ''
};

function getSourceInfo_() {
  return lastSourceInfo_;
}

/**
 * ทำความสะอาดค่า ID ชีต: รองรับทั้ง URL เต็ม, ID, ช่องว่างซ่อนหรือตัวอักษรควบคุมที่มากับการคัดลอก
 * คืนค่าเป็น ID สะอาด หรือ '' ถ้าไม่สามารถสันนิษฐานได้
 */
function cleanSpreadsheetId_(raw) {
  var value = String(raw || '').trim();
  if (!value) return '';
  // ลบช่องว่างและตัวอักษรควบคุมซ่อนเงียบทั้งหมด (เช่น ก๊อปจาก LINE/Word จะมี zero-width ปนมา)
  value = value.replace(/[\s\u200B-\u200F\uFEFF]/g, '');
  // ถ้าวางเป็น URL ให้ดึงเฉพาางส่วน ID ระหว่าง /d/ กับ ตัวคั่นถัดไป
  var urlMatch = value.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (urlMatch) value = urlMatch[1];
  if (value.indexOf('/') !== -1) {
    var segments = value.split('/').filter(Boolean);
    value = segments.length ? segments[segments.length - 1] : '';
  }
  if (value.length < 20 || /[^a-zA-Z0-9_-]/.test(value)) {
    console.error('ค่า "' + raw + '" ไม่ใช่ Spreadsheet ID ที่ถูกต้อง ผลลัพธ์: "' + value + '"');
    return '';
  }
  return value;
}

/** เปิด Spreadsheet แหล่งข้อมูลที่กำหนดไว้โดยตรง ไม่เปลี่ยนไปอ่านไฟล์อื่น */
function getDataSpreadsheet_() {
  var sourceId = cleanSpreadsheetId_(SOURCE_SPREADSHEET_ID);
  var info = {
    requestedId: sourceId,
    openedId: '',
    openedName: '',
    sourceType: 'configured_source',
    error: ''
  };
  try {
    if (!sourceId) throw new Error('Spreadsheet ID ที่กำหนดไม่ถูกต้อง');
    var ss = SpreadsheetApp.openById(sourceId);
    if (!ss || !ss.getName()) throw new Error('เปิด Spreadsheet ไม่สำเร็จ');
    info.openedId = ss.getId();
    info.openedName = ss.getName();
    lastSourceInfo_ = info;
    console.log('ใช้ไฟล์ข้อมูลที่กำหนด: ' + info.openedName + ' (' + info.openedId + ')');
    return ss;
  } catch (errOpen) {
    info.error = String(errOpen && errOpen.message ? errOpen.message : errOpen);
    lastSourceInfo_ = info;
    console.error('เปิด Spreadsheet "' + sourceId + '" ไม่สำเร็จ: ' + info.error);
    throw new Error('เปิดไฟล์ข้อมูล ' + sourceId + ' ไม่สำเร็จ: ' + info.error);
  }
}

/**
 * รหัสผ่านกลางของระบบสำหรับผู้ดูแลระบบ (Master Passwords)
 * สามารถตั้งค่าเพิ่มได้ใน Script Properties โดยระบุ ADMIN_PASSWORD หรือ ADMIN_KEY
 */
const DEFAULT_ADMIN_PASSWORDS = [
  'admin1234',
  'admin',
  'admin2570',
  'uniform2570',
  'cff2570',
  'cffadmin',
  'cff',
  'hr2570'
];

const ADMIN_KEY_HEADERS = ['รหัสพนักงาน', 'รหัสพนง', 'รหัส', 'Employee ID', 'Emp ID', 'ID'];
const ADMIN_ROLE_HEADERS = ['สิทธิ์รายงาน', 'สิทธิ์ระบบ', 'สิทธิ์', 'บทบาท', 'role', 'admin', 'ประเภทพนักงาน', 'สถานะแอดมิน', 'ตำแหน่ง'];

/**
 * ค้นหา index ของคอลัมน์จากชื่อที่อาจเป็นไปได้ (เปรียบเทียบแบบ normalized)
 */
function findNormalizedHeaderIndex_(headers, possibleNames) {
  for (var i = 0; i < possibleNames.length; i++) {
    var target = normalizeEmployeeHeader_(possibleNames[i]);
    var idx = headers.indexOf(target);
    if (idx >= 0) return idx;
  }
  return -1;
}

/** เลือกชีตพนักงานที่มีข้อมูลจริง รองรับชื่อชีตตามที่ใช้อยู่ในระบบ */
function getEmployeeSheet_(ss) {
  var names = [
    EMPLOYEE_SHEET_NAME,
    'sh_employee',
    'sh_emloyee',
    'sh_empl',
    'พนักงาน',
    'Employees',
    'Employee',
    'รายชื่อพนักงาน',
    'ข้อมูลพนักงาน',
    'Staff',
    'ชีต2',
    'Sheet2'
  ];
  for (var i = 0; i < names.length; i++) {
    var sheet = ss.getSheetByName(names[i]);
    if (sheet && sheet.getLastRow() > 1) return sheet;
  }

  // สแกนทุกชีตใน Spreadsheet หาชีตที่มีข้อมูลพนักงาน
  var allSheets = ss.getSheets();
  for (var j = 0; j < allSheets.length; j++) {
    var s = allSheets[j];
    if (s.getLastRow() > 1) {
      var topRow = s.getRange(1, 1, 1, Math.min(s.getLastColumn(), 15)).getValues()[0];
      var str = topRow.join(' ');
      if (str.indexOf('รหัสพนักงาน') !== -1 || (str.indexOf('พนักงาน') !== -1 && str.indexOf('แผนก') !== -1)) {
        return s;
      }
    }
  }

  return ss.getSheetByName(EMPLOYEE_SHEET_NAME);
}

/** เลือกชีตคำสั่งซื้อที่มีข้อมูลจริง รองรับชื่อชีตตามที่ใช้อยู่ในระบบ */
function getOrderSheet_(ss) {
  var names = [
    ORDER_SHEET_NAME,
    'UniformOrders',
    'Orders',
    'Order',
    'รายการสั่งจอง',
    'คำสั่งซื้อ',
    'สรุปยอดสั่งจอง',
    'การตอบแบบฟอร์ม 1',
    'Form Responses 1',
    'Sheet1',
    'ชีต1'
  ];
  for (var i = 0; i < names.length; i++) {
    var sheet = ss.getSheetByName(names[i]);
    if (sheet && sheet.getLastRow() > 1) {
      return sheet;
    }
  }

  // หากชื่อไม่ตรงในรายการด้านบน สแกนหาชีตที่มีหัวคอลัมน์ของรายการสั่งจองก่อน แล้วจึงไล่หาชีตใดๆ ที่ไม่ใช่ชีตพนักงาน/ประวัติ
  var allSheets = ss.getSheets();
  function isEmployeeOrHistoryName_(sName) {
    if (sName === EMPLOYEE_SHEET_NAME || sName === 'sh_employee' || sName.indexOf('emp') !== -1 || sName.indexOf('พนักงาน') !== -1) return true;
    if (sName === 'UniformOrderHistory2570' || sName.indexOf('ประวัติ') !== -1) return true;
    return false;
  }
  var firstCandidate = null;
  for (var j = 0; j < allSheets.length; j++) {
    var s = allSheets[j];
    if (isEmployeeOrHistoryName_(s.getName())) continue;
    if (s.getLastRow() > 1) {
      var sHeaders = s.getRange(1, 1, 1, Math.min(s.getLastColumn(), 17)).getValues()[0].join(' ');
      if (sHeaders.indexOf('ไซส์เสื้อ') !== -1 || sHeaders.indexOf('รหัสคำสั่งซื้อ') !== -1 || sHeaders.indexOf('จำนวน') !== -1) {
        return s; // เจอชีตที่มีหัวคอลัมน์รายการสั่งจอง ใช้ชีตนี้ทันที
      }
      if (!firstCandidate) firstCandidate = s; // จำไว้เป็นตัวเลือกสำรอง
    }
  }
  if (firstCandidate) return firstCandidate;

  return ss.getSheetByName(ORDER_SHEET_NAME);
}

/**
 * ตัวเลือกชีตรายการสั่งจองแบบบังคับ: ถ้ามีชีตชื่อ UniformOrders2570 และมีข้อมูล ให้อ่านชีตนั้นเท่านั้น
 * ถ้าชีตชื่อตรงแต่ว่าง ให้ไถล่าสุอัตโนมัติไปชีตอื่นที่มีข้อมูล เพื่อให้ข้อมูลไปแสดงบนแดชบอร์ดเสมอ
 */
function getUniformOrdersSheet_(ss) {
  var named = ss ? ss.getSheetByName(ORDER_SHEET_NAME) : null;
  if (named && named.getLastRow() > 1) return named;
  return getOrderSheet_(ss);
}

/** ตรวจสิทธิ์จากรหัสผ่านแอดมิน หรือรหัสพนักงานในชีตพนักงาน */
function getReportAdminVerification_(key) {
  var query = String(key || '').trim();
  if (!query) return { success: false, code: 'EMPTY_KEY', message: 'กรุณากรอกรหัสแอดมิน' };

  // 1. ตรวจสอบ Master Passwords และ Script Properties
  var validMasterPasswords = DEFAULT_ADMIN_PASSWORDS.slice();
  try {
    var scriptProps = PropertiesService.getScriptProperties();
    if (scriptProps) {
      var customPassword = scriptProps.getProperty('ADMIN_PASSWORD') || scriptProps.getProperty('ADMIN_KEY');
      if (customPassword && customPassword.trim()) {
        validMasterPasswords.push(customPassword.trim());
      }
    }
  } catch (errProps) {
    // กรณีไม่มีสิทธิ์ Script Properties ให้ใช้ default passwords ต่อไป
  }

  var lowerQuery = query.toLowerCase();
  for (var m = 0; m < validMasterPasswords.length; m++) {
    if (lowerQuery === String(validMasterPasswords[m]).toLowerCase().trim()) {
      return { success: true, code: 'OK' };
    }
  }

  // 2. ตรวจสอบจากชีตพนักงาน (sh_employee หรือชื่ออื่นๆ)
  try {
    var ss = getDataSpreadsheet_();
    var sheet = getEmployeeSheet_(ss);
    if (!sheet || sheet.getLastRow() <= 1) {
      // ไฟล์หลักไม่มีข้อมูลพนักงาน ลองหาจากไฟล์ที่สคริปต์ผูกอยู่ก่อน
      try {
        var altSs = SpreadsheetApp.getActiveSpreadsheet();
        if (altSs && ss && ss.getId() !== altSs.getId()) {
          var altSheet = getEmployeeSheet_(altSs);
          if (altSheet && altSheet.getLastRow() > 1) sheet = altSheet;
        }
      } catch (errAlt) {
        // ใช้ผลลัพธ์เดิมต่อไป
      }
    }
    if (!sheet || sheet.getLastRow() < 1) {
      return { success: false, code: 'INVALID_KEY', message: 'รหัสแอดมินไม่ถูกต้อง' };
    }

    var data = sheet.getDataRange().getDisplayValues();
    if (!data.length || data.length < 2) {
      return { success: false, code: 'INVALID_KEY', message: 'รหัสแอดมินไม่ถูกต้อง' };
    }

    var headers = data[0].map(normalizeEmployeeHeader_);
    var idCol = findNormalizedHeaderIndex_(headers, ADMIN_KEY_HEADERS);
    if (idCol < 0) idCol = 0; // fallback คอลัมน์แรก

    var roleCol = findNormalizedHeaderIndex_(headers, ADMIN_ROLE_HEADERS);
    var deptCol = findNormalizedHeaderIndex_(headers, ['แผนก', 'ชื่อแผนก', 'department', 'dept', 'ฝ่าย/แผนก', 'แผนก/ฝ่าย', 'ฝ่าย', 'ฝ่ายงาน']);

    var normalizedQuery = normalizeEmployeeId_(query);
    var idFound = false;

    // คำที่ระบุถึงสิทธิ์แอดมิน
    var adminKeywords = ['ADMIN', 'SUPERADMIN', 'ผู้ดูแลระบบ', 'แอดมิน', 'TRUE', 'YES', 'Y', '1'];

    for (var row = 1; row < data.length; row++) {
      var rowId = String(data[row][idCol] || '').trim();
      if (!rowId || normalizeEmployeeId_(rowId) !== normalizedQuery) continue;
      idFound = true;

      // ตรวจสอบจากคอลัมน์สิทธิ์/บทบาท
      if (roleCol >= 0) {
        var roleVal = String(data[row][roleCol] || '').trim().toUpperCase();
        for (var k = 0; k < adminKeywords.length; k++) {
          if (roleVal === adminKeywords[k] || roleVal.indexOf('ADMIN') >= 0) {
            return { success: true, code: 'OK' };
          }
        }
      }

      // ตรวจสอบจากคอลัมน์แผนก เช่น ฝ่ายบุคคล/HR/Admin
      if (deptCol >= 0) {
        var deptVal = String(data[row][deptCol] || '').trim().toUpperCase();
        if (deptVal.indexOf('ADMIN') >= 0 || deptVal.indexOf('HR') >= 0 || deptVal.indexOf('บุคคล') >= 0 || deptVal.indexOf('ธุรการ') >= 0) {
          return { success: true, code: 'OK' };
        }
      }
    }

    if (idFound) {
      return { success: false, code: 'REPORT_ADMIN_REQUIRED', message: 'พบรหัสพนักงานแล้ว แต่ยังไม่ได้รับสิทธิ์แอดมิน' };
    }
  } catch (err) {
    console.error('Error verifying admin from sheet: ' + err);
  }

  return { success: false, code: 'INVALID_KEY', message: 'รหัสแอดมินไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง' };
}

function isReportAdmin_(key) {
  return getReportAdminVerification_(key).success;
}

function requireReportAdmin_(key) {
  if (!isReportAdmin_(key)) throw new Error('รหัสแอดมินไม่ถูกต้อง หรือไม่มีสิทธิ์เข้าถึงรายงาน');
}

function verifyAdminKey(key) {
  return getReportAdminVerification_(key);
}

const ORDER_HEADERS = [
  'รหัสคำสั่งซื้อ',
  'วันที่บันทึก',
  'รหัสพนักงาน',
  'คำนำหน้า',
  'ชื่อ-นามสกุล',
  'แผนก',
  'ประเภทพนักงาน',
  'ไซส์เสื้อ',
  'รอบอก (นิ้ว)',
  'ความยาว (นิ้ว)',
  'รหัสสีเสื้อ',
  'รายละเอียดสี',
  'จำนวน (ตัว)',
  'ราคาต่อหน่วย (บาท)',
  'ยอดเงินรวม (บาท)',
  'หมายเหตุ',
  'สถานะ'
];

/**
 * เสิร์ฟหน้าเว็บหลัก Web App
 */
function doGet(e) {
  // เปิดหน้าตรวจสอบระบบแบบเรียก URL โดยตรง: ใส่ ?diag=<รหัสแอดมิน> ต่อท้าย URL เว็บแอป
  var eParams = (e && e.parameter) ? e.parameter : {};
  if (eParams.diag) {
    return diagHtmlResponse_(String(eParams.diag));
  }
  var template = HtmlService.createTemplateFromFile('Index');
  return template.evaluate()
    .setTitle('ระบบสั่งจองเสื้อยูนิฟอร์ม 2570 | เชียงใหม่โฟรเซ่นฟูดส์ จำกัด (มหาชน)')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** หน้า HTML วินิจฉัยอิสระ — ไม่ผ่านหน้าเว็บหลัก บอกได้ทันทีว่าหลังบ้านอ่านไฟล์/ชีตได้จริงหรือไม่ */
function diagHtmlResponse_(adminKey) {
  function esc_(v) { return String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var outParts = [];
  try {
    var check = getReportAdminVerification_(adminKey);
    if (!check || !check.success) {
      return ContentService.createTextOutput('<h2>รหัสแอดมินไม่ถูกต้อง</h2><p>ใช้รูปแบบ ...?diag=<รหัสแอดมิน></p>').setMimeType(ContentService.MimeType.HTML);
    }
    var ss = getDataSpreadsheet_();
    var info = getSourceInfo_();
    var orderS = getUniformOrdersSheet_(ss);
    var empS = getEmployeeSheet_(ss);
    var summary = getOrderSummaryInternal_(ss);
    outParts.push('<h2>แถวยอดสรุป: ' + esc_(summary.totalPcs) + ' ตัว จากผู้สั่ง ' + esc_(summary.totalOrders) + ' คน</h2>');
    outParts.push('<p><b>ไฟล์ที่เปิด:</b> ' + esc_(info.openedName) + ' (' + esc_(info.openedId) + ') — โหมด: ' + esc_(info.sourceType) + (info.error ? ' | ข้อผิดพลาด: ' + esc_(info.error) : '') + '</p>');
    outParts.push('<p><b>ID เป้าหมายที่ระบุในโค้ด:</b> ' + esc_(SOURCE_SPREADSHEET_ID) + '</p>');
    outParts.push('<p><b>ชีตรายการสั่งจอง:</b> ' + esc_(orderS ? orderS.getName() : 'ไม่พบ') + ' • แถวรวม: ' + esc_(orderS ? orderS.getLastRow() : 0) + '</p>');
    outParts.push('<p><b>ชีตพนักงาน:</b> ' + esc_(empS ? empS.getName() : 'ไม่พบ') + ' • แถวรวม: ' + esc_(empS ? empS.getLastRow() : 0) + '</p>');
    if (orderS && orderS.getLastRow() > 0) {
      var colCount = Math.min(orderS.getLastColumn(), 17);
      var rows = orderS.getRange(1, 1, Math.min(orderS.getLastRow(), 5), colCount).getDisplayValues();
      outParts.push('<h3>ข้อมูลดิบ 5 แถวแรก</h3><table border="1" cellpadding="4" style="border-collapse:collapse;font-size:12px;">');
      for (var r = 0; r < rows.length; r++) {
        outParts.push('<tr>');
        for (var c = 0; c < rows[r].length; c++) outParts.push('<td>' + esc_(rows[r][c]) + '</td>');
        outParts.push('</tr>');
      }
      outParts.push('</table>');
    }
    outParts.push('<h3>สรุปตัวเลขที่ระบบคำนวณ</h3><pre>' + esc_(JSON.stringify(summary, null, 2)) + '</pre>');
  } catch (err) {
    outParts.push('<h2 style="color:red">เกิดข้อผิดพลาด</h2><pre>' + esc_(err && err.stack ? err.stack : err) + '</pre>');
  }
  return ContentService.createTextOutput('<body style="font-family:sans-serif">' + outParts.join('') + '</body>').setMimeType(ContentService.MimeType.HTML);
}

/**
 * ดึงข้อมูลเริ่มต้นสำหรับหน้าเว็บ
 */
function getInitialData(adminKey) {
  try {
    var ss = getDataSpreadsheet_();
    initSpreadsheetIfNeeded_(ss);

    var employees = getEmployeeList_(ss);
    var isAdmin = isReportAdmin_(adminKey);
    var orderS = getUniformOrdersSheet_(ss);
    var empS = getEmployeeSheet_(ss);
    var sheetsInfo = ss.getSheets().map(function(s) {
      return { name: s.getName(), rows: s.getLastRow(), cols: s.getLastColumn() };
    });

    return {
      success: true,
      employees: employees,
      isAdmin: isAdmin,
      orderSheetName: orderS ? orderS.getName() : '',
      orderRows: orderS ? orderS.getLastRow() : 0,
      employeeSheetName: empS ? empS.getName() : '',
      employeeRows: empS ? empS.getLastRow() : 0,
      sheetsInfo: sheetsInfo,
      sourceInfo: getSourceInfo_(),
      summary: isAdmin ? getOrderSummaryInternal_(ss) : null,
      recentOrders: isAdmin ? getRecentOrdersInternal_(ss, 20) : [],
      sizes: [
        { size: 'XS', chest: 36, length: 25 },
        { size: 'S', chest: 38, length: 26 },
        { size: 'M', chest: 40, length: 27 },
        { size: 'L', chest: 42, length: 28 },
        { size: 'XL', chest: 44, length: 29 },
        { size: '2L', chest: 46, length: 30 },
        { size: '3L', chest: 48, length: 31 },
        { size: '5L', chest: 52, length: 32 },
        { size: '7L', chest: 56, length: 33 },
        { size: 'Extra 60', chest: 60, length: 34 }
      ],
      colors: [
        { code: '01/27', name: 'สีครีม (01) ปก/ขลิบแดง (27) - [แบบมาตรฐาน CM]', isDefault: true },
        { code: '01', name: '01 ครีม/กากี (Cream/Khaki)' },
        { code: '27', name: '27 แดงเข้ม/เลือดหมู (Maroon/Dark Red)' },
        { code: 'AA', name: 'AA สีดำ (Black)' },
        { code: 'BB', name: 'BB สีกรม (Navy)' },
        { code: 'BD', name: 'BD สีฟ้าเข้ม/น้ำทะเล (Ocean Blue)' },
        { code: 'CC', name: 'CC สีฟ้า (Blue)' },
        { code: 'D1', name: 'D1 สีเขียวมิ้นต์ (Mint)' },
        { code: 'DD', name: 'DD สีเขียวอมฟ้า/หยก (Teal/Jade)' },
        { code: 'EE', name: 'EE สีเทาเข้ม (Dark Grey)' },
        { code: 'G1', name: 'G1 สีเทา (Grey)' },
        { code: 'G5', name: 'G5 สีเขียวขี้ม้า (Olive Green)' },
        { code: 'GG', name: 'GG สีเขียวเข้ม (Forest Green)' },
        { code: 'L1', name: 'L1 สีฟ้าอ่อน (Light Blue)' },
        { code: 'LL', name: 'LL สีน้ำเงิน (Royal Blue)' },
        { code: 'NN', name: 'NN สีส้ม (Orange)' },
        { code: 'OO', name: 'OO สีเหลืองส้ม (Gold/Amber)' },
        { code: 'P1', name: 'P1 สีชมพูอ่อน (Light Pink)' },
        { code: 'P5', name: 'P5 สีชมพูพีช (Peach)' },
        { code: 'PH', name: 'PH สีชมพูกลาง (Pink)' },
        { code: 'PP', name: 'PP สีบานเย็น (Magenta)' },
        { code: 'R1', name: 'R1 สีแดงเข้ม (Crimson)' },
        { code: 'R2', name: 'R2 สีเลือดหมู (Deep Maroon)' },
        { code: 'RR', name: 'RR สีแดงสด (Bright Red)' },
        { code: 'T1', name: 'T1 สีส้มอิฐ/น้ำตาลทอง (Rust/Brick)' },
        { code: 'V9', name: 'V9 สีม่วงอ่อน (Lavender)' },
        { code: 'VV', name: 'VV สีม่วงเข้ม (Violet)' },
        { code: 'W9', name: 'W9 สีครีม/งาช้าง (Ivory)' },
        { code: 'WW', name: 'WW สีขาว (White)' },
        { code: 'YY', name: 'YY สีเหลือง (Yellow)' }
      ]
    };
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

/**
 * ค้นหาข้อมูลพนักงานด้วยรหัส หรือชื่อ
 */
function searchEmployee(query) {
  try {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return { success: false, message: 'กรุณาระบุคำค้นหา' };
    var normalizedQuery = normalizeEmployeeId_(q);

    var ss = getDataSpreadsheet_();
    var list = getEmployeeList_(ss);

    // ถ้ารหัสตรงทั้งชุด ให้คืนพนักงานที่ตรงก่อนผลค้นหาบางส่วนเสมอ
    var exactMatches = list.filter(function (item) {
      return normalizeEmployeeId_(item.empId) === normalizeEmployeeId_(q);
    });
    if (exactMatches.length) return { success: true, results: exactMatches };

    var results = list.filter(function (item) {
      return normalizeEmployeeId_(item.empId).indexOf(normalizedQuery) !== -1 ||
        item.fullName.toLowerCase().indexOf(q) !== -1;
    });

    return { success: true, results: results.slice(0, 10) };
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

/** ค้นหาพนักงานจากรหัสพนักงานในชีต sh_employee */
function getEmployeeById(empId) {
  try {
    var query = String(empId || '').trim();
    if (!query) return { success: false, code: 'EMPTY_ID', message: 'กรุณากรอกรหัสพนักงาน' };
    var ss = getDataSpreadsheet_();
    // Use the same populated sheet and column mapping as initial page loading.
    // An empty sh_employee tab must not hide a populated legacy/alternate tab.
    var employeeList = getEmployeeList_(ss);
    if (!employeeList.length) {
      return { success: false, code: 'EMPLOYEE_SHEET_EMPTY', message: 'ไม่พบข้อมูลพนักงานในชีต sh_employee' };
    }
    var employee = employeeList.find(function (item) {
      return normalizeEmployeeId_(item.empId) === normalizeEmployeeId_(query);
    });
    if (!employee) return { success: false, code: 'NOT_FOUND', message: 'ไม่พบรหัสพนักงานในชีต sh_employee' };
    return { success: true, employee: employee };
  } catch (err) {
    return { success: false, code: 'LOOKUP_ERROR', message: err.toString() };
  }
}

function getEmployeeListFromSheet_(sheet) {
  var data = sheet.getDataRange().getDisplayValues();
  if (!data || data.length < 2) return [];
  var headers = data[0].map(normalizeEmployeeHeader_);
  function column(names) {
    for (var i = 0; i < names.length; i++) {
      var index = headers.indexOf(normalizeEmployeeHeader_(names[i]));
      if (index >= 0) return index;
    }
    return -1;
  }
  var idCol = column(['รหัสพนักงาน', 'รหัสพนง', 'Employee ID', 'Emp ID']);
  var nameCol = column(['ชื่อ-นามสกุล', 'ชื่อ-สกุล', 'ชื่อสกุล', 'ชื่อและนามสกุล', 'ชื่อพนักงาน', 'Full Name', 'Name']);
  var deptCol = column(['แผนก', 'ชื่อแผนก', 'แผนก/ฝ่าย', 'ฝ่าย/แผนก', 'ฝ่าย', 'ฝ่ายงาน', 'หน่วยงาน', 'ส่วนงาน', 'Department']);
  var prefixCol = column(['คำนำหน้า', 'คำนำหน้าชื่อ', 'Prefix']);
  var firstCol = column(['ชื่อ', 'ชื่อต้น', 'ชื่อจริง', 'First Name']);
  var lastCol = column(['นามสกุล', 'Last Name', 'Surname']);
  var typeCol = column(['ประเภทพนักงาน', 'ประเภท', 'Employee Type']);
  // The master sheet is defined as columns A-D in this order. Keep these
  // positions as a fallback in case a header contains invisible characters.
  if (idCol < 0) idCol = 0;
  if (nameCol < 0 && firstCol < 0 && lastCol < 0) nameCol = 1;
  if (deptCol < 0) deptCol = 2;
  if (typeCol < 0) typeCol = 3;
  var rows = [];
  for (var row = 1; row < data.length; row++) {
    var id = String(data[row][idCol] || '').trim();
    if (!id) continue;
    var fullName = nameCol >= 0 ? String(data[row][nameCol] || '').trim() : '';
    if (!fullName && (firstCol >= 0 || lastCol >= 0)) {
      fullName = [firstCol >= 0 ? String(data[row][firstCol] || '').trim() : '', lastCol >= 0 ? String(data[row][lastCol] || '').trim() : ''].filter(Boolean).join(' ');
    }
    rows.push({
      empId: id,
      prefix: prefixCol >= 0 ? String(data[row][prefixCol] || '').trim() : '',
      fullName: fullName,
      department: deptCol >= 0 ? String(data[row][deptCol] || '').trim() : '',
      empType: typeCol >= 0 ? String(data[row][typeCol] || '').trim() : ''
    });
  }
  return rows;
}

/**
 * บันทึกการสั่งจองเสื้อ
 */
function submitUniformOrder(data) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
  } catch (e) {
    return { success: false, message: 'ระบบกำลังมีผู้ใช้งานจำนวนมาก กรุณาลองใหม่อีกครั้ง' };
  }

  try {
    if (!data.empId) {
      return { success: false, message: 'กรุณากรอกรหัสพนักงาน' };
    }

    var sizeSpecs = {
      'XS': { chest: 36, length: 25 },
      'S': { chest: 38, length: 26 },
      'M': { chest: 40, length: 27 },
      'L': { chest: 42, length: 28 },
      'XL': { chest: 44, length: 29 },
      '2L': { chest: 46, length: 30 },
      '3L': { chest: 48, length: 31 },
      '5L': { chest: 52, length: 32 },
      '7L': { chest: 56, length: 33 },
      'Extra 60': { chest: 60, length: 34 }
    };

    // รองรับการเลือกขนาดเสื้อคนละขนาด (items array) หรือขนาดเดียวแบบเดิม
    var rawItems = [];
    if (data.items && Array.isArray(data.items) && data.items.length > 0) {
      rawItems = data.items;
    } else if (data.size && data.quantity) {
      rawItems = [{ size: data.size, quantity: data.quantity }];
    }

    var validItems = [];
    var totalQty = 0;

    for (var k = 0; k < rawItems.length; k++) {
      var item = rawItems[k];
      var q = parseInt(item.quantity, 10) || 0;
      if (q <= 0) continue;

      var sz = String(item.size || '').trim().toUpperCase();
      var spec = sizeSpecs[sz] || { chest: '-', length: '-' };

      totalQty += q;

      validItems.push({
        size: sz,
        quantity: q,
        chest: spec.chest,
        length: spec.length
      });
    }

    if (validItems.length === 0 || totalQty <= 0) {
      return { success: false, message: 'กรุณาระบุจำนวนเสื้อที่ต้องการสั่งอย่างน้อย 1 ตัว' };
    }

    // ข้อจำกัดงบประมาณ: สูงสุดไม่เกิน 4 ตัวต่อคน (สามารถคละขนาดได้)
    if (totalQty > 4) {
      return {
        success: false,
        message: 'จำนวนเสื้อที่เลือก (' + totalQty + ' ตัว) เกินสิทธิ์งบประมาณที่กำหนด (สูงสุดไม่เกิน 4 ตัวต่อคน)'
      };
    }

    var ss = getDataSpreadsheet_();
    initSpreadsheetIfNeeded_(ss);
    var employeeId = String(data.empId || '').trim().toLowerCase();
    var employeeList = getEmployeeList_(ss);
    var employee = employeeList.find(function (item) {
      return normalizeEmployeeId_(item.empId) === normalizeEmployeeId_(employeeId);
    });
    if (employee) {
      data.prefix = employee.prefix;
      data.fullName = employee.fullName;
      data.department = employee.department;
      if (employee.empType) data.empType = employee.empType;
    }
    var sheet = getUniformOrdersSheet_(ss);
    if (!sheet) {
      return { success: false, message: 'ไม่พบชีตรายการสั่งจองในไฟล์ข้อมูล (' + getDataSpreadsheet_().getName() + ') กรุณาตรวจสอบไฟล์ข้อมูล' };
    }

    // ตรวจสอบว่ารหัสพนักงานนี้เคยบันทึกรายการไว้ก่อนหน้าหรือไม่
    var targetEmpId = String(data.empId || '').trim();
    var existingRowIndices = [];
    var existingOrderId = '';
    var lastRow = sheet.getLastRow();

    if (lastRow > 1) {
      var allRows = sheet.getRange(2, 1, lastRow - 1, 3).getDisplayValues(); // preserve displayed employee IDs, including leading zeros
      for (var r = 0; r < allRows.length; r++) {
        var rowEmpId = String(allRows[r][2] || '').trim();
        if (normalizeEmployeeId_(rowEmpId) === normalizeEmployeeId_(targetEmpId)) {
          existingRowIndices.push(r + 2); // 1-indexed row in sheet
          if (!existingOrderId && allRows[r][0]) {
            existingOrderId = String(allRows[r][0]).trim();
          }
        }
      }
    }

    // หากเคยสั่งแล้ว ให้อัปเดตรายการเดิมโดยลบแถวเดิมออกเพื่อรักษางบประมาณไม่เกิน 4 ตัว
    var isUpdate = existingRowIndices.length > 0;
    if (isUpdate) {
      var historySheet = getOrderHistorySheet_(ss);
      var historicalOrders = historySheet.getLastRow() > 1
        ? historySheet.getRange(2, 1, historySheet.getLastRow() - 1, historySheet.getLastColumn()).getDisplayValues()
        : [];
      var hasRecordedVersion = historicalOrders.some(function (historyRow) {
        return normalizeEmployeeId_(historyRow[5]) === normalizeEmployeeId_(targetEmpId);
      });
      if (!hasRecordedVersion) {
        var oldRows = existingRowIndices.map(function (rowIndex) { return sheet.getRange(rowIndex, 1, 1, ORDER_HEADERS.length).getValues()[0]; });
        appendOrderSnapshot_(historySheet, oldRows, 'รายการเดิมก่อนเริ่มเก็บประวัติ');
      }
      for (var d = existingRowIndices.length - 1; d >= 0; d--) {
        sheet.deleteRow(existingRowIndices[d]);
      }
    }

    // กำหนดรหัสคำสั่งซื้อ
    var orderId = existingOrderId;
    if (!orderId) {
      var orderCount = Math.max(0, sheet.getLastRow() - 1);
      orderId = 'UNF-2570-' + ('0000' + (orderCount + 1)).slice(-4);
    }

    var nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    var colorCode = String(data.colorCode || '01/27').trim();
    var colorName = String(data.colorName || 'สีตามแบบมาตรฐาน CM (ครีม/ขลิบแดง)').trim();
    var notes = String(data.notes || '').trim();
    var empType = String(data.empType || 'พนักงานประจำ').trim();
    var prefix = String(data.prefix || '').trim();
    var fullName = String(data.fullName || '').trim();
    var department = String(data.department || '').trim();

    // บันทึกแถวข้อมูลลงชีตสำหรับแต่ละไซส์ที่เลือก
    var submittedRows = [];
    for (var i = 0; i < validItems.length; i++) {
      var it = validItems[i];
      var newRow = [
        orderId,
        nowStr,
        targetEmpId,
        prefix,
        fullName,
        department,
        empType,
        it.size,
        it.chest,
        it.length,
        colorCode,
        colorName,
        it.quantity,
        '',
        '',
        notes,
        'รอดำเนินการ'
      ];
      sheet.appendRow(newRow);
      submittedRows.push(newRow);
    }
    var historySheetForSnapshot = getOrderHistorySheet_(ss);
    var versionCount = countEmployeeOrderSnapshots_(historySheetForSnapshot, targetEmpId);
    appendOrderSnapshot_(historySheetForSnapshot, submittedRows, isUpdate ? 'แก้ไขครั้งที่ ' + (versionCount + 1) : 'ส่งครั้งแรก');

    var sizeSummary = validItems.map(function (s) {
      return s.size + ' (' + s.quantity + ' ตัว)';
    }).join(', ');

    return {
      success: true,
      isUpdate: isUpdate,
      message: isUpdate
        ? 'อัปเดตการสั่งจองเสื้อยูนิฟอร์มเรียบร้อยแล้ว (รวม ' + totalQty + ' ตัว ตามงบประมาณ)'
        : 'บันทึกการสั่งจองเสื้อยูนิฟอร์มเรียบร้อยแล้ว (รวม ' + totalQty + ' ตัว ตามงบประมาณ)',
      order: {
        orderId: orderId,
        date: nowStr,
        empId: targetEmpId,
        fullName: (prefix ? prefix + ' ' : '') + fullName,
        department: department,
        items: validItems,
        size: sizeSummary,
        sizeSummary: sizeSummary,
        color: colorName,
        totalQuantity: totalQty,
        quantity: totalQty,
        notes: notes || '-'
      }
    };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาด: ' + err.toString() };
  } finally {
    lock.releaseLock();
  }
}

/** ดึงรายการที่พนักงานเคยส่ง เรียงจากรอบล่าสุด โดยค้นหาด้วยรหัสพนักงาน */
function getEmployeeOrderHistory(empId) {
  try {
    var targetEmpId = String(empId || '').trim();
    if (!targetEmpId) return { success: false, message: 'กรุณาระบุรหัสพนักงาน' };
    var ss = getDataSpreadsheet_();
    var employees = getEmployeeList_(ss);
    var employee = employees.find(function (item) { return normalizeEmployeeId_(item.empId) === normalizeEmployeeId_(targetEmpId); });
    if (!employee) return { success: false, message: 'ไม่พบรหัสพนักงานในระบบ' };
    var historySheet = ss.getSheetByName('UniformOrderHistory2570');
    var versions = [];
    if (historySheet && historySheet.getLastRow() > 1) {
      var values = historySheet.getDataRange().getDisplayValues();
      var header = values[0].map(function (value) { return String(value || '').trim(); });
      var colSnapshot = header.indexOf('รหัสชุดประวัติ');
      var colAction = header.indexOf('รายการ');
      var colTimestamp = header.indexOf('วันที่บันทึกประวัติ');
      var colEmpId = header.indexOf('รหัสพนักงาน');
      var colPrefix = header.indexOf('คำนำหน้า');
      var colName = header.indexOf('ชื่อ-นามสกุล');
      var colSize = header.indexOf('ไซส์เสื้อ');
      if (colSize < 0) colSize = header.indexOf('ขนาดเสื้อ');
      var colQty = header.indexOf('จำนวน (ตัว)');
      var colNotes = header.indexOf('หมายเหตุ');
      var grouped = {};
      for (var r = 1; r < values.length; r++) {
        var row = values[r];
        if (normalizeEmployeeId_(row[colEmpId]) !== normalizeEmployeeId_(targetEmpId)) continue;
        var snapshotId = String(row[colSnapshot] || '').trim();
        if (!grouped[snapshotId]) grouped[snapshotId] = { snapshotId: snapshotId, action: String(row[colAction] || ''), timestamp: String(row[colTimestamp] || ''), fullName: [String(row[colPrefix] || '').trim(), String(row[colName] || '').trim()].filter(Boolean).join(' '), items: [], notes: String(row[colNotes] || '').trim() };
        grouped[snapshotId].items.push({ size: normalizeSummarySize_(row[colSize]), quantity: parseInt(row[colQty], 10) || 0 });
        if (!grouped[snapshotId].notes && row[colNotes]) grouped[snapshotId].notes = String(row[colNotes]).trim();
      }
      versions = Object.keys(grouped).map(function (key) {
        var version = grouped[key];
        var extraText = version.notes.match(/สั่งซื้อเพิ่ม:\s*([\s\S]*)/);
        version.additionalItems = [];
        if (extraText) {
          var pattern = /ไซส์\s*(XS|S|M|L|XL|2L|3L|5L|7L|Extra\s*60)\s*จำนวน\s*(\d+)\s*ตัว/gi;
          var match;
          while ((match = pattern.exec(extraText[1])) !== null) version.additionalItems.push({ size: normalizeSummarySize_(match[1]), quantity: parseInt(match[2], 10) || 0 });
        }
        delete version.notes;
        return version;
      }).sort(function (a, b) { return String(b.timestamp).localeCompare(String(a.timestamp)); });
    }
    if (versions.length === 0) {
      var currentSheet = ss.getSheetByName(ORDER_SHEET_NAME);
      if (currentSheet && currentSheet.getLastRow() > 1) {
        var current = currentSheet.getDataRange().getDisplayValues();
        var h = current[0].map(function (value) { return String(value || '').trim(); });
        var idCol = findColumn_(h, ['รหัสพนักงาน'], 2);
        var sizeCol = findColumn_(h, ['ไซส์เสื้อ', 'ขนาดเสื้อ'], 7);
        var qtyCol = findColumn_(h, ['จำนวน (ตัว)', 'จำนวน'], 12);
        var notesCol = findColumn_(h, ['หมายเหตุ'], 15);
        var dateCol = findColumn_(h, ['วันที่บันทึก'], 1);
        var items = [], note = '', date = '';
        for (var j = 1; j < current.length; j++) if (normalizeEmployeeId_(current[j][idCol]) === normalizeEmployeeId_(targetEmpId)) {
          items.push({ size: normalizeSummarySize_(current[j][sizeCol]), quantity: parseInt(current[j][qtyCol], 10) || 0 });
          note = note || String(current[j][notesCol] || '').trim();
          date = current[j][dateCol] instanceof Date ? Utilities.formatDate(current[j][dateCol], 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss') : String(current[j][dateCol] || '');
        }
        if (items.length) {
          var extra = [], match;
          var extraText = note.match(/สั่งซื้อเพิ่ม:\s*([\s\S]*)/);
          var extraPattern = /ไซส์\s*(XS|S|M|L|XL|2L|3L|5L|7L|Extra\s*60)\s*จำนวน\s*(\d+)\s*ตัว/gi;
          if (extraText) while ((match = extraPattern.exec(extraText[1])) !== null) extra.push({ size: normalizeSummarySize_(match[1]), quantity: parseInt(match[2], 10) || 0 });
          versions.push({ action: 'รายการล่าสุด (ก่อนเริ่มเก็บประวัติ)', timestamp: date, items: items, additionalItems: extra });
        }
      }
    }
    return { success: true, versions: versions };
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

function getOrderHistorySheet_(ss) {
  var name = 'UniformOrderHistory2570';
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    var headers = ['วันที่บันทึกประวัติ', 'รหัสชุดประวัติ', 'รายการ'].concat(ORDER_HEADERS);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function countEmployeeOrderSnapshots_(sheet, empId) {
  if (!sheet || sheet.getLastRow() <= 1) return 0;
  var data = sheet.getDataRange().getDisplayValues();
  var seen = {};
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][5] || '').trim() === String(empId).trim()) seen[String(data[i][1] || '')] = true;
  }
  return Object.keys(seen).length;
}

function appendOrderSnapshot_(sheet, orderRows, action) {
  if (!orderRows || !orderRows.length) return;
  var now = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
  var snapshotId = Utilities.getUuid();
  var rows = orderRows.map(function (row) { return [now, snapshotId, action].concat(row); });
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}

/**
 * ดึงข้อมูลสรุปยอดการสั่งจอง
 */
function getOrderSummary(adminKey) {
  try {
    requireReportAdmin_(adminKey);
    var ss = getDataSpreadsheet_();
    var orderS = getUniformOrdersSheet_(ss);
    var summaryOut = getOrderSummaryInternal_(ss);
    var debugRaw = null;
    // แนบข้อมูลดิบชุดต้นเสมอเมื่อชีตมีแถว (หัวคอลัมน์ + แถวตัวอย่าง) เพื่อให้แดชบอร์ดพิสูจน์ว่าอ่านชีตใด
    if (orderS && orderS.getLastRow() > 1) {
      var colCount = Math.min(orderS.getLastColumn(), 17);
      var rawVals = orderS.getRange(1, 1, Math.min(orderS.getLastRow(), 4), colCount).getDisplayValues();
      debugRaw = { headers: rawVals[0].map(String), sampleRows: rawVals.slice(1).map(function (r) { return r.map(String); }) };
    }
    return {
      success: true,
      orderSheetName: orderS ? orderS.getName() : '',
      orderRows: orderS ? orderS.getLastRow() : 0,
      sourceInfo: getSourceInfo_(),
      debugRaw: debugRaw,
      summary: summaryOut,
      recentOrders: getRecentOrdersInternal_(ss, 50)
    };
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

/** ส่งออกยอดเสื้อตามแผนกและไซส์ โดยนับรายการสั่งซื้อเพิ่มครั้งเดียวต่อคำสั่งซื้อ */
function getDepartmentSizeExportData(adminKey) {
  try {
    requireReportAdmin_(adminKey);
    var sheet = getUniformOrdersSheet_(getDataSpreadsheet_());
    if (!sheet || sheet.getLastRow() <= 1) return { success: true, rows: [], sizes: Object.keys(createEmptySizeCounts_()) };
    var data = sheet.getDataRange().getValues();
    var headers = data[0].map(function (header) { return String(header || '').trim(); });
    var colOrderId = findColumn_(headers, ['รหัสคำสั่งซื้อ'], 0);
    var colDept = findColumn_(headers, ['แผนก'], 5);
    var colEmpId = findColumn_(headers, ['รหัสพนักงาน'], 2);
    var colDate = findColumn_(headers, ['วันที่บันทึก'], 1);
    var colSize = findColumn_(headers, ['ไซส์เสื้อ', 'ขนาดเสื้อ'], 7);
    var colQty = findColumn_(headers, ['จำนวน (ตัว)', 'จำนวน'], 12);
    var colNotes = findColumn_(headers, ['หมายเหตุ'], 15);
    var groups = {};
    var notesByOrder = {};
    var sizes = Object.keys(createEmptySizeCounts_());
    function groupFor(dept, size) {
      var key = dept + '\u0000' + size;
      if (!groups[key]) groups[key] = { department: dept, size: size, budgetQuantity: 0, additionalQuantity: 0 };
      return groups[key];
    }
    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      var dept = String(row[colDept] || '').trim() || 'ไม่ระบุแผนก';
      var size = normalizeSummarySize_(row[colSize]);
      if (sizes.indexOf(size) < 0) size = 'อื่นๆ';
      groupFor(dept, size).budgetQuantity += parseInt(row[colQty], 10) || 0;
      var id = String(row[colOrderId] || '').trim();
      var noteText = String(row[colNotes] || '').trim();
      var noteKey = id || ['legacy', String(row[colEmpId] || '').trim(), String(row[colDate] || '').trim(), dept].join('|');
      if (!Object.prototype.hasOwnProperty.call(notesByOrder, noteKey)) notesByOrder[noteKey] = { department: dept, notes: noteText };
      else if (!notesByOrder[noteKey].notes && noteText) notesByOrder[noteKey].notes = noteText;
    }
    Object.keys(notesByOrder).forEach(function (id) {
      var entry = notesByOrder[id];
      var extraText = entry.notes.match(/สั่งซื้อเพิ่ม:\s*([\s\S]*)/);
      if (!extraText) return;
      var pattern = /ไซส์\s*(XS|S|M|L|XL|2L|3L|5L|7L|Extra\s*60)\s*จำนวน\s*(\d+)\s*ตัว/gi;
      var match;
      while ((match = pattern.exec(extraText[1])) !== null) {
        var extraSize = normalizeSummarySize_(match[1]);
        groupFor(entry.department, extraSize).additionalQuantity += parseInt(match[2], 10) || 0;
      }
    });
    var rows = Object.keys(groups).map(function (key) {
      var item = groups[key];
      item.totalQuantity = item.budgetQuantity + item.additionalQuantity;
      return item;
    }).sort(function (a, b) { return a.department.localeCompare(b.department, 'th') || sizes.indexOf(a.size) - sizes.indexOf(b.size); });
    return { success: true, rows: rows, sizes: sizes };
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

/** ส่งออกรายชื่อพนักงานพร้อมไซส์และจำนวนที่สั่ง โดยจำกัดเฉพาะแอดมิน */
function getEmployeeSizeExportData(adminKey) {
  try {
    requireReportAdmin_(adminKey);
    var sheet = getUniformOrdersSheet_(getDataSpreadsheet_());
    if (!sheet || sheet.getLastRow() <= 1) return { success: true, rows: [] };
    var data = sheet.getDataRange().getValues();
    var headers = data[0].map(function (header) { return String(header || '').trim(); });
    var colOrderId = findColumn_(headers, ['รหัสคำสั่งซื้อ'], 0);
    var colDate = findColumn_(headers, ['วันที่บันทึก'], 1);
    var colEmpId = findColumn_(headers, ['รหัสพนักงาน'], 2);
    var colPrefix = findColumn_(headers, ['คำนำหน้า'], 3);
    var colName = findColumn_(headers, ['ชื่อ-นามสกุล'], 4);
    var colDept = findColumn_(headers, ['แผนก'], 5);
    var colEmpType = findColumn_(headers, ['ประเภทพนักงาน'], 6);
    var colSize = findColumn_(headers, ['ไซส์เสื้อ', 'ขนาดเสื้อ'], 7);
    var colQty = findColumn_(headers, ['จำนวน (ตัว)', 'จำนวน'], 12);
    var colNotes = findColumn_(headers, ['หมายเหตุ'], 15);
    var rows = [];
    var orders = {};
    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      var orderId = String(row[colOrderId] || '').trim();
      var empId = String(row[colEmpId] || '').trim();
      var noteKey = orderId || [empId, String(row[colDate] || '').trim()].join('|');
      var person = {
        orderId: orderId,
        empId: empId,
        fullName: [String(row[colPrefix] || '').trim(), String(row[colName] || '').trim()].filter(Boolean).join(' '),
        department: String(row[colDept] || '').trim(),
        empType: String(row[colEmpType] || '').trim(),
        date: row[colDate] instanceof Date ? Utilities.formatDate(row[colDate], 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss') : String(row[colDate] || '').trim()
      };
      rows.push({ orderId: person.orderId, empId: person.empId, fullName: person.fullName, department: person.department, empType: person.empType, date: person.date, itemType: 'ตามงบประมาณ', size: normalizeSummarySize_(row[colSize]), quantity: parseInt(row[colQty], 10) || 0 });
      if (!orders[noteKey]) orders[noteKey] = { person: person, notes: String(row[colNotes] || '').trim() };
      else if (!orders[noteKey].notes && row[colNotes]) orders[noteKey].notes = String(row[colNotes]).trim();
    }
    var extraPattern = /ไซส์\s*(XS|S|M|L|XL|2L|3L|5L|7L|Extra\s*60)\s*จำนวน\s*(\d+)\s*ตัว/gi;
    Object.keys(orders).forEach(function (key) {
      var entry = orders[key];
      var extraText = entry.notes.match(/สั่งซื้อเพิ่ม:\s*([\s\S]*)/);
      if (!extraText) return;
      var match;
      extraPattern.lastIndex = 0;
      while ((match = extraPattern.exec(extraText[1])) !== null) {
        rows.push({ orderId: entry.person.orderId, empId: entry.person.empId, fullName: entry.person.fullName, department: entry.person.department, empType: entry.person.empType, date: entry.person.date, itemType: 'สั่งซื้อเพิ่ม', size: normalizeSummarySize_(match[1]), quantity: parseInt(match[2], 10) || 0 });
      }
    });
    rows.sort(function (a, b) { return a.department.localeCompare(b.department, 'th') || a.fullName.localeCompare(b.fullName, 'th') || a.size.localeCompare(b.size, 'th') || a.itemType.localeCompare(b.itemType, 'th'); });
    return { success: true, rows: rows };
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

// ----------------------------------------------------
// Helper Functions
// ----------------------------------------------------

function initSpreadsheetIfNeeded_(ss) {
  var orderSheet = getOrderSheet_(ss);
  if (!orderSheet) {
    orderSheet = ss.insertSheet(ORDER_SHEET_NAME);
    orderSheet.appendRow(ORDER_HEADERS);
    var headerRange = orderSheet.getRange(1, 1, 1, ORDER_HEADERS.length);
    headerRange.setBackground('#1f5fbf');
    headerRange.setFontColor('#ffffff');
    headerRange.setFontWeight('bold');
    orderSheet.setFrozenRows(1);
  }

  var empSheet = getEmployeeSheet_(ss);
  if (!empSheet) {
    empSheet = ss.insertSheet(EMPLOYEE_SHEET_NAME);
    empSheet.appendRow(['รหัสพนักงาน', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'แผนก', 'ประเภทพนักงาน']);
    var empHeaderRange = empSheet.getRange(1, 1, 1, 5);
    empHeaderRange.setBackground('#2e7d32');
    empHeaderRange.setFontColor('#ffffff');
    empHeaderRange.setFontWeight('bold');
    empSheet.setFrozenRows(1);
  }
}

function getEmployeeList_(ss) {
  var sheet = getEmployeeSheet_(ss);
  if (!sheet || sheet.getLastRow() <= 1) {
    // ไฟล์หลักไม่มีข้อมูลพนักงาน ลองหาจากไฟล์ที่สคริปต์ผูกอยู่ก่อนสรุปว่าไม่มีข้อมูล
    try {
      var altSs = SpreadsheetApp.getActiveSpreadsheet();
      if (altSs && (!ss || ss.getId() !== altSs.getId())) {
        var altSheet = getEmployeeSheet_(altSs);
        if (altSheet && altSheet.getLastRow() > 1) sheet = altSheet;
      }
    } catch (errAlt) {
      // ใช้ผลลัพธ์เดิมต่อไป
    }
  }
  if (!sheet || sheet.getLastRow() <= 1) return [];

  var data = sheet.getDataRange().getDisplayValues();
  var headers = data[0].map(function (h) { return normalizeEmployeeHeader_(h); });
  function headerIndex(names) {
    for (var n = 0; n < names.length; n++) {
      var index = headers.indexOf(normalizeEmployeeHeader_(names[n]));
      if (index >= 0) return index;
    }
    return -1;
  }
  var colEmpId = headerIndex(['รหัสพนักงาน', 'รหัสพนง', 'Employee ID', 'Emp ID']);
  var colPrefix = headerIndex(['คำนำหน้า', 'คำนำหน้าชื่อ', 'Prefix']);
  var colName = headerIndex(['ชื่อ-นามสกุล', 'ชื่อ-สกุล', 'ชื่อสกุล', 'ชื่อและนามสกุล', 'ชื่อพนักงาน', 'Full Name', 'Name']);
  var colFirstName = headerIndex(['ชื่อ', 'ชื่อต้น', 'ชื่อจริง', 'First Name']);
  var colLastName = headerIndex(['นามสกุล', 'Last Name', 'Surname']);
  var colDept = headerIndex(['แผนก', 'ชื่อแผนก', 'แผนก/ฝ่าย', 'ฝ่าย/แผนก', 'ฝ่าย', 'ฝ่ายงาน', 'หน่วยงาน', 'ส่วนงาน', 'Department']);
  var colType = headerIndex(['ประเภทพนักงาน', 'ประเภท', 'Employee Type']);

  if (colEmpId === -1) colEmpId = 0;
  if (colName === -1 && colFirstName === -1 && colLastName === -1) colName = 1;
  if (colDept === -1) colDept = 2;
  if (colType === -1) colType = 3;

  var list = [];
  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var empId = String(row[colEmpId] || '').trim();
    if (!empId) continue;

    var fullName = colName !== -1 ? String(row[colName] || '').trim() : '';
    if (!fullName && (colFirstName !== -1 || colLastName !== -1)) {
      fullName = [colFirstName !== -1 ? String(row[colFirstName] || '').trim() : '', colLastName !== -1 ? String(row[colLastName] || '').trim() : ''].filter(Boolean).join(' ');
    }
    list.push({
      empId: empId,
      prefix: colPrefix !== -1 ? String(row[colPrefix] || '').trim() : '',
      fullName: fullName,
      department: colDept !== -1 ? String(row[colDept] || '').trim() : '',
      empType: colType !== -1 ? String(row[colType] || '').trim() : ''
    });
  }
  return list;
}

function normalizeEmployeeHeader_(value) {
  return String(value || '').replace(/\uFEFF/g, '').toLowerCase().replace(/[\s\-_\/\\.]/g, '');
}

function normalizeEmployeeId_(value) {
  var id = String(value == null ? '' : value).trim().toLowerCase().replace(/\s/g, '');
  return /^\d+$/.test(id) ? id.replace(/^0+(?=\d)/, '') : id;
}

function normalizeHeaderName_(h) {
  return String(h || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_\-\(\)\[\]\/.,]/g, '');
}

function findOrderColSmart_(headers, possibleNames, fallback) {
  var normHeaders = headers.map(normalizeHeaderName_);
  for (var i = 0; i < possibleNames.length; i++) {
    var target = normalizeHeaderName_(possibleNames[i]);
    for (var j = 0; j < normHeaders.length; j++) {
      if (normHeaders[j] === target || normHeaders[j].indexOf(target) !== -1 || (target.indexOf(normHeaders[j]) !== -1 && normHeaders[j].length >= 3)) {
        return j;
      }
    }
  }
  return fallback;
}

function getOrderSummaryInternal_(ss) {
  var sheet = getUniformOrdersSheet_(ss);
  if (!sheet || sheet.getLastRow() <= 1) {
    return {
      sheetName: sheet ? sheet.getName() : 'none',
      totalOrders: 0,
      totalPcs: 0,
      budgetPcs: 0,
      totalAmount: 0,
      sizeCounts: createEmptySizeCounts_(),
      additionalPcs: 0,
      additionalSizeCounts: createEmptyAdditionalSizeCounts_()
    };
  }

  var data = sheet.getDataRange().getValues();
  if (data.length <= 1) {
    return {
      sheetName: sheet.getName(),
      totalOrders: 0,
      totalPcs: 0,
      budgetPcs: 0,
      totalAmount: 0,
      sizeCounts: createEmptySizeCounts_(),
      additionalPcs: 0,
      additionalSizeCounts: createEmptyAdditionalSizeCounts_()
    };
  }

  var headers = data[0].map(function (header) { return String(header || '').trim(); });
  var colOrderId = findOrderColSmart_(headers, ['รหัสคำสั่งซื้อ', 'orderid', 'เลขที่คำสั่งซื้อ', 'เลขที่', 'คำสั่งซื้อ', 'ลำดับ'], 0);
  var colDate = findOrderColSmart_(headers, ['วันที่บันทึก', 'วันที่', 'date', 'timestamp', 'ประทับเวลา'], 1);
  var colEmpId = findOrderColSmart_(headers, ['รหัสพนักงาน', 'empid', 'employeeid', 'รหัสพนง', 'รหัส'], 2);
  var colSize = findOrderColSmart_(headers, ['ไซส์เสื้อ', 'ขนาดเสื้อ', 'ไซส์', 'ขนาด', 'size'], 7);
  var colQty = findOrderColSmart_(headers, ['จำนวน (ตัว)', 'จำนวนตัว', 'จำนวน', 'quantity', 'qty'], 12);
  var colNotes = findOrderColSmart_(headers, ['หมายเหตุ', 'note', 'remark'], 15);

  var sizeCounts = createEmptySizeCounts_();
  var totalPcs = 0;
  var additionalPcs = 0;
  var additionalSizeCounts = createEmptyAdditionalSizeCounts_();
  var uniqueOrders = {};
  var notesByOrder = {};

  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var orderId = (colOrderId >= 0 && row[colOrderId]) ? String(row[colOrderId]).trim() : '';
    if (!orderId) {
      var empVal = (colEmpId >= 0 && row[colEmpId]) ? String(row[colEmpId]).trim() : '';
      orderId = empVal ? ('ORD-' + empVal + '-' + i) : ('ROW-' + i);
    }
    uniqueOrders[orderId] = true;

    var size = normalizeSummarySize_(row[colSize]);
    var qty = parseInt(row[colQty], 10) || 1; // หากไม่มีระบุจำนวน ให้นับอย่างน้อย 1 ตัว
    if (sizeCounts.hasOwnProperty(size)) {
      sizeCounts[size] += qty;
    } else {
      sizeCounts['อื่นๆ'] += qty;
    }

    totalPcs += qty;

    var noteKey = orderId;
    var notes = (colNotes >= 0 && row[colNotes]) ? String(row[colNotes]).trim() : '';
    if (!Object.prototype.hasOwnProperty.call(notesByOrder, noteKey)) notesByOrder[noteKey] = notes;
    else if (!notesByOrder[noteKey] && notes) notesByOrder[noteKey] = notes;
  }

  // ใช้หมายเหตุที่ไม่ว่างหนึ่งชุดต่อคำสั่งซื้อ เพื่อไม่ให้รายการเพิ่มซ้ำตามจำนวนแถวไซส์
  Object.keys(notesByOrder).forEach(function (key) {
    var extraText = String(notesByOrder[key] || '').match(/สั่งซื้อเพิ่ม:\s*([\s\S]*)/);
    if (extraText) {
      var extraPattern = /ไซส์\s*(XS|S|M|L|XL|2L|3L|5L|7L|Extra\s*60)\s*จำนวน\s*(\d+)\s*ตัว/gi;
      var extraMatch;
      while ((extraMatch = extraPattern.exec(extraText[1])) !== null) {
        var extraSize = normalizeSummarySize_(extraMatch[1]);
        var extraQty = parseInt(extraMatch[2], 10) || 0;
        additionalSizeCounts[extraSize] += extraQty;
        additionalPcs += extraQty;
      }
    }
  });

  return {
    sheetName: sheet.getName(),
    totalOrders: Object.keys(uniqueOrders).length,
    totalPcs: totalPcs,
    budgetPcs: totalPcs,
    sizeCounts: sizeCounts,
    additionalPcs: additionalPcs,
    additionalSizeCounts: additionalSizeCounts
  };
}

function createEmptySizeCounts_() {
  return { 'XS': 0, 'S': 0, 'M': 0, 'L': 0, 'XL': 0, '2L': 0, '3L': 0, '5L': 0, '7L': 0, 'EXTRA 60': 0, 'อื่นๆ': 0 };
}

function createEmptyAdditionalSizeCounts_() {
  return { 'XS': 0, 'S': 0, 'M': 0, 'L': 0, 'XL': 0, '2L': 0, '3L': 0, '5L': 0, '7L': 0, 'EXTRA 60': 0 };
}

function findColumn_(headers, names, fallback) {
  return findOrderColSmart_(headers, names, fallback);
}

function normalizeSummarySize_(value) {
  var size = String(value || '').trim().toUpperCase();
  if (size === '2XL') size = '2L';
  if (size === '3XL') size = '3L';
  if (size === '5XL') size = '5L';
  if (size === '7XL') size = '7L';
  if (size === 'EXTRA60' || size === '60' || size === 'EXTRA 60') size = 'EXTRA 60';
  return size;
}

function getRecentOrdersInternal_(ss, limit) {
  var sheet = getUniformOrdersSheet_(ss);
  if (!sheet || sheet.getLastRow() <= 1) return [];

  var data = sheet.getDataRange().getValues();
  if (data.length <= 1) return [];

  var headers = data[0].map(function (header) { return String(header || '').trim(); });
  var colOrderId = findOrderColSmart_(headers, ['รหัสคำสั่งซื้อ', 'orderid', 'เลขที่คำสั่งซื้อ', 'เลขที่', 'คำสั่งซื้อ', 'ลำดับ'], 0);
  var colDate = findOrderColSmart_(headers, ['วันที่บันทึก', 'วันที่', 'date', 'timestamp', 'ประทับเวลา'], 1);
  var colEmpId = findOrderColSmart_(headers, ['รหัสพนักงาน', 'empid', 'employeeid', 'รหัสพนง', 'รหัส'], 2);
  var colPrefix = findOrderColSmart_(headers, ['คำนำหน้า', 'คำนำหน้านาม', 'prefix'], 3);
  var colFullName = findOrderColSmart_(headers, ['ชื่อ-สกุล', 'ชื่อสกุล', 'ชื่อและนามสกุล', 'ชื่อพนักงาน', 'ชื่อ', 'fullname', 'name'], 4);
  var colDept = findOrderColSmart_(headers, ['แผนก', 'ฝ่าย', 'department', 'dept', 'สังกัด'], 5);
  var colEmpType = findOrderColSmart_(headers, ['ประเภทพนักงาน', 'ประเภท', 'employeetype'], 6);
  var colSize = findOrderColSmart_(headers, ['ไซส์เสื้อ', 'ขนาดเสื้อ', 'ไซส์', 'ขนาด', 'size'], 7);
  var colColorCode = findOrderColSmart_(headers, ['รหัสสี', 'สี', 'color', 'colorcode'], 10);
  var colColorName = findOrderColSmart_(headers, ['รายละเอียดสี', 'ชื่อสี'], 11);
  var colQty = findOrderColSmart_(headers, ['จำนวน (ตัว)', 'จำนวนตัว', 'จำนวน', 'quantity', 'qty'], 12);
  var colNotes = findOrderColSmart_(headers, ['หมายเหตุ', 'note', 'remark'], 15);
  var colStatus = findOrderColSmart_(headers, ['สถานะ', 'status'], 16);

  var orderMap = {};
  var orderKeys = [];

  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var orderId = (colOrderId >= 0 && row[colOrderId]) ? String(row[colOrderId]).trim() : '';
    if (!orderId) {
      var empVal = (colEmpId >= 0 && row[colEmpId]) ? String(row[colEmpId]).trim() : '';
      if (empVal) {
        orderId = 'ORD-' + empVal + '-' + i;
      } else {
        // ตรวจว่าแถวนี้มีข้อมูลหรือไม่
        var hasContent = row.some(function(cell) { return String(cell || '').trim() !== ''; });
        if (!hasContent) continue;
        orderId = 'ORD-ROW-' + i;
      }
    }

    var size = (colSize >= 0 && row[colSize]) ? String(row[colSize]).trim().toUpperCase() : '-';
    var qty = (colQty >= 0) ? (parseInt(row[colQty], 10) || 1) : 1;
    if (!orderMap[orderId]) {
      orderMap[orderId] = {
        orderId: orderId,
        date: (colDate >= 0) ? formatOrderDate_(row[colDate]) : '',
        empId: (colEmpId >= 0) ? row[colEmpId] : '',
        prefix: (colPrefix >= 0) ? row[colPrefix] : '',
        fullName: (colFullName >= 0) ? row[colFullName] : '',
        department: (colDept >= 0) ? row[colDept] : '',
        empType: (colEmpType >= 0) ? row[colEmpType] : '',
        sizeDetails: [],
        colorCode: (colColorCode >= 0) ? row[colColorCode] : '',
        colorName: (colColorName >= 0) ? row[colColorName] : '',
        quantity: 0,
        notes: (colNotes >= 0) ? row[colNotes] : '',
        status: (colStatus >= 0) ? row[colStatus] : ''
      };
      orderKeys.push(orderId);
    }

    orderMap[orderId].sizeDetails.push(size + (qty > 1 ? ' (' + qty + ')' : ''));
    orderMap[orderId].quantity += qty;
  }

  var results = [];
  var start = Math.max(0, orderKeys.length - (limit || 20));
  for (var k = orderKeys.length - 1; k >= start; k--) {
    var o = orderMap[orderKeys[k]];
    o.size = o.sizeDetails.join(', ');
    results.push(o);
  }
  return results;
}

/**
 * ฟังก์ชันตรวจสอบระบบ: รันจาก Apps Script Editor (เลือก debugUniformOrders แล้วกด Run)
 * ผลลัพธ์อยู่ใน Execution log — บอกว่าระบบเปิดไฟล์ใด อ่านชีตใด เจอหัวคอลัมน์และแถวตัวอย่างแบบไหน
 */
function debugUniformOrders() {
  try {
    var ss = getDataSpreadsheet_();
    var orderS = getUniformOrdersSheet_(ss);
    var empS = getEmployeeSheet_(ss);
    var out = {
      sourceInfo: getSourceInfo_(),
      orderSheet: orderS ? orderS.getName() : 'ไม่พบชีตรายการสั่งจอง',
      orderRows: orderS ? orderS.getLastRow() : 0,
      headers: [],
      sampleRow: [],
      employeeSheet: empS ? empS.getName() : 'ไม่พบชีตพนักงาน',
      employeeRows: empS ? empS.getLastRow() : 0
    };
    if (orderS && orderS.getLastRow() > 0) {
      var colCount = Math.min(orderS.getLastColumn(), 17);
      out.headers = orderS.getRange(1, 1, 1, colCount).getValues()[0];
      if (orderS.getLastRow() > 1) {
        out.sampleRow = orderS.getRange(2, 1, 1, colCount).getValues()[0];
      }
    }
    console.log(JSON.stringify(out, null, 2));
    return out;
  } catch (err) {
    console.error(err.toString());
    return { error: err.toString() };
  }
}

function formatOrderDate_(value) {
  if (!value) return '';
  if (Object.prototype.toString.call(value) === '[object Date]') {
    return Utilities.formatDate(value, Session.getScriptTimeZone() || 'Asia/Bangkok', 'dd/MM/yyyy HH:mm');
  }
  return String(value);
}
