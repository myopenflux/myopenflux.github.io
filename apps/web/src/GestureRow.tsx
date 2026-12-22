import type { ReactNode } from 'react';
import { useRowGestures } from './row-gestures';

export function GestureRow({ onSwipeLeft, children }: { onSwipeLeft?: () => void; children: ReactNode }) {
  const gestures = useRowGestures(onSwipeLeft);
  return <li className="gesture-row" {...gestures}>{children}</li>;
}
