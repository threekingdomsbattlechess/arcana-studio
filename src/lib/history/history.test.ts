import { describe, expect, it } from "vitest";
import { createProject } from "../document/factory";
import { canRedo, canUndo, commit, createHistory, currentProject, jumpTo, redo, undo } from "./history";

describe("historique", () => {
  it("annule et rétablit", () => {
    const p0 = createProject("A");
    const p1 = { ...p0, title: "B" };
    const p2 = { ...p0, title: "C" };
    let h = createHistory(p0);
    h = commit(h, p1, "B");
    h = commit(h, p2, "C");
    expect(currentProject(h).title).toBe("C");
    h = undo(h);
    expect(currentProject(h).title).toBe("B");
    h = undo(h);
    expect(currentProject(h).title).toBe("A");
    expect(canUndo(h)).toBe(false);
    h = redo(h);
    expect(currentProject(h).title).toBe("B");
    expect(canRedo(h)).toBe(true);
  });

  it("une nouvelle action efface le futur", () => {
    const p0 = createProject("A");
    let h = commit(commit(createHistory(p0), { ...p0, title: "B" }, "B"), { ...p0, title: "C" }, "C");
    h = undo(h);
    h = commit(h, { ...p0, title: "D" }, "D");
    expect(canRedo(h)).toBe(false);
    expect(h.entries.map((e) => e.project.title)).toEqual(["A", "B", "D"]);
  });

  it("fusionne les modifications continues", () => {
    const p0 = createProject("A");
    let h = createHistory(p0);
    h = commit(h, { ...p0, title: "1" }, "Opacité", "op", 1000);
    h = commit(h, { ...p0, title: "2" }, "Opacité", "op", 1500);
    h = commit(h, { ...p0, title: "3" }, "Opacité", "op", 2000);
    expect(h.entries.length).toBe(2);
    expect(currentProject(h).title).toBe("3");
    h = commit(h, { ...p0, title: "4" }, "Opacité", "op", 9000);
    expect(h.entries.length).toBe(3);
  });

  it("saute à une entrée", () => {
    const p0 = createProject("A");
    let h = commit(commit(createHistory(p0), { ...p0, title: "B" }, "B"), { ...p0, title: "C" }, "C");
    h = jumpTo(h, 0);
    expect(currentProject(h).title).toBe("A");
    expect(jumpTo(h, 10)).toBe(h);
  });
});
