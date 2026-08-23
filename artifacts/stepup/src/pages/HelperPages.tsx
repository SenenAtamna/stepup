"use client";

import React, { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BookOpen, FileText, Lightbulb, Search, Sparkles, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/components/AuthProvider";
import { useTherapist } from "@/hooks/use-therapist";
import { generatePDF } from "@/utils/pdf";
import { getProfessionLabel } from "@/utils/profession-form-config";
import {
  groupHelpersByCategory,
  helperCategoryFilter,
  helpersForTherapist,
  searchHelpers,
  type HelperCategoryFilter,
} from "@/lib/helper-pages";

function markdownToHtml(markdown: string): string {
  const escaped = markdown
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  const withHeadings = escaped
    .replace(/^### (.+)$/gm, "<h3>$1</h3>")
    .replace(/^## (.+)$/gm, "<h2>$1</h2>")
    .replace(/^# (.+)$/gm, "<h1>$1</h1>");
  const withEmphasis = withHeadings
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/^[-*] (.+)$/gm, "<li>$1</li>");
  return withEmphasis
    .split(/\n{2,}/)
    .map((block) => {
      if (block.includes("<h1>") || block.includes("<h2>") || block.includes("<h3>")) {
        return block.replace(/\n/g, "");
      }
      if (block.includes("<li>")) {
        return `<ul>${block.replace(/\n/g, "")}</ul>`;
      }
      return `<p>${block.replace(/\n/g, "<br/>")}</p>`;
    })
    .join("");
}

const categoryIcon = (category: string) => {
  if (category.includes("שאלות")) return FileText;
  if (category.includes("כלליות")) return Lightbulb;
  if (category.includes("תל")) return BookOpen;
  return Sparkles;
};

const FILTERS: Array<{ id: HelperCategoryFilter; label: string }> = [
  { id: "all", label: "הכל" },
  { id: "questionnaire", label: "השאלון שלי" },
  { id: "guidelines", label: "הנחיות כתיבה" },
];

const HelperPages = () => {
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<HelperCategoryFilter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { therapist, loading: therapistLoading } = useTherapist();

  React.useEffect(() => {
    if (!loading && !user) navigate("/auth");
  }, [loading, user, navigate]);

  const visibleLibrary = useMemo(
    () => helpersForTherapist(therapist?.profession),
    [therapist?.profession],
  );

  const helpers = useMemo(() => {
    const searched = searchHelpers(visibleLibrary, searchTerm);
    if (categoryFilter === "all") return searched;
    return searched.filter((doc) => helperCategoryFilter(doc) === categoryFilter);
  }, [visibleLibrary, searchTerm, categoryFilter]);

  const grouped = useMemo(() => groupHelpersByCategory(helpers), [helpers]);
  const openDoc = visibleLibrary.find((doc) => doc.id === openId) || null;
  const professionLabel = getProfessionLabel(therapist?.profession);

  const handleDownload = (title: string, markdown: string) => {
    generatePDF(
      "worksheet",
      { title, instructions: markdownToHtml(markdown) },
      `${title}.pdf`,
    );
  };

  return (
    <div className="space-y-6 md:space-y-8">
      <header>
        <h1 className="text-2xl md:text-3xl font-bold text-slate-900">דפי עזר ומשאבים</h1>
        <p className="text-slate-500 text-sm md:text-base">
          שאלון התל״א והנחיות הכתיבה הרלוונטיים ל
          {professionLabel ? `מקצוע ${professionLabel}` : "המקצוע שלך"}.
        </p>
      </header>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative max-w-md w-full">
          <Search className="absolute right-3 top-3 h-5 w-5 text-slate-400" />
          <input
            placeholder="חיפוש דפי עזר, שאלות תל״א או הנחיות..."
            className="w-full pr-10 h-11 bg-white border border-slate-200 rounded-xl px-4 focus:ring-2 focus:ring-primary/20 outline-none text-sm"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((filter) => (
            <button
              key={filter.id}
              type="button"
              onClick={() => {
                setCategoryFilter(filter.id);
                setOpenId(null);
              }}
              className={`h-9 px-3 rounded-xl text-xs font-medium border transition-colors ${
                categoryFilter === filter.id
                  ? "bg-primary text-white border-primary"
                  : "bg-white text-slate-600 border-slate-200 hover:border-primary/40"
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>

      {therapistLoading && !openDoc ? (
        <p className="text-sm text-slate-400">טוען דפי עזר לפי המקצוע שלך...</p>
      ) : openDoc ? (
        <Card className="border-none shadow-sm">
          <CardHeader className="flex flex-row items-start justify-between gap-3 p-4 md:p-6">
            <div>
              <p className="text-[10px] font-medium text-slate-400 mb-1">{openDoc.category}</p>
              <CardTitle className="text-lg md:text-xl">{openDoc.title}</CardTitle>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                className="rounded-xl"
                onClick={() => handleDownload(openDoc.title, openDoc.markdown)}
              >
                הורדת PDF
              </Button>
              <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => setOpenId(null)}>
                <X className="w-4 h-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-4 md:p-6 pt-0">
            <div
              className="prose prose-sm max-w-none text-slate-700 leading-relaxed text-right [&_h1]:text-xl [&_h2]:text-lg [&_h3]:text-base [&_ul]:list-disc [&_ul]:pr-5"
              dangerouslySetInnerHTML={{ __html: markdownToHtml(openDoc.markdown) }}
            />
          </CardContent>
        </Card>
      ) : helpers.length === 0 ? (
        <p className="text-sm text-slate-400 bg-white rounded-2xl border border-slate-100 p-8 text-center">
          לא נמצאו דפי עזר מתאימים לחיפוש.
        </p>
      ) : (
        <div className="space-y-8">
          {grouped.map((group) => (
            <section key={group.category} className="space-y-3">
              <h2 className="text-sm font-bold text-slate-500">{group.category}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
                {group.docs.map((helper) => {
                  const Icon = categoryIcon(helper.category);
                  return (
                    <Card
                      key={helper.id}
                      className="border-none shadow-sm hover:shadow-md transition-all cursor-pointer group"
                      onClick={() => setOpenId(helper.id)}
                    >
                      <CardHeader className="pb-2 p-4 md:p-6">
                        <div className="w-10 h-10 md:w-12 md:h-12 bg-primary/10 text-primary rounded-2xl flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
                          <Icon className="w-5 h-5 md:w-6 md:h-6" />
                        </div>
                        <CardTitle className="text-base md:text-lg">{helper.title}</CardTitle>
                        <span className="text-[10px] md:text-xs font-medium text-slate-400">
                          {helper.category}
                        </span>
                      </CardHeader>
                      <CardContent className="p-4 md:p-6 pt-0">
                        <p className="text-xs text-slate-500 line-clamp-3">
                          {helper.markdown.replace(/[#>*_\-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 140)}
                          …
                        </p>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};

export default HelperPages;
