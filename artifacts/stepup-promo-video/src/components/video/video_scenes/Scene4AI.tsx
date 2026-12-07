import { motion } from "framer-motion";
import { useState } from "react";
import { useSceneTimer } from "@/lib/video/hooks";

export function Scene4AI() {
  const [beat, setBeat] = useState(0);
  useSceneTimer([
    { time: 0, callback: () => setBeat(1) },
    { time: 850, callback: () => setBeat(2) },
    { time: 1850, callback: () => setBeat(3) },
    { time: 3150, callback: () => setBeat(4) },
    { time: 4700, callback: () => setBeat(5) },
    { time: 6200, callback: () => setBeat(6) },
    { time: 7100, callback: () => setBeat(7) },
  ]);

  return (
    <motion.section
      className="scene-surface bg-[#EFF6FF] text-[#0F172A]"
      dir="rtl"
      initial={{ clipPath: "inset(0 0 0 100%)", scale: 1.04 }}
      animate={{ clipPath: "inset(0 0 0 0%)", scale: 1 }}
      exit={{ clipPath: "inset(0 0 100% 0)", scale: 0.97, opacity: 0 }}
      transition={{ duration: 0.62, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="safe-content sharing-layout">
        <header className="sharing-heading" dir="rtl">
          <motion.span
            className="scene-kicker"
            initial={{ y: 18, opacity: 0 }}
            animate={{ y: beat >= 1 ? 0 : 18, opacity: beat >= 1 ? 1 : 0 }}
          >
            שיתוף עם שליטה
          </motion.span>
          <motion.h2
            className="scene-title mt-[1.4cqh]"
            initial={{ y: 22, opacity: 0 }}
            animate={{ y: beat >= 1 ? 0 : 22, opacity: beat >= 1 ? 1 : 0 }}
          >
            קוד מיידי.
            <span className="text-[#2563EB]"> טיוטה לבדיקה.</span>
          </motion.h2>
          <motion.p
            className="scene-copy mt-[1cqh] text-slate-600"
            initial={{ opacity: 0 }}
            animate={{ opacity: beat >= 2 ? 1 : 0 }}
          >
            הרשאה מדויקת, בלי אימייל ובלי הזמנה ממתינה.
          </motion.p>
        </header>

        <div className="sharing-panels">
          <motion.article
            className="surface-card share-code-card"
            initial={{ x: 30, opacity: 0, rotate: 1 }}
            animate={{ x: beat >= 2 ? 0 : 30, opacity: beat >= 2 ? 1 : 0, rotate: 0 }}
            transition={{ duration: 0.5 }}
          >
            <div className="flex items-center justify-between">
              <span className="text-[clamp(12px,1.2cqw,16px)] font-extrabold text-slate-500">קוד חד־פעמי · המחשה</span>
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-[clamp(10px,1cqw,13px)] font-extrabold text-emerald-700">מוכן לשיתוף</span>
            </div>
            <motion.div
              className="share-code"
              initial={{ letterSpacing: ".3em", opacity: 0.3 }}
              animate={{ letterSpacing: beat >= 3 ? ".16em" : ".3em", opacity: beat >= 3 ? 1 : 0.3 }}
              transition={{ duration: 0.4 }}
              dir="ltr"
            >
              7K4·M2P
            </motion.div>
            <div className="permission-line">
              <span className="permission-shield">✓</span>
              <span>צפייה בתוכנית בלבד</span>
            </div>
            <motion.div
              className="share-arrow"
              initial={{ scaleX: 0 }}
              animate={{ scaleX: beat >= 4 ? 1 : 0 }}
              transition={{ duration: 0.45 }}
            />
            <motion.p
              className="share-footnote"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: beat >= 4 ? 1 : 0, y: beat >= 4 ? 0 : 8 }}
            >
              מעבירים קוד — והשותף נכנס מיד.
            </motion.p>
          </motion.article>

          <motion.article
            className="surface-card ai-draft-card"
            initial={{ y: 38, opacity: 0 }}
            animate={{ y: beat >= 3 ? 0 : 38, opacity: beat >= 3 ? 1 : 0 }}
            transition={{ duration: 0.52 }}
          >
            <div className="flex items-center gap-3 border-b border-slate-100 pb-[1.25cqh]">
              <span className="ai-mark">AI</span>
              <div className="min-w-0">
                <p className="m-0 text-[clamp(13px,1.35cqw,18px)] font-extrabold">טיוטת סיכום מפגש</p>
                <p className="mt-0.5 text-[clamp(10px,1cqw,13px)] font-semibold text-slate-500">דוגמה סינתטית · ללא פרטים מזהים</p>
              </div>
            </div>
            <div className="draft-lines" aria-hidden="true">
              <motion.span initial={{ scaleX: 0 }} animate={{ scaleX: beat >= 4 ? 1 : 0 }} transition={{ duration: .5 }} />
              <motion.span initial={{ scaleX: 0 }} animate={{ scaleX: beat >= 5 ? 1 : 0 }} transition={{ duration: .48 }} />
              <motion.span initial={{ scaleX: 0 }} animate={{ scaleX: beat >= 5 ? 1 : 0 }} transition={{ duration: .48, delay: .1 }} />
            </div>
            <motion.div
              className="review-banner"
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: beat >= 6 ? 1 : 0.92, opacity: beat >= 6 ? 1 : 0 }}
              transition={{ type: "spring", stiffness: 240, damping: 22 }}
            >
              <span className="review-check">✓</span>
              <span><strong>טיוטה לבדיקה</strong><br />נדרשים בדיקה ואישור איש המקצוע</span>
            </motion.div>
            <motion.div
              className="review-stroke"
              initial={{ scaleX: 0 }}
              animate={{ scaleX: beat >= 7 ? 1 : 0 }}
              transition={{ duration: 0.42 }}
            />
          </motion.article>
        </div>
      </div>
    </motion.section>
  );
}
