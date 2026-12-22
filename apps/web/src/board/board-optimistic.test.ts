import type { Board } from "@felis/shared";
import { QueryClient } from "@tanstack/react-query";
import { expect, test } from "vitest";
import { showAtOnce } from "./board-optimistic.ts";

const board = (id: string) => ({ id }) as Board;

test("a poll in flight cannot undo a change shown at once, a refusal can", async () => {
  const client = new QueryClient();
  const key = ["board", "ws-1", "b-1"];
  client.setQueryData(key, board("before"));
  let answer: (value: Board) => void = () => {};
  const poll = client
    .fetchQuery({
      queryKey: key,
      queryFn: () =>
        new Promise<Board>((resolve) => {
          answer = resolve;
        }),
    })
    .catch(() => undefined);

  const undo = await showAtOnce(client, key, () => board("moved"));
  answer(board("stale"));
  await poll;

  expect(client.getQueryData(key)).toEqual(board("moved"));
  undo();
  expect(client.getQueryData(key)).toEqual(board("before"));
  client.clear();
});
