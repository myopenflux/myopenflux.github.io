import type { ReactNode } from 'react';
import { useRowGestures } from './row-gestures';

export function GestureRow({ current, onSwipeLeft, children, ...rest }: { 'data-row'?: string; 'data-dragged'?: boolean; 'data-drop'?: string; current?: boolean; onSwipeLeft?: () => void; children: ReactNode }) {
  const gestures = useRowGestures(onSwipeLeft);
  return <li className="gesture-row" {...rest} data-current={current || undefined} {...gestures}>{children}</li>;
}
