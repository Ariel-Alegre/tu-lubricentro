'use client';
import { startTransition, useEffect, useState } from 'react';
import { argentinaToday } from './statistics';

export function useArgentinaDay() {
  const [day, setDay] = useState('');
  useEffect(() => {
    const update = () => startTransition(() => setDay(argentinaToday()));
    update();
    const timer = window.setInterval(update, 60000);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update); };
  }, []);
  return day;
}
