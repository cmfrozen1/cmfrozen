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
import {
  type AppStateKey,
  fetchRemoteAppState,
  saveRemoteAppState,
} from "@/lib/stateSync";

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
  ) => Promise<number>;
  refreshRemoteState: (force?: boolean) => Promise<void>;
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

function parseTimestampMs(value?: string): number {
  if (!value) return Number.NaN;
  const trimmed = value.trim();
  if (!trimmed) return Number.NaN;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(trimmed)
    ? trimmed.replace(" ", "T")
    : trimmed;
  return Date.parse(normalized);
}

function getLatestInteractionMs(record: EmployeeTelemetry): number {
  const candidates = [
    parseTimestampMs(record.unopenedLoggedAt),
    parseTimestampMs(record.openedAt),
    parseTimestampMs(record.clickedAt),
    parseTimestampMs(record.formInteractedAt),
    parseTimestampMs(record.reportedAt),
    parseTimestampMs(record.trainingCompletedAt),
  ].filter((ms) => !Number.isNaN(ms));
  return candidates.length > 0 ? Math.max(...candidates) : Number.NaN;
}

function mergeExternalEvents(
  prev: EmployeeTelemetry[],
  events: ExternalTrackingEvent[],
  ts: string
): { next: EmployeeTelemetry[]; applied: number } {
  if (events.length === 0) return { next: prev, applied: 0 };

  const orderedEvents = [...events].sort((a, b) => {
    const aMs = parseTimestampMs(a.sentAt || a.timestamp);
    const bMs = parseTimestampMs(b.sentAt || b.timestamp);
    if (Number.isNaN(aMs) && Number.isNaN(bMs)) return 0;
    if (Number.isNaN(aMs)) return -1;
    if (Number.isNaN(bMs)) return 1;
    return aMs - bMs;
  });

  const next = [...prev];
  let applied = 0;

  for (const ev of orderedEvents) {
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

      if (ev.status === "not_opened") {
        const evSentMs = parseTimestampMs(ev.sentAt || ev.timestamp);
        const curSentMs = parseTimestampMs(cur.sentAt);
        const latestInterMs = getLatestInteractionMs(cur);
        const isNewerSend =
          !Number.isNaN(evSentMs) &&
          (Number.isNaN(curSentMs) || evSentMs > curSentMs) &&
          (Number.isNaN(latestInterMs) || evSentMs > latestInterMs);

        if (isNewerSend) {
          applied += 1;
          next[idx] = {
            ...cur,
            status: "not_opened",
            sentAt: ev.sentAt ?? ev.timestamp,
            openDeadlineAt: ev.openDeadlineAt,
            unopenedLoggedAt: undefined,
            openedAt: undefined,
            clickedAt: undefined,
            formInteractedAt: undefined,
            reportedAt: undefined,
            trainingAssigned: false,
            trainingCompleted: false,
            quizScore: undefined,
            trainingCompletedAt: undefined,
          };
        } else if (
          (Boolean(ev.sentAt) && !cur.sentAt) ||
          (Boolean(ev.openDeadlineAt) && !cur.openDeadlineAt)
        ) {
          applied += 1;
          next[idx] = {
            ...cur,
            sentAt: cur.sentAt ?? ev.sentAt,
            openDeadlineAt: cur.openDeadlineAt ?? ev.openDeadlineAt,
          };
        }
        continue;
      }

      const evTimeMs = parseTimestampMs(ev.timestamp || ev.sentAt);
      const curSentMs = parseTimestampMs(cur.sentAt);
      if (
        !Number.isNaN(curSentMs) &&
        !Number.isNaN(evTimeMs) &&
        evTimeMs + 2000 < curSentMs
      ) {
        continue;
      }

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
  const templatesRef = useRef<PhishingTemplate[]>(SEED_TEMPLATES);
  const campaignsRef = useRef<Campaign[]>(SEED_CAMPAIGNS);
  const recipientsRef = useRef<ImportedRecipient[]>(SEED_RECIPIENTS);
  const telemetryRef = useRef<EmployeeTelemetry[]>(SEED_TELEMETRY);
  const unopenedLogsRef = useRef<UnopenedEmailLog[]>([]);
  const lastSyncMsRef = useRef<number>(0);
  const lastLocalMutationMsRef = useRef<number>(0);
  const pendingRemoteSavesRef = useRef<number>(0);
  const unsavedTelemetryDirtyRef = useRef<boolean>(false);

  useEffect(() => {
    templatesRef.current = templates;
  }, [templates]);

  useEffect(() => {
    campaignsRef.current = campaigns;
  }, [campaigns]);

  useEffect(() => {
    recipientsRef.current = recipients;
  }, [recipients]);

  useEffect(() => {
    telemetryRef.current = telemetry;
  }, [telemetry]);

  useEffect(() => {
    unopenedLogsRef.current = unopenedLogs;
  }, [unopenedLogs]);

  const persistLocalSnapshot = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          templates: templatesRef.current,
          campaigns: campaignsRef.current,
          telemetry: telemetryRef.current,
          recipients: recipientsRef.current,
          unopenedLogs: unopenedLogsRef.current,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const persistRemoteUpdates = useCallback(
    async (updates: Partial<Record<AppStateKey, unknown[]>>): Promise<boolean> => {
      pendingRemoteSavesRef.current += 1;
      if (updates.telemetry !== undefined) {
        unsavedTelemetryDirtyRef.current = true;
      }
      try {
        const ok = await saveRemoteAppState(updates);
        if (ok && updates.telemetry !== undefined) {
          unsavedTelemetryDirtyRef.current = false;
        }
        return ok;
      } finally {
        pendingRemoteSavesRef.current = Math.max(
          0,
          pendingRemoteSavesRef.current - 1
        );
      }
    },
    []
  );

  const applyTemplates = useCallback(
    (next: PhishingTemplate[], persistRemote = true) => {
      templatesRef.current = next;
      setTemplates(next);
      persistLocalSnapshot();
      if (persistRemote) {
        lastLocalMutationMsRef.current = Date.now();
        void persistRemoteUpdates({ templates: next });
      }
    },
    [persistLocalSnapshot, persistRemoteUpdates]
  );

  const applyCampaigns = useCallback(
    (next: Campaign[], persistRemote = true) => {
      campaignsRef.current = next;
      setCampaigns(next);
      persistLocalSnapshot();
      if (persistRemote) {
        lastLocalMutationMsRef.current = Date.now();
        void persistRemoteUpdates({ campaigns: next });
      }
    },
    [persistLocalSnapshot, persistRemoteUpdates]
  );

  const applyRecipients = useCallback(
    (next: ImportedRecipient[], persistRemote = true) => {
      recipientsRef.current = next;
      setRecipients(next);
      persistLocalSnapshot();
      if (persistRemote) {
        lastLocalMutationMsRef.current = Date.now();
        void persistRemoteUpdates({ recipients: next });
      }
    },
    [persistLocalSnapshot, persistRemoteUpdates]
  );

  const applyTelemetry = useCallback(
    (next: EmployeeTelemetry[], persistRemote = true) => {
      telemetryRef.current = next;
      setTelemetry(next);
      persistLocalSnapshot();
      if (persistRemote) {
        lastLocalMutationMsRef.current = Date.now();
        void persistRemoteUpdates({ telemetry: next });
      }
    },
    [persistLocalSnapshot, persistRemoteUpdates]
  );

  useEffect(() => {
    let cancelled = false;
    const seedDeptById = new Map(
      SEED_RECIPIENTS.map((r) => [r.id, r.department])
    );
    const legacyBuckets = new Set<string>(ALL_DEPARTMENTS);
    const migrateRecipients = (items: ImportedRecipient[]) =>
      items.map((r) => {
        const updatedSeedDept = seedDeptById.get(r.id);
        if (updatedSeedDept && legacyBuckets.has(r.department as CoreDepartment)) {
          return { ...r, department: updatedSeedDept };
        }
        return r;
      });

    void (async () => {
      let localTemplates = SEED_TEMPLATES;
      let localCampaigns = SEED_CAMPAIGNS;
      let localTelemetry = SEED_TELEMETRY;
      let localRecipients = SEED_RECIPIENTS;
      let localUnopenedLogs: UnopenedEmailLog[] = [];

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
            localTemplates = parsed.templates;
            templatesRef.current = localTemplates;
            setTemplates(localTemplates);
          }
          if (Array.isArray(parsed.campaigns)) {
            localCampaigns = parsed.campaigns;
            campaignsRef.current = localCampaigns;
            setCampaigns(localCampaigns);
          }
          if (Array.isArray(parsed.telemetry)) {
            localTelemetry = parsed.telemetry;
            telemetryRef.current = localTelemetry;
            setTelemetry(localTelemetry);
          }
          if (Array.isArray(parsed.recipients)) {
            localRecipients = migrateRecipients(parsed.recipients);
            recipientsRef.current = localRecipients;
            setRecipients(localRecipients);
          }
          if (Array.isArray(parsed.unopenedLogs)) {
            localUnopenedLogs = parsed.unopenedLogs;
            setUnopenedLogs(localUnopenedLogs);
          }
        }
      } catch {
        // Fall back silently to default seed data if localStorage is unavailable or malformed
      }

      try {
        const [remoteState, eventsRes, logsRes] = await Promise.all([
          fetchRemoteAppState([
            "templates",
            "campaigns",
            "recipients",
            "telemetry",
          ]),
          fetchWorkerEvents(),
          fetchUnopenedLogs(),
        ]);
        if (cancelled) return;

        const seedUpdates: Partial<Record<AppStateKey, unknown[]>> = {};

        let resolvedTemplates = localTemplates;
        let resolvedCampaigns = localCampaigns;
        let resolvedRecipients = localRecipients;
        let resolvedTelemetry = localTelemetry;

        if (remoteState?.ok) {
          if (Array.isArray(remoteState.state.templates)) {
            resolvedTemplates = remoteState.state.templates as PhishingTemplate[];
          } else if (remoteState.state.templates === null) {
            seedUpdates.templates = localTemplates;
          }

          if (Array.isArray(remoteState.state.campaigns)) {
            resolvedCampaigns = remoteState.state.campaigns as Campaign[];
          } else if (remoteState.state.campaigns === null) {
            seedUpdates.campaigns = localCampaigns;
          }

          if (Array.isArray(remoteState.state.recipients)) {
            resolvedRecipients = migrateRecipients(
              remoteState.state.recipients as ImportedRecipient[]
            );
          } else if (remoteState.state.recipients === null) {
            seedUpdates.recipients = localRecipients;
          }

          if (Array.isArray(remoteState.state.telemetry)) {
            resolvedTelemetry = remoteState.state
              .telemetry as EmployeeTelemetry[];
          } else if (remoteState.state.telemetry === null) {
            seedUpdates.telemetry = localTelemetry;
          }
        }

        if (eventsRes.ok && eventsRes.events.length > 0) {
          const merged = mergeExternalEvents(
            resolvedTelemetry,
            eventsRes.events,
            nowFormatted()
          );
          resolvedTelemetry = merged.next;
          if (merged.applied > 0 && remoteState?.ok) {
            seedUpdates.telemetry = resolvedTelemetry;
          }
        }

        templatesRef.current = resolvedTemplates;
        campaignsRef.current = resolvedCampaigns;
        recipientsRef.current = resolvedRecipients;
        telemetryRef.current = resolvedTelemetry;

        setTemplates(resolvedTemplates);
        setCampaigns(resolvedCampaigns);
        setRecipients(resolvedRecipients);
        setTelemetry(resolvedTelemetry);

        if (logsRes.ok && logsRes.logs.length > 0) {
          setUnopenedLogs((prev) =>
            mergeUnopenedLogList(
              prev.length > 0 ? prev : localUnopenedLogs,
              logsRes.logs
            )
          );
        }

        if (Object.keys(seedUpdates).length > 0) {
          void persistRemoteUpdates(seedUpdates);
        }

        lastSyncMsRef.current = Date.now();
      } catch {
        // Ignore remote sync error and proceed with local data
      } finally {
        if (!cancelled) {
          setIsHydrated(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [persistRemoteUpdates]);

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
    applyTemplates([created, ...templatesRef.current]);
    return created;
  };

  const updateTemplate = (
    templateId: string,
    patch: Omit<PhishingTemplate, "id" | "isCustom">
  ) => {
    applyTemplates(
      templatesRef.current.map((t) =>
        t.id === templateId ? { ...t, ...patch, id: t.id, isCustom: true } : t
      )
    );
  };

  const deleteTemplate = (templateId: string) => {
    applyTemplates(templatesRef.current.filter((t) => t.id !== templateId));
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
    applyCampaigns([created, ...campaignsRef.current]);
    return created;
  };

  const updateCampaignOpenWindow = (
    campaignId: string,
    openWindowHours?: number
  ) => {
    applyCampaigns(
      campaignsRef.current.map((c) =>
        c.id === campaignId ? { ...c, openWindowHours } : c
      )
    );
  };

  const deleteCampaign = (campaignId: string) => {
    const nextCampaigns = campaignsRef.current.filter(
      (c) => c.id !== campaignId
    );
    const nextTelemetry = telemetryRef.current.filter(
      (t) => t.campaignId !== campaignId
    );
    const nextRecipients = recipientsRef.current.map((r) =>
      r.assignedCampaignId === campaignId
        ? { ...r, assignedCampaignId: undefined }
        : r
    );
    campaignsRef.current = nextCampaigns;
    telemetryRef.current = nextTelemetry;
    recipientsRef.current = nextRecipients;
    setCampaigns(nextCampaigns);
    setTelemetry(nextTelemetry);
    setUnopenedLogs((prev) => prev.filter((l) => l.campaignId !== campaignId));
    setRecipients(nextRecipients);
    lastLocalMutationMsRef.current = Date.now();
    persistLocalSnapshot();
    void persistRemoteUpdates({
      campaigns: nextCampaigns,
      telemetry: nextTelemetry,
      recipients: nextRecipients,
    });
    void clearWorkerEvents({ campaignId });
  };

  const importRecipients = (
    items: Omit<ImportedRecipient, "id" | "importedAt">[],
    assignCampaignId?: string
  ): { addedCount: number; telemetryCreatedCount: number } => {
    const today = new Date().toISOString().slice(0, 10);
    const currentRecipients = recipientsRef.current;
    const existingEmails = new Set(
      currentRecipients.map((r) => r.email.toLowerCase())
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
          item.employeeCode.trim() ||
          `IMP-${currentRecipients.length + idx + 101}`,
        id: `rec-imp-${Date.now()}-${idx}`,
        importedAt: today,
        assignedCampaignId: assignCampaignId || item.assignedCampaignId,
      });
    });

    const remoteUpdates: Partial<Record<AppStateKey, unknown[]>> = {};

    if (newRecipients.length > 0) {
      const nextRecipients = [...newRecipients, ...currentRecipients];
      recipientsRef.current = nextRecipients;
      setRecipients(nextRecipients);
      remoteUpdates.recipients = nextRecipients;
    }

    let telemetryCreatedCount = 0;
    if (assignCampaignId) {
      const currentTelemetry = telemetryRef.current;
      const existingCampaignEmails = new Set(
        currentTelemetry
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
        const nextTelemetry = [...newTelemetry, ...currentTelemetry];
        telemetryRef.current = nextTelemetry;
        setTelemetry(nextTelemetry);
        remoteUpdates.telemetry = nextTelemetry;
      }
    }

    if (Object.keys(remoteUpdates).length > 0) {
      lastLocalMutationMsRef.current = Date.now();
      persistLocalSnapshot();
      void persistRemoteUpdates(remoteUpdates);
    }

    return {
      addedCount: newRecipients.length,
      telemetryCreatedCount,
    };
  };

  const removeRecipient = (recipientId: string) => {
    applyRecipients(
      recipientsRef.current.filter((r) => r.id !== recipientId)
    );
  };

  const launchCampaignSimulation = (campaignId: string): number => {
    const targetCampaign = campaignsRef.current.find(
      (c) => c.id === campaignId
    );
    if (!targetCampaign) return 0;

    const existingForCampaign = telemetryRef.current.filter(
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
    const remoteUpdates: Partial<Record<AppStateKey, unknown[]>> = {};

    if (existingForCampaign.length === 0) {
      const targetStaff = recipientsRef.current.filter(
        (s) =>
          matchesTargetDepartments(
            s.department,
            targetCampaign.targetDepartments
          ) || s.assignedCampaignId === campaignId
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
      const nextTelemetry = [...newRecords, ...telemetryRef.current];
      telemetryRef.current = nextTelemetry;
      setTelemetry(nextTelemetry);
      remoteUpdates.telemetry = nextTelemetry;
    }

    const nextCampaigns = campaignsRef.current.map((c) =>
      c.id === campaignId ? { ...c, status: "Active" as const } : c
    );
    campaignsRef.current = nextCampaigns;
    setCampaigns(nextCampaigns);
    remoteUpdates.campaigns = nextCampaigns;
    lastLocalMutationMsRef.current = Date.now();
    persistLocalSnapshot();
    void persistRemoteUpdates(remoteUpdates);

    return generatedCount;
  };

  const simulateActivityTick = (campaignId: string): number => {
    const ts = nowFormatted();
    let updatedCount = 0;

    const nextTelemetry = telemetryRef.current.map((record) => {
      if (record.campaignId !== campaignId) return record;
      if (record.status === "not_opened") {
        updatedCount += 1;
        return {
          ...record,
          status: "opened" as const,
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
    });

    if (updatedCount > 0) {
      applyTelemetry(nextTelemetry);
    }

    return updatedCount;
  };

  const updateTelemetryStatus = (
    recordId: string,
    status: SimulationStatus
  ) => {
    const ts = nowFormatted();
    applyTelemetry(
      telemetryRef.current.map((r) => {
        if (r.id !== recordId) return r;
        const needsTraining =
          status === "clicked" || status === "form_interacted";
        return {
          ...r,
          status,
          unopenedLoggedAt:
            status === "unopened_expired"
              ? r.unopenedLoggedAt ?? ts
              : r.unopenedLoggedAt,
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
    applyTelemetry(
      telemetryRef.current.map((r) =>
        r.id === recordId ? { ...r, trainingAssigned: true } : r
      )
    );
  };

  const completeTraining = (recordId: string, quizScore: number) => {
    const ts = nowFormatted();
    applyTelemetry(
      telemetryRef.current.map((r) =>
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

  const recordSentEmailTargets = async (
    campaignId: string,
    targets: EmailRecipientTarget[],
    openWindowHours?: number
  ): Promise<number> => {
    const targetCampaign = campaignsRef.current.find(
      (c) => c.id === campaignId
    );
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

    const currentTelemetry = telemetryRef.current;
    const existingEmails = new Set(
      currentTelemetry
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

    const remoteUpdates: Partial<Record<AppStateKey, unknown[]>> = {};

    if (newRecords.length > 0 || updatesByEmail.size > 0) {
      const updatedExistingRecords: EmployeeTelemetry[] = [];
      const remainingRecords: EmployeeTelemetry[] = [];

      for (const r of currentTelemetry) {
        if (r.campaignId === campaignId) {
          const upd = updatesByEmail.get(r.email.toLowerCase());
          if (upd) {
            updatedExistingRecords.push({
              ...r,
              status: "not_opened",
              sentAt: upd.sentAt ?? r.sentAt,
              openDeadlineAt: upd.openDeadlineAt,
              unopenedLoggedAt: undefined,
              openedAt: undefined,
              clickedAt: undefined,
              formInteractedAt: undefined,
              reportedAt: undefined,
              trainingAssigned: false,
              trainingCompleted: false,
              quizScore: undefined,
              trainingCompletedAt: undefined,
            });
            continue;
          }
        }
        remainingRecords.push(r);
      }

      const nextTelemetry = [
        ...newRecords,
        ...updatedExistingRecords,
        ...remainingRecords,
      ];
      telemetryRef.current = nextTelemetry;
      setTelemetry(nextTelemetry);
      remoteUpdates.telemetry = nextTelemetry;
    }

    const nextCampaigns = campaignsRef.current.map((c) => {
      if (c.id !== campaignId) return c;
      return {
        ...c,
        status: c.status === "Draft" ? ("Active" as const) : c.status,
        openWindowHours:
          openWindowHours !== undefined ? openWindowHours : c.openWindowHours,
      };
    });
    campaignsRef.current = nextCampaigns;
    setCampaigns(nextCampaigns);
    remoteUpdates.campaigns = nextCampaigns;
    lastLocalMutationMsRef.current = Date.now();
    persistLocalSnapshot();
    await persistRemoteUpdates(remoteUpdates);

    return newRecords.length + updatesByEmail.size;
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
    const currentTelemetry = telemetryRef.current;
    const matchExisting = currentTelemetry.find(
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
      applyTelemetry(
        currentTelemetry.map((r) => {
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

    applyTelemetry([newRecord, ...currentTelemetry]);
    return resolvedId;
  };

  const syncExternalTrackingEvents = useCallback(
    (events: ExternalTrackingEvent[]): number => {
      if (events.length === 0) return 0;
      const ts = nowFormatted();
      const { next, applied } = mergeExternalEvents(
        telemetryRef.current,
        events,
        ts
      );
      if (applied > 0) {
        applyTelemetry(next);
      }
      return applied;
    },
    [applyTelemetry]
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
    const nextTelemetry = telemetryRef.current.map((r) =>
      expiredIds.has(r.id) && r.status === "not_opened"
        ? {
            ...r,
            status: "unopened_expired" as const,
            unopenedLoggedAt: r.unopenedLoggedAt ?? ts,
          }
        : r
    );
    applyTelemetry(nextTelemetry);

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
  }, [applyTelemetry]);

  const refreshRemoteState = useCallback(
    async (force = false) => {
      const now = Date.now();
      if (pendingRemoteSavesRef.current > 0) return;
      if (!force && now - lastLocalMutationMsRef.current < 5000) return;
      if (!force && now - lastSyncMsRef.current < 3000) return;
      lastSyncMsRef.current = now;
      evaluateExpiredOpenWindows();
      const [remoteState, eventsRes, logsRes] = await Promise.all([
        fetchRemoteAppState([
          "templates",
          "campaigns",
          "recipients",
          "telemetry",
        ]),
        fetchWorkerEvents(),
        fetchUnopenedLogs(),
      ]);
      if (pendingRemoteSavesRef.current > 0) return;

      if (remoteState?.ok) {
        if (Array.isArray(remoteState.state.templates)) {
          applyTemplates(
            remoteState.state.templates as PhishingTemplate[],
            false
          );
        }
        if (Array.isArray(remoteState.state.campaigns)) {
          applyCampaigns(remoteState.state.campaigns as Campaign[], false);
        }
        if (Array.isArray(remoteState.state.recipients)) {
          applyRecipients(
            remoteState.state.recipients as ImportedRecipient[],
            false
          );
        }
        if (Array.isArray(remoteState.state.telemetry)) {
          if (unsavedTelemetryDirtyRef.current) {
            const current = telemetryRef.current;
            if (eventsRes.ok && eventsRes.events.length > 0) {
              const merged = mergeExternalEvents(
                current,
                eventsRes.events,
                nowFormatted()
              );
              applyTelemetry(merged.next, true);
            } else {
              void persistRemoteUpdates({ telemetry: current });
            }
          } else {
            const baseTelemetry = remoteState.state
              .telemetry as EmployeeTelemetry[];
            if (eventsRes.ok && eventsRes.events.length > 0) {
              const merged = mergeExternalEvents(
                baseTelemetry,
                eventsRes.events,
                nowFormatted()
              );
              applyTelemetry(merged.next, merged.applied > 0);
            } else {
              applyTelemetry(baseTelemetry, false);
            }
          }
        } else if (eventsRes.ok && eventsRes.events.length > 0) {
          syncExternalTrackingEvents(eventsRes.events);
        }
      } else if (eventsRes.ok && eventsRes.events.length > 0) {
        syncExternalTrackingEvents(eventsRes.events);
      }

      if (logsRes.ok && logsRes.logs.length > 0) {
        syncUnopenedLogs(logsRes.logs);
      }
    },
    [
      applyTemplates,
      applyCampaigns,
      applyRecipients,
      applyTelemetry,
      persistRemoteUpdates,
      syncExternalTrackingEvents,
      syncUnopenedLogs,
      evaluateExpiredOpenWindows,
    ]
  );

  useEffect(() => {
    if (!isHydrated) return;

    const intervalId = window.setInterval(() => {
      evaluateExpiredOpenWindows();
    }, 60_000);

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshRemoteState(false);
      }
    };

    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [isHydrated, refreshRemoteState, evaluateExpiredOpenWindows]);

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
    applyTelemetry(telemetryRef.current.filter((r) => r.id !== recordId));
    setUnopenedLogs((prev) => prev.filter((l) => l.recordId !== recordId));
    void clearWorkerEvents({ recordId });
  };

  const clearTelemetry = (campaignId?: string) => {
    if (campaignId) {
      applyTelemetry(
        telemetryRef.current.filter((t) => t.campaignId !== campaignId)
      );
      setUnopenedLogs((prev) =>
        prev.filter((l) => l.campaignId !== campaignId)
      );
      void clearWorkerEvents({ campaignId });
      return;
    }
    applyTelemetry([]);
    setUnopenedLogs([]);
    void clearWorkerEvents();
  };

  const resetDemoData = () => {
    templatesRef.current = SEED_TEMPLATES;
    campaignsRef.current = SEED_CAMPAIGNS;
    telemetryRef.current = SEED_TELEMETRY;
    recipientsRef.current = SEED_RECIPIENTS;
    setTemplates(SEED_TEMPLATES);
    setCampaigns(SEED_CAMPAIGNS);
    setTelemetry(SEED_TELEMETRY);
    setRecipients(SEED_RECIPIENTS);
    setUnopenedLogs([]);
    lastLocalMutationMsRef.current = Date.now();
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    void persistRemoteUpdates({
      templates: SEED_TEMPLATES,
      campaigns: SEED_CAMPAIGNS,
      telemetry: SEED_TELEMETRY,
      recipients: SEED_RECIPIENTS,
    });
    void clearWorkerEvents();
    void clearUnopenedLogsApi();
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
        refreshRemoteState,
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
