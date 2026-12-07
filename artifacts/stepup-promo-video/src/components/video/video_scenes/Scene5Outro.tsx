import { motion } from "framer-motion";
import { useState } from "react";
import { useSceneTimer } from "@/lib/video/hooks";

export function Scene5Outro() {
  const [beat, setBeat] = useState(0);
  useSceneTimer([
    { time: 0, callback: () => setBeat(1) },
    { time: 650, callback: () => setBeat(2) },
    { time: 1450, callback: () => setBeat(3) },
    { time: 3600, callback: () => setBeat(4) },
    { time: 5350, callback: () => setBeat(5) },
  ]);

  return (
    <motion.section
      className="scene-surface bg-[#0F172A] text-white"
      dir="rtl"
      initial={{ clipPath: "circle(0% at 50% 50%)", scale: 1.03 }}
      animate={{ clipPath: "circle(150% at 50% 50%)", scale: 1 }}
      exit={{ clipPath: "circle(0% at 50% 50%)", scale: 0.98, opacity: 0 }}
      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="absolute inset-0" aria-hidden="true">
        <motion.div
          className="absolute left-1/2 top-1/2 h-[58cqh] w-[58cqh] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#60A5FA]/35"
          animate={{ scale: [0.96, 1.04, 0.96], rotate: [0, 8, 0] }}
          transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
        />
        <div className="absolute inset-x-[12%] bottom-[18%] h-px bg-gradient-to-l from-transparent via-[#60A5FA]/70 to-transparent" />
      </div>
      <div className="safe-content outro-layout">
        <motion.div
          className="outro-lockup"
          initial={{ scale: 0.78, opacity: 0 }}
          animate={{ scale: beat >= 1 ? 1 : 0.78, opacity: beat >= 1 ? 1 : 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 22 }}
        >
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}favicon.svg`} alt="סמל StepUp" />
          <span className="outro-wordmark">StepUp</span>
        </motion.div>
        <motion.p
          className="outro-domain"
          initial={{ y: 14, opacity: 0 }}
          animate={{ y: beat >= 2 ? 0 : 14, opacity: beat >= 2 ? 1 : 0 }}
          transition={{ duration: 0.4 }}
          dir="ltr"
        >
          stepupapp.co
        </motion.p>
        <motion.div
          className="outro-cta"
          initial={{ y: 24, opacity: 0, scale: 0.94 }}
          animate={{ y: beat >= 3 ? 0 : 24, opacity: beat >= 3 ? 1 : 0, scale: beat >= 3 ? 1 : 0.94 }}
          transition={{ duration: 0.5 }}
        >
          פתחו חשבון בחינם
        </motion.div>
        <motion.p
          className="outro-caption"
          initial={{ opacity: 0 }}
          animate={{ opacity: beat >= 4 ? 1 : 0 }}
          transition={{ duration: 0.35 }}
        >
          תכנון ברור. שותפות רחבה. עבודה מחוברת.
        </motion.p>
        <motion.div
          className="outro-loop-line"
          initial={{ scaleX: 0 }}
          animate={{ scaleX: beat >= 5 ? 1 : 0 }}
          transition={{ duration: 0.55 }}
        />
      </div>
    </motion.section>
  );
}
