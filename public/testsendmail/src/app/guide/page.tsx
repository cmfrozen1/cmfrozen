"use client";

import React, { useState } from "react";
import Link from "next/link";

type GuideAudience = "all" | "admin" | "recipient";

const ADMIN_STEPS = [
  {
    step: "ขั้นตอนที่ 1",
    title: "เข้าสู่ระบบและจัดการสิทธิ์ผู้ใช้งาน (Login & RBAC)",
    icon: "fa-solid fa-user-shield",
    href: "/users/",
    actionLabel: "ไปที่หน้าผู้ใช้งานและสิทธิ์",
    details: [
      "เข้าสู่ระบบผ่านหน้า /login/ ด้วยบัญชี Admin หรือ Security Analyst ที่ได้รับมอบหมาย (แนะนำให้เปลี่ยนรหัสผ่านเริ่มต้นทันทีในเมนู ผู้ใช้งานและจัดการสิทธิ์)",
      "ระบบแบ่งสิทธิ์ 4 ระดับ (RBAC): ผู้ดูแลระบบสูงสุด (Admin), นักวิเคราะห์ความปลอดภัย (Analyst), วิทยากร/HR (Trainer) และผู้ตรวจสอบมาตรฐาน (Auditor)",
      "Admin สามารถเพิ่มผู้ใช้ใหม่ ระงับบัญชีชั่วคราว รีเซ็ตรหัสผ่าน หรือตรวจสอบตารางสิทธิ์ (Permission Matrix) ได้ในหน้าเดียว",
    ],
  },
  {
    step: "ขั้นตอนที่ 2",
    title: "นำเข้ารายชื่ออีเมลเป้าหมาย (Import Mail)",
    icon: "fa-solid fa-file-import",
    href: "/import/",
    actionLabel: "ไปที่หน้านำเข้าอีเมล",
    details: [
      "รองรับการนำเข้า 3 วิธี: อัปโหลดไฟล์ Excel (.xlsx / .xls) หรือ CSV/TXT (มีไฟล์ตัวอย่าง CSV ให้ดาวน์โหลด), วางรายชื่อแบบกลุ่ม และเพิ่มรายบุคคล",
      "ระบบตรวจจับรูปแบบอีเมล ตรวจสอบความซ้ำซ้อน และจัดกลุ่มแผนกให้อัตโนมัติ (IT, Finance, HR, Sales, Operations)",
      "สามารถเลือกผูกกลุ่มรายชื่อที่นำเข้าเข้ากับแคมเปญทดสอบได้ทันทีระหว่างนำเข้า",
    ],
  },
  {
    step: "ขั้นตอนที่ 3",
    title: "เลือกหรือสร้างเทมเพลตอีเมลจำลอง (Templates & Sandbox)",
    icon: "fa-solid fa-envelope-open-text",
    href: "/templates/",
    actionLabel: "ไปที่คลังเทมเพลต",
    details: [
      "มีเทมเพลตภาษาไทยพร้อมใช้ เช่น ปลอมเป็นฝ่าย IT แจ้งรหัสผ่านหมดอายุ, ปลอมเป็นผู้บริหาร (CEO Fraud/BEC), ประกาศสวัสดิการ HR และแจ้งพัสดุด่วน",
      "สามารถสร้างเทมเพลตใหม่เอง (Custom Template) พร้อมกำหนดหัวข้อ เนื้อหา ปุ่ม CTA และจุดสังเกตความเสี่ยง (Red Flags) ได้",
      "ทดสอบมุมมอง Inbox Sandbox พร้อมเปิด/ปิดการไฮไลต์จุดสังเกตก่อนนำไปใช้ส่งจริง",
    ],
  },
  {
    step: "ขั้นตอนที่ 4",
    title: "ตั้งค่าช่องทางส่งอีเมลจริงฟรี (Email Delivery Setup)",
    icon: "fa-solid fa-gear",
    href: "/campaigns/",
    actionLabel: "ไปที่ตั้งค่าช่องทางส่งเมล",
    details: [
      "ในหน้า จัดการแคมเปญทดสอบ กดปุ่ม ตั้งค่าส่งเมลจริง (ฟรี) เพื่อเลือกช่องทางส่งฟรีโดยไม่ต้องเสียค่าใช้จ่าย:",
      "1) Google Apps Script (แนะนำ ฟรี 100% ผ่าน Gmail/Google Workspace สูงสุด ~100 ฉบับ/วัน): คัดลอกโค้ด Code.gs จากหน้าต่างตั้งค่า ไปวางที่ script.google.com → กด Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone) แล้วนำลิงก์ลงท้าย /exec มาวางและกด ทดสอบ URL",
      "2) Brevo API (ฟรี 300 ฉบับ/วัน) หรือ Resend API (ฟรี 3,000 ฉบับ/เดือน): กรอก API Key และอีเมลผู้ส่งที่ยืนยันไว้",
      "3) หรือเลือกดาวน์โหลดไฟล์ .eml / เปิดผ่านแอปเมล (mailto) เพื่อส่งด้วยโปรแกรมอีเมลขององค์กรเอง",
    ],
  },
  {
    step: "ขั้นตอนที่ 5",
    title: "สร้างแคมเปญและส่งอีเมลทดสอบจริง (Campaigns)",
    icon: "fa-solid fa-paper-plane",
    href: "/campaigns/",
    actionLabel: "ไปที่จัดการแคมเปญ",
    details: [
      "สร้างแคมเปญโดยระบุชื่อแคมเปญ เทมเพลตที่ต้องการ แผนกเป้าหมาย วันที่กำหนด และมาตรฐานอ้างอิง (ISO 27001 / NIST CSF)",
      "กดปุ่ม ส่งอีเมลจริง เพื่อเลือกส่ง 2 แบบ: โหมดส่งทดสอบ 1 ฉบับ (ระบุอีเมลเอง) หรือโหมดเลือกส่งแบบกลุ่มตามรายชื่อแผนก",
      "มีตัวเลือก Safe Delivery Test (ส่งข้อความทดสอบระบบปกติ) สำหรับตรวจเช็กว่าปลายทางรับเมลและคลิกลิงก์กลับมาบันทึกผลได้โดยไม่ติดตัวกรอง Phishing",
      "หากต้องการทดลองสถิติภายใน Sandbox โดยไม่ส่งอีเมลออกภายนอก สามารถกดปุ่ม เริ่มจำลองการส่ง และ จำลองเหตุการณ์เพิ่ม ได้",
    ],
  },
  {
    step: "ขั้นตอนที่ 6",
    title: "ติดตามผลลัพธ์ เคลียร์รายงาน และออกหลักฐาน (Dashboard & Compliance)",
    icon: "fa-solid fa-chart-pie",
    href: "/",
    actionLabel: "ไปที่แดชบอร์ดภาพรวม",
    details: [
      "ผลลัพธ์จากการเปิดอ่าน (Pixel /api/open), คลิกลิงก์, กรอกข้อมูลจำลอง, รายงานต้องสงสัย และผลอบรม จะถูกบันทึกบน Cloudflare D1 และซิงค์เข้าสู่หน้าแรกอัตโนมัติ (หรือกดปุ่ม ซิงค์ผลจากเมลจริง ได้ทันที)",
      "ในตาราง รายงานพฤติกรรมและการฝึกอบรมรายบุคคล สามารถค้นหา กรองแผนก/สถานะ กด ส่งอบรม หรือกด เคลียร์ รายแถว และปุ่ม เคลียร์รายงาน เพื่อล้างข้อมูลทั้งแคมเปญหรือทั้งหมด",
      "หน้า มาตรฐานและหลักฐานตรวจสอบ (/compliance/) ใช้เทียบเคียงข้อกำหนด ISO/IEC 27001:2022 (A.6.3, Clause 7.3) และ NIST CSF 2.0 พร้อมส่งออกเป็น PDF (พิมพ์), CSV (UTF-8) และ JSON Audit Pack",
    ],
  },
];

const RECIPIENT_STEPS = [
  {
    step: "ส่วนที่ 1",
    title: "เมื่อได้รับอีเมลในกล่องจดหมาย (Inbox)",
    icon: "fa-solid fa-envelope",
    summary:
      "พนักงานอาจได้รับอีเมลจำลองที่มีลักษณะคล้ายการแจ้งเตือนจากฝ่าย IT, ฝ่ายบุคคล (HR), ผู้บริหาร หรือบริการจัดส่งเอกสาร",
    points: [
      "หากกด \"แสดงรูปภาพ (Display images)\" ในโปรแกรมอีเมล ระบบจะนับสถานะเป็น เปิดอ่าน (Opened) โดยอัตโนมัติ",
      "อย่าเพิ่งรีบกดลิงก์หรือกรอกข้อมูล ให้สังเกต 4 จุดสำคัญก่อนเสมอ: ชื่อและโดเมนอีเมลผู้ส่ง, การเร่งรัดหรือข่มขู่, URL ปลายทางเมื่อเอาเมาส์ชี้ และการใช้คำทักทายกว้างๆ",
      "พนักงานไม่จำเป็นต้องมีบัญชีเข้าสู่ระบบ PhishGuard TH ก็สามารถเปิดหน้าแจ้งเตือนและทำแบบทดสอบอบรมได้ทันที",
    ],
  },
  {
    step: "ส่วนที่ 2",
    title: "วิธีที่ถูกต้อง: กด \"รายงานอีเมลต้องสงสัย\" (Report Phishing)",
    icon: "fa-solid fa-flag",
    summary:
      "หากผู้รับเมลสังเกตเห็นความผิดปกติและมั่นใจหรือสงสัยว่าเป็นอีเมลหลอกลวง ให้แจ้งรายงานทันทีแทนการคลิกลิงก์ดำเนินการ",
    points: [
      "คลิกลิงก์ \"คลิกรายงานอีเมลต้องสงสัย\" ที่แถบท้ายของอีเมลทดสอบ (หรือกดปุ่ม รายงานอีเมลต้องสงสัย บนหน้า /training/)",
      "ระบบจะแสดงข้อความขอบคุณและบันทึกสถานะของคุณเป็น รายงานต้องสงสัย (Reported) เข้าสู่แดชบอร์ดของทีมความปลอดภัยทันที",
      "ในสถานการณ์จริงขององค์กร นอกจากการกดปุ่มรายงานในแบบทดสอบแล้ว ควรแจ้งทีม IT Security ผ่านช่องทางทางการของบริษัทด้วยทุกครั้ง",
    ],
  },
  {
    step: "ส่วนที่ 3",
    title: "หากเผลอคลิกลิงก์ในอีเมล (Instant Teachable Moment)",
    icon: "fa-solid fa-triangle-exclamation",
    summary:
      "เมื่อคลิกปุ่มหรือ URL หลักในอีเมล ระบบจะพาเข้าสู่หน้าฝึกอบรม (/training/) และบันทึกสถานะเป็น คลิกลิงก์ (Clicked) อัตโนมัติ",
    points: [
      "หน้าจอจะแสดง Popup แจ้งเตือนทันทีว่านี่คือการทดสอบ Phishing Simulation ขององค์กร (ไม่ใช่เหตุโจมตีจริง)",
      "ระบบจะสรุป จุดสังเกต (Red Flags) ของอีเมลฉบับนั้นให้ทบทวน เช่น โดเมนหลอกลวง ความเร่งด่วนผิดปกติ หรือลิงก์ที่ไม่ใช่ SSO ของบริษัท",
      "ไม่มีการติดมัลแวร์หรือขโมยข้อมูลใดๆ เป้าหมายคือเพื่อให้เรียนรู้จุดสังเกตในจังหวะที่เพิ่งสัมผัสเหตุการณ์จริง",
    ],
  },
  {
    step: "ส่วนที่ 4",
    title: "หากลองทดสอบขั้น \"กรอกข้อมูลจำลอง\" (Zero Credential Storage)",
    icon: "fa-solid fa-keyboard",
    summary:
      "บนหน้า /training/ มีโหมด \"จำลองขั้นกรอกข้อมูล (ไม่เก็บข้อมูลจริง)\" เพื่อสาธิตความเสี่ยงของการกรอกชื่อผู้ใช้/รหัสผ่านบนหน้าเว็บปลอม",
    points: [
      "ห้ามกรอกรหัสผ่านจริงของบริษัทเด็ดขาด ให้พิมพ์ข้อความสมมติเท่านั้น (เช่น demo-user)",
      "ระบบออกแบบแบบ Zero Credential Storage: โค้ดจะไม่อ่าน ไม่บันทึก และไม่ส่งค่าที่พิมพ์ในช่องกรอกข้อมูลไปเก็บไว้ที่ใดทั้งสิ้น",
      "เมื่อกดปุ่ม ทดสอบการส่ง ระบบจะบันทึกเฉพาะพฤติกรรมสถานะ กรอกข้อมูลจำลอง (Form Interacted) เพื่อใช้ประเมินความเสี่ยงภาพรวมและแสดงคำแนะนำซ้ำอีกครั้ง",
    ],
  },
  {
    step: "ส่วนที่ 5",
    title: "อ่านบทเรียนสั้นและทำแบบทดสอบ 3 ข้อ (Security Awareness Quiz)",
    icon: "fa-solid fa-graduation-cap",
    summary:
      "ผู้รับเมลที่คลิกลิงก์ควรมอบหมายเวลา 2-3 นาทีเพื่อทบทวนบทเรียน 4 ขั้นตอนป้องกัน Phishing และทำแบบทดสอบท้ายบทเรียน",
    points: [
      "ศึกษาบทเรียน 4 หัวข้อ: 1) ตรวจสอบโดเมนผู้ส่ง 2) ระวังแรงกดดันด้านเวลา 3) ตรวจ URL ก่อนคลิก 4) แจ้งทีม IT Security ทันที",
      "ทำแบบทดสอบวัดความเข้าใจจำนวน 3 ข้อ เลือกคำตอบให้ครบทุกข้อแล้วกด ส่งคำตอบและบันทึกผลการอบรม",
      "เกณฑ์ผ่านคือ 67% ขึ้นไป (ตอบถูกอย่างน้อย 2 จาก 3 ข้อ) เมื่อผ่านแล้ว ระบบจะบันทึกสถานะ ผ่านอบรม พร้อมคะแนนและวันเวลาลงฐานข้อมูลโดยอัตโนมัติ",
    ],
  },
];

const TRACKING_METRICS_GUIDE = [
  {
    metric: "เปิดอ่าน (Opened)",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
    trigger: "ผู้รับเปิดอีเมลและโปรแกรมเมลโหลดรูปภาพ Tracking Pixel (/api/open)",
    note: "บางโปรแกรมเมล (เช่น Gmail/Outlook) อาจบล็อกรูปอัตโนมัติ หากไม่กด 'แสดงรูปภาพ' สถานะอาจข้ามไปที่ คลิกลิงก์ ทันทีเมื่อกดปุ่ม",
  },
  {
    metric: "คลิกลิงก์ (Clicked)",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    trigger: "ผู้รับกดปุ่ม CTA หรือ URL ในอีเมล แล้วเปิดหน้า /training/?mode=clicked",
    note: "บันทึกทันทีที่หน้าเว็บโหลดเสร็จผ่าน /api/track ลงฐานข้อมูล Cloudflare D1 และมอบหมายคอร์สฝึกอบรมให้อัตโนมัติ",
  },
  {
    metric: "กรอกข้อมูลจำลอง (Form Interacted)",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    trigger: "ผู้รับเปิดโหมดตัวอย่างหน้าจอยืนยันตัวตนบน /training/ แล้วกด ทดสอบการส่ง",
    note: "ไม่มีการอ่านหรือเก็บรหัสผ่านที่กรอก บันทึกเฉพาะเหตุการณ์การกดส่งฟอร์มจำลอง",
  },
  {
    metric: "รายงานต้องสงสัย (Reported)",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    trigger: "ผู้รับกดลิงก์รายงานท้ายอีเมล (?mode=reported) หรือกดปุ่ม รายงานอีเมลต้องสงสัย บนหน้า /training/",
    note: "ถือเป็นพฤติกรรมที่พึงประสงค์สูงสุดในการป้องกันภัยคุกคามทางอีเมลขององค์กร",
  },
];

const TROUBLESHOOTING_ITEMS = [
  {
    q: "ระบบขึ้นว่า \"ส่งอีเมลจริงสำเร็จ\" แต่ผู้รับไม่เห็นอีเมลใน Inbox",
    a: "1) ให้ลองติ๊กโหมด Safe Delivery Test เพื่อทดสอบว่าติดตัวกรองคำ Phishing ของเมลบริษัทหรือไม่ 2) ตรวจโฟลเดอร์ Spam / Junk / Quarantine ของเมลปลายทาง 3) หากใช้ Google Apps Script (MailApp) อีเมลจะไม่แสดงในโฟลเดอร์ Sent ของ Gmail และหากถูกตีกลับ ข้อความแจ้งเตือนจะเข้าที่ Inbox ของบัญชี Gmail ที่ใช้ Deploy สคริปต์ 4) แนะนำให้เว้นช่อง Reply-To ว่างไว้หากส่งจากบัญชี @gmail.com ทั่วไป",
  },
  {
    q: "คลิกลิงก์ในอีเมลแล้ว แต่ตัวเลขหน้าแดชบอร์ดยังเป็น 0%",
    a: "1) ตรวจสอบว่าอีเมลที่ส่งมาจากเวอร์ชันล่าสุดที่มีพารามิเตอร์ ?template=...&campaign=...&emp=...&mode=clicked (ไม่ใช่ลิงก์หน้าแรก /) 2) กลับไปที่หน้าแรกแล้วกดปุ่ม ซิงค์ผลจากเมลจริง หรือรีเฟรชหน้าเว็บเพื่อดึงข้อมูลล่าสุดจาก Cloudflare D1 3) หากกำลังดูสถิติของแคมเปญเฉพาะเจาะจง ให้ตรวจตัวกรองเลือกแคมเปญด้านบนขวาให้ตรงกับแคมเปญที่ส่ง",
  },
  {
    q: "ต้องการเริ่มทดสอบรอบใหม่และล้างข้อมูลทดสอบเดิมในตาราง",
    a: "ไปที่หน้า ภาพรวมและรายงานผล (/) ในส่วน รายงานพฤติกรรมและการฝึกอบรมรายบุคคล สามารถกดปุ่ม เคลียร์ ด้านขวาของแถวที่ต้องการลบทีละคน หรือกดปุ่ม เคลียร์รายงาน ด้านบนตารางเพื่อล้างข้อมูลทั้งแคมเปญ/ทั้งหมด (ระบบจะลบทั้งในเครื่องและบน Cloudflare D1)",
  },
];

export default function GuidePage() {
  const [audience, setAudience] = useState<GuideAudience>("all");

  const showAdmin = audience === "all" || audience === "admin";
  const showRecipient = audience === "all" || audience === "recipient";

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 text-white p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-2 rounded-full bg-sky-500/20 border border-sky-400/30 px-3 py-1 text-xs font-semibold text-sky-300">
              <i className="fa-solid fa-book-open"></i>
              User Manual &amp; Operations Guide (Admin &amp; Recipient)
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              คู่มือการใช้งานระบบ PhishGuard TH ฉบับสมบูรณ์
            </h1>
            <p className="text-sm text-slate-300 max-w-3xl">
              คู่มือปฏิบัติงานอย่างละเอียดทั้งสำหรับ <strong>ผู้ดูแลระบบ (Admin / Security Team)</strong> ในการตั้งค่าส่งเมลจริง ติดตามผลข้ามเครื่องผ่าน Cloudflare D1 และออกรายงานมาตรฐาน รวมถึงคู่มือสำหรับ <strong>ผู้รับอีเมล (พนักงาน)</strong> ในการสังเกต แจ้งรายงาน และทำแบบทดสอบ
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-600 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 cursor-pointer"
            >
              <i className="fa-solid fa-print"></i>
              <span>พิมพ์คู่มือ / PDF</span>
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-500"
            >
              <i className="fa-solid fa-chart-pie"></i>
              <span>กลับไปหน้าภาพรวม</span>
            </Link>
          </div>
        </div>

        {/* Audience Filter Switcher */}
        <div className="mt-6 flex flex-wrap gap-2 pt-5 border-t border-slate-800 print:hidden">
          {[
            {
              id: "all" as const,
              label: "แสดงทั้งหมด (แอดมิน + ผู้รับเมล)",
              icon: "fa-solid fa-layer-group",
            },
            {
              id: "admin" as const,
              label: "คู่มือฝั่งแอดมิน (Admin / IT Security)",
              icon: "fa-solid fa-user-shield",
            },
            {
              id: "recipient" as const,
              label: "คู่มือฝั่งผู้รับเมล (พนักงาน / ผู้ถูกทดสอบ)",
              icon: "fa-solid fa-envelope-open",
            },
          ].map((tab) => {
            const active = audience === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAudience(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? "bg-sky-500 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                <i className={tab.icon}></i>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* SECTION A: ADMIN GUIDE */}
      {showAdmin && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-sky-100 text-sky-700 text-sm">
                  <i className="fa-solid fa-user-shield"></i>
                </span>
                <span>ส่วนที่ 1: คู่มือสำหรับแอดมินและทีม Security (Admin Workflow)</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                ขั้นตอนตั้งแต่เตรียมรายชื่อ ตั้งค่าช่องทางส่งเมลฟรี ส่งอีเมลทดสอบจริง ไปจนถึงวัดผลและออกรายงาน ISO 27001 / NIST CSF
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {ADMIN_STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 border border-sky-200 px-3 py-1 text-xs font-bold text-sky-700">
                      <i className={item.icon}></i>
                      {item.step}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">
                    {item.title}
                  </h3>
                  <ul className="space-y-2 text-sm text-slate-600">
                    {item.details.map((line, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <i className="fa-solid fa-circle-check text-emerald-500 mt-1 text-xs shrink-0"></i>
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-2 border-t border-slate-100 print:hidden">
                  <Link
                    href={item.href}
                    className="inline-flex items-center gap-2 text-xs font-semibold text-sky-700 hover:text-sky-900"
                  >
                    <span>{item.actionLabel}</span>
                    <i className="fa-solid fa-arrow-right"></i>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* SECTION B: RECIPIENT GUIDE */}
      {showRecipient && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-white to-sky-50 p-6 shadow-xs">
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 text-sm">
                <i className="fa-solid fa-envelope-open"></i>
              </span>
              <span>ส่วนที่ 2: คู่มือสำหรับผู้รับอีเมล / พนักงาน (Recipient Guide)</span>
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              คำแนะนำสำหรับพนักงานที่ได้รับอีเมลทดสอบจากระบบ — หน้าฝึกอบรม (/training/) เปิดใช้งานได้ทันทีจากลิงก์ในอีเมลโดยไม่ต้องล็อกอิน
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {RECIPIENT_STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-3"
              >
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-200 px-3 py-1 text-xs font-bold text-indigo-700">
                  <i className={item.icon}></i>
                  {item.step}
                </span>
                <h3 className="text-lg font-bold text-slate-900">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {item.summary}
                </p>
                <ul className="space-y-2 text-sm text-slate-700 pt-1">
                  {item.points.map((pt, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <i className="fa-solid fa-chevron-right text-indigo-500 mt-1 text-[10px] shrink-0"></i>
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Telemetry Reference Table */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <i className="fa-solid fa-wave-square text-sky-600"></i>
            <span>กลไกการบันทึกผลลัพธ์จริง 4 สถานะ (Real-Time Telemetry Matrix)</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            สรุปเงื่อนไขที่ทำให้ตัวเลข เปิดอ่าน, คลิกลิงก์, กรอกข้อมูลจำลอง และ รายงานต้องสงสัย บนแดชบอร์ดเปลี่ยนค่า
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">สถานะตัวชี้วัด</th>
                <th className="px-4 py-3 text-left font-semibold">เงื่อนไขที่ระบบบันทึกผล</th>
                <th className="px-4 py-3 text-left font-semibold">หมายเหตุการใช้งาน</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {TRACKING_METRICS_GUIDE.map((row) => (
                <tr key={row.metric}>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${row.badgeClass}`}
                    >
                      {row.metric}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    {row.trigger}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {row.note}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Troubleshooting FAQ */}
      <section className="rounded-2xl border border-amber-200 bg-amber-50/50 p-6 space-y-4">
        <h2 className="text-lg font-bold text-amber-950 flex items-center gap-2">
          <i className="fa-solid fa-screwdriver-wrench text-amber-600"></i>
          <span>แนวทางแก้ไขปัญหาที่พบบ่อย (Troubleshooting)</span>
        </h2>
        <div className="space-y-3">
          {TROUBLESHOOTING_ITEMS.map((item) => (
            <div
              key={item.q}
              className="rounded-xl border border-amber-200 bg-white p-4 space-y-1.5"
            >
              <p className="text-sm font-bold text-slate-900">{item.q}</p>
              <p className="text-xs text-slate-600 leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Best Practices & Governance */}
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-6 space-y-3">
        <h2 className="text-base font-bold text-emerald-950 flex items-center gap-2">
          <i className="fa-solid fa-lightbulb text-emerald-600"></i>
          <span>แนวทางปฏิบัติที่ดีในการทำ Phishing Simulation ในองค์กร</span>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-emerald-900 leading-relaxed">
          <div className="rounded-xl bg-white p-4 border border-emerald-200">
            <p className="font-bold mb-1">1. มุ่งเน้นการเรียนรู้ ไม่ใช่การลงโทษ</p>
            <p className="text-slate-600">
              ใช้ผลทดสอบเพื่อช่วยเสริมทักษะเฉพาะจุดและส่งเสริมวัฒนธรรมที่พนักงานกล้าแจ้งทีม IT Security ทันทีเมื่อสงสัย
            </p>
          </div>
          <div className="rounded-xl bg-white p-4 border border-emerald-200">
            <p className="font-bold mb-1">2. ห้ามจัดเก็บรหัสผ่านจริง</p>
            <p className="text-slate-600">
              ระบบนี้ออกแบบให้ไม่มีการบันทึกหรือส่งค่าที่พิมพ์ในแบบฟอร์มจำลอง เก็บเฉพาะสถานะพฤติกรรมเพื่อวัดความเสี่ยงเท่านั้น
            </p>
          </div>
          <div className="rounded-xl bg-white p-4 border border-emerald-200">
            <p className="font-bold mb-1">3. ทดสอบต่อเนื่องทุกไตรมาส</p>
            <p className="text-slate-600">
              สลับใช้เทมเพลตหลายระดับความยากและเก็บไฟล์ CSV/PDF จากศูนย์มาตรฐานไว้เป็นหลักฐานประจำรอบ ISO 27001 / NIST
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
