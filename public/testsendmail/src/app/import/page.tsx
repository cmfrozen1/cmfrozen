"use client";

import React, { useMemo, useState } from "react";
import { readSheet } from "read-excel-file/browser";
import { useAuth } from "@/context/AuthContext";
import { useSimulation } from "@/context/SimulationContext";
import {
  showConfirmAlert,
  showSuccessAlert,
  showToast,
  showWarningAlert,
} from "@/lib/alerts";
import {
  ALL_DEPARTMENTS,
  DEPARTMENT_LABELS,
  Department,
  getDepartmentLabel,
} from "@/types/simulation";

interface ParsedCandidate {
  employeeCode: string;
  name: string;
  email: string;
  department: Department;
  role: string;
  source: "csv" | "paste" | "manual";
  valid: boolean;
  reason?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseLinesToCandidates(
  rawText: string,
  defaultDept: Department,
  source: "csv" | "paste"
): ParsedCandidate[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const candidates: ParsedCandidate[] = [];

  lines.forEach((line, idx) => {
    // Skip CSV header row if present
    if (
      idx === 0 &&
      (line.toLowerCase().includes("email") || line.includes("อีเมล"))
    ) {
      return;
    }

    const parts = line.split(",").map((p) => p.replace(/^"|"$/g, "").trim());
    let name = "";
    let email = "";
    let department: Department = defaultDept;
    let role = "Staff";
    let employeeCode = "";

    if (parts.length === 1) {
      email = parts[0];
      name = email.split("@")[0] || "พนักงาน";
    } else if (parts.length === 2) {
      if (EMAIL_RE.test(parts[0])) {
        email = parts[0];
        name = parts[1] || email.split("@")[0];
      } else {
        name = parts[0];
        email = parts[1];
      }
    } else {
      name = parts[0] || "พนักงาน";
      email = parts[1] || "";
      department = parts[2]?.trim() || defaultDept;
      role = parts[3] || department || "Staff";
      employeeCode = parts[4] || "";
    }

    const isValidEmail = EMAIL_RE.test(email);
    candidates.push({
      employeeCode,
      name,
      email,
      department,
      role,
      source,
      valid: isValidEmail,
      reason: isValidEmail ? undefined : "รูปแบบอีเมลไม่ถูกต้อง",
    });
  });

  return candidates;
}

export default function ImportRecipientsPage() {
  const { hasPermission } = useAuth();
  const { recipients, campaigns, importRecipients, removeRecipient } =
    useSimulation();

  const canImport = hasPermission("import_recipients");

  const [importMode, setImportMode] = useState<"csv" | "paste" | "manual">(
    "csv"
  );
  const [defaultDepartment, setDefaultDepartment] =
    useState<Department>("Sales");
  const [targetCampaignId, setTargetCampaignId] = useState<string>(
    campaigns[0]?.id ?? ""
  );
  const [bulkText, setBulkText] = useState("");
  const [previewRows, setPreviewRows] = useState<ParsedCandidate[]>([]);

  // Manual form state
  const [manualName, setManualName] = useState("");
  const [manualEmail, setManualEmail] = useState("");
  const [manualCode, setManualCode] = useState("");
  const [manualDept, setManualDept] = useState<Department>("Finance");
  const [manualRole, setManualRole] = useState("Staff");

  // Directory filter
  const [searchQuery, setSearchQuery] = useState("");
  const [deptFilter, setDeptFilter] = useState<Department | "all">("all");

  const availableDepartments = useMemo(() => {
    const set = new Set<string>(
      recipients.map((r) => r.department).filter(Boolean)
    );
    return Array.from(set);
  }, [recipients]);

  const filteredRecipients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recipients.filter((r) => {
      if (deptFilter !== "all" && r.department !== deptFilter) return false;
      if (q) {
        return (
          r.name.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q) ||
          r.employeeCode.toLowerCase().includes(q) ||
          r.department.toLowerCase().includes(q) ||
          r.role.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [recipients, searchQuery, deptFilter]);

  const handleDownloadSampleCsv = () => {
    const sample =
      "\uFEFF" +
      [
        "name,email,department,role,employeeCode",
        "วิภาดา สุขสันต์,wipada.s@company.local,Finance,Accountant,EMP-2001",
        "พงศกร รักดี,pongsakorn.r@company.local,Sales,Sales Executive,EMP-2002",
        "อรทัย ศรีเมือง,orathai.s@company.local,HR,HR Specialist,EMP-2003",
      ].join("\n");

    const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sample-phishing-targets.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("ดาวน์โหลดไฟล์ตัวอย่าง CSV แล้ว", "info");
  };

  const handleFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.name.toLowerCase().endsWith(".xlsx")) {
      try {
        const rows = await readSheet(file);
        const parsed: ParsedCandidate[] = [];

        rows.forEach((row) => {
          const cells = row.map((cell) =>
            cell === null || cell === undefined ? "" : String(cell).trim()
          );
          if (cells.every((c) => !c)) return;

          // Detect email column dynamically in the row
          const emailIdx = cells.findIndex((c) => EMAIL_RE.test(c));
          const joined = cells.join(" ").toLowerCase();
          if (
            joined.includes("ลำดับ") ||
            joined.includes("e-mail") ||
            joined.includes("update รายชื่อ")
          ) {
            return;
          }
          if (emailIdx === -1) return;

          const email = cells[emailIdx];
          // Support CMFrozen layout: [ลำดับ, ชื่อ-สกุล, แผนก, สาขา, E-mail]
          let employeeCode = "";
          let name = "";
          let rawDept = "";
          let branch = "";

          if (emailIdx >= 4) {
            employeeCode = cells[0] ? `CMF-${cells[0].padStart(3, "0")}` : "";
            name = cells[1] || email.split("@")[0];
            rawDept = cells[2] || "";
            branch = cells[3] || "";
          } else {
            name = cells[0] !== email ? cells[0] : email.split("@")[0];
            rawDept = cells[2] || "";
          }

          const roleLabel = branch
            ? `${rawDept} (${branch})`
            : rawDept || "Staff";

          parsed.push({
            employeeCode,
            name,
            email,
            department: rawDept ? roleLabel : defaultDepartment,
            role: roleLabel,
            source: "csv",
            valid: EMAIL_RE.test(email),
          });
        });

        setPreviewRows(parsed);
        if (parsed.length === 0) {
          await showWarningAlert(
            "ไม่พบข้อมูลอีเมลในไฟล์ Excel",
            "กรุณาตรวจสอบว่าไฟล์ .xlsx มีคอลัมน์ E-mail ที่ถูกต้อง"
          );
        } else {
          showToast(
            `อ่านข้อมูลจาก Excel สำเร็จ ${parsed.length} รายการ`,
            "info"
          );
        }
      } catch {
        await showWarningAlert(
          "ไม่สามารถอ่านไฟล์ Excel ได้",
          "กรุณาตรวจสอบว่าไฟล์เป็นรูปแบบ .xlsx ที่ถูกต้อง"
        );
      }
      return;
    }

    const text = await file.text();
    const parsed = parseLinesToCandidates(text, defaultDepartment, "csv");
    setPreviewRows(parsed);
    if (parsed.length === 0) {
      await showWarningAlert(
        "ไม่พบข้อมูลในไฟล์",
        "กรุณาตรวจสอบว่าไฟล์ CSV มีข้อมูลรายชื่ออีเมลตามรูปแบบตัวอย่าง"
      );
    } else {
      showToast(`อ่านข้อมูลจากไฟล์ได้ ${parsed.length} รายการ`, "info");
    }
  };

  const handleParseBulkText = async () => {
    const parsed = parseLinesToCandidates(
      bulkText,
      defaultDepartment,
      "paste"
    );
    setPreviewRows(parsed);
    if (parsed.length === 0) {
      await showWarningAlert(
        "ไม่พบรายชื่ออีเมล",
        "กรุณาวางรายชื่ออีเมลอย่างน้อย 1 บรรทัดก่อนตรวจสอบ"
      );
    }
  };

  const handleConfirmImport = async () => {
    const validRows = previewRows.filter((r) => r.valid);
    if (validRows.length === 0) {
      await showWarningAlert(
        "ไม่มีอีเมลที่ผ่านการตรวจสอบ",
        "กรุณาตรวจสอบรูปแบบอีเมลให้ถูกต้องก่อนนำเข้า"
      );
      return;
    }

    const res = importRecipients(
      validRows.map((r) => ({
        employeeCode: r.employeeCode,
        name: r.name,
        email: r.email,
        department: r.department,
        role: r.role,
        source: r.source,
      })),
      targetCampaignId || undefined
    );

    setPreviewRows([]);
    setBulkText("");

    await showSuccessAlert(
      "นำเข้ารายชื่ออีเมลสำเร็จ",
      `เพิ่มรายชื่อใหม่เข้าสู่ระบบ <strong>${res.addedCount}</strong> รายการ` +
        (res.telemetryCreatedCount > 0
          ? ` และเชื่อมเข้ากับแคมเปญทดสอบที่เลือกเพิ่ม <strong>${res.telemetryCreatedCount}</strong> รายการ`
          : "")
    );
  };

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim() || !EMAIL_RE.test(manualEmail.trim())) {
      await showWarningAlert(
        "ข้อมูลไม่ถูกต้อง",
        "กรุณากรอกชื่อพนักงานและรูปแบบอีเมลให้ถูกต้อง"
      );
      return;
    }

    const res = importRecipients(
      [
        {
          employeeCode: manualCode.trim(),
          name: manualName.trim(),
          email: manualEmail.trim(),
          department: manualDept,
          role: manualRole.trim() || "Staff",
          source: "manual",
        },
      ],
      targetCampaignId || undefined
    );

    if (res.addedCount === 0 && res.telemetryCreatedCount === 0) {
      await showWarningAlert(
        "อีเมลนี้มีอยู่ในระบบแล้ว",
        `อีเมล ${manualEmail.trim()} ถูกบันทึกไว้ในบัญชีรายชื่อเป้าหมายแล้ว`
      );
      return;
    }

    setManualName("");
    setManualEmail("");
    setManualCode("");

    await showSuccessAlert(
      "เพิ่มรายชื่อเป้าหมายสำเร็จ",
      `บันทึกอีเมล <strong>${manualEmail.trim()}</strong> สำหรับใช้ทดสอบ Phishing Simulation เรียบร้อยแล้ว`
    );
  };

  const handleDeleteRecipient = async (id: string, email: string) => {
    const res = await showConfirmAlert(
      "ลบรายชื่อเป้าหมาย?",
      `ต้องการนำอีเมล <strong>${email}</strong> ออกจากบัญชีรายชื่อกลุ่มเป้าหมายใช่หรือไม่`,
      "ลบรายชื่อ",
      "ยกเลิก"
    );
    if (res.isConfirmed) {
      removeRecipient(id);
      showToast(`ลบ ${email} ออกจากรายชื่อแล้ว`, "success");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            นำเข้ารายชื่ออีเมลสำหรับส่งทดสอบ (Import Mail)
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            นำเข้าบัญชีอีเมลพนักงานผ่านไฟล์ CSV, วางรายชื่อเป็นชุด หรือเพิ่มรายบุคคล เพื่อใช้เป็นกลุ่มเป้าหมายในแคมเปญจำลอง
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadSampleCsv}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <i className="fa-solid fa-file-arrow-down text-emerald-600"></i>
          <span>ดาวน์โหลดไฟล์ตัวอย่าง CSV</span>
        </button>
      </div>

      {!canImport ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
          <i className="fa-solid fa-lock mr-2"></i>
          สิทธิ์บัญชีปัจจุบันของคุณสามารถดูรายชื่อเป้าหมายได้เท่านั้น หากต้องการนำเข้าอีเมลใหม่กรุณาใช้บัญชี Admin หรือ Security Analyst
        </div>
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
          {/* Import Method Tabs & Target Campaign */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setImportMode("csv");
                  setPreviewRows([]);
                }}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold border cursor-pointer ${
                  importMode === "csv"
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <i className="fa-solid fa-file-excel"></i>
                <span>อัปโหลดไฟล์ Excel / CSV</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportMode("paste");
                  setPreviewRows([]);
                }}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold border cursor-pointer ${
                  importMode === "paste"
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <i className="fa-solid fa-paste"></i>
                <span>วางรายชื่อแบบกลุ่ม</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportMode("manual");
                  setPreviewRows([]);
                }}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold border cursor-pointer ${
                  importMode === "manual"
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <i className="fa-solid fa-user-plus"></i>
                <span>เพิ่มรายบุคคล</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  เชื่อมเข้าแคมเปญทดสอบทันที
                </label>
                <select
                  value={targetCampaignId}
                  onChange={(e) => setTargetCampaignId(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                >
                  <option value="">เก็บเข้าคลังรายชื่อกลางเท่านั้น</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              {importMode !== "manual" && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    แผนกเริ่มต้น (กรณีไม่ระบุในไฟล์)
                  </label>
                  <select
                    value={defaultDepartment}
                    onChange={(e) =>
                      setDefaultDepartment(e.target.value as Department)
                    }
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                  >
                    {ALL_DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {DEPARTMENT_LABELS[d]}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Mode: CSV Upload */}
          {importMode === "csv" && (
            <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 text-center space-y-3">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-600 text-xl">
                <i className="fa-solid fa-cloud-arrow-up"></i>
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">
                  เลือกไฟล์รายชื่ออีเมล (.xlsx, .csv หรือ .txt)
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  รองรับไฟล์ Excel รูปแบบเดียวกับตารางรายชื่อเมลบริษัทฯ หรือ CSV (<code className="font-mono">name,email,department,role,employeeCode</code>)
                </p>
              </div>
              <label className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer">
                <i className="fa-solid fa-folder-open"></i>
                <span>เลือกไฟล์จากเครื่อง</span>
                <input
                  type="file"
                  accept=".xlsx,.csv,.txt"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />
              </label>
            </div>
          )}

          {/* Mode: Bulk Paste */}
          {importMode === "paste" && (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                วางรายชื่ออีเมล (บรรทัดละ 1 รายการ เช่น <code className="font-mono">สมหญิง ใจดี, somying@company.local, Finance</code> หรือใส่เฉพาะอีเมล)
              </label>
              <textarea
                rows={5}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={
                  "somying.j@company.local\nสมชาย มั่นใจ, somchai.m@company.local, Sales, Account Manager, EMP-3001"
                }
                className="w-full rounded-xl border border-slate-300 p-3 text-sm font-mono focus:border-sky-500 focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleParseBulkText()}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <i className="fa-solid fa-list-check"></i>
                  <span>ตรวจสอบรายชื่อก่อนนำเข้า</span>
                </button>
              </div>
            </div>
          )}

          {/* Mode: Manual Add */}
          {importMode === "manual" && (
            <form
              onSubmit={handleManualAdd}
              className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  รหัสพนักงาน
                </label>
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="EMP-2010"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ชื่อ-นามสกุล *
                </label>
                <input
                  type="text"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="วิภาดา สุขสันต์"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  อีเมลองค์กร *
                </label>
                <input
                  type="email"
                  value={manualEmail}
                  onChange={(e) => setManualEmail(e.target.value)}
                  placeholder="wipada.s@company.local"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  แผนก / ตำแหน่ง
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={manualDept}
                    onChange={(e) =>
                      setManualDept(e.target.value as Department)
                    }
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs bg-white"
                  >
                    {ALL_DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {DEPARTMENT_LABELS[d]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={manualRole}
                    onChange={(e) => setManualRole(e.target.value)}
                    placeholder="ตำแหน่ง"
                    className="w-24 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 cursor-pointer"
              >
                <i className="fa-solid fa-plus"></i>
                <span>เพิ่มรายชื่อ</span>
              </button>
            </form>
          )}

          {/* Preview Staging Table */}
          {previewRows.length > 0 && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-slate-900">
                  ตัวอย่างข้อมูลที่เตรียมนำเข้า ({previewRows.filter((r) => r.valid).length} ถูกต้อง / {previewRows.filter((r) => !r.valid).length} ไม่ถูกต้อง)
                </p>
                <button
                  type="button"
                  onClick={() => void handleConfirmImport()}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <i className="fa-solid fa-check"></i>
                  <span>ยืนยันนำเข้ารายชื่อที่ถูกต้อง</span>
                </button>
              </div>
              <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2 text-left">ชื่อ-นามสกุล</th>
                      <th className="px-3 py-2 text-left">อีเมล</th>
                      <th className="px-3 py-2 text-left">แผนก</th>
                      <th className="px-3 py-2 text-left">ผลการตรวจสอบ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewRows.map((row, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2 font-medium text-slate-800">
                          {row.name}
                        </td>
                        <td className="px-3 py-2 font-mono">{row.email}</td>
                        <td className="px-3 py-2">
                          {getDepartmentLabel(row.department)}
                        </td>
                        <td className="px-3 py-2">
                          {row.valid ? (
                            <span className="text-emerald-700 font-semibold">
                              <i className="fa-solid fa-circle-check mr-1"></i>
                              พร้อมนำเข้า
                            </span>
                          ) : (
                            <span className="text-rose-600 font-semibold">
                              <i className="fa-solid fa-circle-xmark mr-1"></i>
                              {row.reason}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Existing Recipient Directory */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <i className="fa-solid fa-address-book text-sky-600"></i>
              <span>บัญชีรายชื่ออีเมลเป้าหมายทั้งหมด ({recipients.length} รายชื่อ)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              รายชื่อเหล่านี้จะถูกนำไปใช้เมื่อสร้างหรือเริ่มจำลองแคมเปญทดสอบ
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อ, อีเมล..."
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
            />
            <select
              value={deptFilter}
              onChange={(e) =>
                setDeptFilter(e.target.value as Department | "all")
              }
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
            >
              <option value="all">ทุกแผนก ({availableDepartments.length})</option>
              {availableDepartments.map((d) => (
                <option key={d} value={d}>
                  {getDepartmentLabel(d)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 text-left font-semibold">รหัส / ชื่อพนักงาน</th>
                <th className="px-5 py-3 text-left font-semibold">อีเมลสำหรับทดสอบ</th>
                <th className="px-5 py-3 text-left font-semibold">แผนก</th>
                <th className="px-5 py-3 text-left font-semibold">แหล่งที่มา</th>
                <th className="px-5 py-3 text-right font-semibold">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecipients.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3">
                    <p className="font-semibold text-slate-900">{r.name}</p>
                    <p className="text-xs text-slate-500">
                      {r.employeeCode} · {r.role}
                    </p>
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-slate-700">
                    {r.email}
                  </td>
                  <td className="px-5 py-3 text-slate-700">
                    {getDepartmentLabel(r.department)}
                  </td>
                  <td className="px-5 py-3">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 uppercase">
                      {r.source}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    {canImport && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteRecipient(r.id, r.email)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        <i className="fa-solid fa-trash-can"></i>
                        <span>ลบ</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
