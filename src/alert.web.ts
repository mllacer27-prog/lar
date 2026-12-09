// Alert para navegador: window.confirm / window.alert. Con varios botones, el que no es «cancel» es la acción (si hay varios, el primero);
// Aceptar lo ejecuta y Cancelar ejecuta el botón «cancel» si existe.
type Btn = { text?: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: (value?: string) => void };

export const Alert = {
  alert(title: string, message?: string, buttons?: Btn[]): void {
    const text = message ? `${title}\n\n${message}` : title;
    const actions = (buttons ?? []).filter((b) => b.style !== 'cancel');
    const cancel = (buttons ?? []).find((b) => b.style === 'cancel');
    if (typeof window === 'undefined') return;
    if (actions.length === 0) {
      window.alert(text);
      buttons?.[0]?.onPress?.();
      return;
    }
    if (window.confirm(text)) actions[0].onPress?.();
    else cancel?.onPress?.();
  },
};
