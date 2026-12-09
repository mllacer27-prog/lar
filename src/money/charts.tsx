// Gráficos propios de Economía (react-native-svg, sin dependencias). Son DECORATIVOS para los lectores de pantalla: cada gráfico
// va acompañado de una lista o tabla con los mismos datos en texto (quien la lee no necesita el dibujo). Además del color, cada
// serie lleva un número, una forma o una marca, para no depender solo del color. Colores: t.chart (tokens).
import { View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { arcPath } from '../graphics';
import { useTheme } from '../ThemeContext';

const hidden = { accessible: false, importantForAccessibility: 'no-hide-descendants' } as const;

/** Barra de gasto de una categoría frente a su presupuesto: relleno = gastado; raya vertical = presupuesto; si se pasa, el relleno lleva rayas. */
export function BudgetBar({ spent, budget, color }: { spent: number; budget: number | null; color: string }) {
  const t = useTheme();
  const ink = t.cards.lights.ink;
  const scale = Math.max(spent, budget ?? 0, 1);
  const w = (spent / scale) * 100;
  const mark = budget !== null ? (budget / scale) * 100 : null;
  const over = budget !== null && spent > budget;
  return (
    <View {...hidden}>
      <Svg width="100%" height={18} viewBox="0 0 100 18" preserveAspectRatio="none">
        <Rect x={0} y={3} width={100} height={12} rx={0} fill={t.chart.track} />
        <Rect x={0} y={3} width={Math.max(w, spent > 0 ? 1.5 : 0)} height={12} fill={color} />
        {over && mark !== null ? <Rect x={mark} y={3} width={Math.max(w - mark, 0)} height={12} fill={ink} fillOpacity={0.35} /> : null}
        {mark !== null ? <Line x1={Math.min(mark, 99.2)} y1={0} x2={Math.min(mark, 99.2)} y2={18} stroke={ink} strokeWidth={2} /> : null}
      </Svg>
    </View>
  );
}

export type Slice = { label: string; value: number };

/** Anillo de reparto. Cada porción lleva su número (el mismo de la lista que lo acompaña). */
export function Donut({ slices, size = 150 }: { slices: Slice[]; size?: number }) {
  const t = useTheme();
  const total = slices.reduce((a, b) => a + b.value, 0);
  const R = 38;
  const sw = 22;
  let angle = -90;
  const parts = slices.map((sl, i) => {
    const sweep = total > 0 ? (sl.value / total) * 360 : 0;
    const from = angle;
    angle += sweep;
    return { i, from, to: angle, sweep, mid: from + sweep / 2 };
  });
  return (
    <View {...hidden}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Circle cx={50} cy={50} r={R} fill="none" stroke={t.chart.track} strokeWidth={sw} />
        {parts.map((p) =>
          p.sweep <= 0 ? null : (
            <Path key={p.i} d={arcPath(50, 50, R, p.from, Math.min(p.to, p.from + 359.9))} fill="none" stroke={t.chart.series[p.i % t.chart.series.length]} strokeWidth={sw} />
          ),
        )}
        {parts.map((p) => {
          if (p.sweep < 28) return null;
          const a = (p.mid * Math.PI) / 180;
          const x = 50 + R * Math.cos(a);
          const y = 50 + R * Math.sin(a);
          return (
            <G key={`n${p.i}`}>
              <Circle cx={x} cy={y} r={7.5} fill={t.cards.lights.bg} stroke={t.cards.lights.ink} strokeWidth={1.5} />
              <SvgText x={x} y={y + 3.4} fontSize={10} fontWeight="bold" fill={t.cards.lights.ink} textAnchor="middle">
                {String(p.i + 1)}
              </SvgText>
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

export type MonthPoint = { label: string; income: number; expense: number };

/** Barras por mes: gastos (relleno) e ingresos (contorno con marca). La tabla de al lado da las cifras. */
export function MonthBars({ points }: { points: MonthPoint[] }) {
  const t = useTheme();
  const max = Math.max(1, ...points.flatMap((p) => [p.income, p.expense]));
  const n = points.length;
  const W = 300;
  const H = 120;
  const slot = W / Math.max(n, 1);
  const bw = Math.min(16, slot / 2 - 3);
  const ink = t.cards.lights.ink;
  return (
    <View {...hidden}>
      <Svg width="100%" height={150} viewBox={`0 0 ${W} ${H + 24}`}>
        <Line x1={0} y1={H} x2={W} y2={H} stroke={ink} strokeWidth={1.5} />
        {points.map((p, i) => {
          const cx = slot * i + slot / 2;
          const he = (p.expense / max) * (H - 6);
          const hi = (p.income / max) * (H - 6);
          return (
            <G key={i}>
              <Rect x={cx - bw - 1} y={H - he} width={bw} height={he} fill={t.chart.expense} />
              <Rect x={cx + 1} y={H - hi} width={bw} height={hi} fill="none" stroke={t.chart.income} strokeWidth={2.5} />
              {hi > 6 ? <Path d={`M${cx + 1 + bw / 2 - 3} ${H - hi + 5}h6`} stroke={t.chart.income} strokeWidth={2} /> : null}
              <SvgText x={cx} y={H + 14} fontSize={n > 8 ? 8 : 10} fill={ink} textAnchor="middle">
                {p.label}
              </SvgText>
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

/** Muestra de leyenda: cuadrado relleno (gastos) o con contorno (ingresos). */
export function Swatch({ color, hollow = false, size = 14 }: { color: string; hollow?: boolean; size?: number }) {
  return (
    <View {...hidden}>
      <Svg width={size} height={size} viewBox="0 0 14 14">
        <Rect x={hollow ? 1.5 : 0} y={hollow ? 1.5 : 0} width={hollow ? 11 : 14} height={hollow ? 11 : 14} fill={hollow ? 'none' : color} stroke={hollow ? color : 'none'} strokeWidth={2.5} />
      </Svg>
    </View>
  );
}
