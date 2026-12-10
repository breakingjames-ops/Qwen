import test from "node:test";
import assert from "node:assert/strict";
import { LayoutStateManager } from "../src/history.mjs";

test("failed persistence leaves the previous durable history intact and clears on recovery", () => {
  let durable = null, failing = false, writes = 0;
  const storage = {
    getItem() { return durable; },
    setItem(_key, value) {
      writes++;
      if (failing) throw Error("Synthetic quota exceeded");
      durable = value;
    },
  };
  const history = new LayoutStateManager({ storage });
  history.push("viewer", { mode: "equal" });
  assert.equal(history.hasUnpersistedChanges, false);
  failing = true;
  assert.equal(history.push("viewer", { mode: "mosaic" }).layout.mode, "mosaic");
  assert.equal(history.hasUnpersistedChanges, true);
  assert.equal(history.undo("viewer").layout.mode, "equal");
  assert.equal(history.undo("viewer"), null);
  assert.equal(history.hasUnpersistedChanges, true);
  assert.equal(history.redo("viewer").layout.mode, "mosaic");
  const beforeReset = writes;
  history.push("viewer", { mode: "grouped" }, { replaceHistory: true });
  assert.equal(writes, beforeReset + 1);
  assert.equal(history.undo("viewer"), null);
  assert.equal(new LayoutStateManager({ storage }).getState("viewer").layout.mode, "equal");
  failing = false;
  history.push("viewer", { mode: "split" });
  assert.equal(history.hasUnpersistedChanges, false);
  assert.equal(new LayoutStateManager({ storage }).getState("viewer").layout.mode, "split");
});

test("state manager supports undo/redo and reset", () => {
  const mgr = new LayoutStateManager();
  mgr.push("v1", { mode: "equal" });
  mgr.push("v1", { mode: "mosaic" });
  assert.equal(mgr.undo("v1").layout.mode, "equal");
  assert.equal(mgr.redo("v1").layout.mode, "mosaic");
  mgr.reset("v1");
  assert.equal(mgr.getState("v1"), null);
});

test("state manager branches correctly on new push after undo", () => {
  const mgr = new LayoutStateManager();
  mgr.push("v1", { mode: "a" });
  mgr.push("v1", { mode: "b" });
  mgr.push("v1", { mode: "c" });
  mgr.undo("v1");
  mgr.push("v1", { mode: "d" });
  assert.equal(mgr.redo("v1"), null);
  assert.equal(mgr.getState("v1").layout.mode, "d");
});

test("state manager enforces max history size", () => {
  const mgr = new LayoutStateManager({ maxHistory: 3 });
  for (let i = 0; i < 5; i++) mgr.push("v1", { step: i });
  assert.equal(mgr.getState("v1").layout.step, 4);
  mgr.undo("v1"); // 3
  mgr.undo("v1"); // 2
  assert.equal(mgr.undo("v1"), null); // Cannot go to 1
});

test("restoring a smaller history keeps the selected layout and its remaining neighbors", () => {
  for (const selected of [0, 1, 2, 3, 4]) {
    const storage = {
      data: null,
      getItem() { return this.data; },
      setItem(_key, value) { this.data = value; },
    };
    const original = new LayoutStateManager({ maxHistory: 5, storage });
    for (let step = 0; step < 5; step++) original.push("viewer", { step });
    for (let step = 4; step > selected; step--) original.undo("viewer");

    const restored = new LayoutStateManager({ maxHistory: 3, storage });
    assert.equal(restored.getState("viewer").layout.step, selected);
    const start = Math.min(2, selected);
    for (let step = selected - 1; step >= start; step--) {
      assert.equal(restored.undo("viewer").layout.step, step);
    }
    assert.equal(restored.undo("viewer"), null);
    for (let step = start + 1; step < start + 3; step++) {
      assert.equal(restored.redo("viewer").layout.step, step);
    }
    assert.equal(restored.redo("viewer"), null);
  }
});

test("a one-entry restored history retains the selection independently for each viewer", () => {
  const storage = {
    data: null,
    getItem() { return this.data; },
    setItem(_key, value) { this.data = value; },
  };
  const original = new LayoutStateManager({ storage });
  for (const viewer of ["one", "two"]) {
    original.push(viewer, { step: 0 });
    original.push(viewer, { step: 1 });
  }
  original.undo("one");
  const restored = new LayoutStateManager({ maxHistory: 1, storage });
  assert.equal(restored.getState("one").layout.step, 0);
  assert.equal(restored.getState("two").layout.step, 1);
  assert.equal(restored.undo("one"), null);
  assert.equal(restored.redo("one"), null);
  restored.push("one", { step: 9 });
  const reloaded = new LayoutStateManager({ maxHistory: 1, storage });
  assert.equal(reloaded.getState("one").layout.step, 9);
  assert.equal(reloaded.getState("two").layout.step, 1);
});

test("skips corrupt viewer history while retaining healthy viewer across reload", () => {
  const storage = {
    data: JSON.stringify({
      corrupt: {
        history: [
          { layout: { mode: "a" }, token: null, at: "2026-01-01T00:00:00.000Z" },
          null,
          { layout: { mode: "c" }, token: null, at: "2026-01-01T00:00:01.000Z" },
        ],
        index: 2,
      },
      healthy: {
        history: [
          { layout: { mode: "equal" }, token: "t1", at: "2026-01-01T00:00:00.000Z" },
          { layout: { mode: "mosaic" }, meta: "keep" },
          { layout: { mode: "stack" } },
        ],
        index: 1,
      },
    }),
    getItem() { return this.data; },
    setItem(_key, value) { this.data = value; },
  };
  const restored = new LayoutStateManager({ storage });
  assert.equal(restored.getState("corrupt"), null);
  assert.equal(restored.undo("corrupt"), null);
  assert.equal(restored.redo("corrupt"), null);
  assert.equal(restored.getState("healthy").layout.mode, "mosaic");
  assert.equal(restored.getState("healthy").meta, "keep");
  assert.equal(restored.undo("healthy").layout.mode, "equal");
  assert.equal(restored.redo("healthy").layout.mode, "mosaic");
  assert.equal(restored.redo("healthy").layout.mode, "stack");
  assert.equal(restored.undo("healthy").layout.mode, "mosaic");
  const reloaded = new LayoutStateManager({ storage });
  assert.equal(reloaded.getState("corrupt"), null);
  assert.equal(reloaded.getState("healthy").layout.mode, "mosaic");
  assert.equal(reloaded.undo("healthy").layout.mode, "equal");
  assert.equal(reloaded.redo("healthy").layout.mode, "mosaic");
  assert.equal(reloaded.redo("healthy").layout.mode, "stack");
});
