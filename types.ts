export type Status = {
  kind: 'idle' | 'busy' | 'ok' | 'error';
  text: string;
  /** Si existe, el aviso muestra un botón «Deshacer» que lo ejecuta. */
  undo?: () => void;
};
