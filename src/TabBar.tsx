import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLargeText } from './hooks';
import { Icon, type IconName } from './icons';
import { useI18n } from './i18n/LangContext';
import type { PlainKey } from './i18n';
import type { TabId } from './nav';
import { useTheme } from './ThemeContext';
import { Txt } from './ui';

export const TABS: { id: TabId; label: PlainKey; icon: IconName }[] = [
  { id: 'panel', label: 'tab.panel', icon: 'home' },
  { id: 'lights', label: 'tab.lights', icon: 'bulb' },
  { id: 'tasks', label: 'tab.tasks', icon: 'check' },
  { id: 'calendar', label: 'tab.calendar', icon: 'calendar' },
  { id: 'shop', label: 'tab.shop', icon: 'basket' },
  { id: 'more', label: 'tab.more', icon: 'more' },
];

export function TabBar({ active, onChange }: { active: TabId; onChange: (id: TabId) => void }) {
  const t = useTheme();
  const { t: tx } = useI18n();
  const insets = useSafeAreaInsets();
  const b = t.tabs;
  // «Lectura fácil» o letra del sistema grande (> 1,15): las pestañas se reparten en varias filas y el texto no se encoge ni se corta
  const large = useLargeText();
  const wrap = b.columns !== null || large;
  return (
    <View style={{ paddingHorizontal: t.space.screen, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10), backgroundColor: t.colors.bg }}>
      <View
        accessibilityRole="tablist"
        style={{
          flexDirection: 'row',
          flexWrap: wrap ? 'wrap' : 'nowrap',
          backgroundColor: b.bg,
          borderWidth: b.borderWidth,
          borderColor: b.border,
          borderRadius: b.radius,
          padding: b.pad,
          gap: b.gap,
          overflow: 'hidden',
        }}
      >
        {TABS.map((tab, i) => {
          const on = tab.id === active;
          const label = tx(tab.label);
          const framed = on && b.activeBorder !== 'transparent';
          return (
            <Pressable
              key={tab.id}
              onPress={() => onChange(tab.id)}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: on }}
              style={{
                flexGrow: 1,
                flexShrink: wrap ? 0 : 1,
                flexBasis: wrap ? 'auto' : 0,
                minWidth: wrap ? '30%' : 0,
                minHeight: t.touch,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: wrap ? 8 : 2,
                paddingVertical: wrap ? 6 : 4,
                gap: 2,
                borderRadius: b.itemRadius,
                backgroundColor: on ? b.activeBg : 'transparent',
                borderWidth: framed ? 2 : 0,
                borderColor: b.activeBorder,
                borderLeftWidth: framed ? 2 : b.divider && i > 0 ? b.borderWidth : 0,
                borderLeftColor: framed ? b.activeBorder : b.border,
              }}
            >
              <Icon name={tab.icon} size={wrap ? 28 : 24} color={on ? b.activeInk : b.ink} />
              <Txt
                variant={b.font}
                size={b.size}
                color={on ? b.activeInk : b.ink}
                numberOfLines={wrap ? undefined : 1}
                adjustsFontSizeToFit={!wrap}
                minimumFontScale={0.7}
                style={[{ textAlign: 'center' }, b.upper ? { textTransform: 'uppercase', letterSpacing: b.spacing } : null]}
              >
                {label}
              </Txt>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Barra lateral izquierda de las tabletas: icono con el nombre debajo, en columna, con el mismo aspecto (tokens de pestañas) que la barra inferior.
 * Si la altura no alcanza (ventana baja de iPad, letra grande), se desplaza.
 */
export function SideRail({ active, onChange }: { active: TabId; onChange: (id: TabId) => void }) {
  const t = useTheme();
  const { t: tx } = useI18n();
  const insets = useSafeAreaInsets();
  const b = t.tabs;
  return (
    <View style={{ paddingLeft: Math.max(t.space.screen - 4, 8), paddingRight: 4, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10), backgroundColor: t.colors.bg }}>
      <ScrollView
        accessibilityRole="tablist"
        showsVerticalScrollIndicator={false}
        style={{ backgroundColor: b.bg, borderWidth: b.borderWidth, borderColor: b.border, borderRadius: b.radius }}
        contentContainerStyle={{ padding: b.pad, gap: b.gap }}
      >
        {TABS.map((tab) => {
          const on = tab.id === active;
          const label = tx(tab.label);
          const framed = on && b.activeBorder !== 'transparent';
          return (
            <Pressable
              key={tab.id}
              onPress={() => onChange(tab.id)}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: on }}
              style={{
                width: 92,
                minHeight: Math.max(t.touch, 72),
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                paddingHorizontal: 4,
                paddingVertical: 8,
                borderRadius: b.itemRadius,
                backgroundColor: on ? b.activeBg : 'transparent',
                borderWidth: framed ? 2 : 0,
                borderColor: b.activeBorder,
              }}
            >
              <Icon name={tab.icon} size={30} color={on ? b.activeInk : b.ink} />
              <Txt
                variant={b.font}
                size={b.size}
                color={on ? b.activeInk : b.ink}
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={[{ textAlign: 'center' }, b.upper ? { textTransform: 'uppercase', letterSpacing: b.spacing } : null]}
              >
                {label}
              </Txt>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
