import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Users,
  Baby,
  Building2,
  AlertTriangle,
  Clock,
  UserPlus,
  Settings,
} from "lucide-react";
import { useAdminStats } from "@/hooks/use-admin-stats";
import { useJoinRequests } from "@/hooks/use-join-requests";
import { useAllTherapists } from "@/hooks/use-all-therapists";
import { useOrganizations } from "@/hooks/use-organizations";
import { useNavigate } from "react-router-dom";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";
import { ApproveJoinRequestDialog } from "@/components/ApproveJoinRequestDialog";
import {
  isExpired,
  isExpiringSoon,
  paymentMethodLabel,
  paymentStatusLabel,
  subscriptionStatusLabel,
} from "@/lib/admin-catalog";

const AdminOverview = () => {
  const { stats, loading } = useAdminStats();
  const { pending, loading: requestsLoading, refetch: refetchRequests } = useJoinRequests();
  const { therapists, refetch: refetchTherapists } = useAllTherapists();
  const { organizations } = useOrganizations();
  const navigate = useNavigate();

  const expired = therapists.filter((t) => isExpired(t.subscription_expires_at, t.subscription_status));
  const expiringSoon = therapists.filter(
    (t) => !isExpired(t.subscription_expires_at, t.subscription_status) && isExpiringSoon(t.subscription_expires_at),
  );
  const unpaid = therapists.filter((t) => t.payment_status === "unpaid" || t.payment_status === "pending");

  const rejectRequest = async (id: string) => {
    const { error } = await invokeApi("admin/join-requests", { action: "reject", id });
    if (error) {
      showError(error.message);
      return;
    }
    showSuccess("הבקשה נדחתה");
    refetchRequests();
  };

  const statCards = [
    {
      label: "מטפלים רשומים",
      value: stats?.totalTherapists ?? 0,
      icon: Users,
      color: "bg-blue-50 text-blue-600",
      onClick: () => navigate("/admin/users"),
    },
    {
      label: "בקשות ממתינות",
      value: pending.length,
      icon: UserPlus,
      color: "bg-rose-50 text-rose-600",
      onClick: () => navigate("/admin/users"),
    },
    {
      label: "מטופלים במערכת",
      value: stats?.totalChildren ?? 0,
      icon: Baby,
      color: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "מוסדות",
      value: stats?.totalOrganizations ?? 0,
      icon: Building2,
      color: "bg-amber-50 text-amber-600",
      onClick: () => navigate("/admin/organizations"),
    },
  ];

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">סקירה כללית</h1>
          <p className="text-slate-500 text-sm mt-1">פעולות מהירות ומה שדורש טיפול</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => navigate("/admin/users")}>
            ניהול משתמשים
          </Button>
          <Button variant="outline" onClick={() => navigate("/admin/settings")}>
            <Settings className="w-4 h-4 ml-1" />
            הגדרות מנוי
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card) => (
          <Card
            key={card.label}
            className="cursor-pointer hover:shadow-md transition-all border-none"
            onClick={card.onClick}
          >
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-slate-500 font-medium">{card.label}</p>
                  {loading && card.label !== "בקשות ממתינות" ? (
                    <Skeleton className="h-8 w-20 mt-1" />
                  ) : (
                    <p className="text-2xl font-bold text-slate-900 mt-1">{card.value}</p>
                  )}
                </div>
                <div className={`p-3 rounded-xl ${card.color}`}>
                  <card.icon className="w-5 h-5" />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="border-none">
        <CardHeader>
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-primary" />
            בקשות הצטרפות ממתינות
          </CardTitle>
        </CardHeader>
        <CardContent>
          {requestsLoading ? (
            <Skeleton className="h-16 w-full" />
          ) : pending.length === 0 ? (
            <p className="text-sm text-slate-400">אין בקשות ממתינות</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {pending.map((request) => (
                <div key={request.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{request.full_name}</p>
                    <p className="text-xs text-slate-500">
                      {request.email} · {request.profession}
                      {request.institution ? ` · ${request.institution}` : ""}
                    </p>
                    {request.notes ? <p className="text-xs text-slate-400 mt-1">{request.notes}</p> : null}
                  </div>
                  <div className="flex gap-2">
                    <ApproveJoinRequestDialog
                      request={request}
                      organizations={organizations}
                      onSuccess={() => {
                        refetchRequests();
                        refetchTherapists();
                      }}
                    />
                    <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => rejectRequest(request.id)}>
                      דחייה
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="border-none">
          <CardHeader>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500" />
              מנויים שפג תוקפם
            </CardTitle>
          </CardHeader>
          <CardContent>
            {expired.length === 0 ? (
              <p className="text-sm text-slate-400">אין מנויים שפג תוקפם</p>
            ) : (
              <div className="space-y-2">
                {expired.slice(0, 6).map((t) => (
                  <button
                    key={t.id}
                    className="w-full text-right flex items-center justify-between py-2 px-2 rounded-lg hover:bg-slate-50"
                    onClick={() => navigate("/admin/users")}
                  >
                    <div>
                      <p className="text-sm font-bold">{t.full_name}</p>
                      <p className="text-xs text-slate-500">{t.profession || "ללא מקצוע"}</p>
                    </div>
                    <Badge className="bg-rose-50 text-rose-700">
                      {subscriptionStatusLabel(t.subscription_status)}
                    </Badge>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-none">
          <CardHeader>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-500" />
              עומדים לפוג / ממתינים לתשלום
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {expiringSoon.length === 0 && unpaid.length === 0 ? (
              <p className="text-sm text-slate-400">אין פריטים שדורשים טיפול</p>
            ) : (
              <>
                {expiringSoon.slice(0, 5).map((t) => (
                  <button
                    key={t.id}
                    className="w-full text-right flex items-center justify-between"
                    onClick={() => navigate("/admin/users")}
                  >
                    <div>
                      <p className="text-sm font-bold">{t.full_name}</p>
                      <p className="text-xs text-slate-500">
                        תוקף: {t.subscription_expires_at?.slice(0, 10)} · {paymentStatusLabel(t.payment_status)}
                      </p>
                    </div>
                    <Badge className="bg-amber-50 text-amber-700">עומד לפוג</Badge>
                  </button>
                ))}
                {unpaid.slice(0, 5).map((t) => (
                  <button
                    key={`pay-${t.id}`}
                    className="w-full text-right flex items-center justify-between"
                    onClick={() => navigate("/admin/users")}
                  >
                    <div>
                      <p className="text-sm font-bold">{t.full_name}</p>
                      <p className="text-xs text-slate-500">{paymentMethodLabel(t.payment_method)}</p>
                    </div>
                    <Badge className="bg-slate-100 text-slate-700">{paymentStatusLabel(t.payment_status)}</Badge>
                  </button>
                ))}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="border-none">
        <CardHeader>
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <Users className="w-4 h-4 text-primary" />
            משתמשים חדשים
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-10 w-full" />
          ) : stats?.recentTherapists && stats.recentTherapists.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {stats.recentTherapists.map((t: any) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between py-3 cursor-pointer hover:bg-slate-50 px-2 rounded-lg transition-colors"
                  onClick={() => navigate("/admin/users")}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm">
                      {t.full_name?.charAt(0) || "?"}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-900">{t.full_name}</p>
                      <p className="text-xs text-slate-500">
                        {t.profession || "ללא מקצוע"} · {t.organizations?.name || "פרטי"}
                      </p>
                    </div>
                  </div>
                  <Badge variant="outline">{subscriptionStatusLabel(t.subscription_status)}</Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-400">אין מטפלים חדשים</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default AdminOverview;
