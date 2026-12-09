// Diálogos de confirmación. En móvil es el Alert nativo; en web (react-native-web) Alert.alert no hace nada, así que alert.web.ts
// usa window.confirm. Se importa como `import { Alert } from '../alert'` y se usa igual que el de react-native.
import { Alert as RNAlert, type AlertButton } from 'react-native';

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]): void {
    RNAlert.alert(title, message, buttons);
  },
};
