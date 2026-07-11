// @ts-nocheck
import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { openai } from "@workspace/integrations-openai-ai-server";
import {
  TaskConfig,
  normalizeProfession,
  getProfessionEnglish,
  buildSystemPrompt,
  buildIntakeChatSystemPrompt,
  buildIEPPrompt,
  buildProgressPrompt,
  buildInterventionPrompt,
  buildFallbackResponse,
  callOpenAIWithRetry,
} from "./engine";
import {
  redactText,
  restorePatientName,
  collectKnownIdentifiers,
} from "./redaction";
import {
  createJob,
  findActiveJob,
  getJob,
  setJobStage,
  finishJob,
  failJob,
  type JobStage,
} from "./jobs";
import { ensureIepDocx, signIepDocxUrl } from "./iep-docx";

const router: IRouter = Router();

// Normalize client type names to internal types. Shared by the generation
// logic AND the async job dedupe keying so aliases (e.g. "summary" vs
// "progress_check") map to the same in-flight job.
const TYPE_NORMALIZATION: Record<string, string> = {
  iep: "initial_iep",
  summary: "progress_check",
  report: "progress_check",
  parent_snapshot: "progress_check",
  health_check: "health_check",
};

function makeSupabaseClient(authHeader: string) {
  return createClient(
    process.env.VITE_SUPABASE_URL ?? "",
    process.env.VITE_SUPABASE_ANON_KEY ?? "",
    {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
}

/**
 * Core generation logic, decoupled from Express so it can run either
 * synchronously (legacy path) or as a background job with polling.
 * Returns `{ status, payload }` mirroring the previous HTTP responses.
 */
async function executeSmartContent(
  supabaseClient: any,
  user: any,
  body: any,
  onProgress: (stage: JobStage) => void = () => {},
): Promise<{ status: number; payload: any }> {
  try {
    const {
      type,
      childId,
      profession,
      therapistNotes,
      goalBank: requestGoalBank,
      force,
      customTemplateContent,
      approvedGoals,
    } = body;

    const normalizedType = TYPE_NORMALIZATION[type] || type;

    console.log(
      `[generate-smart-content] Request: type=${type} normalized=${normalizedType}, childId=${childId}, user=${user.id}, force=${force}`,
    );

    // ── HEALTH CHECK (fast path, no DB or AI needed beyond a ping) ─────────
    if (normalizedType === "health_check") {
      const start = Date.now();
      try {
        const ping = await callOpenAIWithRetry(
          "You are a health check assistant. Respond only with valid JSON.",
          'Respond with exactly: {"status":"ok"}',
          TaskConfig.health_check,
          "health_check",
        );
        const latencyMs = Date.now() - start;
        return { status: 200, payload: {
          success: true,
          data: { ...ping, latencyMs, model: TaskConfig.health_check.model },
        } };
      } catch (e: any) {
        return { status: 200, payload: {
          success: false,
          error: e.message,
          latencyMs: Date.now() - start,
        } };
      }
    }

    onProgress("collecting");

    // Fetch child data only if childId is provided (types that need it)
    let childData: any = null;
    let childProfile: any = null;
    let childFilesContext = "";

    if (childId) {
      const { data, error } = await supabaseClient
        .from("children")
        .select("*")
        .eq("id", childId)
        .single();

      if (error || !data) {
        return { status: 404, payload: { error: "Child not found" } };
      }
      childData = data;
      childProfile = data;

      // Fetch child files text context
      try {
        const { data: filesData } = await supabaseClient
          .from("child_files")
          .select("file_name, extracted_text")
          .eq("child_id", childId)
          .not("extracted_text", "is", null);

        if (filesData && filesData.length > 0) {
          const filesText = filesData
            .map((file, i) => {
              const content = file.extracted_text || "";
              const cleanContent =
                content.length > 2000
                  ? `${content.slice(0, 2000)}... [תוכן מקוצר]`
                  : content;
              return `--- FILE ${i + 1}: ${file.file_name} ---\n${cleanContent}`;
            })
            .join("\n\n");
          childFilesContext = `\n\nREFERENCE DOCUMENTS FOR PATIENT (Use information from these files if relevant):\n${filesText}`;
        }
      } catch (e) {
        console.log("[generate-smart-content] Could not read child files:", e);
      }
    }

    const config = TaskConfig[normalizedType] || TaskConfig.chat;

    // ── Read admin-configured AI system context ──────────────────────────────
    let adminSystemContext = "";
    try {
      const { data: ctxData } = await supabaseClient
        .from("system_settings")
        .select("value")
        .eq("key", "ai_system_context")
        .maybeSingle();
      if (ctxData?.value) {
        adminSystemContext = `\n\nADMIN CONTEXT (follow these instructions for every report):\n${ctxData.value}`;
      }
    } catch (e) {
      console.log("[generate-smart-content] Could not read ai_system_context:", e);
    }

    const systemPrompt = buildSystemPrompt() + adminSystemContext;
    let result: any = null;
    let reportType: string;
    let reportTitle = "";
    let insightsToInsert: any[] = [];
    let usedFallback = false;

    // Map internal type to database type constraint
    const typeMap: Record<string, string> = {
      initial_iep: "iep",
      progress_check: "progress",
      intervention_alert: "alert",
      briefing: "summary",
      chat: "summary",
    };
    reportType = typeMap[normalizedType] || "summary";

    // Fetch therapist profession if not provided
    let therapistProfession = profession;
    if (!therapistProfession) {
      const { data: profileData } = await supabaseClient
        .from("profiles")
        .select("profession")
        .eq("id", user.id)
        .single();
      therapistProfession = profileData?.profession || "ריפוי בעיסוק";
    }

    // Current Hebrew school year (rolls over in August). e.g. "תשפ\"ה / 2025-2026".
    const computeSchoolYear = (d = new Date()): string => {
      const m = d.getMonth(); // 0=Jan
      const y = d.getFullYear();
      const startYear = m >= 7 ? y : y - 1; // August (7) onward = new school year
      return `${startYear}-${startYear + 1}`;
    };
    const currentSchoolYear = computeSchoolYear();

    // ── Resolve per-therapist DEFAULT template + instructions ────────────────
    // Stored in therapist_templates as rows with child_id=NULL and
    // type 'iep_default' / 'summary_default', content = JSON {template,instructions}.
    let effectiveTemplateContent = customTemplateContent;
    let effectiveNotes = therapistNotes;
    {
      const defaultTypeMap: Record<string, string> = {
        initial_iep: "iep_default",
        progress_check: "summary_default",
      };
      const defaultType = defaultTypeMap[normalizedType];
      if (defaultType) {
        try {
          const { data: defRow } = await supabaseClient
            .from("therapist_templates")
            .select("content")
            .eq("therapist_id", user.id)
            .is("child_id", null)
            .eq("type", defaultType)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (defRow?.content) {
            let parsed: any = {};
            try {
              parsed =
                typeof defRow.content === "string"
                  ? JSON.parse(defRow.content)
                  : defRow.content;
            } catch {
              parsed = { template: defRow.content };
            }
            // Explicit per-request template wins over the therapist default.
            if (!effectiveTemplateContent && parsed.template?.trim()) {
              effectiveTemplateContent = parsed.template.trim();
            }
            if (parsed.instructions?.trim()) {
              effectiveNotes = [parsed.instructions.trim(), therapistNotes]
                .filter(Boolean)
                .join("\n\n");
            }
          }
        } catch (e) {
          console.log(
            "[generate-smart-content] Could not read therapist default template:",
            e,
          );
        }
      }
    }

    // Fetch continuous intake chat messages for context
    let chatContext = "";
    let intakeChatMessages: any[] = [];
    if (childId) {
      try {
        const { data: messagesData } = await supabaseClient
          .from("intake_chat_messages")
          .select("role, content")
          .eq("child_id", childId)
          .order("created_at", { ascending: true });

        if (messagesData && messagesData.length > 0) {
          intakeChatMessages = messagesData;
          const formatted = messagesData
            .map(
              (m) =>
                `${m.role === "user" ? "Therapist" : m.role === "system" ? "System" : "AI Assistant"}: ${m.content}`,
            )
            .join("\n");
          chatContext = `\n\nINTAKE CHAT & CLINICAL NARRATIVE HISTORY (Use this as primary context):\n${formatted}`;
        }
      } catch (e) {
        console.log(
          "[generate-smart-content] Could not read intake chat messages:",
          e,
        );
      }
    }

    onProgress("ai");

    try {
      if (normalizedType === "initial_iep") {
        if (!childProfile) {
          return { status: 400, payload: { error: "childId required for iep" } };
        }

        // ── YEARLY VERSIONING: at most one ACTIVE iep per child ──────────────
        // Fetch the current active IEP (if any).
        const { data: activeIep } = await supabaseClient
          .from("ai_reports")
          .select("id, created_at, title, content")
          .eq("child_id", childId)
          .eq("type", "iep")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        const activeIepYear = (activeIep?.content as any)?.school_year;

        // Soft-block ONLY when an active IEP already exists for the CURRENT
        // school year and the caller did not force regeneration.
        if (activeIep && activeIepYear === currentSchoolYear && !force) {
          console.log(
            `[generate-smart-content] IEP for ${currentSchoolYear} already exists for child ${childId}: ${activeIep.id}`,
          );
          return { status: 200, payload: {
            success: true,
            alreadyExists: true,
            existingReport: {
              id: activeIep.id,
              created_at: activeIep.created_at,
              title: activeIep.title,
            },
            schoolYear: currentSchoolYear,
            message:
              "IEP for the current school year already exists. Send force=true to regenerate.",
          } };
        }

        // Use the active IEP as previous-context for the new generation.
        const prevData = activeIep
          ? { content: activeIep.content, created_at: activeIep.created_at }
          : null;

        // Parse goal bank from body or database
        let goalBank: any[] = [];
        if (requestGoalBank) {
          if (Array.isArray(requestGoalBank)) {
            goalBank = requestGoalBank;
          } else if (typeof requestGoalBank === "object") {
            goalBank = Object.entries(requestGoalBank).flatMap(
              ([category, goals]) => {
                if (Array.isArray(goals)) {
                  return goals.map((g) => ({
                    profession: normalizeProfession(therapistProfession),
                    category,
                    base_goal: g,
                    indicators: [],
                    strategies: [],
                  }));
                }
                return [];
              },
            );
          }
        }

        if (goalBank.length === 0) {
          try {
            const { data: gbData } = await supabaseClient
              .from("goal_bank")
              .select("*")
              .eq("profession", normalizeProfession(therapistProfession));
            goalBank = gbData || [];
          } catch (e) {
            console.log("Could not query goal_bank table:", e);
          }
        }

        const userPrompt =
          buildIEPPrompt(
            childProfile,
            therapistProfession,
            goalBank,
            prevData || undefined,
            effectiveNotes,
            chatContext,
            effectiveTemplateContent,
            Array.isArray(approvedGoals) ? approvedGoals : undefined,
          ) + childFilesContext;
        result = await callOpenAIWithRetry(
          systemPrompt,
          userPrompt,
          config,
          "initial_iep",
          {
            patientName: childData?.name,
            extraValues: collectKnownIdentifiers(childData),
          },
        );
        // Restore the real patient name into AI output for the therapist.
        result = restorePatientName(result, childData?.name);
        reportTitle = result.title || `תל"א ראשונית - ${childData.name}`;

        // Stamp the school year onto the report content for yearly history.
        if (result && typeof result === "object") {
          result.school_year = currentSchoolYear;
        }

        // Archive the previously-active IEP so only the new one stays active.
        // (the unique partial index allows only one type='iep' per child.)
        if (activeIep?.id) {
          const { error: archiveError } = await supabaseClient
            .from("ai_reports")
            .update({ type: "iep_archive" })
            .eq("id", activeIep.id);
          if (archiveError) {
            console.error(
              `[generate-smart-content] Failed to archive previous IEP ${activeIep.id}: ${archiveError.message}`,
            );
          }
        }

        // Save goals to child record
        if (
          result.goals &&
          Array.isArray(result.goals) &&
          result.goals.length > 0
        ) {
          const newGoals = result.goals.map((g: any, idx: number) => ({
            id: g.id || `goal_${idx + 1}`,
            description: g.description,
            status: "not_started" as const,
            category: g.category || "כללי",
          }));
          await supabaseClient
            .from("children")
            .update({ yearly_goals: newGoals })
            .eq("id", childId);
        }
      } else if (normalizedType === "progress_check") {
        if (!childProfile) {
          return { status: 400, payload: { error: "childId required for progress_check" } };
        }

        const { data: prevData } = await supabaseClient
          .from("ai_reports")
          .select("content, created_at")
          .eq("child_id", childId)
          .eq("type", reportType)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        const { data: sessionsData } = await supabaseClient
          .from("sessions")
          .select("*")
          .eq("child_id", childId)
          .order("date", { ascending: false })
          .limit(8);

        const userPrompt =
          buildProgressPrompt(
            childProfile,
            therapistProfession,
            sessionsData || [],
            prevData || undefined,
            effectiveNotes,
            chatContext,
            effectiveTemplateContent,
          ) + childFilesContext;
        result = await callOpenAIWithRetry(
          systemPrompt,
          userPrompt,
          config,
          "progress_check",
          {
            patientName: childData?.name,
            extraValues: collectKnownIdentifiers(childData),
          },
        );
        // Restore the real patient name into AI output for the therapist.
        result = restorePatientName(result, childData?.name);
        reportTitle = result.title || `ניתוח התקדמות - ${childData.name}`;

        // Convert alerts to insights
        if (result.alerts && Array.isArray(result.alerts)) {
          insightsToInsert = result.alerts.map((alert: any) => ({
            child_id: childId,
            insight_type: alert.type || "suggestion",
            message: alert.message,
            severity: alert.severity || "info",
            is_read: false,
          }));
        }

        // Auto stagnation alert for 4+ sessions with concerning status
        const { count: sessionCount } = await supabaseClient
          .from("sessions")
          .select("*", { count: "exact", head: true })
          .eq("child_id", childId);

        if ((sessionCount || 0) >= 4 && result.overall_status === "concerning") {
          insightsToInsert.push({
            child_id: childId,
            insight_type: "stagnation",
            message: `לאחר ${sessionCount} מפגשים נראה שאין התקדמות משמעותית. מומלץ לשקול שינוי באסטרטגיה הטיפולית.`,
            severity: "critical",
            is_read: false,
          });
        }
      } else if (normalizedType === "intake_chat") {
        if (!childProfile) {
          return { status: 400, payload: { error: "childId required for intake_chat" } };
        }
        const { message } = body;

        // If there's a new message, save it to DB
        if (message) {
          const { error: insertErr } = await supabaseClient
            .from("intake_chat_messages")
            .insert({
              child_id: childId,
              therapist_id: user.id,
              role: "user",
              content: message.trim(),
            });
          if (insertErr) {
            console.error(
              "[generate-smart-content] Failed to insert user message:",
              insertErr.message,
            );
          }
        }

        // Fetch all messages (including the one just added) to send to OpenAI
        const { data: dbMessages, error: msgError } = await supabaseClient
          .from("intake_chat_messages")
          .select("role, content")
          .eq("child_id", childId)
          .order("created_at", { ascending: true });

        if (msgError) {
          throw new Error(`Failed to fetch message history: ${msgError.message}`);
        }

        const intakeSystemPrompt = buildIntakeChatSystemPrompt(
          therapistProfession,
          childProfile,
        );

        // Call OpenAI with the chat history. PHI egress guard: redact every
        // message (stored welcome/therapist text may contain the real name).
        const intakeRedaction = {
          patientName: childData?.name,
          extraValues: collectKnownIdentifiers(childData),
        };
        const apiMessages = [
          { role: "system", content: redactText(intakeSystemPrompt, intakeRedaction) },
          ...(dbMessages || [])
            .filter((m) => m.role !== "system")
            .map((m) => ({
              role: m.role,
              content: redactText(m.content, intakeRedaction),
            })),
        ];

        console.log(
          `[generate-smart-content] Calling OpenAI for intake_chat, history size=${apiMessages.length}`,
        );
        const intakeModel = config.model || "gpt-5-mini";
        // gpt-5 and newer: temperature is not configurable (always 1) and
        // max_tokens is replaced by max_completion_tokens.
        const intakeIsGpt5OrNewer = /^(gpt-5|o\d)/.test(intakeModel);
        const chatCompletion = await openai.chat.completions.create({
          model: intakeModel,
          messages: apiMessages,
          ...(intakeIsGpt5OrNewer
            ? { max_completion_tokens: config.maxTokens ?? 3000 }
            : {
                temperature: config.temperature ?? 0.4,
                max_tokens: config.maxTokens ?? 3000,
              }),
          response_format: { type: "json_object" },
        });

        const responseContent = chatCompletion.choices?.[0]?.message?.content;
        if (!responseContent) {
          throw new Error("No content received from OpenAI");
        }

        // Restore the real patient name so the therapist sees it in the reply
        // and synced profile. Safe: the egress guard re-redacts on every call.
        const parsedResult = restorePatientName(
          JSON.parse(responseContent),
          childData?.name,
        );
        const assistantMessage =
          parsedResult.message || "הבנתי, תודה על העדכון.";

        // Save assistant response to DB
        const { error: assistantInsertErr } = await supabaseClient
          .from("intake_chat_messages")
          .insert({
            child_id: childId,
            therapist_id: user.id,
            role: "assistant",
            content: assistantMessage,
          });
        if (assistantInsertErr) {
          console.error(
            "[generate-smart-content] Failed to insert assistant message:",
            assistantInsertErr.message,
          );
        }

        // Sync extracted profile fields to children table
        const extracted = parsedResult.extracted_profile;
        let profileUpdated = false;
        if (extracted && typeof extracted === "object") {
          const updateObj: Record<string, any> = {};

          const textFields = [
            "diagnosis",
            "strengths",
            "adaptations",
            "sensory_notes",
            "motor_gross_notes",
            "motor_fine_notes",
            "social_notes",
            "cognitive_notes",
            "adl_notes",
          ];
          const listFields = [
            "sensory_status",
            "motor_gross_status",
            "motor_fine_status",
            "social_status",
            "cognitive_status",
            "adl_status",
          ];

          for (const field of textFields) {
            if (extracted[field] !== undefined && extracted[field] !== null) {
              updateObj[field] = extracted[field];
            }
          }

          for (const field of listFields) {
            if (extracted[field] !== undefined && extracted[field] !== null) {
              updateObj[field] = extracted[field];
            }
          }

          if (Object.keys(updateObj).length > 0) {
            const { error: updateErr } = await supabaseClient
              .from("children")
              .update(updateObj)
              .eq("id", childId);

            if (updateErr) {
              console.error(
                "[generate-smart-content] Failed to sync child profile:",
                updateErr.message,
              );
            } else {
              profileUpdated = true;
              console.log(
                "[generate-smart-content] Successfully synced child profile:",
                Object.keys(updateObj),
              );
            }
          }
        }

        result = {
          message: assistantMessage,
          extracted_profile: extracted,
          profileUpdated,
        };
        reportTitle = "שיחת אינטייק";
      } else if (normalizedType === "intervention_alert") {
        if (!childProfile) {
          return { status: 400, payload: { error: "childId required for intervention_alert" } };
        }

        const { goalDescription, relevantSessionIds } = body;
        let relevantSessions: any[] = [];

        if (relevantSessionIds && Array.isArray(relevantSessionIds)) {
          const { data: rsData } = await supabaseClient
            .from("sessions")
            .select("*")
            .in("id", relevantSessionIds);
          relevantSessions = rsData || [];
        } else {
          const { data: rsData } = await supabaseClient
            .from("sessions")
            .select("*")
            .eq("child_id", childId)
            .order("date", { ascending: false })
            .limit(4);
          relevantSessions = rsData || [];
        }

        const userPrompt =
          buildInterventionPrompt(
            childProfile,
            therapistProfession,
            goalDescription || "מטרה שלא מתקדמת",
            relevantSessions,
            therapistNotes,
          ) + childFilesContext;
        result = await callOpenAIWithRetry(
          systemPrompt,
          userPrompt,
          config,
          "intervention_alert",
          {
            patientName: childData?.name,
            extraValues: collectKnownIdentifiers(childData),
          },
        );
        // Restore the real patient name into AI output for the therapist.
        result = restorePatientName(result, childData?.name);
        reportTitle = result.title || `התערבות - ${childData.name}`;

        if (result.alert) {
          insightsToInsert = [
            {
              child_id: childId,
              insight_type: result.alert.type || "stagnation",
              message: result.alert.message,
              severity: result.alert.severity || "warning",
              is_read: false,
            },
          ];
        }
      } else if (normalizedType === "briefing") {
        const hour = new Date().getHours();
        let greeting = "בוקר טוב";
        if (hour >= 12 && hour < 17) greeting = "צהריים טובים";
        else if (hour >= 17 && hour < 21) greeting = "ערב טוב";
        else if (hour >= 21 || hour < 5) greeting = "לילה טוב";

        const daysMap = [
          "ראשון",
          "שני",
          "שלישי",
          "רביעי",
          "חמישי",
          "שישי",
          "שבת",
        ];
        const todayName = daysMap[new Date().getDay()];

        const { data: children } = await supabaseClient
          .from("children")
          .select("id, name, schedule")
          .eq("therapist_id", user.id);

        const todayPatients =
          children?.filter((c: any) =>
            c.schedule?.some((s: any) => s.day === todayName),
          ) || [];

        const twoWeeksAgo = new Date();
        twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);

        const { data: recentSessions } = await supabaseClient
          .from("sessions")
          .select("child_id, date")
          .in("child_id", children?.map((c: any) => c.id) || [])
          .gte("date", twoWeeksAgo.toISOString());

        const seenChildIds = new Set(recentSessions?.map((s: any) => s.child_id));
        const missingPatients = children
          ?.filter((c: any) => !seenChildIds.has(c.id))
          .slice(0, 1);

        let insight = "";
        if (todayPatients.length > 0) {
          insight = `היום מחכים לך ${todayPatients.length} מטופלים. `;
        } else {
          insight = "אין לך מטופלים קבועים שרשומים להיום. ";
        }

        if (missingPatients && missingPatients.length > 0) {
          insight += `שים לב ש${missingPatients[0].name} לא הגיע בשבועיים האחרונים.`;
        } else {
          insight += "כל המטופלים הגיעו באופן סדיר.";
        }

        result = {
          greeting: `${greeting}, ${body.clinicalData?.therapistName || ""}!`,
          insight,
        };
        reportTitle = "סיכום יומי";
      } else if (normalizedType === "chat") {
        const { question, clinicalData } = body;
        // Use childProfile from DB if available, otherwise from clinicalData
        const chatProfile = childProfile || {
          gender: clinicalData?.gender || "זכר",
          age: clinicalData?.age || 0,
          diagnosis: clinicalData?.diagnosis || "N/A",
          strengths: clinicalData?.strengths || "N/A",
          adaptations: clinicalData?.adaptations || "N/A",
          background: clinicalData?.background || "N/A",
        };

        const sessionsContext =
          clinicalData?.sessions && clinicalData.sessions.length > 0
            ? `Recent sessions:\n${clinicalData.sessions.map((s: any) => `- ${s.date}: ${s.obs || ""}`).join("\n")}`
            : "";

        const chatProf = normalizeProfession(therapistProfession);
        const chatProfEn = getProfessionEnglish(chatProf);

        const userPrompt =
          `You are a ${chatProfEn} (${chatProf}) expert. The patient is a ${chatProfile.gender === "נקבה" ? "girl" : "boy"} aged ${chatProfile.age}.

Therapist question: ${question || clinicalData?.query || "No question"}

Patient background: Diagnosis ${chatProfile.diagnosis || "N/A"}, Strengths: ${chatProfile.strengths || "N/A"}, Adaptations: ${chatProfile.adaptations || "N/A"}, Background: ${chatProfile.background || "N/A"}.

${sessionsContext}

Answer in professional, concise Hebrew. Be specific and actionable. If the question is not related to therapy, politely redirect to therapy topics.

Return your answer as JSON in this exact format:
{
  "answer": "your detailed professional response in Hebrew here"
}` + childFilesContext;

        result = await callOpenAIWithRetry(
          systemPrompt,
          userPrompt,
          config,
          "chat",
          {
            patientName: childData?.name,
            extraValues: collectKnownIdentifiers(childData),
          },
        );
        // Restore the real patient name into AI output for the therapist.
        result = restorePatientName(result, childData?.name);
        reportTitle = "תשובת צ'אט";
      } else {
        return { status: 400, payload: { error: "Unknown type" } };
      }
    } catch (aiError: any) {
      console.error(
        `[generate-smart-content] AI call failed: ${aiError.message}`,
      );
      // Use fallback
      const fallbackName = childData?.name || "מטופל";
      result = buildFallbackResponse(normalizedType, fallbackName);
      reportTitle = result.title || "דוח חלופי";
      usedFallback = true;
    }

    onProgress("saving");

    // Save report to DB (skip for chat)
    let savedReportId: string | null = null;
    let savedReportCreatedAt: string | null = null;
    if (normalizedType !== "chat") {
      let saveError: { message?: string } | null = null;
      const { data: savedReport, error: reportError } = await supabaseClient
        .from("ai_reports")
        .insert([
          {
            child_id: childId || null,
            therapist_id: user.id,
            type: reportType,
            title: reportTitle.replace("[PATIENT_NAME]", childData?.name || "מטופל"),
            content: result,
            ai_model: config.model + (usedFallback ? " (fallback)" : ""),
            is_read: false,
            // Store the therapist profession for traceability (column may not exist yet — gracefully ignored)
            ...(therapistProfession
              ? { therapist_profession: therapistProfession }
              : {}),
          },
        ])
        .select("id, created_at")
        .maybeSingle();

      saveError = reportError;
      savedReportId = savedReport?.id ?? null;
      savedReportCreatedAt = savedReport?.created_at ?? null;
      if (reportError && reportError.message?.includes("therapist_profession")) {
        // If profession column doesn't exist yet, retry without it
        const { data: retryReport, error: retryError } = await supabaseClient
          .from("ai_reports")
          .insert([
            {
              child_id: childId || null,
              therapist_id: user.id,
              type: reportType,
              title: reportTitle.replace(
                "[PATIENT_NAME]",
                childData?.name || "מטופל",
              ),
              content: result,
              ai_model: config.model + (usedFallback ? " (fallback)" : ""),
              is_read: false,
            },
          ])
          .select("id, created_at")
          .maybeSingle();
        saveError = retryError;
        savedReportId = retryReport?.id ?? null;
        savedReportCreatedAt = retryReport?.created_at ?? null;
      }

      if (saveError) {
        console.error(
          `[generate-smart-content] Failed to save report: ${saveError.message}`,
        );
        // Child-scoped reports (e.g. a yearly תל"א) MUST persist — never report
        // success for an unsaved one, that silently loses data the UI claims was
        // created. Ephemeral, child-less reports such as the dashboard briefing
        // are best-effort: their result is still returned even if it isn't saved.
        if (childId) {
          return { status: 500, payload: {
            error: "save_failed",
            message:
              saveError.message || "Failed to save the generated report.",
          } };
        }
      }

      // Create & store the Word (.docx) version of a תל"א right away so the
      // first "view" is instant. Best-effort: a failure here must not fail
      // the generation — the view endpoint backfills on first open.
      if (!saveError && reportType === "iep" && savedReportId && childData) {
        try {
          await ensureIepDocx(
            supabaseClient,
            {
              id: savedReportId,
              child_id: childId,
              content: result,
              created_at: savedReportCreatedAt,
              therapist_profession: therapistProfession || null,
            },
            childData,
          );
          console.log(
            `[generate-smart-content] Created IEP docx for report ${savedReportId}`,
          );
        } catch (docxErr: any) {
          console.error(
            `[generate-smart-content] IEP docx creation failed (will backfill on first view): ${docxErr?.message}`,
          );
        }
      }
    }

    // Save insights
    if (insightsToInsert.length > 0) {
      const { error: insightsError } = await supabaseClient
        .from("ai_insights")
        .insert(insightsToInsert);

      if (insightsError) {
        console.error(
          `[generate-smart-content] Failed to save insights: ${insightsError.message}`,
        );
      }
    }

    return { status: 200, payload: {
      success: true,
      data: result,
      childName: childData?.name || null,
      usedFallback,
    } };
  } catch (error: any) {
    console.error(`[generate-smart-content] Fatal error: ${error.message}`);
    return { status: 500, payload: { error: error.message } };
  }
}

router.post("/generate-smart-content", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const supabaseClient = makeSupabaseClient(authHeader);
    const {
      data: { user },
    } = await supabaseClient.auth.getUser();
    if (!user) {
      return res.status(401).json({ error: "User not found" });
    }

    const body = req.body || {};

    // ── ASYNC JOB PATH ──────────────────────────────────────────────────────
    // Client sends async=true: start the generation in the background and
    // return a job id immediately. The client polls GET /smart-content-jobs/:id.
    // This removes browser/proxy timeout risk on 2+ minute AI calls and makes
    // the result recoverable after a page refresh.
    if (body.async) {
      const rawType = String(body.type || "");
      const jobType = TYPE_NORMALIZATION[rawType] || rawType;
      const jobChildId = body.childId ? String(body.childId) : null;

      // Duplicate guard: if a generation for this user+child+type is already
      // in flight, return that job instead of starting a second one.
      const existing = findActiveJob(user.id, jobChildId, jobType);
      if (existing) {
        console.log(
          `[generate-smart-content] Reusing in-flight job ${existing.id} for user=${user.id} child=${jobChildId} type=${jobType}`,
        );
        return res.status(202).json({
          jobId: existing.id,
          stage: existing.stage,
          startedAt: existing.createdAt,
          reused: true,
        });
      }

      const job = createJob(user.id, jobChildId, jobType);
      console.log(
        `[generate-smart-content] Started job ${job.id} for user=${user.id} child=${jobChildId} type=${jobType}`,
      );

      // Fire and forget — job state carries the outcome.
      executeSmartContent(supabaseClient, user, body, (stage) =>
        setJobStage(job.id, stage),
      )
        .then((result) => finishJob(job.id, result))
        .catch((err: any) => {
          console.error(
            `[generate-smart-content] Job ${job.id} crashed: ${err?.message}`,
          );
          failJob(job.id, err?.message || "Generation failed");
        });

      return res.status(202).json({
        jobId: job.id,
        stage: job.stage,
        startedAt: job.createdAt,
        reused: false,
      });
    }

    // ── SYNC PATH (legacy) ──────────────────────────────────────────────────
    const outcome = await executeSmartContent(supabaseClient, user, body);
    return res.status(outcome.status).json(outcome.payload);
  } catch (error: any) {
    console.error(`[generate-smart-content] Fatal error: ${error.message}`);
    return res.status(500).json({ error: error.message });
  }
});

// Poll a background generation job. Returns stage while running; when done,
// returns the same payload shape the sync route would have returned.
router.get("/smart-content-jobs/:jobId", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    const supabaseClient = makeSupabaseClient(authHeader);
    const {
      data: { user },
    } = await supabaseClient.auth.getUser();
    if (!user) {
      return res.status(401).json({ error: "User not found" });
    }

    const job = getJob(req.params.jobId);
    if (!job || job.userId !== user.id) {
      // Unknown job (e.g. server restarted). The client falls back to
      // checking ai_reports for a report created after the job started.
      return res.status(404).json({ error: "job_not_found" });
    }

    if (job.stage === "done" || job.stage === "error") {
      return res.status(200).json({
        jobId: job.id,
        stage: job.stage,
        startedAt: job.createdAt,
        finishedAt: job.finishedAt,
        resultStatus: job.result?.status ?? null,
        result: job.result?.payload ?? null,
        error: job.error,
      });
    }

    return res.status(200).json({
      jobId: job.id,
      stage: job.stage,
      startedAt: job.createdAt,
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

// ── IEP Word document (create-once & open) ───────────────────────────────────
// Returns a short-lived signed URL for the stored .docx of a תל"א report,
// creating (backfilling) the document on first view for plans generated
// before this feature existed. All reads/writes go through the caller's
// RLS-scoped client, so only therapists allowed to see the child succeed.
router.post("/iep-docx", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const supabaseClient = makeSupabaseClient(authHeader);
    const {
      data: { user },
    } = await supabaseClient.auth.getUser();
    if (!user) {
      return res.status(401).json({ error: "User not found" });
    }

    const reportId = String(req.body?.reportId || "").trim();
    if (!reportId) {
      return res.status(400).json({ error: "reportId required" });
    }

    // RLS enforces access: a therapist without access to the child gets no row.
    // select("*") keeps this resilient to the optional therapist_profession column.
    const { data: report, error: reportError } = await supabaseClient
      .from("ai_reports")
      .select("*")
      .eq("id", reportId)
      .in("type", ["iep", "iep_archive"])
      .maybeSingle();

    if (reportError || !report || !report.child_id) {
      return res.status(404).json({ error: "Report not found" });
    }

    // select("*") — the children table has no birth_date column in some
    // environments; the docx builder handles missing optional fields.
    const { data: child, error: childError } = await supabaseClient
      .from("children")
      .select("*")
      .eq("id", report.child_id)
      .maybeSingle();

    if (childError || !child) {
      return res.status(404).json({ error: "Child not found" });
    }

    const link = await ensureIepDocx(supabaseClient, report, child);
    const signedUrl = await signIepDocxUrl(supabaseClient, link.storage_path);

    return res.status(200).json({
      signedUrl,
      fileName: link.file_name,
      storagePath: link.storage_path,
    });
  } catch (error: any) {
    console.error(`[iep-docx] Error: ${error.message}`);
    return res.status(500).json({ error: error.message });
  }
});

export default router;
