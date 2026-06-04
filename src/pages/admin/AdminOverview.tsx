import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Users,
  Baby,
  Building2,
  CreditCard,
  TrendingUp,
  AlertCircle,
} from "lucide-react";
import { useAdminStats } from "@/hooks/use-admin-stats";
import { useNavigate } from "react-router-dom";

const AdminOverview = () => {
  const { stats, loading } = useAdminStats();
  const navigate = useNavigate();

  const statCards = [
    {
      label: "מטפלים רשומים",
      value: stats?.totalTherapists ?? 0,
      icon: Users,
      color: "bg-blue-50 text-blue-600",
      onClick: () => navigate("/admin/users"),
    },
    {
      label: "מטופלים במערכת",
      value: stats?.totalChildren ?? 0,
      icon: Baby,
      color: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "ארגונים",
      value: stats?.totalOrganizations ?? 0,
      icon: Building2,
      color: "bg-amber-50 text-amber-600",
      onClick: () => navigate("/admin/organizations"),
    },
    {
      label: "הכנסות מוערכות",
      value: `₪${(stats?.monthlyRevenue ?? 0).toLocaleString()}`,
      icon: CreditCard,
      color: "bg-rose-50 text-rose-600",
      onClick: () => navigate("/admin/billing"),
    },
  ];

  const tierLabels: Record<string, string> = {
    free: "חינם",
    small: "Small",
    pro: "Pro",
    clinic: "קליניקה",
  };

  const tierColors: Record<string, string> = {
    free: "bg-slate-100 text-slate-600",
    small: "bg-blue-100 text-blue-700",
    pro: "bg-violet-100 text-violet-700",
    clinic: "bg-emerald-100 text-emerald-700",
  };

  return (
    <div className="space-y-6" dir="rtl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">סקירה כללית</h1>
        <p className="text-slate-500 text-sm mt-1">ברוך הבא ללוח הבקרה למנהל המערכת</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card) => (
          <Card
            key={card.label}
            className={`cursor-pointer hover:shadow-md transition-all border-none ${card.onClick ? "" : ""}`}
            onClick={card.onClick}
          >
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-slate-500 font-medium">{card.label}</p>
                  {loading ? (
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="border-none">
          <CardHeader>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-primary" />
              חלוקת מנויים
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-2">
                <Skeleton className="h-6 w-full" />
                <Skeleton className="h-6 w-full" />
                <Skeleton className="h-6 w-full" />
              </div>
            ) : (
              <div className="space-y-3">
                {Object.entries(stats?.therapistsByTier || {}).map(([tier, count]) => {
                  const total = stats?.totalTherapists || 1;
                  const pct = Math.round((count / total) * 100);
                  return (
                    <div key={tier} className="space-y-1">
                      <div className="flex items-center justify-between text-sm">
                        <Badge className={tierColors[tier] || "bg-slate-100"}>
                          {tierLabels[tier] || tier}
                        </Badge>
                        <span className="text-slate-600 font-medium">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-primary rounded-full transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-none">
          <CardHeader>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-primary" />
              הכנסות לפי חודש
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-2">
                <Skeleton className="h-6 w-full" />
                <Skeleton className="h-6 w-full" />
                <Skeleton className="h-6 w-full" />
              </div>
            ) : stats?.revenueByMonth && stats.revenueByMonth.length > 0 ? (
              <div className="space-y-3">
                {stats.revenueByMonth.map((item) => (
                  <div key={item.month} className="flex items-center justify-between text-sm">
                    <span className="text-slate-600">{item.month}</span>
                    <span className="font-bold text-slate-900">₪{item.amount.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-400">אין נתוני הכנסות עדיין</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="border-none">
        <CardHeader>
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <Users className="w-4 h-4 text-primary" />
            מטפלים חדשים אחרונים
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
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
                  <Badge className={tierColors[t.subscription_status] || "bg-slate-100"}>
                    {tierLabels[t.subscription_status] || t.subscription_status}
                  </Badge>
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
