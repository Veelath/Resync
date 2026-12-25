// Builds src/theme-dark.css: the dark colours of every colour the app's own stylesheets, Tailwind classes and inline styles use.
// Run after adding colours:  node scripts/gen-dark-theme.mjs
// Colours are re-mapped in OKLCH by role (background, text, border) so light surfaces turn dark and dark text turns light, while
// brand-coloured buttons and dark hero panels stay as they are. Anything inside an element with class "keep-light" (the uploaded
// manuscript and template documents) is never touched.
import fs from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const SRC = path.join(ROOT, 'src');

// ---------- colour maths ----------
const lin = c => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const gam = c => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function toOklch([r, g, b]) {
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const Bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(A, Bb), h: Math.atan2(Bb, A) };
}
function fromOklch({ L, C, h }) {
  const A = C * Math.cos(h), Bb = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * Bb) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * Bb) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * Bb) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return rgb.map(c => Math.max(0, Math.min(255, Math.round(gam(Math.max(0, c))))));
}
const hex = ([r, g, b]) => '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
function interp(table, x) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) if (x <= table[i][0]) { const [x0, y0] = table[i - 1], [x1, y1] = table[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
  return table[table.length - 1][1];
}
const BG = [[0.62, 0.66], [0.8, 0.45], [0.9, 0.37], [0.94, 0.33], [0.97, 0.285], [0.985, 0.26], [0.995, 0.30], [1, 0.31]];
const TEXT = [[0, 0.97], [0.2, 0.93], [0.35, 0.86], [0.5, 0.77], [0.6, 0.72], [0.72, 0.66], [0.8, 0.8]];
const BORDER = [[0.62, 0.66], [0.8, 0.54], [0.88, 0.47], [0.92, 0.42], [0.95, 0.38], [1, 0.39]];
/** The dark counterpart of an sRGB colour for a role ('bg' | 'text' | 'border'), or null to keep it. */
function darken(rgb, role) {
  const c = toOklch(rgb);
  let L, C = c.C;
  if (role === 'bg') {
    if (c.L < 0.62) return null;                 // brand buttons, dark panels: unchanged
    L = interp(BG, c.L); C = Math.min(C, 0.045);
  } else if (role === 'border') {
    if (c.L < 0.62) return null;
    L = interp(BORDER, c.L); C = Math.min(C, 0.05);
  } else {
    if (c.L >= 0.8) return null;                 // white text on a brand button stays white
    if (c.C > 0.1) { L = 0.74; C = c.C * 0.7; }  // coloured text (brand blue, red, green): lighter, still coloured
    else { L = interp(TEXT, c.L); }
  }
  return fromOklch({ L, C, h: c.h });
}

// ---------- colour parsing ----------
const NAMED = { white: [255, 255, 255], black: [0, 0, 0] };
function parseHex(h) {
  h = h.replace('#', '');
  if (h.length === 3 || h.length === 4) h = [...h].map(x => x + x).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255], alpha: h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1 };
}
const COLOR_RE = /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*(?:,\s*[\d.]+\s*)?\)|\bwhite\b|\bblack\b/g;
function mapColor(text, role) {
  let changed = false;
  const out = text.replace(COLOR_RE, token => {
    let rgb, alpha = 1;
    if (token[0] === '#') ({ rgb, alpha } = parseHex(token));
    else if (token.startsWith('rgb')) { const n = token.match(/[\d.]+/g).map(Number); rgb = n.slice(0, 3); alpha = n[3] ?? 1; }
    else rgb = NAMED[token];
    const dark = darken(rgb, role);
    if (!dark) return token;
    changed = true;
    return alpha < 1 ? `rgba(${dark.join(', ')}, ${+alpha.toFixed(3)})` : hex(dark);
  });
  return changed ? out : null;
}

// ---------- CSS files ----------
const KEEP = ':not(.keep-light):not(.keep-light *)';
const PSEUDO_ELEMENT = /::?(before|after|placeholder|selection|first-line|first-letter|-webkit-[\w-]+|-moz-[\w-]+)(?![\w-])/;
function scope(selector) {
  // "html[data-theme=dark] <selector>", with the keep-light exclusion before any pseudo-element
  selector = selector.trim();
  const m = selector.match(/::|:(before|after)\b/);
  const body = m ? selector.slice(0, m.index) + KEEP + selector.slice(m.index) : selector + KEEP;
  if (/^(html|:root)(?![\w-])/.test(selector)) return `html[data-theme="dark"]${selector.replace(/^(html|:root)/, '')}`;
  return `html[data-theme="dark"] ${body}`;
}
const roleOf = prop => /^(color|fill|stroke|caret-color|accent-color|text-decoration-color|-webkit-text-fill-color)$/.test(prop) ? 'text'
  : /^border|^outline|^column-rule/.test(prop) ? 'border'
  : /^background/.test(prop) ? 'bg' : null;
const varRole = name => /ink|text|fg|foreground|muted-foreground|heading/.test(name) ? 'text' : /line|border|ring|divider/.test(name) ? 'border' : 'bg';

const out = [];
const cssFiles = [];
(function walk(dir) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.css') && !/theme-(dark|base)\.css$/.test(p)) cssFiles.push(p); } })(SRC);
const SKIP_FILES = new Set(['manuscript.css']);   // draws the uploaded document itself
// custom properties, so "var(--uf-ink)" can be judged by its value
const vars = {};
for (const file of cssFiles) postcss.parse(fs.readFileSync(file, 'utf8')).walkDecls(/^--/, d => { if (!vars[d.prop]) vars[d.prop] = d.value; });
const inline = value => { for (let i = 0; i < 4 && /var\(--/.test(value); i++) value = value.replace(/var\((--[\w-]+)\)/g, (all, n) => vars[n] ?? all); return value; };

for (const file of cssFiles) {
  if (SKIP_FILES.has(path.basename(file))) continue;
  const root = postcss.parse(fs.readFileSync(file, 'utf8'));
  const emitted = [];
  root.walkRules(rule => {
    if (rule.parent?.type === 'atrule' && /keyframes/.test(rule.parent.name)) return;
    const lines = [];
    rule.walkDecls(decl => {
      if (decl.parent !== rule) return;
      if (decl.prop.startsWith('--')) {
        if (!COLOR_RE.test(decl.value)) { COLOR_RE.lastIndex = 0; return; }
        COLOR_RE.lastIndex = 0;
        const mapped = mapColor(decl.value, varRole(decl.prop));
        if (mapped) lines.push(`${decl.prop}: ${mapped}${decl.important ? ' !important' : ''};`);
        return;
      }
      const role = roleOf(decl.prop);
      if (!role || /box-shadow|text-shadow/.test(decl.prop)) return;
      const source = /var\(--/.test(decl.value) ? inline(decl.value) : decl.value;
      COLOR_RE.lastIndex = 0;
      if (!COLOR_RE.test(source)) { COLOR_RE.lastIndex = 0; return; }
      COLOR_RE.lastIndex = 0;
      const mapped = mapColor(source, role);
      if (mapped) lines.push(`${decl.prop}: ${mapped}${decl.important ? ' !important' : ''};`);
    });
    if (!lines.length) return;
    let selectors = rule.selectors.filter(s => !/^(from|to|\d+%)$/.test(s));
    if (!selectors.length) return;
    let text = `${selectors.map(scope).join(',\n')} {\n  ${lines.join('\n  ')}\n}`;
    // keep the @media / @supports the rule sat in
    for (let p = rule.parent; p && p.type === 'atrule'; p = p.parent) text = `@${p.name} ${p.params} {\n${text}\n}`;
    emitted.push(text);
  });
  if (emitted.length) out.push(`/* ${path.relative(SRC, file).replace(/\\/g, '/')} */\n${emitted.join('\n')}`);
}

// ---------- Tailwind classes and inline styles used in the TSX ----------
const theme = fs.readFileSync(path.join(ROOT, 'node_modules/tailwindcss/theme.css'), 'utf8') + '\n' + fs.readFileSync(path.join(SRC, 'index.css'), 'utf8');
const palette = {};
for (const m of theme.matchAll(/--color-([a-z]+-?\d*):\s*oklch\(([\d.]+)%?\s+([\d.]+)\s+([\d.]+)\)/g)) {
  const L = +m[2] > 1 ? +m[2] / 100 : +m[2];
  palette[m[1]] = fromOklch({ L, C: +m[3], h: (+m[4]) * Math.PI / 180 });
}
palette.white = [255, 255, 255]; palette.black = [0, 0, 0];
const tsx = [];
(function walk(dir) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else if (/\.tsx?$/.test(p) && !/\.test\.|\/dev-|zz-|\.backup\./.test(p.replace(/\\/g, '/'))) tsx.push(p); } })(SRC);
const source = tsx.map(f => fs.readFileSync(f, 'utf8')).join('\n');

const esc = s => s.replace(/[^a-zA-Z0-9_-]/g, ch => '\\' + ch);
const UTIL_ROLE = { bg: ['background-color', 'bg'], text: ['color', 'text'], border: ['border-color', 'border'], divide: ['border-color', 'border'], ring: ['--tw-ring-color', 'border'],
  outline: ['outline-color', 'border'], fill: ['fill', 'text'], stroke: ['stroke', 'text'], from: ['--tw-gradient-from', 'bg'], via: ['--tw-gradient-via', 'bg'], to: ['--tw-gradient-to', 'bg'], placeholder: ['color', 'text'], decoration: ['text-decoration-color', 'text'], accent: ['accent-color', 'text'] };
const VARIANT = { '': s => s, hover: s => s + ':hover', focus: s => s + ':focus', 'focus-visible': s => s + ':focus-visible', active: s => s + ':active', disabled: s => s + ':disabled', placeholder: s => s + '::placeholder' };
const classes = new Map();
const TOKEN = /(?<![\w:/-])((?:(?:hover|focus|focus-visible|active|disabled|placeholder|group-hover|sm|md|lg|xl|2xl):)*)(bg|text|border|divide|ring|outline|fill|stroke|from|via|to|placeholder|decoration|accent)-(\[(?:#[0-9a-fA-F]{3,8}|color:#[0-9a-fA-F]{3,8})\]|(?:white|black)|[a-z]+-\d{2,3})(\/\d{1,3})?(?![\w-])/g;
for (const m of source.matchAll(TOKEN)) {
  const [token, variants, util, value, opacity] = m;
  let rgb;
  if (value[0] === '[') rgb = parseHex(value.replace(/^\[(color:)?/, '').replace(']', '')).rgb;
  else rgb = palette[value];
  if (!rgb) continue;
  const [prop, role] = UTIL_ROLE[util];
  let dark = darken(rgb, role);
  if (!dark) continue;
  const alpha = opacity ? +opacity.slice(1) / 100 : 1;
  const color = alpha < 1 ? `rgba(${dark.join(', ')}, ${alpha})` : hex(dark);
  classes.set(token, { variants: variants.split(':').filter(Boolean), prop, color, util });
}
const tw = [];
for (const [token, { variants, prop, color, util }] of classes) {
  if (variants.some(v => !(v in VARIANT) && v !== 'group-hover')) continue;       // responsive variants: skipped, the base class is enough
  const base = '.' + esc(token);
  let sel = base;
  const pseudo = variants.filter(v => v in VARIANT);
  for (const v of pseudo) sel = VARIANT[v](sel);
  if (variants.includes('group-hover')) sel = '.group:hover ' + sel;
  if (util === 'divide') sel = sel + ' > :not(:last-child)';
  if (util === 'placeholder') sel = base + '::placeholder';
  if (util === 'ring') { tw.push(`html[data-theme="dark"] ${sel} { --tw-ring-color: ${color}; }`); continue; }
  tw.push(`html[data-theme="dark"] ${sel}${sel.includes('::') ? '' : KEEP} { ${prop}: ${color}; }`);
}
out.push(`/* Tailwind classes (${tw.length}) */\n${tw.join('\n')}`);

// inline styles: React writes them as "background: rgb(r, g, b)" in the style attribute, so those are matched by text
const inl = new Map();
const INLINE = /\b(background|backgroundColor|color|borderColor|border|borderTop|borderBottom|borderLeft|borderRight|outline|fill|stroke)\s*:\s*(['"`])([^'"`]*?)\2/g;
const kebab = s => s.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
for (const m of source.matchAll(INLINE)) {
  const prop = kebab(m[1]); const role = roleOf(prop);
  if (!role) continue;
  COLOR_RE.lastIndex = 0;
  for (const c of m[3].matchAll(COLOR_RE)) {
    let rgb, alpha = 1;
    if (c[0][0] === '#') ({ rgb, alpha } = parseHex(c[0])); else if (c[0].startsWith('rgb')) { const n = c[0].match(/[\d.]+/g).map(Number); rgb = n.slice(0, 3); alpha = n[3] ?? 1; } else rgb = NAMED[c[0]];
    const dark = darken(rgb, role);
    if (!dark) continue;
    const shown = alpha < 1 ? `rgba(${rgb.join(', ')}, ${alpha})` : `rgb(${rgb.join(', ')})`;
    inl.set(`${prop}|${shown}`, { prop, shown, color: alpha < 1 ? `rgba(${dark.join(', ')}, ${alpha})` : hex(dark), role });
  }
}
// colours chosen in an expression (a ternary, a constant) on a line that names the property: "background: cond ? '#a' : '#b'"
for (const line of source.split('\n')) {
  const prop = /background/i.test(line) ? 'background' : /borderColor|border:/.test(line) ? 'border-color' : /\bcolor\s*:/.test(line) ? 'color' : null;
  if (!prop || !/style=|style:/.test(line) && !/(background|color)\s*:/i.test(line)) continue;
  for (const c of line.matchAll(/['"`](#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})['"`]/g)) {
    const { rgb } = parseHex(c[1]); const role = roleOf(prop === 'border-color' ? 'border-color' : prop);
    const dark = darken(rgb, role); if (!dark) continue;
    inl.set(`${prop}|rgb(${rgb.join(', ')})`, { prop, shown: `rgb(${rgb.join(', ')})`, color: hex(dark), role });
  }
}
const inlineRules = [];
for (const { prop, shown, color, role } of inl.values()) {
  const probe = prop === 'background' ? 'background' : prop;
  const sels = [`[style^="${probe}: ${shown}"]`, `[style*="; ${probe}: ${shown}"]`, `[style*=" ${probe}: ${shown}"]`];
  const target = role === 'border' && !/-color$/.test(prop) ? `${prop.startsWith('border') ? prop : 'border'}-color` : prop;
  inlineRules.push(`${sels.map(s => `html[data-theme="dark"] ${s}${KEEP}`).join(',\n')} { ${target}: ${color} !important; }`);
}
out.push(`/* Inline styles (${inlineRules.length}) */\n${inlineRules.join('\n')}`);

fs.writeFileSync(path.join(SRC, 'theme-dark.css'), `/* GENERATED by scripts/gen-dark-theme.mjs: do not edit by hand (hand-written dark rules are in theme-base.css). */\n${out.join('\n\n')}\n`);
console.log(`css files: ${cssFiles.length}; tailwind rules: ${tw.length}; inline rules: ${inlineRules.length}`);
