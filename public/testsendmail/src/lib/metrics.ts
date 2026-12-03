import {
  ALL_DEPARTMENTS,
  Campaign,
  Department,
  DepartmentMetrics,
  EmployeeTelemetry,
  OverallMetrics,
  PhishingTemplate,
  STATUS_LABELS,
  getDepartmentLabel,
} from "@/types/simulation";

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

export function calculateOverallMetrics(
  records: EmployeeTelemetry[]
): OverallMetrics {
  const totalTargets = records.length;
  const unopenedExpiredCount = records.filter(
    (r) => r.status === "unopened_expired"
  ).length;
  const openedCount = records.filter(
    (r) => r.status !== "not_opened" && r.status !== "unopened_expired"
  ).length;
  const clickedCount = records.filter(
    (r) => r.status === "clicked" || r.status === "form_interacted"
  ).length;
  const formInteractedCount = records.filter(
    (r) => r.status === "form_interacted"
  ).length;
  const reportedCount = records.filter((r) => r.status === "reported").length;
  const trainingAssignedCount = records.filter(
    (r) => r.trainingAssigned
  ).length;
  const trainingCompletedCount = records.filter(
    (r) => r.trainingCompleted
  ).length;

  const openRate = pct(openedCount, totalTargets);
  const clickRate = pct(clickedCount, totalTargets);
  const formRate = pct(formInteractedCount, totalTargets);
  const reportRate = pct(reportedCount, totalTargets);
  const trainingRate = pct(trainingCompletedCount, totalTargets);

  // Awareness readiness score rewards reporting & completed training and penalizes clicks/form interactions
  const rawScore =
    totalTargets === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            100,
            Math.round(
              60 + reportRate * 0.4 + trainingRate * 0.2 - clickRate * 0.45 - formRate * 0.65
            )
          )
        );

  return {
    totalTargets,
    unopenedExpiredCount,
    openedCount,
    clickedCount,
    formInteractedCount,
    reportedCount,
    trainingAssignedCount,
    trainingCompletedCount,
    openRate,
    clickRate,
    formRate,
    reportRate,
    trainingRate,
    awarenessScore: rawScore,
  };
}

export function calculateDepartmentMetrics(
  records: EmployeeTelemetry[]
): DepartmentMetrics[] {
  const orderedDepartments: Department[] = [...ALL_DEPARTMENTS];
  for (const r of records) {
    if (r.department && !orderedDepartments.includes(r.department)) {
      orderedDepartments.push(r.department);
    }
  }

  return orderedDepartments
    .map((dept: Department) => {
      const deptRecords = records.filter((r) => r.department === dept);
      const m = calculateOverallMetrics(deptRecords);
      let riskLevel: "Low" | "Medium" | "High" = "Low";
      if (m.formRate >= 15 || m.clickRate >= 35) {
        riskLevel = "High";
      } else if (m.clickRate >= 18 || m.reportRate < 25) {
        riskLevel = "Medium";
      }

      return {
        department: dept,
        label: getDepartmentLabel(dept),
        totalTargets: m.totalTargets,
        openedCount: m.openedCount,
        clickedCount: m.clickedCount,
        formInteractedCount: m.formInteractedCount,
        reportedCount: m.reportedCount,
        trainingAssignedCount: m.trainingAssignedCount,
        trainingCompletedCount: m.trainingCompletedCount,
        openRate: m.openRate,
        clickRate: m.clickRate,
        formRate: m.formRate,
        reportRate: m.reportRate,
        trainingRate: m.trainingRate,
        riskLevel,
      };
    })
    .filter((d) => d.totalTargets > 0);
}

export function buildComplianceCsv(
  records: EmployeeTelemetry[],
  campaigns: Campaign[],
  templates: PhishingTemplate[]
): string {
  const campaignMap = new Map(campaigns.map((c) => [c.id, c.name]));
  const templateMap = new Map(
    campaigns.map((c) => [
      c.id,
      templates.find((t) => t.id === c.templateId)?.title ?? "-",
    ])
  );

  const headers = [
    "รหัสพนักงาน",
    "ชื่อ-นามสกุล",
    "แผนก",
    "ตำแหน่ง",
    "แคมเปญทดสอบ",
    "สถานการณ์จำลอง",
    "สถานะพฤติกรรม",
    "มอบหมายอบรม",
    "สถานะการอบรม",
    "คะแนนแบบทดสอบ (%)",
    "วันที่ผ่านอบรม",
  ];

  const rows = records.map((r) => [
    r.employeeCode,
    r.name,
    getDepartmentLabel(r.department),
    r.role,
    campaignMap.get(r.campaignId) ?? r.campaignId,
    templateMap.get(r.campaignId) ?? "-",
    STATUS_LABELS[r.status],
    r.trainingAssigned ? "มอบหมายแล้ว" : "ปกติ",
    r.trainingCompleted ? "ผ่านการอบรม" : "ยังไม่ผ่าน",
    r.quizScore !== undefined ? String(r.quizScore) : "-",
    r.trainingCompletedAt ?? "-",
  ]);

  const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;

  return (
    "\uFEFF" +
    [headers, ...rows].map((row) => row.map(escapeCsv).join(",")).join("\n")
  );
}
