import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';

export function Scene3Tracking() {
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
    <motion.div className="absolute inset-0 bg-[#0F172A] flex flex-row-reverse items-center justify-center px-24 gap-24 overflow-hidden"
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ scale: 1.2, opacity: 0 }}
      transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="absolute inset-0 opacity-10">
        <div className="absolute top-[20%] left-[10%] w-[40vw] h-[40vw] rounded-full bg-blue-500 blur-[120px]" />
      </div>

      <div className="flex-1 flex flex-col items-start z-10" dir="rtl">
        <motion.h2 
          className="text-5xl font-black text-white font-display mb-6"
          initial={{ opacity: 0, y: 30 }}
          animate={phase >= 1 ? { opacity: 1, y: 0 } : { opacity: 0, y: 30 }}
          transition={{ duration: 0.6 }}
        >
          מעקב התקדמות מדויק
        </motion.h2>
        <motion.p 
          className="text-2xl text-blue-200 font-display"
          initial={{ opacity: 0 }}
          animate={phase >= 2 ? { opacity: 1 } : { opacity: 0 }}
          transition={{ duration: 0.6 }}
        >
          לראות את התוצאות בעיניים. מעקב אחר מדדים ויעדים בזמן אמת.
        </motion.p>
      </div>

      <div className="flex-1 relative h-[60vh] w-full flex flex-col gap-6 z-10">
        
        {/* Progress Card */}
        <motion.div 
          className="bg-[#1E293B] p-6 rounded-2xl border border-slate-700 shadow-2xl"
          initial={{ x: -100, opacity: 0 }}
          animate={phase >= 2 ? { x: 0, opacity: 1 } : { x: -100, opacity: 0 }}
          transition={{ type: 'spring', damping: 20 }}
        >
          <div className="flex items-center gap-4 mb-6">
            <div className="w-12 h-12 bg-blue-500 rounded-full flex items-center justify-center text-white font-bold text-xl">A</div>
            <div className="flex-1">
              <div className="h-4 w-32 bg-slate-600 rounded mb-2" />
              <div className="h-3 w-20 bg-slate-700 rounded" />
            </div>
          </div>
          
          <div className="space-y-4">
            <div>
              <div className="flex justify-between mb-2">
                <span className="text-slate-400 text-sm">התקדמות יעד</span>
                <span className="text-blue-400 text-sm font-bold">85%</span>
              </div>
              <div className="h-3 w-full bg-slate-800 rounded-full overflow-hidden">
                <motion.div 
                  className="h-full bg-blue-500 rounded-full"
                  initial={{ width: 0 }}
                  animate={phase >= 3 ? { width: '85%' } : { width: 0 }}
                  transition={{ duration: 1.5, ease: "easeOut" }}
                />
              </div>
            </div>
          </div>
        </motion.div>

        {/* Chart mock */}
        <motion.div 
          className="bg-[#1E293B] p-6 rounded-2xl border border-slate-700 shadow-2xl flex-1 flex items-end gap-3"
          initial={{ y: 50, opacity: 0 }}
          animate={phase >= 3 ? { y: 0, opacity: 1 } : { y: 50, opacity: 0 }}
          transition={{ duration: 0.6 }}
        >
          {[40, 55, 45, 70, 65, 85, 95].map((height, i) => (
            <motion.div 
              key={i}
              className="flex-1 bg-gradient-to-t from-blue-600 to-blue-400 rounded-t-sm"
              initial={{ height: 0 }}
              animate={phase >= 4 ? { height: `${height}%` } : { height: 0 }}
              transition={{ duration: 0.8, delay: i * 0.1, type: 'spring' }}
            />
          ))}
        </motion.div>

      </div>
    </motion.div>
  );
}