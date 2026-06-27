import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';

export function Scene1Open() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const timers = [
      setTimeout(() => setPhase(1), 500),
      setTimeout(() => setPhase(2), 1500),
      setTimeout(() => setPhase(3), 2500),
    ];
    return () => timers.forEach(t => clearTimeout(t));
  }, []);

  return (
    <motion.div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0F172A]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.1, filter: 'blur(10px)' }}
      transition={{ duration: 0.8 }}
    >
      <motion.div
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: phase >= 1 ? 1 : 0, opacity: phase >= 1 ? 1 : 0 }}
        transition={{ type: 'spring', stiffness: 200, damping: 20 }}
      >
        <svg width="200" height="200" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect width="512" height="512" rx="120" fill="#0F172A"/>
          <path d="M342 150C306.5 150 277 178.5 256 210C235 178.5 205.5 150 170 150C114.5 150 70 194.5 70 250C70 330 150 390 256 462C362 390 442 330 442 250C442 194.5 397.5 150 342 150Z" fill="#3B82F6"/>
          <motion.path 
            d="M170 250H210L230 190L282 310L302 250H342" 
            stroke="white" 
            strokeWidth="24" 
            strokeLinecap="round" 
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={phase >= 2 ? { pathLength: 1 } : { pathLength: 0 }}
            transition={{ duration: 1, ease: "easeInOut" }}
          />
        </svg>
      </motion.div>

      <motion.h1 
        className="text-6xl font-black text-white mt-12 font-display"
        initial={{ y: 30, opacity: 0 }}
        animate={phase >= 2 ? { y: 0, opacity: 1 } : { y: 30, opacity: 0 }}
        transition={{ duration: 0.6, delay: 0.2 }}
      >
        StepUp
      </motion.h1>

      <motion.p
        className="text-2xl text-blue-300 mt-4 font-display"
        initial={{ y: 20, opacity: 0 }}
        animate={phase >= 3 ? { y: 0, opacity: 1 } : { y: 20, opacity: 0 }}
        transition={{ duration: 0.6 }}
      >
        ניהול חכם למרפאות
      </motion.p>
    </motion.div>
  );
}