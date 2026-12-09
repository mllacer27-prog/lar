// Fuentes de los cuatro temas (@expo-google-fonts). Si alguna no carga, la app sigue con las del sistema.
import { useFonts } from 'expo-font';
import { BarlowCondensed_700Bold } from '@expo-google-fonts/barlow-condensed';
import { IBMPlexMono_400Regular, IBMPlexMono_500Medium, IBMPlexMono_600SemiBold } from '@expo-google-fonts/ibm-plex-mono';
import { Fredoka_600SemiBold } from '@expo-google-fonts/fredoka';
import { Nunito_700Bold, Nunito_800ExtraBold } from '@expo-google-fonts/nunito';
import { SpaceGrotesk_500Medium, SpaceGrotesk_600SemiBold } from '@expo-google-fonts/space-grotesk';
import { JetBrainsMono_400Regular } from '@expo-google-fonts/jetbrains-mono';
// «Lectura fácil»: Lexend (texto) y Atkinson Hyperlegible (números y etiquetas)
import { Lexend_400Regular, Lexend_600SemiBold } from '@expo-google-fonts/lexend';
import { AtkinsonHyperlegible_400Regular, AtkinsonHyperlegible_700Bold } from '@expo-google-fonts/atkinson-hyperlegible';

const FONT_MAP = {
  BarlowCondensed_700Bold,
  IBMPlexMono_400Regular,
  IBMPlexMono_500Medium,
  IBMPlexMono_600SemiBold,
  Fredoka_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  JetBrainsMono_400Regular,
  Lexend_400Regular,
  Lexend_600SemiBold,
  AtkinsonHyperlegible_400Regular,
  AtkinsonHyperlegible_700Bold,
};

/** ready: ya se puede pintar la app. ok: las fuentes personalizadas están cargadas. */
export function useAppFonts(): { ready: boolean; ok: boolean } {
  const [loaded, error] = useFonts(FONT_MAP);
  return { ready: loaded || error !== null, ok: loaded && error === null };
}
