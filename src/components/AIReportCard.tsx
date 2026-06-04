import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  FileText,
  BrainCircuit,
  TrendingUp,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Calendar,
  Bot,
} from "lucide-react";
import { AIReport } from "@/hooks/use-ai-reports";
import { formatAppDate } from "@/lib/utils";

interface AIReportCardProps {
  report: AIReport;
  onMarkAsRead?: (id: string) => void;
}

const typeConfig = {
  iep: {
    icon: <BrainCircuit className="w-4 h-4" />,
    label: "תל\"א",
    color: "bg-violet-50 text-violet-700 border-violet-200",
  },
  progress: {
    icon: <TrendingUp className="w-4 h-4" />,
    label: "התקדמות",
    color: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  alert: {
    icon: <AlertTriangle className="w-4 h-4" />,
    label: "התראה",
    color: "bg-rose-50 text-rose-700 border-rose-200",
  },
  summary: {
    icon: <FileText className="w-4 h-4" />,
    label: "סיכום",
    color: "bg-sky-50 text-sky-700 border-sky-200",
  },
};

const AIReportCard: React.FC<AIReportCardProps> = ({ report, onMarkAsRead }) => {
  const [expanded, setExpanded] = useState(false);
  const config = typeConfig[report.type];
  const content = report.content || {};

  const renderContent = () => {
    if (report.type === "iep" && content.goals) {
      return (
        <div className="space-y-3">
          {content.summary && (
            <p className="text-xs md:text-sm text-slate-700 leading-relaxed">
              {content.summary}
            </p>
          )}
          <div className="space-y-2">
            {content.goals.map((goal: any, idx: number) => (
              <div
                key={goal.id || idx}
                className="bg-white rounded-xl p-3 border border-slate-100"
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[10px] font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                    מטרה {idx + 1}
                  </span>
                  <span className="text-[10px] text-slate-400 capitalize">
                    {goal.category}
                  </span>
                </div>
                <p className="text-xs md:text-sm font-medium text-slate-800 mb-1.5">
                  {goal.description}
                </p>
                {goal.indicators && goal.indicators.length > 0 && (
                  <div className="text-[10px] md:text-xs text-slate-500 mb-1">
                    <span className="font-semibold">אינדיקטורים:</span>{" "}
                    {goal.indicators.join(", ")}
                  </div>
                )}
                {goal.strategies && goal.strategies.length > 0 && (
                  <div className="text-[10px] md:text-xs text-slate-500">
                    <span className="font-semibold">אסטרטגיות:</span>{" "}
                    {goal.strategies.join(", ")}
                  </div>
                )}
              </div>
            ))}
          </div>
          {content.recommendations && content.recommendations.length > 0 && (
            <div className="bg-slate-50 rounded-xl p-3">
              <p className="text-[10px] md:text-xs font-semibold text-slate-700 mb-1">
                המלצות כלליות
              </p>
              <ul className="text-[10px] md:text-xs text-slate-600 space-y-0.5">
                {content.recommendations.map((r: string, i: number) => (
                  <li key={i}>• {r}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      );
    }

    if (report.type === "progress" && content.goal_analysis) {
      return (
        <div className="space-y-3">
          {content.trends && content.trends.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {content.trends.map((t: string, i: number) => (
                <Badge
                  key={i}
                  variant="secondary"
                  className="text-[10px] bg-emerald-50 text-emerald-700"
                >
                  {t}
                </Badge>
              ))}
            </div>
          )}
          <div className="space-y-2">
            {content.goal_analysis.map((ga: any, idx: number) => (
              <div
                key={idx}
                className={`bg-white rounded-xl p-3 border ${
                  ga.status === "achieved"
                    ? "border-green-200"
                    : ga.status === "stagnant"
                    ? "border-amber-200"
                    : "border-slate-100"
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      ga.status === "achieved"
                        ? "bg-green-500"
                        : ga.status === "progressing"
                        ? "bg-blue-500"
                        : ga.status === "stagnant"
                        ? "bg-amber-500"
                        : "bg-slate-400"
                    }`}
                  />
                  <p className="text-xs md:text-sm font-medium text-slate-800">
                    {ga.goal_description}
                  </p>
                </div>
                {ga.evidence && (
                  <p className="text-[10px] md:text-xs text-slate-500 mb-1">
                    {ga.evidence}
                  </p>
                )}
                {ga.recommendation && (
                  <p className="text-[10px] md:text-xs text-primary">
                    <span className="font-semibold">המלצה:</span> {ga.recommendation}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (report.type === "alert") {
      return (
        <div className="space-y-3">
          {content.possible_causes && (
            <div>
              <p className="text-[10px] md:text-xs font-semibold text-slate-700 mb-1">
                סיבות אפשריות
              </p>
              <ul className="text-[10px] md:text-xs text-slate-600 space-y-0.5">
                {content.possible_causes.map((c: string, i: number) => (
                  <li key={i}>• {c}</li>
                ))}
              </ul>
            </div>
          )}
          {content.strategy_changes && content.strategy_changes.length > 0 && (
            <div className="space-y-2">
              {content.strategy_changes.map((sc: any, i: number) => (
                <div key={i} className="bg-white rounded-xl p-3 border border-slate-100">
                  <p className="text-[10px] text-slate-400 line-through mb-0.5">
                    {sc.current}
                  </p>
                  <p className="text-xs md:text-sm font-medium text-slate-800 mb-1">
                    {sc.suggested}
                  </p>
                  <p className="text-[10px] md:text-xs text-slate-500">
                    {sc.rationale}
                  </p>
                </div>
              ))}
            </div>
          )}
          {content.environmental_adaptations && (
            <div className="bg-slate-50 rounded-xl p-3">
              <p className="text-[10px] md:text-xs font-semibold text-slate-700 mb-1">
                התאמות סביבתיות
              </p>
              <ul className="text-[10px] md:text-xs text-slate-600 space-y-0.5">
                {content.environmental_adaptations.map((a: string, i: number) => (
                  <li key={i}>• {a}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      );
    }

    // Fallback: render summary or any text field
    return (
      <div className="text-xs md:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
        {content.summary || content.answer || content.insight || JSON.stringify(content, null, 2)}
      </div>
    );
  };

  return (
    <Card
      className={`border shadow-sm transition-all hover:shadow-md ${
        !report.is_read ? "ring-1 ring-primary/10" : "opacity-80"
      }`}
    >
      <CardHeader className="pb-2 p-3 md:p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className={`p-1.5 rounded-lg shrink-0 ${config.color}`}>
              {config.icon}
            </div>
            <div className="min-w-0">
              <CardTitle className="text-xs md:text-sm font-bold text-slate-900 truncate">
                {report.title}
              </CardTitle>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <Badge variant="outline" className="text-[9px] md:text-[10px] h-5">
                  {config.label}
                </Badge>
                <span className="text-[10px] text-slate-400 flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {formatAppDate(report.created_at)}
                </span>
                <span className="text-[10px] text-slate-400 flex items-center gap-1">
                  <Bot className="w-3 h-3" />
                  {report.ai_model?.replace(" (fallback)", "")}
                </span>
                {report.ai_model?.includes("fallback") && (
                  <Badge className="text-[9px] bg-amber-50 text-amber-600 border-amber-200 h-5">
                    חלקי
                  </Badge>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {!report.is_read && (
              <span className="w-2 h-2 bg-primary rounded-full" />
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-slate-400"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </Button>
          </div>
        </div>
      </CardHeader>
      {expanded && (
        <CardContent className="pt-0 p-3 md:p-4">
          <ScrollArea className="max-h-[400px]">
            {renderContent()}
          </ScrollArea>
          {!report.is_read && onMarkAsRead && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-[10px] md:text-xs gap-1 text-slate-500 hover:text-primary mt-3"
              onClick={() => onMarkAsRead(report.id)}
            >
              <CheckCircle2 className="w-3 h-3" />
              סמן כנקרא
            </Button>
          )}
        </CardContent>
      )}
    </Card>
  );
};

export default AIReportCard;
