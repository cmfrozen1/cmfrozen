/**
 * PhishGuard TH - Free Email Sender & Telemetry Tracker (Google Apps Script)
 * วิธีติดตั้ง (ฟรี 100%):
 * 1. ไปที่ https://script.google.com/ -> สร้าง New project
 * 2. ลบโค้ดเดิมทั้งหมด แล้ววางโค้ดนี้ลงไป
 * 3. กด Deploy -> New deployment -> เลือก Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. คัดลอก Web app URL (ลงท้ายด้วย /exec) มาวางในหน้าตั้งค่าของระบบ PhishGuard TH
 */

function jsonOutput(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : "ping";

  if (action === "ping") {
    return jsonOutput({
      ok: true,
      service: "PhishGuard TH Apps Script Mailer",
      remainingQuota: MailApp.getRemainingDailyQuota(),
      accountEmail: Session.getEffectiveUser().getEmail() || Session.getActiveUser().getEmail() || "configured"
    });
  }

  if (action === "events") {
    var props = PropertiesService.getScriptProperties();
    var raw = props.getProperty("phishguard_events") || "[]";
    var events = [];
    try {
      events = JSON.parse(raw);
    } catch (err) {
      events = [];
    }
    var campaignId = e.parameter.campaignId || "";
    if (campaignId) {
      events = events.filter(function (ev) { return ev.campaignId === campaignId; });
    }
    return jsonOutput({ ok: true, events: events });
  }

  return jsonOutput({ ok: false, error: "Unknown action" });
}

function doPost(e) {
  try {
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    var payload = JSON.parse(rawBody);
    var action = payload.action || "send";

    if (action === "track") {
      var props = PropertiesService.getScriptProperties();
      var existingRaw = props.getProperty("phishguard_events") || "[]";
      var list = [];
      try {
        list = JSON.parse(existingRaw);
      } catch (err) {
        list = [];
      }
      list.push({
        campaignId: payload.campaignId || "",
        recordId: payload.recordId || "",
        email: payload.email || "",
        name: payload.name || "",
        status: payload.status || "clicked",
        quizScore: payload.quizScore,
        trainingCompleted: !!payload.trainingCompleted,
        timestamp: new Date().toISOString()
      });
      // Keep latest 500 events to stay well within PropertiesService quota
      if (list.length > 500) {
        list = list.slice(list.length - 500);
      }
      props.setProperty("phishguard_events", JSON.stringify(list));
      return jsonOutput({ ok: true, tracked: true });
    }

    if (action === "clear_events") {
      PropertiesService.getScriptProperties().deleteProperty("phishguard_events");
      return jsonOutput({ ok: true, cleared: true });
    }

    // Default action: send email
    var to = String(payload.to || "").trim();
    var subject = String(payload.subject || "").trim();
    var htmlBody = String(payload.htmlBody || "");
    var textBody = String(payload.textBody || "");
    var senderName = String(payload.senderName || "IT Security Awareness").trim();
    var replyTo = String(payload.replyTo || "").trim();

    if (!to || !subject || (!htmlBody && !textBody)) {
      return jsonOutput({ ok: false, error: "Missing required fields (to, subject, body)" });
    }

    var options = {
      name: senderName,
      htmlBody: htmlBody || undefined
    };
    if (replyTo) {
      options.replyTo = replyTo;
    }

    var quotaBefore = MailApp.getRemainingDailyQuota();
    MailApp.sendEmail(to, subject, textBody || subject, options);
    var quotaAfter = MailApp.getRemainingDailyQuota();

    return jsonOutput({
      ok: true,
      to: to,
      remainingQuota: quotaAfter,
      quotaUsed: quotaBefore - quotaAfter,
      accountEmail: Session.getEffectiveUser().getEmail() || Session.getActiveUser().getEmail() || ""
    });
  } catch (err) {
    return jsonOutput({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}
