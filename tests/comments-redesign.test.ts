import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  CommentBroadcastPayload,
  CommentThread,
} from "../apps/editor/src/features/comments/interfaces/elementcomment.interface";
import {
  clampUnit,
  computeElementAnchor,
  isThreadOrphaned,
  projectThreadPinPosition,
} from "../apps/editor/src/features/comments/utils/spatial";
import {
  applyCommentWsEvent,
  filterCommentThreads,
  sortCommentThreads,
} from "../apps/editor/src/features/comments/utils/cache";

function makeThread(overrides: Partial<CommentThread> = {}): CommentThread {
  return {
    id: "t-1",
    projectId: "p-1",
    pageId: "pg-1",
    authorId: "u-1",
    anchorType: "page",
    x: 100,
    y: 200,
    anchorWidth: 1440,
    orphaned: false,
    resolved: false,
    replyCount: 0,
    lastActivityAt: "2026-12-06T10:00:00Z",
    createdAt: "2026-12-06T10:00:00Z",
    updatedAt: "2026-12-06T10:00:00Z",
    messages: [
      {
        id: "m-1",
        threadId: "t-1",
        authorId: "u-1",
        content: "Initial note",
        createdAt: "2026-12-06T10:00:00Z",
        updatedAt: "2026-12-06T10:00:00Z",
      },
    ],
    ...overrides,
  };
}

test("spatial anchor helpers clamp offsets, project element vs fallback, and evaluate orphan state", () => {
  assert.equal(clampUnit(-0.4), 0);
  assert.equal(clampUnit(1.7), 1);
  assert.equal(clampUnit(Number.NaN), 0.5);

  const anchor = computeElementAnchor({
    clickFrameX: 460,
    clickFrameY: 130,
    frameWidth: 1440,
    elementId: "el-cta",
    elementLabel: "CTA Button",
    elementRect: { left: 400, top: 100, width: 200, height: 60 },
  });
  assert.equal(anchor.anchorType, "element");
  assert.equal(anchor.elementId, "el-cta");
  assert.equal(anchor.offsetX, 0.3);
  assert.equal(anchor.offsetY, 0.5);
  assert.equal(anchor.x, 460);
  assert.equal(anchor.y, 130);

  // Live element projection follows resized/moved rect cleanly.
  const livePos = projectThreadPinPosition({
    thread: makeThread({
      anchorType: "element",
      elementId: "el-cta",
      offsetX: 0.3,
      offsetY: 0.5,
      x: 460,
      y: 130,
      anchorWidth: 1440,
    }),
    elementRect: { left: 500, top: 200, width: 100, height: 80 },
    frameWidth: 1440,
  });
  assert.equal(livePos.orphaned, false);
  assert.equal(livePos.x, 530);
  assert.equal(livePos.y, 240);

  // Missing DOM rect falls back cleanly to scaled page coordinates without NaN/div0.
  const fallbackPos = projectThreadPinPosition({
    thread: makeThread({
      anchorType: "element",
      elementId: "el-deleted",
      offsetX: 0.5,
      offsetY: 0.5,
      x: 720,
      y: 160,
      anchorWidth: 1440,
    }),
    elementRect: null,
    frameWidth: 720,
  });
  assert.equal(fallbackPos.orphaned, true);
  assert.equal(fallbackPos.x, 360);
  assert.equal(fallbackPos.y, 160);

  // Unsaved element in ElementStore is NOT marked orphaned even before DB save.
  assert.equal(
    isThreadOrphaned(
      { anchorType: "element", elementId: "el-new" },
      new Set<string>(),
      new Set<string>(["el-new"]),
    ),
    false,
  );
  assert.equal(
    isThreadOrphaned(
      { anchorType: "element", elementId: "el-gone" },
      new Set<string>(),
      new Set<string>(),
    ),
    true,
  );
  assert.equal(
    isThreadOrphaned({ anchorType: "page" }, new Set<string>(), new Set<string>()),
    false,
  );
});

test("cache reducer handles thread and message WS events idempotently", () => {
  const initial: CommentThread[] = [makeThread({ id: "t-1" })];

  // Thread created (and duplicate delivery ignored/deduped)
  const createdEvent: CommentBroadcastPayload = {
    type: "comment:thread:created",
    projectId: "p-1",
    pageId: "pg-2",
    threadId: "t-2",
    thread: makeThread({
      id: "t-2",
      pageId: "pg-2",
      lastActivityAt: "2026-12-06T11:00:00Z",
    }),
  };
  let next = applyCommentWsEvent(initial, createdEvent);
  next = applyCommentWsEvent(next, createdEvent);
  assert.equal(next.length, 2);

  // Reply message created increments replyCount and bumps lastActivityAt
  next = applyCommentWsEvent(next, {
    type: "comment:message:created",
    projectId: "p-1",
    pageId: "pg-1",
    threadId: "t-1",
    messageId: "m-2",
    lastActivityAt: "2026-12-06T12:00:00Z",
    message: {
      id: "m-2",
      threadId: "t-1",
      authorId: "u-2",
      content: "Fixed spacing",
      createdAt: "2026-12-06T12:00:00Z",
      updatedAt: "2026-12-06T12:00:00Z",
    },
  });
  const t1 = next.find((t) => t.id === "t-1");
  assert.equal(t1?.messages?.length, 2);
  assert.equal(t1?.replyCount, 1);
  assert.equal(t1?.lastActivityAt, "2026-12-06T12:00:00Z");

  // Message updated
  next = applyCommentWsEvent(next, {
    type: "comment:message:updated",
    projectId: "p-1",
    pageId: "pg-1",
    threadId: "t-1",
    messageId: "m-2",
    message: {
      id: "m-2",
      threadId: "t-1",
      authorId: "u-2",
      content: "Fixed spacing and padding",
      editedAt: "2026-12-06T12:05:00Z",
      createdAt: "2026-12-06T12:00:00Z",
      updatedAt: "2026-12-06T12:05:00Z",
    },
  });
  assert.equal(
    next.find((t) => t.id === "t-1")?.messages?.[1]?.content,
    "Fixed spacing and padding",
  );

  // Delete reply keeps thread; delete with threadDeleted=true drops thread
  next = applyCommentWsEvent(next, {
    type: "comment:message:deleted",
    projectId: "p-1",
    pageId: "pg-1",
    threadId: "t-1",
    messageId: "m-2",
    threadDeleted: false,
  });
  assert.equal(next.find((t) => t.id === "t-1")?.messages?.length, 1);
  assert.equal(next.find((t) => t.id === "t-1")?.replyCount, 0);

  next = applyCommentWsEvent(next, {
    type: "comment:message:deleted",
    projectId: "p-1",
    pageId: "pg-1",
    threadId: "t-1",
    messageId: "m-1",
    threadDeleted: true,
  });
  assert.equal(next.some((t) => t.id === "t-1"), false);
});

test("filterCommentThreads and sortCommentThreads scope and order cleanly", () => {
  const threads: CommentThread[] = [
    makeThread({ id: "t-1", pageId: "pg-1", resolved: false, lastActivityAt: "2026-12-06T09:00:00Z", createdAt: "2026-12-06T09:00:00Z" }),
    makeThread({ id: "t-2", pageId: "pg-1", resolved: true, lastActivityAt: "2026-12-06T12:00:00Z", createdAt: "2026-12-06T08:00:00Z" }),
    makeThread({ id: "t-3", pageId: "pg-2", resolved: false, lastActivityAt: "2026-12-06T11:00:00Z", createdAt: "2026-12-06T10:30:00Z" }),
  ];

  const pageOpen = filterCommentThreads(threads, {
    scope: "page",
    pageId: "pg-1",
    status: "open",
  });
  assert.deepEqual(
    pageOpen.map((t) => t.id),
    ["t-1"],
  );

  const projectAllByActivity = sortCommentThreads(
    filterCommentThreads(threads, { scope: "project", status: "all" }),
    "activity",
  );
  assert.deepEqual(
    projectAllByActivity.map((t) => t.id),
    ["t-2", "t-3", "t-1"],
  );
});
