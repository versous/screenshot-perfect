import { useMemo } from "react";

import { useLibrary } from "../library";
import { resolveLanguage, translator } from "./translate";

/** The texts in the chosen language; follows the phone's language until the user picks one. */
export function useI18n() {
  const { language } = useLibrary();
  return useMemo(() => {
    let device: string | undefined;
    try {
      device = Intl.DateTimeFormat().resolvedOptions().locale;
    } catch {
      device = undefined;
    }
    return translator(resolveLanguage(language, device));
  }, [language]);
}
