import { useEffect, useState } from 'react';
import { useWindowDimensions } from 'react-native';

/** Fecha y hora actuales, renovadas cada intervalMs (por defecto 15 s) mientras el componente está montado. */
export function useNow(intervalMs: number = 15000): Date {
  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** Tamaño de letra del sistema por encima de 1,15: las pestañas y los selectores pasan a varias filas en lugar de encogerse hasta cortarse. */
export function useLargeText(): boolean {
  return useWindowDimensions().fontScale > 1.15;
}

export type LayoutClass = 'phone' | 'tablet';

/** Ancho mínimo (dp) para el diseño de tableta. */
export const TABLET_MIN_WIDTH = 700;

/**
 * 'tablet' si la ventana tiene al menos 700 dp de ancho y su lado corto llega a 480 dp (una tableta en cualquier orientación, o una ventana ancha de iPad);
 * un móvil girado (ancho grande pero muy poca altura) sigue con el diseño de móvil. Se recalcula al girar el dispositivo o cambiar el tamaño de la ventana (multitarea de iPad).
 */
export function useLayoutClass(): LayoutClass {
  const { width, height } = useWindowDimensions();
  return width >= TABLET_MIN_WIDTH && Math.min(width, height) >= 480 ? 'tablet' : 'phone';
}
