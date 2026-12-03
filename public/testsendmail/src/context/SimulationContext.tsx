"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  SEED_CAMPAIGNS,
  SEED_RECIPIENTS,
  SEED_TELEMETRY,
  SEED_TEMPLATES,
} from "@/data/seedData";
import {
  ALL_DEPARTMENTS,
  Campaign,
  CoreDepartment,
  Department,
  EmployeeTelemetry,
  ImportedRecipient,
  PhishingTemplate,
  SimulationStatus,
  UnopenedEmailLog,
  matchesTargetDepartments,
} from "@/types/simulation";
import {
  clearUnopenedLogsApi,
  clearWorkerEvents,
  fetchUnopenedLogs,
  fetchWorkerEvents,
  type EmailRecipientTarget,
  type ExternalTrackingEvent,
} from "@/lib/emailSender";

interface SimulationStore {
  templates: PhishingTemplate[];
  campaigns: Campaign[];
  telemetry: EmployeeTelemetry[];
  recipients: ImportedRecipient[];
  unopenedLogs: UnopenedEmailLog[];
  isHydrated: boolean;
  addTemplate: (
    template: Omit<PhishingTemplate, "id" | "isCustom">
  ) => PhishingTemplate;
  updateTemplate: (
    templateId: string,
    patch: Omit<PhishingTemplate, "id" | "isCustom">
  ) => void;
  deleteTemplate: (templateId: string) => void;
  createCampaign: (
    campaign: Omit<Campaign, "id" | "createdAt" | "status">
  ) => Campaign;
  updateCampaignOpenWindow: (
    campaignId: string,
    openWindowHours?: number
  ) => void;
  deleteCampaign: (campaignId: string) => void;
  importRecipients: (
    items: Omit<ImportedRecipient, "id" | "importedAt">[],
    assignCampaignId?: string
  ) => { addedCount: number; telemetryCreatedCount: number };
  removeRecipient: (recipientId: string) => void;
  launchCampaignSimulation: (campaignId: string) => number;
  simulateActivityTick: (campaignId: string) => number;
  updateTelemetryStatus: (
    recordId: string,
    status: SimulationStatus
  ) => void;
  assignTraining: (recordId: string) => void;
  completeTraining: (recordId: string, quizScore: number) => void;
  recordSentEmailTargets: (
    campaignId: string,
    targets: EmailRecipientTarget[],
    openWindowHours?: number
  ) => number;
  upsertTelemetryInteraction: (input: {
    campaignId: string;
    recordId?: string;
    email?: string;
    name?: string;
    employeeCode?: string;
    department?: Department;
    role?: string;
    status: SimulationStatus;
    quizScore?: number;
    trainingCompleted?: boolean;
  }) => string;
  syncExternalTrackingEvents: (events: ExternalTrackingEvent[]) => number;
  syncUnopenedLogs: (logs: UnopenedEmailLog[]) => void;
  evaluateExpiredOpenWindows: () => number;
  clearUnopenedLogs: (campaignId?: string, logId?: string) => void;
  removeTelemetryRecord: (recordId: string) => void;
  clearTelemetry: (campaignId?: string) => void;
  resetDemoData: () => void;
}

const STORAGE_KEY = "phishguard_sim_state_v3";

const STATUS_RANK: Record<SimulationStatus, number> = {
  not_opened: 0,
  unopened_expired: 1,
  opened: 2,
  clicked: 3,
  form_interacted: 4,
  reported: 5,
};

function isOpenedStatus(status: SimulationStatus): boolean {
  return status !== "not_opened" && status !== "unopened_expired";
}

function mergeUnopenedLogList(
  prev: UnopenedEmailLog[],
  incoming: UnopenedEmailLog[]
): UnopenedEmailLog[] {
  if (incoming.length === 0) return prev;
  const map = new Map<string, UnopenedEmailLog>();
  for (const log of prev) {
    const key = `${log.campaignId}::${log.recordId}::${log.email.toLowerCase()}`;
    map.set(key, log);
  }
  for (const log of incoming) {
    const key = `${log.campaignId}::${log.recordId}::${log.email.toLowerCase()}`;
    map.set(key, log);
  }
  return Array.from(map.values()).sort((a, b) =>
    b.loggedAt.localeCompare(a.loggedAt)
  );
}

function nowFormatted(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function mergeExternalEvents(
  prev: EmployeeTelemetry[],
  events: ExternalTrackingEvent[],
  ts: string
): { next: EmployeeTelemetry[]; applied: number } {
  if (events.length === 0) return { next: prev, applied: 0 };

  const next = [...prev];
  let applied = 0;

  for (const ev of events) {
    if (!ev.campaignId) continue;
    const lowerEmail = ev.email?.trim().toLowerCase();
    const idx = next.findIndex(
      (r) =>
        (ev.recordId && r.id === ev.recordId) ||
        (lowerEmail &&
          r.campaignId === ev.campaignId &&
          r.email.toLowerCase() === lowerEmail)
    );

    const needsTraining =
      ev.status === "clicked" || ev.status === "form_interacted";

    if (idx >= 0) {
      const cur = next[idx];
      const nextStatus =
        STATUS_RANK[ev.status] > STATUS_RANK[cur.status]
          ? ev.status
          : cur.status;
      const changed =
        cur.status !== nextStatus ||
        (Boolean(ev.sentAt) && !cur.sentAt) ||
        (Boolean(ev.openDeadlineAt) && !cur.openDeadlineAt) ||
        (Boolean(ev.trainingCompleted) && !cur.trainingCompleted);

      if (changed) {
        applied += 1;
        next[idx] = {
          ...cur,
          status: nextStatus,
          sentAt: cur.sentAt ?? ev.sentAt,
          openDeadlineAt: cur.openDeadlineAt ?? ev.openDeadlineAt,
          unopenedLoggedAt:
            nextStatus === "unopened_expired"
              ? cur.unopenedLoggedAt ?? ts
              : cur.unopenedLoggedAt,
          openedAt: isOpenedStatus(nextStatus)
            ? cur.openedAt ?? ts
            : cur.openedAt,
          clickedAt:
            nextStatus === "clicked" || nextStatus === "form_interacted"
              ? cur.clickedAt ?? ts
              : cur.clickedAt,
          formInteractedAt:
            nextStatus === "form_interacted"
              ? cur.formInteractedAt ?? ts
              : cur.formInteractedAt,
          reportedAt:
            nextStatus === "reported" ? cur.reportedAt ?? ts : cur.reportedAt,
          trainingAssigned:
            needsTraining || Boolean(ev.trainingCompleted)
              ? true
              : cur.trainingAssigned,
          trainingCompleted: ev.trainingCompleted
            ? true
            : cur.trainingCompleted,
          quizScore:
            ev.quizScore !== undefined ? ev.quizScore : cur.quizScore,
          trainingCompletedAt: ev.trainingCompleted
            ? cur.trainingCompletedAt ?? ts
            : cur.trainingCompletedAt,
        };
      }
    } else if (ev.email || ev.name) {
      applied += 1;
      next.unshift({
        id: ev.recordId || `emp-sync-${Date.now()}-${applied}`,
        employeeCode: ev.employeeCode || "EXT-MAIL",
        name: ev.name || ev.email,
        email: ev.email || "-",
        department: ev.department || "Operations",
        role: "Staff",
        campaignId: ev.campaignId,
        status: ev.status,
        sentAt: ev.sentAt,
        openDeadlineAt: ev.openDeadlineAt,
        unopenedLoggedAt: ev.status === "unopened_expired" ? ts : undefined,
        openedAt: isOpenedStatus(ev.status) ? ts : undefined,
        clickedAt:
          ev.status === "clicked" || ev.status === "form_interacted"
            ? ts
            : undefined,
        formInteractedAt: ev.status === "form_interacted" ? ts : undefined,
        reportedAt: ev.status === "reported" ? ts : undefined,
        trainingAssigned: needsTraining || Boolean(ev.trainingCompleted),
        trainingCompleted: Boolean(ev.trainingCompleted),
        quizScore: ev.quizScore,
        trainingCompletedAt: ev.trainingCompleted ? ts : undefined,
      });
    }
  }

  return { next, applied };
}

const SimulationContext = createContext<SimulationStore | undefined>(undefined);

export function SimulationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [templates, setTemplates] =
    useState<PhishingTemplate[]>(SEED_TEMPLATES);
  const [campaigns, setCampaigns] = useState<Campaign[]>(SEED_CAMPAIGNS);
  const [telemetry, setTelemetry] =
    useState<EmployeeTelemetry[]>(SEED_TELEMETRY);
  const [recipients, setRecipients] =
    useState<ImportedRecipient[]>(SEED_RECIPIENTS);
  const [unopenedLogs, setUnopenedLogs] = useState<UnopenedEmailLog[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);
  const telemetryRef = useRef<EmployeeTelemetry[]>(SEED_TELEMETRY);
  const lastSyncMsRef = useRef<number>(0);

  useEffect(() => {
    telemetryRef.current = telemetry;
  }, [telemetry]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as {
            templates?: PhishingTemplate[];
            campaigns?: Campaign[];
            telemetry?: EmployeeTelemetry[];
            recipients?: ImportedRecipient[];
            unopenedLogs?: UnopenedEmailLog[];
          };
          if (Array.isArray(parsed.templates)) {
            setTemplates(parsed.templates);
          }
          if (Array.isArray(parsed.campaigns)) {
            setCampaigns(parsed.campaigns);
          }
          if (Array.isArray(parsed.telemetry)) {
            setTelemetry(parsed.telemetry);
          }
          if (Array.isArray(parsed.recipients)) {
            const seedDeptById = new Map(
              SEED_RECIPIENTS.map((r) => [r.id, r.department])
            );
            const legacyBuckets = new Set<string>(ALL_DEPARTMENTS);
            setRecipients(
              parsed.recipients.map((r) => {
                const updatedSeedDept = seedDeptById.get(r.id);
                if (
                  updatedSeedDept &&
                  legacyBuckets.has(r.department as CoreDepartment)
                ) {
                  return { ...r, department: updatedSeedDept };
                }
                return r;
              })
            );
          }
          if (Array.isArray(parsed.unopenedLogs)) {
            setUnopenedLogs(parsed.unopenedLogs);
          }
        }
      } catch {
        // Fall back silently to default seed data if localStorage is unavailable or malformed
      } finally {
        if (!cancelled) {
          setIsHydrated(true);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          templates,
          campaigns,
          telemetry,
          recipients,
          unopenedLogs,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [templates, campaigns, telemetry, recipients, unopenedLogs, isHydrated]);

  const addTemplate = (
    input: Omit<PhishingTemplate, "id" | "isCustom">
  ): PhishingTemplate => {
    const created: PhishingTemplate = {
      ...input,
      id: `tpl-custom-${Date.now()}`,
      isCustom: true,
    };
    setTemplates((prev) => [created, ...prev]);
    return created;
  };

  const updateTemplate = (
    templateId: string,
    patch: Omit<PhishingTemplate, "id" | "isCustom">
  ) => {
    setTemplates((prev) =>
      prev.map((t) =>
        t.id === templateId ? { ...t, ...patch, id: t.id, isCustom: true } : t
      )
    );
  };

  const deleteTemplate = (templateId: string) => {
    setTemplates((prev) => prev.filter((t) => t.id !== templateId));
  };

  const createCampaign = (
    input: Omit<Campaign, "id" | "createdAt" | "status">
  ): Campaign => {
    const today = new Date().toISOString().slice(0, 10);
    const created: Campaign = {
      ...input,
      id: `cmp-${Date.now()}`,
      createdAt: today,
      status: "Draft",
    };
    setCampaigns((prev) => [created, ...prev]);
    return created;
  };

  const updateCampaignOpenWindow = (
    campaignId: string,
    openWindowHours?: number
  ) => {
    setCampaigns((prev) =>
      prev.map((c) =>
        c.id === campaignId ? { ...c, openWindowHours } : c
      )
    );
  };

  const deleteCampaign = (campaignId: string) => {
    setCampaigns((prev) => prev.filter((c) => c.id !== campaignId));
    setTelemetry((prev) => prev.filter((t) => t.campaignId !== campaignId));
    setUnopenedLogs((prev) => prev.filter((l) => l.campaignId !== campaignId));
    setRecipients((prev) =>
      prev.map((r) =>
        r.assignedCampaignId === campaignId
          ? { ...r, assignedCampaignId: undefined }
          : r
      )
    );
  };

  const importRecipients = (
    items: Omit<ImportedRecipient, "id" | "importedAt">[],
    assignCampaignId?: string
  ): { addedCount: number; telemetryCreatedCount: number } => {
    const today = new Date().toISOString().slice(0, 10);
    const existingEmails = new Set(
      recipients.map((r) => r.email.toLowerCase())
    );
    const newRecipients: ImportedRecipient[] = [];

    items.forEach((item, idx) => {
      const lowerEmail = item.email.trim().toLowerCase();
      if (!lowerEmail || existingEmails.has(lowerEmail)) return;
      existingEmails.add(lowerEmail);
      newRecipients.push({
        ...item,
        email: item.email.trim(),
        employeeCode:
          item.employeeCode.trim() || `IMP-${recipients.length + idx + 101}`,
        id: `rec-imp-${Date.now()}-${idx}`,
        importedAt: today,
        assignedCampaignId: assignCampaignId || item.assignedCampaignId,
      });
    });

    if (newRecipients.length > 0) {
      setRecipients((prev) => [...newRecipients, ...prev]);
    }

    let telemetryCreatedCount = 0;
    if (assignCampaignId) {
      const existingCampaignEmails = new Set(
        telemetry
          .filter((t) => t.campaignId === assignCampaignId)
          .map((t) => t.email.toLowerCase())
      );

      const candidateItems = items.filter(
        (item) =>
          item.email.trim() &&
          !existingCampaignEmails.has(item.email.trim().toLowerCase())
      );

      if (candidateItems.length > 0) {
        const newTelemetry: EmployeeTelemetry[] = candidateItems.map(
          (item, idx) => ({
            id: `emp-imp-${assignCampaignId}-${Date.now()}-${idx}`,
            employeeCode: item.employeeCode.trim() || `IMP-${idx + 101}`,
            name: item.name.trim(),
            email: item.email.trim(),
            department: item.department,
            role: item.role.trim() || "Staff",
            campaignId: assignCampaignId,
            status: "not_opened",
            trainingAssigned: false,
            trainingCompleted: false,
          })
        );
        telemetryCreatedCount = newTelemetry.length;
        setTelemetry((prev) => [...newTelemetry, ...prev]);
      }
    }

    return {
      addedCount: newRecipients.length,
      telemetryCreatedCount,
    };
  };

  const removeRecipient = (recipientId: string) => {
    setRecipients((prev) => prev.filter((r) => r.id !== recipientId));
  };

  const launchCampaignSimulation = (campaignId: string): number => {
    const targetCampaign = campaigns.find((c) => c.id === campaignId);
    if (!targetCampaign) return 0;

    const existingForCampaign = telemetry.filter(
      (t) => t.campaignId === campaignId
    );
    const ts = nowFormatted();
    const statuses: SimulationStatus[] = [
      "reported",
      "opened",
      "clicked",
      "form_interacted",
      "not_opened",
      "reported",
      "opened",
    ];

    let generatedCount = 0;

    if (existingForCampaign.length === 0) {
      const targetStaff = recipients.filter(
        (s) =>
          matchesTargetDepartments(s.department, targetCampaign.targetDepartments) ||
          s.assignedCampaignId === campaignId
      );

      const newRecords: EmployeeTelemetry[] = targetStaff.map((staff, idx) => {
        const status = statuses[idx % statuses.length];
        const needsTraining =
          status === "clicked" || status === "form_interacted";
        const sentIso = new Date().toISOString();
        const openDeadlineIso =
          targetCampaign.openWindowHours && targetCampaign.openWindowHours > 0
            ? new Date(
                Date.now() + targetCampaign.openWindowHours * 3600_000
              ).toISOString()
            : undefined;

        return {
          id: `emp-sim-${campaignId}-${idx}-${Date.now()}`,
          employeeCode: staff.employeeCode,
          name: staff.name,
          email: staff.email,
          department: staff.department,
          role: staff.role,
          campaignId,
          status,
          sentAt: sentIso,
          openDeadlineAt: openDeadlineIso,
          openedAt: isOpenedStatus(status) ? ts : undefined,
          clickedAt:
            status === "clicked" || status === "form_interacted"
              ? ts
              : undefined,
          formInteractedAt: status === "form_interacted" ? ts : undefined,
          reportedAt: status === "reported" ? ts : undefined,
          trainingAssigned: needsTraining,
          trainingCompleted: status === "reported",
          quizScore: status === "reported" ? 100 : undefined,
          trainingCompletedAt: status === "reported" ? ts : undefined,
        };
      });

      generatedCount = newRecords.length;
      setTelemetry((prev) => [...newRecords, ...prev]);
    }

    setCampaigns((prev) =>
      prev.map((c) =>
        c.id === campaignId ? { ...c, status: "Active" } : c
      )
    );

    return generatedCount;
  };

  const simulateActivityTick = (campaignId: string): number => {
    const ts = nowFormatted();
    let updatedCount = 0;

    setTelemetry((prev) =>
      prev.map((record) => {
        if (record.campaignId !== campaignId) return record;
        if (record.status === "not_opened") {
          updatedCount += 1;
          return {
            ...record,
            status: "opened",
            openedAt: ts,
          };
        }
        if (record.status === "opened" && updatedCount < 2) {
          updatedCount += 1;
          const nextStatus: SimulationStatus =
            updatedCount % 2 === 0 ? "reported" : "clicked";
          return {
            ...record,
            status: nextStatus,
            clickedAt: nextStatus === "clicked" ? ts : record.clickedAt,
            reportedAt: nextStatus === "reported" ? ts : record.reportedAt,
            trainingAssigned:
              nextStatus === "clicked" ? true : record.trainingAssigned,
          };
        }
        return record;
      })
    );

    return updatedCount;
  };

  const updateTelemetryStatus = (
    recordId: string,
    status: SimulationStatus
  ) => {
    const ts = nowFormatted();
    setTelemetry((prev) =>
      prev.map((r) => {
        if (r.id !== recordId) return r;
        const needsTraining =
          status === "clicked" || status === "form_interacted";
        return {
          ...r,
          status,
          unopenedLoggedAt:
            status === "unopened_expired" ? r.unopenedLoggedAt ?? ts : r.unopenedLoggedAt,
          openedAt: isOpenedStatus(status) ? r.openedAt ?? ts : undefined,
          clickedAt:
            status === "clicked" || status === "form_interacted"
              ? r.clickedAt ?? ts
              : r.clickedAt,
          formInteractedAt:
            status === "form_interacted" ? ts : r.formInteractedAt,
          reportedAt: status === "reported" ? ts : r.reportedAt,
          trainingAssigned: needsTraining ? true : r.trainingAssigned,
        };
      })
    );
  };

  const assignTraining = (recordId: string) => {
    setTelemetry((prev) =>
      prev.map((r) =>
        r.id === recordId ? { ...r, trainingAssigned: true } : r
      )
    );
  };

  const completeTraining = (recordId: string, quizScore: number) => {
    const ts = nowFormatted();
    setTelemetry((prev) =>
      prev.map((r) =>
        r.id === recordId
          ? {
              ...r,
              trainingAssigned: true,
              trainingCompleted: true,
              quizScore,
              trainingCompletedAt: ts,
            }
          : r
      )
    );
  };

  const recordSentEmailTargets = (
    campaignId: string,
    targets: EmailRecipientTarget[],
    openWindowHours?: number
  ): number => {
    const targetCampaign = campaigns.find((c) => c.id === campaignId);
    const effectiveHours =
      openWindowHours !== undefined
        ? openWindowHours
        : targetCampaign?.openWindowHours;
    const nowMs = Date.now();
    const defaultSentIso = new Date(nowMs).toISOString();
    const defaultDeadlineIso =
      effectiveHours && effectiveHours > 0
        ? new Date(nowMs + effectiveHours * 3600_000).toISOString()
        : undefined;

    const existingEmails = new Set(
      telemetry
        .filter((t) => t.campaignId === campaignId)
        .map((t) => t.email.toLowerCase())
    );

    const updatesByEmail = new Map<
      string,
      { sentAt?: string; openDeadlineAt?: string }
    >();
    const newRecords: EmployeeTelemetry[] = [];

    for (const target of targets) {
      const lower = target.email.trim().toLowerCase();
      if (!lower) continue;
      const sentAt = target.sentAt ?? defaultSentIso;
      const openDeadlineAt = target.openDeadlineAt ?? defaultDeadlineIso;

      if (existingEmails.has(lower)) {
        updatesByEmail.set(lower, { sentAt, openDeadlineAt });
        continue;
      }
      existingEmails.add(lower);
      newRecords.push({
        id: target.id,
        employeeCode: target.employeeCode || "EXT",
        name: target.name,
        email: target.email.trim(),
        department: target.department,
        role: target.role || "Staff",
        campaignId,
        status: "not_opened",
        sentAt,
        openDeadlineAt,
        trainingAssigned: false,
        trainingCompleted: false,
      });
    }

    if (newRecords.length > 0 || updatesByEmail.size > 0) {
      setTelemetry((prev) => [
        ...newRecords,
        ...prev.map((r) => {
          if (r.campaignId !== campaignId) return r;
          const upd = updatesByEmail.get(r.email.toLowerCase());
          if (!upd) return r;
          if (r.status !== "not_opened" && r.status !== "unopened_expired") {
            return r;
          }
          return {
            ...r,
            status: "not_opened" as const,
            sentAt: upd.sentAt ?? r.sentAt,
            openDeadlineAt: upd.openDeadlineAt ?? r.openDeadlineAt,
          };
        }),
      ]);
    }

    setCampaigns((prev) =>
      prev.map((c) => {
        if (c.id !== campaignId) return c;
        return {
          ...c,
          status: c.status === "Draft" ? "Active" : c.status,
          openWindowHours:
            openWindowHours !== undefined ? openWindowHours : c.openWindowHours,
        };
      })
    );

    return newRecords.length;
  };

  const upsertTelemetryInteraction = (input: {
    campaignId: string;
    recordId?: string;
    email?: string;
    name?: string;
    employeeCode?: string;
    department?: Department;
    role?: string;
    status: SimulationStatus;
    quizScore?: number;
    trainingCompleted?: boolean;
  }): string => {
    const ts = nowFormatted();
    const lowerEmail = input.email?.trim().toLowerCase();
    const matchExisting = telemetry.find(
      (r) =>
        (input.recordId && r.id === input.recordId) ||
        (lowerEmail &&
          r.campaignId === input.campaignId &&
          r.email.toLowerCase() === lowerEmail)
    );

    const resolvedId =
      matchExisting?.id ||
      input.recordId ||
      `emp-live-${input.campaignId}-${Date.now()}`;

    const needsTraining =
      input.status === "clicked" || input.status === "form_interacted";

    if (matchExisting) {
      setTelemetry((prev) =>
        prev.map((r) => {
          if (r.id !== matchExisting.id) return r;
          const nextStatus =
            r.status === "reported" ||
            (r.status === "form_interacted" && input.status === "clicked")
              ? r.status
              : input.status;
          return {
            ...r,
            status: nextStatus,
            openedAt: r.openedAt ?? ts,
            clickedAt:
              nextStatus === "clicked" || nextStatus === "form_interacted"
                ? r.clickedAt ?? ts
                : r.clickedAt,
            formInteractedAt:
              nextStatus === "form_interacted"
                ? r.formInteractedAt ?? ts
                : r.formInteractedAt,
            reportedAt:
              nextStatus === "reported" ? r.reportedAt ?? ts : r.reportedAt,
            trainingAssigned: needsTraining ? true : r.trainingAssigned,
            trainingCompleted: input.trainingCompleted
              ? true
              : r.trainingCompleted,
            quizScore:
              input.quizScore !== undefined ? input.quizScore : r.quizScore,
            trainingCompletedAt: input.trainingCompleted
              ? r.trainingCompletedAt ?? ts
              : r.trainingCompletedAt,
          };
        })
      );
      return resolvedId;
    }

    const newRecord: EmployeeTelemetry = {
      id: resolvedId,
      employeeCode: input.employeeCode || "EXT-LIVE",
      name: input.name || input.email || "พนักงาน",
      email: input.email || "-",
      department: input.department || "Operations",
      role: input.role || "Staff",
      campaignId: input.campaignId,
      status: input.status,
      openedAt: ts,
      clickedAt:
        input.status === "clicked" || input.status === "form_interacted"
          ? ts
          : undefined,
      formInteractedAt: input.status === "form_interacted" ? ts : undefined,
      reportedAt: input.status === "reported" ? ts : undefined,
      trainingAssigned: needsTraining || Boolean(input.trainingCompleted),
      trainingCompleted: Boolean(input.trainingCompleted),
      quizScore: input.quizScore,
      trainingCompletedAt: input.trainingCompleted ? ts : undefined,
    };

    setTelemetry((prev) => [newRecord, ...prev]);
    return resolvedId;
  };

  const syncExternalTrackingEvents = useCallback(
    (events: ExternalTrackingEvent[]): number => {
      if (events.length === 0) return 0;
      const ts = nowFormatted();
      const { applied } = mergeExternalEvents(telemetryRef.current, events, ts);
      setTelemetry((prev) => mergeExternalEvents(prev, events, ts).next);
      return applied;
    },
    []
  );

  const syncUnopenedLogs = useCallback((logs: UnopenedEmailLog[]) => {
    if (logs.length === 0) return;
    setUnopenedLogs((prev) => mergeUnopenedLogList(prev, logs));
  }, []);

  const evaluateExpiredOpenWindows = useCallback((): number => {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const ts = nowFormatted();
    const expiredRecords = telemetryRef.current.filter(
      (r) =>
        r.status === "not_opened" &&
        Boolean(r.openDeadlineAt) &&
        Date.parse(r.openDeadlineAt!) <= nowMs
    );
    if (expiredRecords.length === 0) return 0;

    const expiredIds = new Set(expiredRecords.map((r) => r.id));
    setTelemetry((prev) =>
      prev.map((r) =>
        expiredIds.has(r.id) && r.status === "not_opened"
          ? {
              ...r,
              status: "unopened_expired",
              unopenedLoggedAt: r.unopenedLoggedAt ?? ts,
            }
          : r
      )
    );

    const newLogs: UnopenedEmailLog[] = expiredRecords.map((r) => ({
      id: `local-unopened-${r.id}`,
      campaignId: r.campaignId,
      recordId: r.id,
      email: r.email,
      name: r.name,
      employeeCode: r.employeeCode,
      department: r.department,
      sentAt: r.sentAt || nowIso,
      deadlineAt: r.openDeadlineAt || nowIso,
      loggedAt: nowIso,
      status: "unopened_expired",
    }));

    setUnopenedLogs((prev) => mergeUnopenedLogList(prev, newLogs));
    return expiredRecords.length;
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    let cancelled = false;

    const pullServerEvents = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastSyncMsRef.current < 3000) return;
      lastSyncMsRef.current = now;
      evaluateExpiredOpenWindows();
      const [eventsRes, logsRes] = await Promise.all([
        fetchWorkerEvents(),
        fetchUnopenedLogs(),
      ]);
      if (cancelled) return;
      if (eventsRes.ok && eventsRes.events.length > 0) {
        syncExternalTrackingEvents(eventsRes.events);
      }
      if (logsRes.ok && logsRes.logs.length > 0) {
        syncUnopenedLogs(logsRes.logs);
      }
    };

    void pullServerEvents(true);

    const intervalId = window.setInterval(() => {
      evaluateExpiredOpenWindows();
    }, 60_000);

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void pullServerEvents(false);
      }
    };

    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [
    isHydrated,
    syncExternalTrackingEvents,
    syncUnopenedLogs,
    evaluateExpiredOpenWindows,
  ]);

  const clearUnopenedLogs = (campaignId?: string, logId?: string) => {
    if (logId) {
      setUnopenedLogs((prev) => prev.filter((l) => l.id !== logId));
      void clearUnopenedLogsApi({ id: logId });
      return;
    }
    if (campaignId) {
      setUnopenedLogs((prev) =>
        prev.filter((l) => l.campaignId !== campaignId)
      );
      void clearUnopenedLogsApi({ campaignId });
      return;
    }
    setUnopenedLogs([]);
    void clearUnopenedLogsApi();
  };

  const removeTelemetryRecord = (recordId: string) => {
    setTelemetry((prev) => prev.filter((r) => r.id !== recordId));
    setUnopenedLogs((prev) => prev.filter((l) => l.recordId !== recordId));
    void clearWorkerEvents({ recordId });
  };

  const clearTelemetry = (campaignId?: string) => {
    if (campaignId) {
      setTelemetry((prev) => prev.filter((t) => t.campaignId !== campaignId));
      setUnopenedLogs((prev) =>
        prev.filter((l) => l.campaignId !== campaignId)
      );
      void clearWorkerEvents({ campaignId });
      return;
    }
    setTelemetry([]);
    setUnopenedLogs([]);
    void clearWorkerEvents();
  };

  const resetDemoData = () => {
    setTemplates(SEED_TEMPLATES);
    setCampaigns(SEED_CAMPAIGNS);
    setTelemetry(SEED_TELEMETRY);
    setRecipients(SEED_RECIPIENTS);
    setUnopenedLogs([]);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  return (
    <SimulationContext.Provider
      value={{
        templates,
        campaigns,
        telemetry,
        recipients,
        unopenedLogs,
        isHydrated,
        addTemplate,
        updateTemplate,
        deleteTemplate,
        createCampaign,
        updateCampaignOpenWindow,
        deleteCampaign,
        importRecipients,
        removeRecipient,
        launchCampaignSimulation,
        simulateActivityTick,
        updateTelemetryStatus,
        assignTraining,
        completeTraining,
        recordSentEmailTargets,
        upsertTelemetryInteraction,
        syncExternalTrackingEvents,
        syncUnopenedLogs,
        evaluateExpiredOpenWindows,
        clearUnopenedLogs,
        removeTelemetryRecord,
        clearTelemetry,
        resetDemoData,
      }}
    >
      {children}
    </SimulationContext.Provider>
  );
}

export function useSimulation() {
  const ctx = useContext(SimulationContext);
  if (!ctx) {
    throw new Error("useSimulation must be used within SimulationProvider");
  }
  return ctx;
}
