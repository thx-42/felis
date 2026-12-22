import { postDossierAlerts } from "../library/dossier-alerts.ts";
import { libraryKey } from "../library/note-file.ts";
import { postFindings } from "../people/findings.ts";
import type { ReadingJob } from "./reading-line.ts";

/** Tells what a batch taught once none of its files is still to be read. */
export async function finishBatch(
  batch: ReadingJob[],
  job: ReadingJob,
  unfinished: readonly ReadingJob[],
) {
  if (job.document?.addedBy) batch.push(job);
  for (const first of [...batch]) {
    const doc = first.document;
    if (!doc?.addedBy || !doc.classifiedBy || !batch.includes(first)) continue;
    const workspaceId = libraryKey(first.target);
    const sameLibrary = (next: ReadingJob) =>
      next.deps.db === first.deps.db && libraryKey(next.target) === workspaceId;
    if (
      unfinished.some(
        (next) =>
          sameLibrary(next) &&
          (next.addedBy === undefined || next.addedBy === doc.addedBy),
      )
    )
      continue;
    const group = batch.filter(
      (next) =>
        sameLibrary(next) &&
        next.document?.addedBy === doc.addedBy &&
        next.document?.classifiedBy === doc.classifiedBy,
    );
    for (const next of group) batch.splice(batch.indexOf(next), 1);
    postFindings(
      {
        db: first.deps.db,
        workspaceId,
        agentMemberId: doc.classifiedBy,
        memberId: doc.addedBy,
      },
      group.flatMap((next) => next.document ?? []),
    );
    if (!workspaceId.startsWith("agent:"))
      await postDossierAlerts({
        source: "upload",
        deps: first.deps,
        workspaceId,
        agentMemberId: doc.classifiedBy,
        memberId: doc.addedBy,
      });
  }
}
