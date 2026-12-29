import { expect, it } from "vitest";
import {
  documentFromStoredTaskDescription, serializeTaskDescriptionForStorage,
  taskDescriptionToSafeHtml,
} from "../../tasks/task-description";

it.each(["bulletList", "orderedList", "taskList"])("preserves %s through reopening a goal", type => {
  const stored = JSON.stringify({ type: "doc", content: [{ type, content: [true, false].map(checked => ({
    ...(type === "taskList" ? { type: "taskItem", attrs: { checked } } : { type: "listItem" }),
    content: [{ type: "paragraph", content: [{ type: "text", text: "Planung <Test>" }] }],
  })) }] });
  const saved = serializeTaskDescriptionForStorage(documentFromStoredTaskDescription(stored));
  expect(documentFromStoredTaskDescription(saved)).toEqual(JSON.parse(stored));
  const html = taskDescriptionToSafeHtml(saved);
  expect(html).toContain("Planung &lt;Test&gt;");
  if (type === "taskList") {
    expect(html).toContain('data-checked="true"');
    expect(html).toContain('data-checked="false"');
    expect(html.match(/type="checkbox" disabled/g)).toHaveLength(2);
  } else {
    expect(html).toContain(type === "orderedList" ? "<ol" : "<ul");
  }
});

it("keeps existing text and allows clearing a description", () => {
  for (const value of ["Planung", null]) {
    expect(serializeTaskDescriptionForStorage(documentFromStoredTaskDescription(value))).toBe(value);
  }
});
