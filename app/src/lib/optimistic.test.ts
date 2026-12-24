import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
import { change, optimistic } from "./optimistic.ts";

const remove = change(["items"], (items: string[]) => items.filter((item) => item !== "a"));

test("shows the change before the request ends", async () => {
  const client = new QueryClient();
  client.setQueryData(["items"], ["a", "b"]);
  let seen: string[] | undefined;

  await optimistic(
    client,
    [remove],
    async () => "done",
    () => (seen = client.getQueryData(["items"])),
  );

  assert.deepEqual(seen, ["b"]);
  client.clear();
});

test("restores the data when the request fails", async () => {
  const client = new QueryClient();
  client.setQueryData(["items"], ["a", "b"]);

  await assert.rejects(optimistic(client, [remove], () => Promise.reject(new Error("offline"))));

  assert.deepEqual(client.getQueryData(["items"]), ["a", "b"]);
  client.clear();
});
