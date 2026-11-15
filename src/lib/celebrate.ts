import confetti from 'canvas-confetti';

// Same celebration points and burst sizes as the original app; honour reduced motion.
export function celebrate(event: 'booking' | 'paid' | 'undo' | 'edit') {
  const bursts = {
    booking: { particleCount: 45, spread: 65, origin: { y: 0.8 } },
    paid: { particleCount: 30, spread: 50, origin: { y: 0.7 } },
    undo: { particleCount: 35, spread: 60, origin: { y: 0.8 } },
    edit: { particleCount: 25, spread: 45, origin: { y: 0.75 } },
  };
  void confetti({
    ...bursts[event],
    disableForReducedMotion: true,
    zIndex: 80,
  });
}
