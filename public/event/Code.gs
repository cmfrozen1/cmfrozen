/**
 * ==============================================================
 * Google Apps Script (Code.gs)
 * Web App สำหรับดึงข้อมูลรายชื่อแขกงานเลี้ยงคริสมาสต์ จาก Sheet "UserData"
 * Spreadsheet ID: 1ar8TU_vt3LaMbbHb1UE_2TP7ElN0vLqK7dSUxGIW230
 * ==============================================================
 */

const SPREADSHEET_ID = '1ar8TU_vt3LaMbbHb1UE_2TP7ElN0vLqK7dSUxGIW230';
const SHEET_NAME = 'UserData';

/**
 * Handle GET Requests
 * รองรับทั้ง:
 * 1. JSON API: ?action=getUsers หรือเรียกตรงๆ จะได้ JSON ข้อมูลแขก
 * 2. Web App GUI: เปิดดูหน้าการ์ตูนคริสมาสต์เต้นได้ทันทีผ่าน Web App URL
 */
function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) ? e.parameter.action : '';
  const format = (e && e.parameter && e.parameter.format) ? e.parameter.format : '';

  // หากเรียก API เพื่อขอ JSON หรือระบุ format=json / action=getUsers
  if (action === 'getUsers' || format === 'json') {
    return getUsersJson();
  }

  // หากเปิดผ่านเบราว์เซอร์ปกติ แสดงหน้า HTML Christmas Dance Party
  try {
    return HtmlService.createTemplateFromFile('index')
      .evaluate()
      .setTitle('🎄 Christmas Dance Party!')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1.0')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  } catch (err) {
    // กรณีที่ไม่มีไฟล์ index.html ใน Apps Script ให้ส่ง JSON ออกไปแทน
    return getUsersJson();
  }
}

/**
 * ฟังก์ชันดึงข้อมูลจาก Sheet UserData
 * คอลัมน์ B: DisplayName (ชื่อ)
 * คอลัมน์ C: ProfileUrl (รูปโปรไฟล์)
 */
function getPartyGuests() {
  try {
    const ss = SPREADSHEET_ID 
      ? SpreadsheetApp.openById(SPREADSHEET_ID) 
      : SpreadsheetApp.getActiveSpreadsheet();
      
    const sheet = ss.getSheetByName(SHEET_NAME) || ss.getSheets()[0];
    const data = sheet.getDataRange().getValues();

    if (!data || data.length < 2) {
      return { ok: true, total: 0, users: [] };
    }

    const headers = data[0];
    // หา index ของ DisplayName (B) และ ProfileUrl (C)
    let nameIdx = headers.indexOf('DisplayName');
    let picIdx = headers.indexOf('ProfileUrl');

    if (nameIdx === -1) nameIdx = 1; // Default คอลัมน์ B (index 1)
    if (picIdx === -1) picIdx = 2;   // Default คอลัมน์ C (index 2)

    const users = [];
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      const name = row[nameIdx] ? String(row[nameIdx]).trim() : '';
      const pic = row[picIdx] ? String(row[picIdx]).trim() : '';

      if (name && pic) {
        users.push({
          idx: users.length + 1,
          name: name,
          pic: pic
        });
      }
    }

    return {
      ok: true,
      total: users.length,
      users: users
    };
  } catch (error) {
    return {
      ok: false,
      error: error.toString(),
      users: []
    };
  }
}

/**
 * ส่งข้อมูลออกเป็น JSON Response (รองรับ CORS / exec)
 */
function getUsersJson() {
  const result = getPartyGuests();
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}
