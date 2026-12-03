export type CoreDepartment = "IT" | "Finance" | "HR" | "Sales" | "Operations";

export type Department = string;

export type TemplateCategory =
  | "IT_IMPERSONATION"
  | "EXECUTIVE_FRAUD"
  | "URGENT_NOTICE"
  | "HR_FINANCE";

export type TemplateDifficulty = "Low" | "Medium" | "High";

export type SimulationStatus =
  | "not_opened"
  | "unopened_expired"
  | "opened"
  | "clicked"
  | "form_interacted"
  | "reported";

export type CampaignStatus = "Draft" | "Active" | "Completed";

export type ComplianceStandard = "ISO 27001" | "NIST CSF";

export interface PhishingRedFlag {
  id: string;
  label: string;
  detail: string;
  indicatorType: "sender" | "urgency" | "link" | "content";
}

export interface PhishingTemplate {
  id: string;
  title: string;
  category: TemplateCategory;
  difficulty: TemplateDifficulty;
  senderName: string;
  senderEmail: string;
  subject: string;
  bodyParagraphs: string[];
  htmlContent?: string;
  ctaLabel: string;
  simulatedUrl: string;
  requiresFormCheck: boolean;
  redFlags: PhishingRedFlag[];
  isoControlRef: string;
  isCustom?: boolean;
}

export interface EmployeeTelemetry {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  department: Department;
  role: string;
  campaignId: string;
  status: SimulationStatus;
  sentAt?: string;
  openDeadlineAt?: string;
  unopenedLoggedAt?: string;
  openedAt?: string;
  clickedAt?: string;
  formInteractedAt?: string;
  reportedAt?: string;
  trainingAssigned: boolean;
  trainingCompleted: boolean;
  quizScore?: number;
  trainingCompletedAt?: string;
}

export interface Campaign {
  id: string;
  name: string;
  description: string;
  templateId: string;
  targetDepartments: Department[];
  status: CampaignStatus;
  createdAt: string;
  scheduledDate: string;
  openWindowHours?: number;
  standardsTag: ComplianceStandard[];
}

export interface UnopenedEmailLog {
  id: string;
  campaignId: string;
  recordId: string;
  email: string;
  name: string;
  employeeCode: string;
  department: Department;
  sentAt: string;
  deadlineAt: string;
  loggedAt: string;
  status: "unopened_expired";
}

export interface AwarenessQuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface DepartmentMetrics {
  department: Department;
  label: string;
  totalTargets: number;
  openedCount: number;
  clickedCount: number;
  formInteractedCount: number;
  reportedCount: number;
  trainingAssignedCount: number;
  trainingCompletedCount: number;
  openRate: number;
  clickRate: number;
  formRate: number;
  reportRate: number;
  trainingRate: number;
  riskLevel: "Low" | "Medium" | "High";
}

export interface OverallMetrics {
  totalTargets: number;
  unopenedExpiredCount: number;
  openedCount: number;
  clickedCount: number;
  formInteractedCount: number;
  reportedCount: number;
  trainingAssignedCount: number;
  trainingCompletedCount: number;
  openRate: number;
  clickRate: number;
  formRate: number;
  reportRate: number;
  trainingRate: number;
  awarenessScore: number;
}

export const ALL_DEPARTMENTS: CoreDepartment[] = [
  "IT",
  "Finance",
  "HR",
  "Sales",
  "Operations",
];

export const DEPARTMENT_LABELS: Record<string, string> = {
  IT: "ฝ่ายเทคโนโลยีสารสนเทศ (IT)",
  Finance: "ฝ่ายบัญชีและการเงิน",
  HR: "ฝ่ายทรัพยากรบุคคล (HR)",
  Sales: "ฝ่ายขายและการตลาด",
  Operations: "ฝ่ายปฏิบัติการและจัดส่ง",
};

export function getDepartmentLabel(department: string): string {
  return DEPARTMENT_LABELS[department] ?? department;
}

export function inferCoreDepartment(department: string): CoreDepartment {
  if (
    department === "IT" ||
    department === "Finance" ||
    department === "HR" ||
    department === "Sales" ||
    department === "Operations"
  ) {
    return department;
  }
  const lower = department.toLowerCase();
  if (
    lower.includes("เทคโนโลยีสารสนเทศ") ||
    lower.includes("อีเมล์กลาง") ||
    lower.includes("zoom") ||
    lower.includes("admin") ||
    lower.includes("webmaster")
  ) {
    return "IT";
  }
  if (
    lower.includes("บัญชี") ||
    lower.includes("การเงิน") ||
    lower.includes("ตรวจสอบภายใน") ||
    lower.includes("ประธาน") ||
    lower.includes("กรรมการ") ||
    lower.includes("กฏหมาย") ||
    lower.includes("กฎหมาย") ||
    lower.includes("เลขานุการ")
  ) {
    return "Finance";
  }
  if (
    lower.includes("บุคคล") ||
    lower.includes("สรรหา") ||
    lower.includes("ฝึกอบรม") ||
    lower.includes("ความปลอดภัย") ||
    lower.includes("อาชีวอนามัย")
  ) {
    return "HR";
  }
  if (
    lower.includes("ขาย") ||
    lower.includes("sale") ||
    lower.includes("brand") ||
    lower.includes("การตลาด")
  ) {
    return "Sales";
  }
  return "Operations";
}

export function matchesTargetDepartments(
  department: string,
  targetDepartments: Department[]
): boolean {
  return (
    targetDepartments.includes(department) ||
    targetDepartments.includes(inferCoreDepartment(department))
  );
}

export const CATEGORY_LABELS: Record<TemplateCategory, string> = {
  IT_IMPERSONATION: "ปลอมเป็นฝ่าย IT / Helpdesk",
  EXECUTIVE_FRAUD: "ปลอมเป็นผู้บริหาร (CEO Fraud)",
  URGENT_NOTICE: "แจ้งเตือนเร่งด่วน / พัสดุ / ระบบ",
  HR_FINANCE: "ทรัพยากรบุคคล / เอกสารการเงิน",
};

export const STATUS_LABELS: Record<SimulationStatus, string> = {
  not_opened: "ยังไม่เปิดอ่าน",
  unopened_expired: "ไม่อ่านเมล (เกินกำหนด)",
  opened: "เปิดอ่านแล้ว",
  clicked: "คลิกลิงก์จำลอง",
  form_interacted: "กรอกข้อมูลจำลอง",
  reported: "รายงานอีเมลต้องสงสัย",
};

export const DIFFICULTY_LABELS: Record<TemplateDifficulty, string> = {
  Low: "ระดับพื้นฐาน",
  Medium: "ระดับปานกลาง",
  High: "ระดับซับซ้อนสูง",
};

export type UserRole = "admin" | "security_analyst" | "trainer" | "auditor";

export type PermissionKey =
  | "manage_users"
  | "import_recipients"
  | "manage_campaigns"
  | "manage_templates"
  | "assign_training"
  | "export_compliance";

export interface SystemUser {
  id: string;
  username: string;
  password: string;
  fullName: string;
  email: string;
  department: Department;
  role: UserRole;
  active: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface ImportedRecipient {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  department: Department;
  role: string;
  source: "csv" | "paste" | "manual" | "directory";
  importedAt: string;
  assignedCampaignId?: string;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: "ผู้ดูแลระบบสูงสุด (Admin)",
  security_analyst: "นักวิเคราะห์ความปลอดภัย (Analyst)",
  trainer: "วิทยากร / ฝ่ายบุคคล (Trainer)",
  auditor: "ผู้ตรวจสอบมาตรฐาน (Auditor)",
};

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
  manage_users: "เพิ่ม/แก้ไขผู้ใช้งานและจัดการสิทธิ์",
  import_recipients: "นำเข้ารายชื่ออีเมลเป้าหมาย",
  manage_campaigns: "สร้างและรันแคมเปญทดสอบ",
  manage_templates: "สร้าง/แก้ไขเทมเพลตอีเมลจำลอง",
  assign_training: "มอบหมายคอร์สอบรมพนักงาน",
  export_compliance: "ดูและส่งออกหลักฐาน ISO 27001 / NIST",
};

export const ROLE_PERMISSIONS: Record<UserRole, PermissionKey[]> = {
  admin: [
    "manage_users",
    "import_recipients",
    "manage_campaigns",
    "manage_templates",
    "assign_training",
    "export_compliance",
  ],
  security_analyst: [
    "import_recipients",
    "manage_campaigns",
    "manage_templates",
    "assign_training",
    "export_compliance",
  ],
  trainer: ["assign_training", "export_compliance"],
  auditor: ["export_compliance"],
};
