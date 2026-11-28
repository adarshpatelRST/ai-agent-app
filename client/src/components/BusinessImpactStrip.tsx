import { motion } from 'framer-motion';

export function BusinessImpactStrip({ text }: { text: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: 'easeOut' }}
      className="mt-5 border-l-2 border-[#6BA8A0] bg-[#F7FAFB] px-4 py-3 rounded-r-xl"
    >
      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4A857D]">
        Business Impact
      </div>
      <p className="mt-0.5 text-sm text-[#2D3B45]">{text}</p>
    </motion.div>
  );
}
