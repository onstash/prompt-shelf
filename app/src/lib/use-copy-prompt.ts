import { useQueryClient } from "@tanstack/react-query";
import { useMachine } from "@xstate/react";
import { toast } from "sonner";
import { copyPromptMachine, type CopyJob, type CopyOutcome } from "@/lib/copy-prompt-machine";

type Request = Omit<CopyJob, "done"> & {
  /** Runs once for each prompt that reaches the clipboard. */
  onCopied?: () => void;
  /** Runs whenever the click ends with the prompt on the clipboard, repeats included. */
  afterCopy?: () => void;
};

export function useCopyPrompt() {
  const queryClient = useQueryClient();
  const [state, send] = useMachine(copyPromptMachine, {
    input: { write: (text) => navigator.clipboard.writeText(text) },
  });

  const copy = ({ onCopied, afterCopy, ...job }: Request) => {
    const done = (outcome: CopyOutcome) => {
      if (outcome === "failed") return void toast.error("Could not copy this prompt");
      if (outcome === "save-failed")
        return void toast.error("Prompt copied, but could not be saved");
      if (outcome === "saved") return void queryClient.invalidateQueries({ queryKey: ["runs"] });
      afterCopy?.();
      if (outcome === "repeated") return;
      onCopied?.();
      toast.success("Prompt copied");
    };
    send({ type: "COPY", job: { ...job, done } });
  };

  return { copy, copied: state.matches("copied"), copying: state.matches("copying") };
}
