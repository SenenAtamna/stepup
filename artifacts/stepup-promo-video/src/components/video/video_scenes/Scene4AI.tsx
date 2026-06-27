import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';

export function Scene4AI() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const timers = [
      setTimeout(() => setPhase(1), 500),
      setTimeout(() => setPhase(2), 1500),
      setTimeout(() => setPhase(3), 2800),
      setTimeout(() => setPhase(4), 4000),
    ];
    return () => timers.forEach(t => clearTimeout(t));
  }, []);

  return (
    <motion.div className="absolute inset-0 bg-[#3B82F6] flex flex-col items-center justify-center p-16 overflow-hidden"
      initial={{ scale: 0.8, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.8, ease: "easeOut" }}
    >
      <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-white to-transparent" />

      <motion.div className="text-center z-10" dir="rtl">
        <motion.h2 
          className="text-6xl font-black text-white font-display mb-4"
          initial={{ opacity: 0, y: -30 }}
          animate={phase >= 1 ? { opacity: 1, y: 0 } : { opacity: 0, y: -30 }}
          transition={{ duration: 0.6 }}
        >
          יצירת תל"א בקליק
        </motion.h2>
        <motion.p 
          className="text-2xl text-blue-100 font-display mb-12"
          initial={{ opacity: 0 }}
          animate={phase >= 1 ? { opacity: 1 } : { opacity: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
        >
          בינה מלאכותית שכותבת עבורך דוחות סיכום טיפול.
        </motion.p>
      </motion.div>

      <motion.div 
        className="w-[800px] h-[400px] bg-white rounded-2xl shadow-2xl flex flex-col overflow-hidden z-10"
        initial={{ y: 100, opacity: 0 }}
        animate={phase >= 2 ? { y: 0, opacity: 1 } : { y: 100, opacity: 0 }}
        transition={{ type: 'spring', damping: 20 }}
      >
        <div className="bg-slate-100 p-4 border-b flex items-center gap-3" dir="rtl">
          <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white text-xs">AI</div>
          <span className="font-bold text-slate-700 font-display">StepUp Assistant</span>
        </div>
        
        <div className="p-8 flex-1 flex flex-col gap-6" dir="rtl">
          <motion.div className="flex gap-4">
            <div className="w-10 h-10 rounded-full bg-slate-200" />
            <div className="bg-slate-100 p-4 rounded-2xl rounded-tr-none text-slate-600 font-display">
              תכתוב לי סיכום טיפול לפגישה האחרונה של דניאל.
            </div>
          </motion.div>
          
          {phase >= 3 && (
            <motion.div className="flex gap-4 items-start"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <div className="w-10 h-10 rounded-full bg-blue-500 flex justify-center items-center text-white text-xs">AI</div>
              <div className="bg-blue-50 p-4 rounded-2xl rounded-tl-none border border-blue-100 flex-1">
                <motion.div className="h-4 bg-blue-200 rounded w-3/4 mb-3"
                  initial={{ width: 0 }} animate={{ width: '75%' }} transition={{ duration: 0.5 }}
                />
                <motion.div className="h-4 bg-blue-200 rounded w-full mb-3"
                  initial={{ width: 0 }} animate={{ width: '100%' }} transition={{ duration: 0.5, delay: 0.2 }}
                />
                <motion.div className="h-4 bg-blue-200 rounded w-5/6 mb-3"
                  initial={{ width: 0 }} animate={{ width: '83%' }} transition={{ duration: 0.5, delay: 0.4 }}
                />
                <motion.div className="h-4 bg-blue-200 rounded w-1/2"
                  initial={{ width: 0 }} animate={{ width: '50%' }} transition={{ duration: 0.5, delay: 0.6 }}
                />
              </div>
            </motion.div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}