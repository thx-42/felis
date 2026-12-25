import type { WorkflowProposalView } from "@felis/shared";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

type Stage = {
  workflowId: string;
  /** The latest change proposed and not decided yet. */
  proposal: WorkflowProposalView | undefined;
  put: (proposal: WorkflowProposalView) => void;
  clear: (id: string) => void;
};

const StageContext = createContext<Stage | undefined>(undefined);

/** Around one automation: what is proposed beside it shows in its place. */
export function ProposalStage({
  workflowId,
  children,
}: {
  workflowId: string;
  children: ReactNode;
}) {
  const [shown, setShown] = useState<readonly WorkflowProposalView[]>([]);
  const put = useCallback(
    (proposal: WorkflowProposalView) =>
      setShown((now) => [
        ...now.filter(({ id }) => id !== proposal.id),
        proposal,
      ]),
    [],
  );
  const clear = useCallback(
    (gone: string) =>
      setShown((now) =>
        now.some(({ id }) => id === gone)
          ? now.filter(({ id }) => id !== gone)
          : now,
      ),
    [],
  );
  // Their ids follow time.
  const proposal = [...shown].sort((a, b) => (a.id < b.id ? 1 : -1))[0];
  const stage = useMemo(
    () => ({ workflowId, proposal, put, clear }),
    [workflowId, proposal, put, clear],
  );
  return <StageContext value={stage}>{children}</StageContext>;
}

export function useProposalStage() {
  return useContext(StageContext);
}

/** Puts a card's proposal on the stage it is about; false without one. */
export function useOnStage(proposal: WorkflowProposalView | undefined) {
  const stage = useContext(StageContext);
  const here = stage !== undefined && proposal?.workflowId === stage.workflowId;
  const pending = here && proposal.status === "pending" ? proposal : undefined;
  const put = stage?.put;
  const clear = stage?.clear;
  useEffect(() => {
    if (pending === undefined) return;
    put?.(pending);
    return () => clear?.(pending.id);
  }, [pending, put, clear]);
  return here;
}
