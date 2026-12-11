import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, CheckCheck, ClipboardCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/components/AuthProvider";
import { invokeApi } from "@/lib/apiClient";
import type {
  MultiPatientUpgradeRequest,
  MultiPatientUpgradeRequestStatus,
} from "@/lib/models";
import { formatAppDate } from "@/lib/utils";
import { showInfo } from "@/utils/toast";

const REQUEST_STATUS_COPY: Record<
  Exclude<MultiPatientUpgradeRequestStatus, "pending">,
  { label: string; message: string; className: string }
> = {
  approved: {
    label: "אושרה",
    message: "בקשת ההרחבה שלך אושרה. מנהל המערכת ישלים את ההפעלה ידנית.",
    className: "border-blue-200 bg-blue-50",
  },
  rejected: {
    label: "נדחתה",
    message: "בקשת ההרחבה שלך נדחתה. אפשר לפנות למנהל המערכת לקבלת פרטים.",
    className: "border-rose-200 bg-rose-50",
  },
  resolved: {
    label: "טופלה",
    message: "בקשת ההרחבה שלך טופלה. אפשר לראות את הסטטוס המעודכן בעמוד התמחור.",
    className: "border-emerald-200 bg-emerald-50",
  },
};

const POLL_INTERVAL_MS = 15_000;
const MAX_REMEMBERED_KEYS = 80;

function storageKey(userId: string) {
  return `stepup_upgrade_request_alerts:${userId}`;
}

export function requestAlertKey(request: Pick<MultiPatientUpgradeRequest, "id" | "status" | "updated_at">) {
  return `${request.id}:${request.status}:${request.updated_at || ""}`;
}

function loadSeenKeys(userId: string) {
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set<string>(
      Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string") : [],
    );
  } catch {
    return new Set<string>();
  }
}

function saveSeenKeys(userId: string, keys: Set<string>) {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify([...keys].slice(-MAX_REMEMBERED_KEYS)));
  } catch {
    // A storage restriction should not prevent the status notification from rendering.
  }
}

function isNotifiableRequest(
  request: MultiPatientUpgradeRequest,
): request is MultiPatientUpgradeRequest & {
  status: Exclude<MultiPatientUpgradeRequestStatus, "pending">;
} {
  return request.status !== "pending";
}

function formatRequestDate(request: MultiPatientUpgradeRequest) {
  return formatAppDate(request.updated_at || request.reviewed_at || request.created_at);
}

interface SystemAlertsProps {
  compact?: boolean;
  supportUnreadReplyCount?: number;
}

/**
 * Therapist-facing status notifications.
 *
 * The API only returns requests belonging to the authenticated therapist. This
 * component deliberately keeps the read marker in browser storage because the
 * upgrade-request table is the source of truth and does not need a second
 * notification table or a client-writable read state.
 */
export const SystemAlerts = ({
  compact = false,
  supportUnreadReplyCount = 0,
}: SystemAlertsProps) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [requests, setRequests] = useState<MultiPatientUpgradeRequest[]>([]);
  const [open, setOpen] = useState(false);
  const [seenKeys, setSeenKeys] = useState<Set<string>>(() => (user ? loadSeenKeys(user.id) : new Set()));
  const primed = useRef(false);
  const toastedKeys = useRef<Set<string>>(new Set());

  useEffect(() => {
    primed.current = false;
    toastedKeys.current = new Set();
    setSeenKeys(user ? loadSeenKeys(user.id) : new Set());
    setRequests([]);
  }, [user?.id]);

  const refresh = useCallback(async () => {
    if (!user) return;

    const { data, error } = await invokeApi("upgrade-requests", { action: "list" });
    if (error || !Array.isArray(data?.requests)) return;

    const nextRequests = data.requests as MultiPatientUpgradeRequest[];
    setRequests(nextRequests);

    if (!primed.current) {
      primed.current = true;
      return;
    }

    for (const request of nextRequests) {
      if (!isNotifiableRequest(request)) continue;
      const key = requestAlertKey(request);
      if (seenKeys.has(key) || toastedKeys.current.has(key)) continue;

      toastedKeys.current.add(key);
      showInfo(`עדכון לבקשת ההרחבה: ${REQUEST_STATUS_COPY[request.status].label}`, {
        id: `upgrade-request-${key}`,
        duration: 6000,
      });
    }
  }, [seenKeys, user]);

  useEffect(() => {
    if (!user) return;
    void refresh();
    const interval = window.setInterval(() => void refresh(), POLL_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [refresh, user]);

  const notificationRequests = useMemo(
    () => requests.filter(isNotifiableRequest),
    [requests],
  );
  const unreadRequests = notificationRequests.filter(
    (request) => !seenKeys.has(requestAlertKey(request)),
  );
  const totalUnreadCount = unreadRequests.length + (supportUnreadReplyCount > 0 ? 1 : 0);

  const markRead = (request: MultiPatientUpgradeRequest) => {
    const key = requestAlertKey(request);
    setSeenKeys((current) => {
      const next = new Set(current);
      next.add(key);
      if (user) saveSeenKeys(user.id, next);
      return next;
    });
  };

  const openRequest = (request: MultiPatientUpgradeRequest) => {
    markRead(request);
    setOpen(false);
    navigate("/pricing");
  };

  const markAllRead = () => {
    setSeenKeys((current) => {
      const next = new Set(current);
      notificationRequests.forEach((request) => next.add(requestAlertKey(request)));
      if (user) saveSeenKeys(user.id, next);
      return next;
    });
  };

  if (!user) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size={compact ? "icon" : "sm"}
          className={compact ? "h-10 w-10 relative" : "relative h-10 w-full justify-start gap-2"}
          aria-label="התראות בקשות הרחבה"
          title="עדכוני בקשות הרחבה"
        >
          <ClipboardCheck className="w-4 h-4 text-amber-600" />
          {!compact && <span>עדכוני בקשה</span>}
          {totalUnreadCount > 0 && (
            <span className="absolute top-1 left-1 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] leading-4 text-center">
              {totalUnreadCount > 9 ? "9+" : totalUnreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={8}
        collisionPadding={16}
        className="w-[min(22rem,calc(100vw-1.5rem))] max-h-[min(28rem,calc(100vh-5rem))] overflow-y-auto p-3 space-y-2 rounded-2xl bg-white"
        dir="rtl"
      >
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-bold">עדכוני בקשות הרחבה</p>
          <div className="flex items-center gap-2">
            {unreadRequests.length > 0 && (
              <button
                type="button"
                className="text-[11px] text-slate-500 hover:text-primary flex items-center gap-1 px-1"
                onClick={markAllRead}
              >
                <CheckCheck className="w-3.5 h-3.5" />
                סימון הכל כנקרא
              </button>
            )}
            <button type="button" onClick={() => setOpen(false)} aria-label="סגירה" className="inline-flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-md">
              <X className="w-4 h-4 text-slate-400" />
            </button>
          </div>
        </div>
        {notificationRequests.length === 0 && supportUnreadReplyCount === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">אין עדכונים כרגע</p>
        ) : (
          <div className="max-h-72 overflow-y-auto space-y-2">
            {supportUnreadReplyCount > 0 && (
              <div className="rounded-xl border border-sky-200 bg-sky-50 p-2.5 space-y-1">
                <p className="text-sm font-bold leading-snug">תשובה חדשה מהמנהל</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  התקבלו {supportUnreadReplyCount} תשובות חדשות בפניות שלכם. פתחו את תיבת הפניות כדי לצפות בהן.
                </p>
              </div>
            )}
            {notificationRequests.map((request) => {
              const copy = REQUEST_STATUS_COPY[request.status];
              const unread = !seenKeys.has(requestAlertKey(request));
              return (
                <div
                  key={requestAlertKey(request)}
                  className={`rounded-xl border p-2.5 space-y-2 ${
                    unread ? copy.className : "border-slate-100"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-bold leading-snug">
                      בקשת ההרחבה {copy.label}
                    </p>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {formatRequestDate(request)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{copy.message}</p>
                  <Button
                    size="sm"
                    className="h-8 text-xs gap-1"
                    onClick={() => openRequest(request)}
                  >
                    <Check className="w-3 h-3" />
                    צפייה בבקשה
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
};

export default SystemAlerts;