// Tailwind's PostCSS fast path returns ordinary stylesheets untouched if
// they contain no Tailwind directive. Use the already-installed Tailwind
// optimizer for those companion files as well, before partitioning. Each
// stylesheet is optimized separately; the layer/link cascade stays intact.
import { optimize } from "@tailwindcss/node";

export function optimizeCompanionRootStyle(css, file) {
  return optimize(css, { file, minify: true }).code;
}
