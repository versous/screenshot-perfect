import { useToast } from "@/components/ui/Toast";

/** For the parts of the prototype designed in a later step: says so instead of doing nothing. */
export function useSoon(): () => void {
  const toast = useToast();
  return () => toast.show({ message: "Cet écran arrive à la prochaine étape.", symbol: "hourglass" });
}
