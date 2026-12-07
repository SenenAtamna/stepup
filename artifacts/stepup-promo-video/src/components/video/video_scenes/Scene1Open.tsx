import { motion } from "framer-motion";
import { useState } from "react";
import { useSceneTimer } from "@/lib/video/hooks";

export function Scene1Open() {
  const [beat, setBeat] = useState(0);
  useSceneTimer([
    { time: 0, callback: () => setBeat(1) },
    { time: 450, callback: () => setBeat(2) },
    { time: 1250, callback: () => setBeat(3) },
    { time: 2500, callback: () => setBeat(4) },
    { time: 3200, callback: () => setBeat(5) },
  ]);

  return (
    <motion.section
      className="scene-surface bg-[#0F172A] text-white"
      dir="rtl"
      initial={{ clipPath: "inset(0 0 100% 0)", scale: 1.03 }}
      animate={{ clipPath: "inset(0 0 0% 0)", scale: 1 }}
      exit={{ clipPath: "inset(0 0 0 100%)", scale: 0.97, opacity: 0 }}
      transition={{ duration: 0.62, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="absolute inset-0 opacity-30" aria-hidden="true">
        <motion.div
          className="absolute left-[-8%] top-[12%] h-[72cqh] w-[72cqh] rounded-full border border-[#60A5FA]/50"
          animate={{ rotate: 360, scale: [1, 1.08, 1] }}
          transition={{ rotate: { duration: 24, repeat: Infinity, ease: "linear" }, scale: { duration: 5, repeat: Infinity } }}
        />
        <div className="absolute bottom-[12%] right-[8%] h-px w-[70%] bg-gradient-to-l from-[#60A5FA] via-white/35 to-transparent" />
      </div>
      <div className="safe-content open-layout">
        <motion.div
          className="open-brand"
          initial={{ scale: 0.74, opacity: 0 }}
          animate={{ scale: beat >= 1 ? 1 : 0.74, opacity: beat >= 1 ? 1 : 0 }}
          transition={{ type: "spring", stiffness: 280, damping: 22 }}
        >
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}favicon.svg`} alt="סמל StepUp" />
          <span className="open-wordmark">StepUp</span>
        </motion.div>
        <div className="open-copy" dir="rtl">
          <motion.span
            className="scene-kicker"
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: beat >= 2 ? 0 : 16, opacity: beat >= 2 ? 1 : 0 }}
            transition={{ duration: 0.42 }}
          >
            <span className="scene-kicker-dot" /> הכל מתחבר
          </motion.span>
          <motion.h1
            className="scene-title"
            initial={{ y: 32, opacity: 0 }}
            animate={{ y: beat >= 2 ? 0 : 32, opacity: beat >= 2 ? 1 : 0 }}
            transition={{ duration: 0.55, delay: 0.05 }}
          >
            כל התכנון החינוכי־טיפולי
            <br />
            <span className="text-[#60A5FA]">במקום אחד —</span>
          </motion.h1>
          <motion.p
            className="scene-copy mt-[2.2cqh] max-w-[42em] text-slate-300"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: beat >= 3 ? 1 : 0, x: beat >= 3 ? 0 : 24 }}
            transition={{ duration: 0.48 }}
          >
            למטפלים, צוותים ומסגרות
          </motion.p>
          <motion.div
            className="open-rule"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: beat >= 5 ? 1 : 0 }}
            transition={{ duration: 0.55, ease: "easeOut" }}
          />
        </div>
      </div>
    </motion.section>
  );
}
