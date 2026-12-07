import { motion } from "framer-motion";
import { useState } from "react";
import { useSceneTimer } from "@/lib/video/hooks";

const goals = ["תקשורת יומיומית", "השתתפות בקבוצה", "עצמאות במשימה"];

export function Scene2Scheduling() {
  const [beat, setBeat] = useState(0);
  useSceneTimer([
    { time: 0, callback: () => setBeat(1) },
    { time: 750, callback: () => setBeat(2) },
    { time: 1750, callback: () => setBeat(3) },
    { time: 3050, callback: () => setBeat(4) },
    { time: 5000, callback: () => setBeat(5) },
  ]);

  return (
    <motion.section
      className="scene-surface bg-[#F8FAFC] text-[#0F172A]"
      dir="rtl"
      initial={{ clipPath: "inset(0 100% 0 0)", scale: 1.04 }}
      animate={{ clipPath: "inset(0 0% 0 0)", scale: 1 }}
      exit={{ clipPath: "inset(0 0 100% 0)", scale: 1.04, opacity: 0 }}
      transition={{ duration: 0.62, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="safe-content frame-split">
        <div className="feature-copy" dir="rtl">
          <motion.span
            className="scene-kicker"
            initial={{ x: 24, opacity: 0 }}
            animate={{ x: beat >= 1 ? 0 : 24, opacity: beat >= 1 ? 1 : 0 }}
          >
            <span className="scene-kicker-dot" /> תיעוד מפגש
          </motion.span>
          <motion.h2
            className="scene-title mt-[2cqh]"
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: beat >= 1 ? 0 : 24, opacity: beat >= 1 ? 1 : 0 }}
            transition={{ duration: 0.46 }}
          >
            רגע מהמפגש.
            <br />
            <span className="text-[#2563EB]">מתועד וברור.</span>
          </motion.h2>
          <motion.p
            className="scene-copy mt-[1.7cqh] max-w-[31em] text-slate-600"
            initial={{ opacity: 0 }}
            animate={{ opacity: beat >= 2 ? 1 : 0 }}
            transition={{ duration: 0.38 }}
          >
            רישום גמיש של מפגש, עם מעקב יעדים שאפשר לחזור אליו.
          </motion.p>
          <motion.div
            className="mt-[3cqh] flex flex-wrap gap-2"
            initial={{ y: 18, opacity: 0 }}
            animate={{ y: beat >= 4 ? 0 : 18, opacity: beat >= 4 ? 1 : 0 }}
            transition={{ duration: 0.4 }}
          >
            <span className="rounded-full bg-blue-50 px-4 py-2 text-[clamp(12px,1.25cqw,17px)] font-bold text-blue-800">תיעוד קצר</span>
            <span className="rounded-full bg-slate-100 px-4 py-2 text-[clamp(12px,1.25cqw,17px)] font-bold text-slate-700">ללא הבטחות — רק תמונת מצב</span>
          </motion.div>
        </div>

        <motion.div
          className="surface-card documentation-card"
          initial={{ y: 50, rotate: 1.2, opacity: 0 }}
          animate={{ y: beat >= 2 ? 0 : 50, rotate: beat >= 2 ? 0 : 1.2, opacity: beat >= 2 ? 1 : 0 }}
          transition={{ duration: 0.58, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-[1.6cqh]">
            <div>
              <p className="m-0 text-[clamp(12px,1.2cqw,17px)] font-bold text-slate-500">רישום מפגש · היום</p>
              <p className="mt-1 text-[clamp(18px,2cqw,27px)] font-extrabold">סיכום עבודה</p>
            </div>
            <div className="grid h-[clamp(34px,5cqh,56px)] w-[clamp(34px,5cqh,56px)] place-items-center rounded-2xl bg-blue-50 text-blue-700">
              <span className="text-[clamp(18px,2.1cqw,28px)] font-black">+</span>
            </div>
          </div>
          <div className="mt-[1.8cqh] flex flex-col gap-[1.1cqh]">
            {goals.map((goal, index) => (
              <motion.div
                key={goal}
                className="goal-row"
                initial={{ x: 26, opacity: 0 }}
                animate={{ x: beat >= 3 ? 0 : 26, opacity: beat >= 3 ? 1 : 0 }}
                transition={{ duration: 0.35, delay: index * 0.12 }}
              >
                <span className="goal-check" aria-hidden="true">{index === 1 ? "•" : "✓"}</span>
                <span className="flex-1 text-[clamp(13px,1.45cqw,19px)] font-bold text-slate-700">{goal}</span>
                <span className="h-2 w-[18%] rounded-full bg-blue-100"><span className={`block h-full rounded-full bg-blue-500 ${index === 1 ? "w-1/2" : "w-3/4"}`} /></span>
              </motion.div>
            ))}
          </div>
          <motion.div
            className="mt-[1.8cqh] rounded-2xl bg-slate-50 p-[1.5cqh] text-[clamp(12px,1.35cqw,18px)] font-semibold leading-relaxed text-slate-600"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: beat >= 4 ? 1 : 0, scale: beat >= 4 ? 1 : 0.97 }}
          >
            מה עבד היום? <span className="text-slate-400">תצפית קצרה נשמרה לצד היעדים.</span>
          </motion.div>
          <motion.div
            className="absolute bottom-[7%] left-[6%] rounded-full bg-[#0F172A] px-4 py-2 text-[clamp(11px,1.1cqw,15px)] font-bold text-white"
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: beat >= 5 ? 1 : 0.7, opacity: beat >= 5 ? 1 : 0 }}
            transition={{ type: "spring", stiffness: 280, damping: 20 }}
          >
            נשמר בתיק
          </motion.div>
        </motion.div>
      </div>
    </motion.section>
  );
}
