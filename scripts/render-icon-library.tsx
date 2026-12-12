import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { renderToStaticMarkup as render } from "react-dom/server";
import * as lucide from "lucide-react";
import { IconPaint } from "../components/design-system/icons/IconPaint";
import { SceIcon } from "../components/design-system/icons/SceIcon";
import { copperPaths } from "../components/design-system/icons/CopperGlyph";
import { SCE_ICON_REGISTRY, SCE_ICON_REGISTRY_NAMES } from "../components/design-system/icons/registry";

const utilities = new Set<string>();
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

const catalogue = render(<>
  <IconPaint />
  <header>
    <small>SPORTCLUBEVO &nbsp; / &nbsp; DESIGN SYSTEM</small>
    <h1>Icon library</h1>
    <p>{SCE_ICON_REGISTRY_NAMES.length} SCE icons · {utilities.size} imported utilities</p>
    <div>
      <input type="search" placeholder="Find an icon or category" aria-label="Find an icon" />
      <select aria-label="Collection">
        <option value="">All icons</option>
        <option value="sce">SCE registry</option>
        <option value="tulip">Tulip artwork & extensions</option>
        <option value="utility">Lucide utilities</option>
      </select>
      <select id="size" aria-label="Icon size">{[32, 12, 16, 20, 24, 48].map(n =>
        <option key={n} value={n}>{n} px</option>)}</select>
      <select id="tone" aria-label="Icon colour">
        <option value="copper">Copper</option>
        <option value="inherit">Inherit colour</option>
      </select>
    </div>
  </header>
  <main>
    {SCE_ICON_REGISTRY_NAMES.map(name => {
      const entry = SCE_ICON_REGISTRY[name];
      return <article key={name} data-kind={Object.hasOwn(copperPaths, name) ? "sce tulip" : "sce"}
        data-keywords={[entry.label, ...entry.aliases].join(" ")}>
        <SceIcon name={name} artwork="tulip" size={32}/>
        <b>{name}</b><span>{entry.category}</span>
      </article>;
    })}
    {Array.from(utilities).sort().map(name => {
      const Icon = (lucide as unknown as Record<string, lucide.LucideIcon>)[name];
      return <article key={name} data-kind="utility"><Icon aria-hidden="true" size={32}/><b>{name}</b><span>Lucide</span></article>;
    })}
  </main>
  <p id="empty" hidden>No matching icons</p>
</>);
writeFileSync("docs/design/sce-icons.html", `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>SCE · Icon library</title><style>
${readFileSync("app/icon-paint.css","utf8").replaceAll("\r","")}
*{box-sizing:border-box}body{margin:0 auto;padding:4vw;max-width:1400px;color:#192839;background:#f7f8fa;font:15px system-ui}
small{color:#99431f;font-size:11px;letter-spacing:.14em;font-weight:700}
h1{letter-spacing:-.05em;font-size:clamp(32px,4vw,52px);margin:8px 0 0}
p,span{color:#586879}p{margin:6px 0 28px}div,label{display:flex;align-items:center;flex-wrap:wrap;gap:10px}
input,select{accent-color:#99431f;border:1px solid #dce1e6;border-radius:10px;background:white;padding:10px;color:inherit;font:inherit;max-width:100%}
input[type=search]{flex:1;min-width:180px}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(142px,44%),1fr));gap:10px;margin-top:22px}
article{display:grid;justify-items:center;align-items:center;grid-template-rows:64px auto auto;padding:16px 6px;gap:4px;background:white;border:1px solid #e5e8ed;border-radius:14px;text-align:center;font-size:13px;overflow-wrap:anywhere}
article[hidden]{display:none}article svg{width:var(--size,32px);height:var(--size,32px)}span{font-size:12px}
</style><body>${catalogue}<script>
const find=s=>document.querySelector(s),cards=[...document.querySelectorAll('article')]
function update(){
  const query=find('[type=search]').value.trim().toLowerCase()
  for(const card of cards)card.hidden=!card.dataset.kind.includes(find('select').value)||!(card.textContent+' '+card.dataset.keywords).toLowerCase().includes(query)
  find('#empty').hidden=cards.some(c=>!c.hidden)
  find('main').dataset.iconTone=find('#tone').value
  const size=Number(find('#size').value)
  find('main').style.setProperty('--size',size+'px')
  for(const p of document.querySelectorAll('.sce-glint'))p.previousElementSibling.setAttribute('stroke-width',size<24?2.8:2.1)
}
document.addEventListener('input',update)
update()
</script></body></html>\n`);
