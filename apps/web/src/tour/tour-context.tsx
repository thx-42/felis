import type { AgentSummary, Dm } from "@felis/shared";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAgents } from "../agents/queries.ts";
import { useDms } from "../dms/queries.ts";
import { arrivalPending, dismissArrival } from "../onboarding/arrival.ts";
import { useMe } from "../onboarding/queries.ts";
import { latestSession } from "../sessions/latest.ts";
import { type TourStep, tourSteps } from "./steps.ts";
import { TourOverlay } from "./tour-overlay.tsx";

type StartRoute = { workspaceId: string; threadId: string };
type TourContextValue = { start: () => void };

const TourContext = createContext<TourContextValue | undefined>(undefined);

/** Starts the tour again, from its first step. */
export function useTour(): TourContextValue {
  const value = useContext(TourContext);
  if (value === undefined) {
    throw new Error("useTour must be used inside TourProvider");
  }
  return value;
}

function threadRoute(pathname: string): StartRoute | undefined {
  const match = /^\/w\/([^/]+)\/t\/([^/]+)/.exec(pathname);
  if (match === null) return undefined;
  const [, workspaceId, threadId] = match;
  if (workspaceId === undefined || threadId === undefined) return undefined;
  return { workspaceId, threadId };
}

/** The conversation with one's personal agent, where the tour comes back to. */
function privateRoute(
  agents: readonly AgentSummary[],
  dms: readonly Dm[],
  current: StartRoute | undefined,
): StartRoute | undefined {
  const personal = agents.find((agent) => agent.personal);
  const own =
    personal === undefined
      ? undefined
      : dms.find((entry) => entry.agentId === personal.id);
  const dm = own ?? dms[0];
  const main = dm?.threads[0];
  if (dm === undefined || main === undefined) return undefined;
  const inside =
    current !== undefined &&
    current.workspaceId === dm.workspaceId &&
    dm.threads.some((thread) => thread.id === current.threadId);
  if (inside) return current;
  return {
    workspaceId: dm.workspaceId,
    threadId: latestSession(dm.threads, main.id),
  };
}

/** Whether the current path is a private conversation with an agent. */
function isDmThread(pathname: string, dms: readonly Dm[]): boolean {
  const route = threadRoute(pathname);
  if (route === undefined) return false;
  return dms.some(
    (dm) =>
      dm.workspaceId === route.workspaceId &&
      dm.threads.some((thread) => thread.id === route.threadId),
  );
}

function useAutoStart(
  running: boolean,
  ready: boolean,
  pathname: string,
  begin: (route: StartRoute) => void,
): void {
  useEffect(() => {
    if (running || !ready) return;
    const route = threadRoute(pathname);
    if (route === undefined || !arrivalPending(localStorage)) return;
    dismissArrival(localStorage);
    begin(route);
  }, [begin, pathname, ready, running]);
}

function useTourNavigation(
  running: boolean,
  step: TourStep | undefined,
  startRoute: StartRoute | undefined,
  workspaceId: string | undefined,
  dms: readonly Dm[],
): void {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const navigate = useNavigate();
  const view = step?.view;
  useEffect(() => {
    if (!running || view === undefined) return;
    if (view === "workspace") {
      if (workspaceId === undefined) return;
      const inside =
        !isDmThread(pathname, dms) &&
        (pathname === `/w/${workspaceId}` ||
          pathname.startsWith(`/w/${workspaceId}/`));
      if (!inside) {
        void navigate({ to: "/w/$workspaceId", params: { workspaceId } });
      }
      return;
    }
    if (startRoute === undefined) return;
    const start = `/w/${startRoute.workspaceId}/t/${startRoute.threadId}`;
    if (pathname !== start) {
      void navigate({
        to: "/w/$workspaceId/t/$threadId",
        params: startRoute,
      });
    }
  }, [dms, navigate, pathname, running, startRoute, view, workspaceId]);
}

function useTourStart(
  agents: readonly AgentSummary[],
  dms: readonly Dm[],
  pathname: string,
) {
  const [running, setRunning] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [startRoute, setStartRoute] = useState<StartRoute | undefined>(
    undefined,
  );
  const lastRoute = useRef<StartRoute | undefined>(undefined);
  const begin = useCallback((route: StartRoute | undefined) => {
    if (route !== undefined) lastRoute.current = route;
    setStartRoute(route ?? lastRoute.current);
    setStepIndex(0);
    setRunning(true);
  }, []);
  const start = useCallback(() => {
    const current = threadRoute(pathname);
    begin(privateRoute(agents, dms, current) ?? current);
  }, [agents, begin, dms, pathname]);
  return {
    running,
    stepIndex,
    startRoute,
    begin,
    start,
    setStepIndex,
    stop: () => setRunning(false),
  };
}

export function TourProvider({ children }: { children: ReactNode }) {
  const me = useMe();
  const agentsQuery = useAgents();
  const dmsQuery = useDms();
  const agents = useMemo(
    () => agentsQuery.data?.agents ?? [],
    [agentsQuery.data],
  );
  const dms = useMemo(() => dmsQuery.data?.dms ?? [], [dmsQuery.data]);
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const navigate = useNavigate();
  const tour = useTourStart(agents, dms, pathname);
  const firstWorkspace = me.data?.workspaces[0];
  const workspaceId = firstWorkspace?.id;
  const steps = useMemo(
    () => tourSteps(workspaceId !== undefined),
    [workspaceId],
  );
  const step = tour.running ? steps[tour.stepIndex] : undefined;
  useAutoStart(tour.running, me.data !== undefined, pathname, tour.begin);
  useTourNavigation(tour.running, step, tour.startRoute, workspaceId, dms);
  const finish = () => {
    const returns = step?.view === "workspace";
    tour.stop();
    tour.setStepIndex(0);
    if (returns && tour.startRoute !== undefined) {
      void navigate({
        to: "/w/$workspaceId/t/$threadId",
        params: tour.startRoute,
      });
    }
  };
  const next = () => {
    const last = steps.length - 1;
    if (tour.stepIndex >= last) finish();
    else tour.setStepIndex(Math.min(tour.stepIndex + 1, last));
  };
  const back = () => tour.setStepIndex(Math.max(0, tour.stepIndex - 1));
  const value = useMemo(() => ({ start: tour.start }), [tour.start]);
  const agent = agents.find((entry) => entry.personal) ?? agents[0];
  return (
    <TourContext.Provider value={value}>
      {children}
      {step === undefined ? null : (
        <TourOverlay
          steps={steps}
          index={tour.stepIndex}
          step={step}
          workspaceName={firstWorkspace?.name ?? ""}
          agent={agent}
          onBack={back}
          onNext={next}
          onQuit={finish}
        />
      )}
    </TourContext.Provider>
  );
}
