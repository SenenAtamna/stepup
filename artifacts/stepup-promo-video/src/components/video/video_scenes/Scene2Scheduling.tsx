import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';

export function Scene2Scheduling() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const timers = [
      setTimeout(() => setPhase(1), 500),
      setTimeout(() => setPhase(2), 1200),
      setTimeout(() => setPhase(3), 2000),
      setTimeout(() => setPhase(4), 2800),
    ];
    return () => timers.forEach(t => clearTimeout(t));
  }, []);

  return (
    <motion.div className="absolute inset-0 bg-[#F8FAFC] flex flex-row items-center justify-center px-24 gap-24"
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '-100%' }}
      transition={{ type: 'spring', damping: 25, stiffness: 120 }}
    >
      <div className="flex-1 flex flex-col items-start" dir="rtl">
        <motion.h2 
          className="text-5xl font-black text-[#0F172A] font-display mb-6"
          initial={{ opacity: 0, x: -50 }}
          animate={phase >= 1 ? { opacity: 1, x: 0 } : { opacity: 0, x: -50 }}
          transition={{ duration: 0.6 }}
        >
          קביעת פגישות בקליק
        </motion.h2>
        <motion.p 
          className="text-2xl text-[#64748B] font-display"
          initial={{ opacity: 0 }}
          animate={phase >= 2 ? { opacity: 1 } : { opacity: 0 }}
          transition={{ duration: 0.6 }}
        >
          יומן חכם שמתאים בדיוק לצרכים של הצוות שלך.
        </motion.p>
      </div>

      <div className="flex-1 relative h-[60vh] w-full bg-white rounded-3xl shadow-2xl p-8 border border-slate-100 flex flex-col gap-4">
        <div className="flex justify-between items-center mb-4 border-b pb-4">
          <motion.div className="h-8 w-32 bg-slate-200 rounded-md"
            initial={{ opacity: 0 }}
            animate={phase >= 2 ? { opacity: 1 } : { opacity: 0 }}
          />
          <motion.div className="h-8 w-8 bg-blue-500 rounded-md"
            initial={{ scale: 0 }}
            animate={phase >= 2 ? { scale: 1 } : { scale: 0 }}
          />
        </div>
        
        <div className="flex-1 flex gap-4">
          {[1, 2, 3, 4, 5].map((day, i) => (
            <div key={day} className="flex-1 flex flex-col gap-3 relative">
              <motion.div className="h-6 w-full bg-slate-100 rounded text-center text-xs text-slate-400 flex items-center justify-center"
                initial={{ opacity: 0, y: 10 }}
                animate={phase >= 2 ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
                transition={{ delay: i * 0.1 }}
              >
                יום {day}
              </motion.div>
              {i === 2 && (
                <motion.div 
                  className="absolute top-12 left-0 right-0 h-24 bg-blue-500 rounded-lg shadow-lg flex flex-col p-2 justify-center items-center"
                  initial={{ scale: 0, opacity: 0 }}
                  animate={phase >= 3 ? { scale: 1, opacity: 1 } : { scale: 0, opacity: 0 }}
                  transition={{ type: 'spring', bounce: 0.5 }}
                >
                  <div className="w-12 h-2 bg-white/50 rounded mb-2"></div>
                  <div className="w-16 h-2 bg-white/80 rounded"></div>
                </motion.div>
              )}
              {i === 3 && (
                <motion.div 
                  className="absolute top-40 left-0 right-0 h-16 bg-emerald-400 rounded-lg shadow-lg"
                  initial={{ scale: 0, opacity: 0 }}
                  animate={phase >= 4 ? { scale: 1, opacity: 1 } : { scale: 0, opacity: 0 }}
                  transition={{ type: 'spring', bounce: 0.5 }}
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </motion.div>
  );
}