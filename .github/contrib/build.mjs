// Builds the contribution strip shown in the profile README: the last year of
// contributions, drawn in the azon. palette, light and dark, PT and EN.
// Run by .github/workflows/contrib.yml; locally: GITHUB_TOKEN=... node build.mjs out/
// (or CONTRIB_JSON=response.json node build.mjs out/)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const LOGIN = 'AzoN2525';
const out = process.argv[2] ?? 'dist';
const here = new URL('.', import.meta.url);
const font = (f) => readFileSync(new URL(f, here)).toString('base64');

const query = `query($login: String!) { user(login: $login) { contributionsCollection {
  contributionCalendar { totalContributions weeks { contributionDays { date contributionLevel } } } } } }`;
// CONTRIB_JSON: a saved GraphQL response, for trying the drawing without a token
const json = process.env.CONTRIB_JSON ? JSON.parse(readFileSync(process.env.CONTRIB_JSON, 'utf8')) : await (async () => {
const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { authorization: `bearer ${process.env.GITHUB_TOKEN}`, 'content-type': 'application/json' },
  body: JSON.stringify({ query, variables: { login: LOGIN } }),
});
const body = await res.json();
if (!res.ok || body.errors) throw new Error(JSON.stringify(body.errors ?? body));
return body;
})();
const cal = json.data.user.contributionsCollection.contributionCalendar;

const PAPER = '#FFF8F0', INK = '#1E1E24', RED = '#92140C';
const LEVEL = { NONE: 0.07, FIRST_QUARTILE: 0.28, SECOND_QUARTILE: 0.52, THIRD_QUARTILE: 1 };
const TEXT = {
  pt: { label: 'contribuições no último ano', less: 'menos', more: 'mais', updated: 'atualizado a',
        months: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'] },
  en: { label: 'contributions in the last year', less: 'less', more: 'more', updated: 'updated',
        months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] },
};

const W = 1280, H = 260, GX = 410, GY = 84, PITCH = 15.6, CELL = 12, ROWS = 7;
const fmt = (n, lang) => n.toLocaleString(lang === 'pt' ? 'pt-PT' : 'en-GB');

function svg(lang, dark) {
  const t = TEXT[lang];
  const bg = dark ? INK : PAPER, fg = dark ? PAPER : INK, band = dark ? PAPER : INK;
  const cell = (level) => level === 'FOURTH_QUARTILE'
    ? `fill="${RED}"` : `fill="${fg}" fill-opacity="${LEVEL[level]}"`;

  const cells = [], months = [];
  let lastMonth = -1;
  cal.weeks.forEach((week, x) => {
    const first = week.contributionDays[0];
    const m = new Date(first.date).getUTCMonth();
    // label a month on its first full week, as long as it fits before the grid ends
    if (m !== lastMonth && new Date(first.date).getUTCDate() <= 7 && x < cal.weeks.length - 2) {
      months.push(`<text x="${GX + x * PITCH}" y="${GY - 12}" class="m">${t.months[m]}</text>`);
      lastMonth = m;
    }
    for (const d of week.contributionDays) {
      const y = new Date(d.date).getUTCDay();
      cells.push(`<rect x="${(GX + x * PITCH).toFixed(1)}" y="${(GY + y * PITCH).toFixed(1)}" width="${CELL}" height="${CELL}" rx="2.5" ${cell(d.contributionLevel)}/>`);
    }
  });

  const gridEnd = GX + (cal.weeks.length - 1) * PITCH + CELL;
  const legendY = GY + ROWS * PITCH + 22;
  const levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
  const legendX = gridEnd - levels.length * PITCH - 40;
  const legend = levels.map((l, i) =>
    `<rect x="${legendX + i * PITCH}" y="${legendY - 10}" width="${CELL}" height="${CELL}" rx="2.5" ${cell(l)}/>`).join('');
  const today = new Date().toISOString().slice(0, 10);
  // the period the API answered with: a rolling year that ends today
  const days = cal.weeks.flatMap((w) => w.contributionDays);
  const day = (iso) => `${+iso.slice(8, 10)} ${t.months[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
  const period = `${day(days[0].date)} – ${day(days.at(-1).date)}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${fmt(cal.totalContributions, lang)} ${t.label}">
<style>
@font-face { font-family: D; src: url(data:font/woff2;base64,${font('display.woff2')}) format('woff2'); }
@font-face { font-family: M; src: url(data:font/woff2;base64,${font('mono.woff2')}) format('woff2'); }
text { font-family: M, ui-monospace, monospace; fill: ${fg}; }
.n { font-family: D, system-ui, sans-serif; font-size: 104px; letter-spacing: -0.04em; fill: ${bg}; }
.l { font-size: 14px; fill: ${bg}; }
.m, .s { font-size: 13px; fill-opacity: 0.62; }
</style>
<rect width="${W}" height="${H}" fill="${bg}"/>
<polygon points="0,0 362,0 300,${H} 0,${H}" fill="${band}"/>
<polygon points="362,0 384,0 322,${H} 300,${H}" fill="${RED}"/>
<text x="40" y="146" class="n">${fmt(cal.totalContributions, lang)}<tspan fill="${RED}">.</tspan></text>
<text x="44" y="186" class="l">${t.label}</text>
${months.join('\n')}
${cells.join('\n')}
<text x="${GX}" y="${legendY}" class="s">${period} · ${t.updated} ${today}</text>
<text x="${legendX - 10}" y="${legendY}" class="s" text-anchor="end">${t.less}</text>
${legend}
<text x="${legendX + levels.length * PITCH + 6}" y="${legendY}" class="s">${t.more}</text>
</svg>
`;
}

mkdirSync(out, { recursive: true });
for (const lang of ['pt', 'en'])
  for (const dark of [false, true])
    writeFileSync(`${out}/contrib-${dark ? 'dark' : 'light'}-${lang}.svg`, svg(lang, dark));
console.log(`${cal.totalContributions} contributions, ${cal.weeks.length} weeks → ${out}/`);
