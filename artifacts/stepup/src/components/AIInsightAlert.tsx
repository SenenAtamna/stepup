import React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertTriangle,
  Info,
  AlertCircle,
  CheckCircle2,
  TrendingUp,
  Lightbulb,
  Award,
} from "lucide-react";
import { AIInsight } from "@/hooks/use-ai-reports";

interface AIInsightAlertProps {
  insight: AIInsight;
  onMarkAsRead?: (id: string) => void;
  hideUnreadDot?: boolean;
}

const severityConfig = {
  info: {
    color: "bg-blue-50 border-blue-200 text-blue-900",
    icon: <Info className="w-4 h-4 text-blue-600" />,
    badge: "bg-blue-100 text-blue-700 hover:bg-blue-100",
    label: "מידע",
  },
  warning: {
    color: "bg-amber-50 border-amber-200 text-amber-900",
    icon: <AlertTriangle className="w-4 h-4 text-amber-600" />,
    badge: "bg-amber-100 text-amber-700 hover:bg-amber-100",
    label: "שים לב",
  },
  critical: {
    color: "bg-rose-50 border-rose-200 text-rose-900",
    icon: <AlertCircle className="w-4 h-4 text-rose-600" />,
    badge: "bg-rose-100 text-rose-700 hover:bg-rose-100",
    label: "דורש התערבות",
  },
};

const typeConfig = {
  progress: {
    icon: <TrendingUp className="w-3.5 h-3.5" />,
    label: "התקדמות",
  },
  stagnation: {
    icon: <AlertTriangle className="w-3.5 h-3.5" />,
    label: "קיפאון",
  },
  achievement: {
    icon: <Award className="w-3.5 h-3.5" />,
    label: "הישג",
  },
  suggestion: {
    icon: <Lightbulb className="w-3.5 h-3.5" />,
    label: "הצעה",
  },
};

const AIInsightAlert: React.FC<AIInsightAlertProps> = ({
  insight,
  onMarkAsRead,
  hideUnreadDot = false,
}) => {
  const config = severityConfig[insight.severity];
  const typeInfo = typeConfig[insight.insight_type];

  return (
    <Card
      className={`border ${config.color} ${
        !insight.is_read ? "shadow-sm" : "opacity-70"
      } transition-all hover:shadow-md text-right`}
      dir="rtl"
    >
      <CardContent className="p-3 md:p-4">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 shrink-0">{config.icon}</div>
          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className={`text-[10px] ${config.badge}`}>
                {config.label}
              </Badge>
              <Badge variant="outline" className="text-[10px] gap-1">
                {typeInfo.icon}
                {typeInfo.label}
              </Badge>
              {!hideUnreadDot && !insight.is_read && (
                <span className="w-2 h-2 bg-primary rounded-full" data-testid={`insight-unread-dot-${insight.id}`} />
              )}
            </div>
            <p className="text-xs md:text-sm leading-relaxed">{insight.message}</p>
            {!insight.is_read && onMarkAsRead && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-[10px] md:text-xs gap-1 text-slate-500 hover:text-primary"
                onClick={() => onMarkAsRead(insight.id)}
              >
                <CheckCircle2 className="w-3 h-3" />
                סמן כנקרא
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default AIInsightAlert;