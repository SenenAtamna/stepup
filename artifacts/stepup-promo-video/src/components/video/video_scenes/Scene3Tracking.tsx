import { motion } from "framer-motion";
import { useState } from "react";
import { useSceneTimer } from "@/lib/video/hooks";

const contributors = [
  { role: "ריפוי בעיסוק", initials: "ר״ע", color: "bg-blue-600", note: "מתארגן לקראת מעבר בין פעילויות" },
  { role: "קלינאות תקשורת", initials: "ק״ת", color: "bg-indigo-600", note: "יוזם בקשה בעזרת תמיכה חזותית" },
  { role: "צוות חינוכי", initials: "ח״צ", color: "bg-sky-600", note: "משתתף יותר בזמן עבודה בקבוצה" },
];

export function Scene3Tracking() {
  const [beat, setBeat] = useState(0);
  useSceneTimer([
    { time: 0, callback: () => setBeat(1) },
    { time: 800, callback: () => setBeat(2) },
    { time: 1950, callback: () => setBeat(3) },
    { time: 3300, callback: () => setBeat(4) },
    { time: 5150, callback: () => setBeat(5) },
    { time: 6400, callback: () => setBeat(6) },
  ]);

  return (
    <motion.section
      className="scene-surface bg-[#0F172A] text-white"
      dir="rtl"
      initial={{ clipPath: "inset(100% 0 0 0)", scale: 1.03 }}
      animate={{ clipPath: "inset(0% 0 0 0)", scale: 1 }}
      exit={{ clipPath: "inset(0 100% 0 0)", scale: 0.97, opacity: 0 }}
      transition={{ duration: 0.62, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="absolute inset-0 opacity-30" aria-hidden="true">
        <motion.div
          className="absolute -right-[12%] top-[-25%] h-[80cqh] w-[80cqh] rounded-full border border-[#60A5FA]/40"
          animate={{ rotate: -360 }}
          transition={{ duration: 36, repeat: Infinity, ease: "linear" }}
        />
        <div className="absolute bottom-[18%] right-0 h-px w-[80%] bg-gradient-to-l from-transparent via-[#60A5FA] to-transparent" />
      </div>
      <div className="safe-content ecological-layout">
        <div className="ecological-heading" dir="rtl">
          <motion.span
            className="scene-kicker"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: beat >= 1 ? 1 : 0, scale: beat >= 1 ? 1 : 0.9 }}
          >
            צוות אחד, נקודת מבט רחבה
          </motion.span>
          <motion.h2
            className="scene-title mt-[1.6cqh]"
            initial={{ x: 24, opacity: 0 }}
            animate={{ x: beat >= 1 ? 0 : 24, opacity: beat >= 1 ? 1 : 0 }}
          >
            תוכנית שנבנית
            <br />
            <span className="text-[#60A5FA]">מכמה קולות.</span>
          </motion.h2>
          <motion.p
            className="scene-copy mt-[1.4cqh] max-w-[32em] text-slate-300"
            initial={{ opacity: 0 }}
            animate={{ opacity: beat >= 2 ? 1 : 0 }}
          >
            תצפיות נפרדות; בעל התיק מאחד לתוכנית. גם בעבודה עצמאית, בלי ארגון.
          </motion.p>
        </div>

        <div className="ecological-workflow" aria-label="איסוף תצפיות וחיבור לתוכנית">
          <div className="contributor-stack">
            {contributors.map((person, index) => (
              <motion.article
                key={person.role}
                className="contributor-card"
                initial={{ x: -36, opacity: 0, rotate: -1 }}
                animate={{ x: beat >= 3 ? 0 : -36, opacity: beat >= 3 ? 1 : 0, rotate: 0 }}
                transition={{ duration: 0.42, delay: index * 0.18 }}
              >
                <span className={`person-avatar ${person.color}`}>{person.initials}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[clamp(12px,1.35cqw,18px)] font-extrabold text-slate-800">{person.role}</span>
                  <span className="mt-1 block text-[clamp(11px,1.08cqw,15px)] font-semibold leading-snug text-slate-500">{person.note}</span>
                </span>
                <span className="observation-dot" aria-hidden="true" />
              </motion.article>
            ))}
          </div>

          <div className="workflow-connector" aria-hidden="true">
            <motion.div
              className="connector-path"
              initial={{ scaleX: 0, opacity: 0 }}
              animate={{ scaleX: beat >= 4 ? 1 : 0, opacity: beat >= 4 ? 1 : 0 }}
              transition={{ duration: 0.6 }}
            />
            <motion.span
              className="connector-node"
              initial={{ scale: 0 }}
              animate={{ scale: beat >= 4 ? [0, 1.2, 1] : 0 }}
              transition={{ duration: 0.45 }}
            />
          </div>

          <motion.article
            className="plan-card"
            initial={{ scale: 0.88, opacity: 0, y: 26 }}
            animate={{ scale: beat >= 5 ? 1 : 0.88, opacity: beat >= 5 ? 1 : 0, y: beat >= 5 ? 0 : 26 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="flex items-center gap-3 border-b border-slate-100 pb-[1.5cqh]">
              <span className="plan-icon">ת</span>
              <div>
                <p className="m-0 text-[clamp(12px,1.2cqw,16px)] font-bold text-slate-500">תוכנית אישית</p>
                <p className="mt-0.5 text-[clamp(16px,1.8cqw,24px)] font-extrabold text-slate-900">תל״א אקולוגית · תח״י</p>
                <p className="m-0 text-[clamp(10px,1cqw,13px)] font-semibold text-slate-500">איחוד התצפיות בידי בעל התיק</p>
              </div>
            </div>
            <div className="mt-[1.5cqh] flex flex-col gap-[1.2cqh]">
              {["יעדים ותמיכות", "התאמות בסביבה", "חלוקת אחריות"].map((label, index) => (
                <motion.div
                  key={label}
                  className="plan-item"
                  initial={{ width: "35%", opacity: 0 }}
                  animate={{ width: beat >= 6 ? ["35%", "100%"] : "35%", opacity: beat >= 6 ? 1 : 0 }}
                  transition={{ duration: 0.55, delay: index * 0.12 }}
                >
                  <span className="plan-item-check" aria-hidden="true">✓</span>
                  <span>{label}</span>
                </motion.div>
              ))}
            </div>
          </motion.article>
        </div>
      </div>
    </motion.section>
  );
}
