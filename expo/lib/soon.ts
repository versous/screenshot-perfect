import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/lib/i18n";
import type { Key } from "@/lib/i18n/translate";

/** For a part that belongs to a later module: says which, instead of doing nothing. */
export function useSoon(): (key?: Key) => void {
  const toast = useToast();
  const { t } = useI18n();
  return (key = "common.soon") => toast.show({ message: t(key), symbol: "hourglass" });
}
