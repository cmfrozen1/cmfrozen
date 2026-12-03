import {
  AwarenessQuizQuestion,
  Campaign,
  EmployeeTelemetry,
  ImportedRecipient,
  PhishingTemplate,
  SystemUser,
} from "@/types/simulation";
import { CMFROZEN_RECIPIENTS } from "./cmfrozenRecipients";

export const SEED_TEMPLATES: PhishingTemplate[] = [
  {
    id: "tpl-it-password",
    title: "แจ้งเตือนรหัสผ่านบัญชีองค์กรหมดอายุภายใน 24 ชั่วโมง",
    category: "IT_IMPERSONATION",
    difficulty: "Medium",
    senderName: "IT Helpdesk Security",
    senderEmail: "support-security@cm-corp-verify.internal-test",
    subject: "[ด่วนมาก] รหัสผ่านอีเมลองค์กรของคุณจะหมดอายุภายใน 24 ชั่วโมง",
    bodyParagraphs: [
      "เรียน ผู้ใช้งานระบบองค์กรทุกท่าน",
      "ระบบตรวจสอบความปลอดภัยตรวจพบว่ารหัสผ่านบัญชีอีเมลและระบบภายในของคุณครบกำหนดรอบการเปลี่ยนรหัสผ่านตามนโยบายความปลอดภัยประจำไตรมาส",
      "หากท่านไม่ดำเนินการต่ออายุรหัสผ่านภายใน 24 ชั่วโมง บัญชีของท่านจะถูกระงับการใช้งานชั่วคราวโดยอัตโนมัติ กรุณากดปุ่มด้านล่างเพื่อเข้าสู่หน้ายืนยันตัวตน",
    ],
    ctaLabel: "ยืนยันและต่ออายุรหัสผ่านทันที",
    simulatedUrl: "https://sso-verify.cm-corp-verify.internal-test/auth-renew",
    requiresFormCheck: true,
    isoControlRef: "ISO 27001 A.6.3 / NIST PR.AT-01",
    redFlags: [
      {
        id: "rf-1",
        label: "โดเมนผู้ส่งผิดปกติ (Lookalike Domain)",
        detail:
          "ใช้โดเมน cm-corp-verify.internal-test แทนโดเมนทางการของบริษัท แม้ชื่อที่แสดงจะเป็น IT Helpdesk Security",
        indicatorType: "sender",
      },
      {
        id: "rf-2",
        label: "สร้างความเร่งด่วนและขู่ระงับบัญชี",
        detail:
          "ขู่ว่าจะระงับบัญชีภายใน 24 ชั่วโมงเพื่อกดดันให้พนักงานรีบคลิกโดยไม่ตรวจสอบกับฝ่าย IT ก่อน",
        indicatorType: "urgency",
      },
      {
        id: "rf-3",
        label: "ลิงก์ปลายทางไม่ใช่ระบบ SSO ขององค์กร",
        detail:
          "URL ปลายทางชี้ไปยังโดเมนภายนอกที่ไม่ได้รับอนุญาต และขอให้กรอกข้อมูลยืนยันตัวตนผ่านลิงก์ในอีเมล",
        indicatorType: "link",
      },
    ],
  },
  {
    id: "tpl-exec-transfer",
    title: "คำสั่งด่วนจากผู้บริหาร: ขอตรวจสอบรายการอนุมัติเร่งด่วน",
    category: "EXECUTIVE_FRAUD",
    difficulty: "High",
    senderName: "คุณวิชัย (ผู้บริหารระดับสูง)",
    senderEmail: "ceo.office.urgent@exec-mail-gateway.internal-test",
    subject: "Re: ด่วนมาก ขอให้ช่วยตรวจสอบเอกสารโอนชำระคู่ค้าก่อน 16:00 น.",
    bodyParagraphs: [
      "สวัสดีครับ",
      "ตอนนี้ผมติดประชุมสำคัญกับคู่ค้าต่างประเทศ ไม่สะดวกรับสายโทรศัพท์ รบกวนช่วยตรวจสอบเอกสารใบแจ้งหนี้และรายละเอียดการชำระเงินเร่งด่วนตามลิงก์แนบให้ด้วยครับ",
      "รายการนี้ต้องปิดยอดภายใน 16:00 น. วันนี้ รบกวนดำเนินการเป็นความลับและแจ้งกลับทางอีเมลนี้ทันทีเมื่อเปิดดูเอกสารแล้ว",
    ],
    ctaLabel: "เปิดดูเอกสารคำสั่งอนุมัติเร่งด่วน",
    simulatedUrl: "https://docs-portal.exec-mail-gateway.internal-test/invoice-view",
    requiresFormCheck: false,
    isoControlRef: "ISO 27001 A.6.3 / NIST PR.AT-02",
    redFlags: [
      {
        id: "rf-4",
        label: "แอบอ้างผู้บริหารและหลีกเลี่ยงการติดต่อกลับทางโทรศัพท์",
        detail:
          "อ้างว่าติดประชุมไม่สะดวกรับสาย เพื่อป้องกันไม่ให้พนักงานโทรศัพท์ตรวจสอบยืนยันตัวตนจริง (Out-of-band verification)",
        indicatorType: "content",
      },
      {
        id: "rf-5",
        label: "อีเมลผู้ส่งไม่ได้มาจากบัญชีภายในองค์กร",
        detail:
          "ใช้ที่อยู่อีเมลภายนอก exec-mail-gateway.internal-test แม้จะตั้งชื่อผู้ส่งเป็นชื่อผู้บริหาร",
        indicatorType: "sender",
      },
      {
        id: "rf-6",
        label: "เร่งรัดเวลาและขอให้ดำเนินการเป็นความลับ",
        detail:
          "กำหนดเส้นตาย 16:00 น. และขอให้เก็บเป็นความลับ เป็นรูปแบบคลาสสิกของ BEC (Business Email Compromise)",
        indicatorType: "urgency",
      },
    ],
  },
  {
    id: "tpl-hr-bonus",
    title: "แจ้งอัปเดตสวัสดิการและแบบฟอร์มรับสิทธิพิเศษประจำปี",
    category: "HR_FINANCE",
    difficulty: "Medium",
    senderName: "ฝ่ายบริหารทรัพยากรบุคคล",
    senderEmail: "hr-benefits@portal-hr-update.internal-test",
    subject: "ประกาศปรับปรุงสวัสดิการพนักงานและแบบฟอร์มยืนยันสิทธิ์โบนัสประจำปี",
    bodyParagraphs: [
      "เรียน พนักงานทุกท่าน",
      "ตามที่บริษัทได้ปรับปรุงแผนสวัสดิการสุขภาพและเกณฑ์การคำนวณผลตอบแทนประจำปี ฝ่ายบุคคลขอให้พนักงานตรวจสอบข้อมูลส่วนตัวและกดยืนยันสิทธิ์ผ่านพอร์ทัลใหม่ภายในสัปดาห์นี้",
      "พนักงานที่ไม่ได้ยืนยันสิทธิ์ภายในกำหนดอาจได้รับผลกระทบต่อรอบการปรับเงินเดือนและสิทธิประโยชน์เพิ่มเติม",
    ],
    ctaLabel: "ตรวจสอบสิทธิ์และข้อมูลสวัสดิการ",
    simulatedUrl: "https://hr-benefits.portal-hr-update.internal-test/confirm",
    requiresFormCheck: true,
    isoControlRef: "ISO 27001 Clause 7.3 / NIST PR.AT-01",
    redFlags: [
      {
        id: "rf-7",
        label: "ใช้สิ่งจูงใจเรื่องโบนัสและสวัสดิการ (Reward Lure)",
        detail:
          "ดึงดูดความสนใจด้วยเรื่องผลประโยชน์ทางการเงินเพื่อกระตุ้นให้พนักงานรีบคลิกโดยไม่ระวังตัว",
        indicatorType: "content",
      },
      {
        id: "rf-8",
        label: "ทักทายแบบกว้างๆ ไม่ระบุชื่อพนักงาน",
        detail:
          "ใช้คำว่า 'เรียน พนักงานทุกท่าน' ทั้งที่เป็นเอกสารที่อ้างว่าเกี่ยวข้องกับข้อมูลเงินเดือนและสิทธิ์ส่วนบุคคล",
        indicatorType: "content",
      },
      {
        id: "rf-9",
        label: "ลิงก์พอร์ทัลไม่ใช่ระบบ Intranet ทางการของฝ่าย HR",
        detail:
          "โดเมน portal-hr-update.internal-test ไม่ใช่โดเมนระบบงานบุคคลภายในองค์กร",
        indicatorType: "link",
      },
    ],
  },
  {
    id: "tpl-urgent-delivery",
    title: "แจ้งเตือนพัสดุสำคัญของแผนกตีกลับ - กรุณายืนยันที่อยู่",
    category: "URGENT_NOTICE",
    difficulty: "Low",
    senderName: "ศูนย์บริการจัดส่งเอกสารด่วน",
    senderEmail: "tracking-alert@express-parcel-notice.internal-test",
    subject: "ไม่สามารถจัดส่งเอกสารสำคัญรหัส TH-904821 ได้ กรุณายืนยันข้อมูล",
    bodyParagraphs: [
      "แจ้งเตือนสถานะการจัดส่งเอกสารด่วน",
      "พัสดุและซองเอกสารลงทะเบียนสำหรับฝ่ายของคุณไม่สามารถจัดส่งได้เนื่องจากข้อมูลผู้รับไม่สมบูรณ์ หากไม่มีการยืนยันภายใน 12 ชั่วโมง พัสดุจะถูกตีกลับไปยังต้นทาง",
      "กรุณาตรวจสอบรายละเอียดการจัดส่งและยืนยันข้อมูลผู้รับผ่านระบบติดตามพัสดุด้านล่าง",
    ],
    ctaLabel: "ตรวจสอบสถานะพัสดุและยืนยันที่อยู่",
    simulatedUrl: "https://track.express-parcel-notice.internal-test/TH-904821",
    requiresFormCheck: false,
    isoControlRef: "ISO 27001 A.6.3 / NIST DE.CM-09",
    redFlags: [
      {
        id: "rf-10",
        label: "ไม่ระบุชื่อผู้รับหรือเลขที่อ้างอิงภายในบริษัท",
        detail:
          "ไม่มีรายละเอียดผู้ส่งต้นทางหรือชื่อพนักงานที่รับผิดชอบ แต่ใช้ข้อความคลุมเครือเพื่อให้ทุกคนรู้สึกว่าอาจเกี่ยวข้อง",
        indicatorType: "content",
      },
      {
        id: "rf-11",
        label: "บังคับยืนยันภายใน 12 ชั่วโมง",
        detail:
          "สร้างแรงกดดันด้านเวลาเพื่อให้ผู้รับรีบคลิกลิงก์ตรวจสอบพัสดุปลอม",
        indicatorType: "urgency",
      },
    ],
  },
];

export const SEED_CAMPAIGNS: Campaign[] = [
  {
    id: "cmp-q4-it",
    name: "แคมเปญ Q4/2026: ทดสอบการแอบอ้างฝ่าย IT",
    description:
      "ประเมินความตระหนักรู้เรื่องการตรวจสอบโดเมนและลิงก์ต่ออายุรหัสผ่านตามมาตรฐาน ISO 27001 A.6.3",
    templateId: "tpl-it-password",
    targetDepartments: ["IT", "Finance", "HR", "Sales", "Operations"],
    status: "Active",
    createdAt: "2026-11-15",
    scheduledDate: "2026-11-20",
    standardsTag: ["ISO 27001", "NIST CSF"],
  },
  {
    id: "cmp-exec-bec",
    name: "แคมเปญ Q3/2026: ทดสอบการปลอมเป็นผู้บริหาร (BEC)",
    description:
      "ทดสอบการรับมือคำสั่งโอนเงินเร่งด่วนที่แอบอ้างผู้บริหารระดับสูง สำหรับฝ่ายการเงินและปฏิบัติการ",
    templateId: "tpl-exec-transfer",
    targetDepartments: ["Finance", "Operations", "Sales"],
    status: "Completed",
    createdAt: "2026-09-01",
    scheduledDate: "2026-09-10",
    standardsTag: ["ISO 27001", "NIST CSF"],
  },
  {
    id: "cmp-hr-draft",
    name: "แคมเปญเตรียมพร้อม Q1/2027: สวัสดิการและ HR Portal",
    description:
      "แคมเปญจำลองสำหรับทดสอบความระมัดระวังต่ออีเมลแจ้งสิทธิ์สวัสดิการและโบนัสประจำปี",
    templateId: "tpl-hr-bonus",
    targetDepartments: ["HR", "Sales", "Operations"],
    status: "Draft",
    createdAt: "2026-12-01",
    scheduledDate: "2027-01-15",
    standardsTag: ["ISO 27001"],
  },
];

export const SEED_TELEMETRY: EmployeeTelemetry[] = [];

export const AWARENESS_MODULES = [
  {
    id: "mod-sender",
    icon: "fa-solid fa-at",
    title: "1. ตรวจสอบผู้ส่งและโดเมนจริงเสมอ",
    summary:
      "อย่าดูเพียงชื่อที่แสดง (Display Name) เพราะผู้ไม่หวังดีสามารถตั้งชื่อเป็นฝ่าย IT หรือผู้บริหารได้ ให้ตรวจโดเมนหลังเครื่องหมาย @ ทุกครั้ง",
  },
  {
    id: "mod-urgency",
    icon: "fa-solid fa-clock",
    title: "2. ระวังแรงกดดันด้านเวลาและความลับ",
    summary:
      "อีเมลที่ขู่ว่าจะระงับบัญชีภายใน 24 ชั่วโมง หรือสั่งโอนเงินด่วนโดยห้ามโทรสอบถาม มักเป็นสัญญาณของ Phishing หรือ BEC",
  },
  {
    id: "mod-link",
    icon: "fa-solid fa-link-slash",
    title: "3. ชี้เมาส์ตรวจ URL ก่อนคลิก",
    summary:
      "วางเมาส์เหนือปุ่มหรือลิงก์เพื่อตรวจสอบ URL ปลายทาง หากต้องเข้าสู่ระบบงานบริษัท ให้พิมพ์ URL ของบริษัทเองผ่านเบราว์เซอร์แทนการคลิกจากอีเมล",
  },
  {
    id: "mod-report",
    icon: "fa-solid fa-flag",
    title: "4. หยุด คิด และแจ้งทีม IT Security ทันที",
    summary:
      "หากพบอีเมลน่าสงสัย อย่าตอบกลับหรือเปิดไฟล์แนบ ให้กดปุ่มรายงานอีเมลต้องสงสัยหรือแจ้งทีม IT Security เพื่อป้องกันผลกระทบทั้งองค์กร",
  },
];

export const AWARENESS_QUIZ: AwarenessQuizQuestion[] = [
  {
    id: "q-1",
    question:
      "เมื่อได้รับอีเมลจาก 'IT Helpdesk' แจ้งว่ารหัสผ่านจะหมดอายุใน 24 ชั่วโมง พร้อมลิงก์ให้กรอกรหัสผ่านทันที ควรทำอย่างไรเป็นอันดับแรก?",
    options: [
      "รีบคลิกลิงก์และกรอกรหัสผ่านเดิมเพื่อป้องกันบัญชีถูกระงับ",
      "ตรวจสอบโดเมนผู้ส่งและ URL ปลายทาง แล้วติดต่อฝ่าย IT ผ่านช่องทางภายในที่เป็นทางการ",
      "ส่งต่ออีเมลให้เพื่อนร่วมงานช่วยกดตรวจสอบลิงก์",
    ],
    correctIndex: 1,
    explanation:
      "ควรตรวจสอบโดเมนผู้ส่งและยืนยันผ่านช่องทางภายในของฝ่าย IT เสมอ ไม่คลิกลิงก์หรือกรอกรหัสผ่านจากอีเมลที่เร่งรัดเวลา",
  },
  {
    id: "q-2",
    question:
      "อีเมลที่แอบอ้างเป็น 'ผู้บริหารระดับสูง' สั่งให้โอนเงินด่วนและระบุว่าติดประชุมไม่สะดวกรับสาย เข้าข่ายภัยคุกคามรูปแบบใด?",
    options: [
      "Business Email Compromise (BEC / CEO Fraud)",
      "Software License Update",
      "การสำรองข้อมูลอัตโนมัติ (Backup Alert)",
    ],
    correctIndex: 0,
    explanation:
      "การแอบอ้างผู้บริหารเพื่อเร่งให้โอนเงินหรือส่งข้อมูลสำคัญโดยหลีกเลี่ยงการยืนยันตัวตนทางโทรศัพท์คือ BEC (Business Email Compromise)",
  },
  {
    id: "q-3",
    question:
      "หากเผลอคลิกลิงก์ในอีเมลต้องสงสัยไปแล้ว สิ่งที่ควรปฏิบัติมากที่สุดคือข้อใด?",
    options: [
      "ปิดหน้าเว็บแล้วทำเป็นไม่มีอะไรเกิดขึ้นเพราะกลัวถูกตำหนิ",
      "รีบแจ้งทีม IT Security ทันทีเพื่อตรวจสอบอุปกรณ์และเปลี่ยนรหัสผ่านอย่างปลอดภัย",
      "ลองกรอกรหัสผ่านอีกครั้งเพื่อดูว่าเป็นเว็บจริงหรือไม่",
    ],
    correctIndex: 1,
    explanation:
      "การแจ้งทีม IT Security ทันทีช่วยให้องค์กรระงับความเสี่ยงและช่วยเหลือได้อย่างทันท่วงที โดยระบบจำลองมุ่งเน้นการเรียนรู้ไม่ลงโทษ",
  },
];

export const SEED_USERS: SystemUser[] = [
  {
    id: "usr-admin",
    username: "admin",
    password: "admin",
    fullName: "ผู้ดูแลระบบหลัก (System Admin)",
    email: "admin@company.local",
    department: "IT",
    role: "admin",
    active: true,
    createdAt: "2026-11-01",
    lastLoginAt: "2026-12-02 09:00",
  },
  {
    id: "usr-analyst",
    username: "analyst",
    password: "password123",
    fullName: "ธีรภัทร รัตนโชติ",
    email: "teeraphat.r@company.local",
    department: "IT",
    role: "security_analyst",
    active: true,
    createdAt: "2026-11-05",
  },
  {
    id: "usr-trainer",
    username: "trainer",
    password: "password123",
    fullName: "อัญชลี พงศ์ไพบูลย์",
    email: "anchalee.p@company.local",
    department: "HR",
    role: "trainer",
    active: true,
    createdAt: "2026-11-10",
  },
  {
    id: "usr-auditor",
    username: "auditor",
    password: "password123",
    fullName: "สุรชัย กิตติพงษ์",
    email: "surachai.k@company.local",
    department: "Finance",
    role: "auditor",
    active: true,
    createdAt: "2026-11-15",
  },
];

export const SEED_RECIPIENTS: ImportedRecipient[] = CMFROZEN_RECIPIENTS;
