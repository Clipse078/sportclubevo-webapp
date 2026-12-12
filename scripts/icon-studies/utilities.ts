import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import * as lucide from "lucide-react";
export const utilities = new Set<string>();
const sources = execFileSync("git", ["grep", "-l", "lucide-react", "--", "app", "components", "lib"],
  { encoding: "utf8" }).trim().split("\n");
for (const file of sources) {
  if (!/\.tsx?$/.test(file) || /__tests__|\.test\./.test(file)) continue;
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(/import\s*\{([^{}]+)\}\s*from\s*["']lucide-react["']/g)) {
    for (const item of match[1].split(",")) {
      const name = item.trim().split(/\s/)[0];
      if (/^[A-Z]\w+$/.test(name) && Object.hasOwn(lucide, name)) utilities.add(name);
    }
  }
}
