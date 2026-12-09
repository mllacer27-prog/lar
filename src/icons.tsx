// Juego de iconos propio (dibujo original) en SVG con react-native-svg. Un único módulo: formas + componente <Icon/>.
// Una acción = un icono en toda la app (tabla en NOTAS-GAUDI.md). El estilo (trazo, esquinas, relleno suave, detalle)
// sale de los tokens del tema (t.icon); el color lo decide quien pinta el icono (tinta del sitio donde está), salvo la hucha, que es rosa.
// Rejilla de 24 x 24. Cada forma es un texto "marcas|datos":
//   marcas: F = relleno suave (si el tema lo usa) · ~ = detalle (se omite en «Lectura fácil») · S = sólido (punto lleno)
//   datos:  "oX,Y,R" = círculo · cualquier otro = trazado SVG.
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from './ThemeContext';

// <DATA> (texto plano: lo lee también scripts/iconos.mjs para dibujar la hoja de iconos)
const SHAPES = {
  // Pestañas y menú
  home: ['F|M3 11.5 12 3.5l9 8', 'F|M5.5 10v10.5h13V10', '~|M10 20.5v-6h4v6'],
  bulb: ['F|M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z', '|M9.5 19h5', '~|M10.5 21.5h3'],
  thermo: ['F|M10 14.2V5a2 2 0 0 1 4 0v9.2a4 4 0 1 1-4 0z', '~|M12 9v7', '~|M16.5 6h2.5M16.5 9.5h2.5'],
  check: ['F|M4 4h16v16H4z', '|M8 12.2l2.8 2.8L16.5 9'],
  calendar: ['F|M4 6h16v14H4z', '|M4 10.5h16', '|M8 3.5v4M16 3.5v4', '~|M8 14h2M14 14h2M8 17h2'],
  basket: ['|M8 10l4-6.5L16 10', 'F|M3 10h18l-2 10.5H5z', '~|M9.5 13.5v4M14.5 13.5v4'],
  more: ['S|o5.5,12,1.9', 'S|o12,12,1.9', 'S|o18.5,12,1.9'],
  nfc: ['F|M4 4.5h9v15H4z', '|M16 8.5a5 5 0 0 1 0 7', '|M19.2 5.5a9.5 9.5 0 0 1 0 13', '~|M7.5 16.5h2'],
  school: ['F|M7 9.5a5 5 0 0 1 10 0V20.5H7z', '~|M10 5.2V3.5h4v1.7', '|M7 13.5h10', '|M9.5 16.5h5v4', '~|M5 12v6M19 12v6'],
  clock: ['F|o12,12,9', '|M12 7v5.2l3.3 2'],
  plate: ['|M3.5 4v4.5a1.8 1.8 0 0 0 3.6 0V4', '|M5.3 10.5V20.5', 'F|o13,12.5,5.2', '~|o13,12.5,2.3', '|M21 20.5V4c-2 1-3 3.5-3 7.5h3'],
  medical: ['F|M9 3.5h6v5.5h5.5v6H15v5.5H9V15H3.5V9H9z'],
  shield: ['F|M12 3 20 6v6c0 4.5-3.2 7.8-8 9.5-4.8-1.7-8-5-8-9.5V6z', '|o12,10.5,2.2', '|M12 12.7V16'],
  cloudup: ['F|M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 11a3.8 3.8 0 0 1-.5 7.5z', '|M12 17v-6M9 13.5l3-3 3 3'],
  clouddown: ['F|M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 11a3.8 3.8 0 0 1-.5 7.5z', '|M12 10.5v6.5M9 14l3 3 3-3'],
  bell: ['F|M6 17v-6a6 6 0 0 1 12 0v6l2 2H4z', '|M10 21.5h4'],
  settings: ['|M3 7h10M19 7h2M3 17h2M11 17h10', '|o16,7,2.8', '|o8,17,2.8'],
  // Acciones
  plus: ['|M12 5v14M5 12h14'],
  close: ['|M6 6l12 12M18 6 6 18'],
  save: ['F|M4.5 4h12.5l2.5 2.5V20h-15z', '~|M8 4v5h7V4', '|M8 20v-6h8v6'],
  trash: ['|M4 7h16', '|M9 7V4h6v3', 'F|M6 7l1 13.5h10L18 7', '~|M10 11v6M14 11v6'],
  undo: ['|M8.5 4.5 4 9l4.5 4.5', '|M4 9h9a6 6 0 0 1 0 12h-3'],
  share: ['|M8.2 10.8 15.8 7.2M8.2 13.2l7.6 3.6', 'F|o6,12,2.8', 'F|o18,6,2.8', 'F|o18,18,2.8'],
  search: ['F|o10.5,10.5,6.5', '|M15.3 15.3 21 21'],
  edit: ['F|M4 20.5l1-5L16.5 4l3.5 3.5L8.5 19z', '~|M13.5 7l3.5 3.5'],
  approve: ['F|o12,12,9', '|M7.8 12.3l2.9 2.9 5.5-6'],
  gift: ['F|M4 9.5h16V20.5H4z', '|M3 9.5h18', '|M12 9.5V20.5', '|M12 9.5C9 9.5 7 8 7.6 6.2 8.3 4.2 11 5 12 9.5c1-4.5 3.7-5.3 4.4-3.3.6 1.8-1.4 3.3-4.4 3.3z'],
  star: ['F|M12 3.2l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17.1 6.6 20l1.1-6.1L3.2 9.6l6.1-.8z'],
  trophy: ['F|M7 4h10v5a5 5 0 0 1-10 0z', '~|M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3', '|M12 14v4', '|M8 20.5h8'],
  lock: ['F|M5 11h14v9.5H5z', '|M8 11V7.5a4 4 0 0 1 8 0V11', '~|M12 15v2'],
  unlock: ['F|M5 11h14v9.5H5z', '|M8 11V7.5a4 4 0 0 1 7.7-1.5', '~|M12 15v2'],
  // Temas y situaciones
  sun: ['F|o12,12,4.2', '|M12 2.8v2.5M12 18.7v2.5M2.8 12h2.5M18.7 12h2.5', '~|M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M5.5 18.5l1.8-1.8M16.7 7.3l1.8-1.8'],
  cake: ['F|M4 12.5h16v8H4z', '~|M4 16c1.5 1.2 2.5 1.2 4 0s2.5-1.2 4 0 2.5 1.2 4 0 2.5-1.2 4 0', '|M12 12.5V9', '|M12 3.5c1.3 1.2 1.3 2.8 0 4-1.3-1.2-1.3-2.8 0-4z'],
  wrench: ['F|M14.5 3.5a5 5 0 0 0-4.8 6.8L3.8 16.2a2.3 2.3 0 0 0 3.3 3.3l5.9-5.9a5 5 0 0 0 6.8-4.8l-3.2 3.2-3-1-1-3z'],
  cloud: ['F|M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 11a3.8 3.8 0 0 1-.5 7.5z'],
  rain: ['F|M7 14.5a4.2 4.2 0 0 1-.5-8.3A5.6 5.6 0 0 1 17 7.5a3.5 3.5 0 0 1-.4 7z', '|M8 17.5l-1 3M12.5 17.5l-1 3M17 17.5l-1 3'],
  air: ['|M3 8.5h10.5a3 3 0 1 0-3-3', '|M3 13h15a3 3 0 1 1-3 3', '~|M3 17.5h6'],
  piggy: ['F|M4.5 12.5C4.5 9 8 6.5 12 6.5c1.4 0 2.7.3 3.8.9L18.5 5.5v3.8c1 .9 1.7 2 1.7 3.4 0 1.3-.6 2.5-1.6 3.3V19h-3.2v-1.8H9.8V19H6.6v-3.2c-1.3-.9-2.1-2-2.1-3.3z', 'F|M13.6 7.2 14.6 3.8 17.4 6', 'S|o15.2,11.2,1', '~|M9.5 9.5h3.5', '~|M4.5 11c-1.5 0-2 1.2-1.4 2.2', '~|M20.2 11.5v3'],
  moon: ['F|M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z'],
  globe: ['F|o12,12,9', '|M3 12h18', '~|M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18'],
  refresh: ['|M20 12a8 8 0 1 1-2.4-5.7', '|M20 4v5.5h-5.5'],
  chart: ['|M4 20.5h16', 'F|M6 20V12h3.5v8M10.3 20V5h3.5v15M14.6 20v-5.5h3.5V20'],
  trend: ['|M3.5 19.5h17', '|M4 15l5-5 4 3.5L20 6', '|M15 6h5v5'],
  list: ['|M9 6.5h11M9 12h11M9 17.5h11', 'S|o4.5,6.5,1.4', 'S|o4.5,12,1.4', 'S|o4.5,17.5,1.4'],
  repeat: ['|M5 11V9.5a3 3 0 0 1 3-3h11', '|M16 3.5l3 3-3 3', '|M19 13v1.5a3 3 0 0 1-3 3H5', '|M8 20.5l-3-3 3-3'],
  target: ['F|o12,12,9', '|o12,12,5', 'S|o12,12,1.6'],
  tag: ['F|M3.5 3.5h8l9 9-8 8-9-9z', 'S|o8,8,1.4'],
  key: ['F|o8,15.5,4.5', '|M11.200 12.300 20 3.5', '|M16.5 7l2.5 2.5', '|M14 9.5l2 2'],
  pie: ['F|M12 3a9 9 0 1 0 9 9h-9z', '|M15 3.400A9 9 0 0 1 20.600 9H15z'],
  power: ['|M12 3v9', '|M7 6.5a8 8 0 1 0 10 0'],
  link: ['|M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1', '|M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'],
  ban: ['F|o12,12,9', '|M5.6 5.6l12.8 12.8'],
  play: ['F|M7 4.5v15l12-7.5z'],
  // Navegación
  back: ['|M14.5 5 7.5 12l7 7'],
  next: ['|M9.5 5l7 7-7 7'],
} as const;
// </DATA>

export type IconName = keyof typeof SHAPES;
export const ICON_NAMES = Object.keys(SHAPES) as IconName[];

type IconProps = {
  name: IconName;
  size?: number;
  /** Color del trazo. Por omisión, la tinta del tema. La hucha ignora este valor: es siempre rosa (t.icon.piggy). */
  color?: string;
  /** Grosor del trazo (rejilla de 24). Por omisión, el del tema. */
  weight?: number;
};

/** Icono decorativo: los lectores de pantalla lo ignoran (el nombre lo da el botón que lo contiene). */
export function Icon({ name, size = 24, color, weight }: IconProps) {
  const t = useTheme();
  const st = t.icon;
  const piggy = name === 'piggy';
  const ink = piggy ? st.piggyInk : color ?? t.colors.ink;
  const stroke = piggy ? st.piggy : ink;
  const sw = weight ?? st.stroke;
  const shapes: readonly string[] = SHAPES[name];
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      focusable={false}
    >
      {shapes.map((raw, i) => {
        const bar = raw.indexOf('|');
        const marks = raw.slice(0, bar);
        const data = raw.slice(bar + 1);
        if (marks.includes('~') && st.simple) return null;
        const solid = marks.includes('S');
        const soft = marks.includes('F');
        const fill = piggy && soft ? st.piggy : solid ? stroke : soft && st.fill > 0 ? stroke : 'none';
        const fillOpacity = piggy && soft ? 1 : solid ? 1 : soft ? st.fill : 0;
        // La hucha: relleno rosa y contorno rosa; los detalles (ojo, ranura, cola) van en tinta de contraste
        const line = piggy ? (soft ? st.piggy : st.piggyInk) : stroke;
        const common = {
          stroke: solid ? 'none' : line,
          strokeWidth: sw,
          strokeLinejoin: st.join,
          strokeLinecap: st.cap,
          fill,
          fillOpacity,
        } as const;
        if (data.startsWith('o')) {
          const [cx, cy, r] = data.slice(1).split(',').map(Number);
          return <Circle key={i} cx={cx} cy={cy} r={r} {...common} fill={solid ? (piggy ? st.piggyInk : stroke) : fill} />;
        }
        return <Path key={i} d={data} {...common} />;
      })}
    </Svg>
  );
}
