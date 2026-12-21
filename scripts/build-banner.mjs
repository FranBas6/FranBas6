import { readFile, writeFile } from 'node:fs/promises';

const LOGIN = process.env.GH_LOGIN || 'FranBas6';
const OUTPUT = new URL('../banner.svg', import.meta.url);
const RETRYABLE_STATUSES = [403, 429, 500, 502, 503, 504];
const ATTEMPTS = 4;
const RETRY_DELAY_MS = 15000;

const getText = async (url) => {
    const headers = { 'User-Agent': `${LOGIN}-profile-banner` };
    if (url.startsWith('https://api.github.com/') && process.env.GITHUB_TOKEN) {
        headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    }
    for (let attempt = 1; ; attempt++) {
        const response = await fetch(url, { headers });
        if (response.ok) {
            return response.text();
        }
        if (attempt === ATTEMPTS || !RETRYABLE_STATUSES.includes(response.status)) {
            throw new Error(`${url} answered ${response.status} after ${attempt} attempt(s)`);
        }
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS * attempt));
    }
};

const parseCalendar = (html, year) => {
    const tooltips = new Map();
    for (const [, id, text] of html.matchAll(/<tool-tip[^>]*\bfor="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
        tooltips.set(id, text.trim());
    }
    const days = [];
    for (const [cell] of html.matchAll(/<td\b[^>]*\bdata-date="\d{4}-\d{2}-\d{2}"[^>]*>/g)) {
        const date = cell.match(/data-date="([^"]+)"/)[1];
        const id = cell.match(/\bid="([^"]+)"/)?.[1];
        const count = tooltips.get(id)?.match(/^(\d[\d,]*) contribution/)?.[1];
        if (date.startsWith(String(year))) {
            days.push([date, count ? Number(count.replace(/,/g, '')) : 0]);
        }
    }
    if (days.length === 0 || tooltips.size === 0) {
        throw new Error(`No contribution calendar found for ${year}; the page markup may have changed.`);
    }
    return days;
};

const fetchDays = async () => {
    const user = JSON.parse(await getText(`https://api.github.com/users/${LOGIN}`));
    const days = [];
    for (let year = new Date(user.created_at).getUTCFullYear(); year <= new Date().getUTCFullYear(); year++) {
        const html = await getText(`https://github.com/users/${LOGIN}/contributions?from=${year}-01-01&to=${year}-12-31`);
        days.push(...parseCalendar(html, year));
    }
    return days.sort(([a], [b]) => a.localeCompare(b));
};

const readDaysFile = async (path) => {
    const raw = await readFile(path, 'utf8');
    return JSON.parse(raw.slice(raw.indexOf('['), raw.lastIndexOf(']') + 1));
};

const isoDay = (date) => date.toISOString().slice(0, 10);

export const computeStats = (days, today = isoDay(new Date())) => {
    const pastDays = days.filter(([date]) => date <= today);
    const yearAgo = new Date(`${today}T00:00:00Z`);
    yearAgo.setUTCFullYear(yearAgo.getUTCFullYear() - 1);
    yearAgo.setUTCDate(yearAgo.getUTCDate() - yearAgo.getUTCDay());
    const windowStart = isoDay(yearAgo);
    const lastYear = pastDays.filter(([date]) => date >= windowStart);

    let longest = 0;
    let run = 0;
    for (const [, count] of pastDays) {
        run = count > 0 ? run + 1 : 0;
        longest = Math.max(longest, run);
    }

    let current = 0;
    const reversed = [...pastDays].reverse();
    const startIndex = reversed[0]?.[1] > 0 ? 0 : 1;
    for (const [, count] of reversed.slice(startIndex)) {
        if (count === 0) {
            break;
        }
        current++;
    }

    return {
        contributions: lastYear.reduce((sum, [, count]) => sum + count, 0),
        currentStreak: current,
        longestStreak: longest,
        activeDays: lastYear.filter(([, count]) => count > 0).length,
    };
};

const makeCodeLines = (seed) => {
    let state = seed;
    const random = () => (state = (state * 9301 + 49297) % 233280) / 233280;
    const palette = ['#c792ea', '#82aaff', '#89ddff', '#c3e88d', '#f78c6c', '#ffcb6b', '#4b5a7a'];
    const lines = [];
    let indent = 0;
    for (let i = 0; i < 16; i++) {
        if (random() < 0.12) {
            lines.push({ indent: 0, tokens: [] });
            continue;
        }
        const tokens = Array.from({ length: 1 + Math.floor(random() * 4) }, () => ({
            width: 8 + Math.floor(random() * 34),
            color: palette[Math.floor(random() * palette.length)],
        }));
        lines.push({ indent: indent * 10, tokens });
        const move = random();
        if (move < 0.3 && indent < 3) {
            indent++;
        } else if (move > 0.72 && indent > 0) {
            indent--;
        }
    }
    return lines;
};

const SCENE = new URL('./banner-scene.jpg', import.meta.url);
const FONT_REGULAR = new URL('./pixelify-sans-400.woff2', import.meta.url);
const FONT_BOLD = new URL('./pixelify-sans-700.woff2', import.meta.url);
const FONT_MONO = new URL('./vt323.woff2', import.meta.url);
const WIDTH = 1536;
const HEIGHT = 660;

const SCREENS = [
    { id: 'screen-left', x: 503, y: 238, width: 80, height: 126, seed: 11 },
    { id: 'screen-right', x: 626, y: 236, width: 190, height: 130, seed: 7 },
];
const STARS = [[430, 62], [545, 66], [670, 95], [628, 76], [513, 104], [573, 100], [524, 148], [607, 143], [812, 60], [775, 110], [687, 135]];
const FANS = [[255, 330], [255, 368], [255, 408]];

const formatNumber = (value) => value.toLocaleString('en-GB');

const codeOnScreen = (screen) => {
    const lines = makeCodeLines(screen.seed).slice(0, Math.floor((screen.height - 8) / 9));
    let cursor = { x: screen.x + 8, y: screen.y + 6 };
    const rows = lines.map((line, index) => {
        const y = screen.y + 8 + index * 9;
        let tokenX = screen.x + 8 + Math.round(line.indent * 0.6);
        const tokens = line.tokens.map((token) => {
            const width = Math.round(token.width * 0.6);
            const rect = `<rect x="${tokenX}" y="${y}" width="${width}" height="4" fill="${token.color}"/>`;
            tokenX += width + 3;
            return rect;
        }).join('');
        if (line.tokens.length) {
            cursor = { x: tokenX, y: y - 1 };
        }
        return `<g class="ln" style="animation-delay:${(index * 0.5).toFixed(1)}s">${tokens}</g>`;
    }).join('');
    return `<clipPath id="${screen.id}"><rect x="${screen.x}" y="${screen.y}" width="${screen.width}" height="${screen.height}"/></clipPath>
  <g clip-path="url(#${screen.id})">
    <rect class="screen" x="${screen.x}" y="${screen.y}" width="${screen.width}" height="${screen.height}" fill="#2b3a9e"/>
    ${rows}
    <rect class="cursor" x="${cursor.x}" y="${cursor.y}" width="3" height="6" fill="#eef0fb"/>
  </g>`;
};

const statsBox = (stats) => {
    const x = 1080;
    const y = 318;
    const width = 400;
    const height = 200;
    const cells = [
        { value: formatNumber(stats.contributions), unit: '', label: 'contributions', color: '#82aaff' },
        { value: formatNumber(stats.activeDays), unit: '', label: 'active days', color: '#c3e88d' },
        { value: formatNumber(stats.currentStreak), unit: stats.currentStreak === 1 ? ' day' : ' days', label: 'current streak', color: '#ffcb6b' },
        { value: formatNumber(stats.longestStreak), unit: stats.longestStreak === 1 ? ' day' : ' days', label: 'longest streak', color: '#c792ea' },
    ];
    const grid = cells.map((cell, index) => {
        const cellX = x + 26 + (index % 2) * 190;
        const cellY = y + 78 + Math.floor(index / 2) * 62;
        return `<rect x="${cellX}" y="${cellY - 20}" width="8" height="8" fill="${cell.color}"/>
    <text x="${cellX + 16}" y="${cellY}" class="num">${cell.value}<tspan class="unit">${cell.unit}</tspan></text>
    <text x="${cellX + 16}" y="${cellY + 22}" class="label">${cell.label}</text>`;
    }).join('\n    ');
    const corner = 6;
    const frame = `M${x + corner} ${y} H${x + width - corner} V${y + corner} H${x + width} V${y + height - corner} H${x + width - corner} V${y + height} H${x + corner} V${y + height - corner} H${x} V${y + corner} H${x + corner} Z`;
    return `<path d="${frame}" fill="#0c0e2c" fill-opacity="0.9" stroke="#a5b4fc" stroke-width="3"/>
    <rect x="${x + 8}" y="${y + 8}" width="${width - 16}" height="${height - 16}" fill="none" stroke="#3b4687" stroke-width="2"/>
    <text x="${x + 26}" y="${y + 36}" class="caption">STATS · LAST 12 MONTHS</text>
    ${grid}
    <path class="arrow" d="M${x + width / 2 - 7} ${y + height - 22} h14 l-7 8 z" fill="#a5b4fc"/>`;
};

export const renderBanner = (stats, assets) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" role="img" aria-labelledby="title desc">
  <title id="title">Francisco José Bas Guil · Full stack Software Developer</title>
  <desc id="desc">Pixel art night room: I code at my desk with my border collie next to me. My GitHub activity: ${formatNumber(stats.contributions)} contributions in the last 12 months, ${formatNumber(stats.activeDays)} active days, a current streak of ${stats.currentStreak} days and a longest streak of ${stats.longestStreak} days.</desc>
  <style>
    @font-face { font-family: 'Pixelify'; src: url(data:font/woff2;base64,${assets.fontRegular}) format('woff2'); font-weight: 400; }
    @font-face { font-family: 'Pixelify'; src: url(data:font/woff2;base64,${assets.fontBold}) format('woff2'); font-weight: 700; }
    @font-face { font-family: 'VT323'; src: url(data:font/woff2;base64,${assets.fontMono}) format('woff2'); }
    text { font-family: 'Pixelify', monospace; }
    .caption, .num, .unit, .label { font-family: 'VT323', monospace; }
    .title { font-size: 42px; font-weight: 700; fill: #ffffff; }
    .shadow { fill: #3b2a8a; }
    .subtitle { font-size: 30px; font-weight: 700; fill: #a5b4fc; }
    .tagline { font-size: 19px; font-weight: 400; fill: #c3c8d6; }
    .caption { font-size: 23px; fill: #8f96b8; letter-spacing: 0.06em; }
    .num { font-size: 50px; fill: #eef0fb; }
    .unit { font-size: 26px; fill: #b8bedb; }
    .label { font-size: 25px; fill: #8f96b8; }
    .ln { transform-box: fill-box; transform-origin: left center; animation: type 16s steps(6, end) infinite backwards; }
    .cursor { animation: blink 1.1s steps(1) infinite; }
    .screen { opacity: 0.12; animation: breathe 9s ease-in-out infinite; }
    .lamp { animation: flicker 7s ease-in-out infinite; }
    .led { animation: pulse 3.2s ease-in-out infinite; }
    .fan { animation: pulse 2.4s ease-in-out infinite; }
    .star { opacity: 0; animation: twinkle 5s ease-in-out infinite; }
    .steam { opacity: 0; animation: steam 3.2s ease-out infinite; }
    .arrow { animation: bounce 1.2s steps(2, end) infinite; }
    @keyframes type { 0% { transform: scaleX(0); } 5% { transform: scaleX(1); } 82% { opacity: 1; } 92%, 100% { opacity: 0; transform: scaleX(1); } }
    @keyframes blink { 50% { opacity: 0; } }
    @keyframes breathe { 0%, 100% { opacity: 0.08; } 50% { opacity: 0.2; } }
    @keyframes flicker { 0%, 100% { opacity: 0.5; } 50% { opacity: 0.8; } }
    @keyframes pulse { 0%, 100% { opacity: 0.85; } 50% { opacity: 0.25; } }
    @keyframes twinkle { 0%, 100% { opacity: 0; } 50% { opacity: 0.9; } }
    @keyframes steam { 0% { opacity: 0; transform: translateY(4px); } 30% { opacity: 0.5; } 100% { opacity: 0; transform: translateY(-18px); } }
    @keyframes bounce { 50% { transform: translateY(4px); } }
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; } .star, .steam { opacity: 0; } }
  </style>
  <defs>
    <radialGradient id="lampGlow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#ffd38a" stop-opacity="0.55"/><stop offset="0.5" stop-color="#ffb46b" stop-opacity="0.15"/><stop offset="1" stop-color="#ffb46b" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="purpleGlow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#c792ea" stop-opacity="0.7"/><stop offset="1" stop-color="#c792ea" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="cyanGlow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#89ddff" stop-opacity="0.7"/><stop offset="1" stop-color="#89ddff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <image href="data:image/jpeg;base64,${assets.scene}" x="0" y="0" width="${WIDTH}" height="${HEIGHT}"/>
  ${STARS.map(([x, y], index) => `<rect class="star" style="animation-delay:${(index * 0.7).toFixed(1)}s" x="${x - 1}" y="${y - 1}" width="4" height="4" fill="#ffffff"/>`).join('\n  ')}
  ${SCREENS.map(codeOnScreen).join('\n  ')}
  <ellipse class="lamp" cx="907" cy="255" rx="70" ry="55" fill="url(#lampGlow)"/>
  <ellipse class="led" cx="465" cy="272" rx="24" ry="28" fill="url(#purpleGlow)"/>
  <ellipse class="led" style="animation-delay:1.6s" cx="343" cy="276" rx="14" ry="24" fill="url(#cyanGlow)"/>
  ${FANS.map(([x, y], index) => `<circle class="fan" style="animation-delay:${(index * 0.4).toFixed(1)}s" cx="${x}" cy="${y}" r="17" fill="none" stroke="${index % 2 ? '#89ddff' : '#c792ea'}" stroke-width="4" stroke-opacity="0.8"/>`).join('\n  ')}
  <path class="steam" d="M890 378 q-5 -7 0 -14 q5 -7 0 -14" stroke="#d6dbf2" stroke-width="3" fill="none"/>
  <path class="steam" style="animation-delay:1.6s" d="M900 378 q5 -7 0 -14 q-5 -7 0 -14" stroke="#d6dbf2" stroke-width="3" fill="none"/>
  <text x="1083" y="209" class="title shadow">Software Developer</text>
  <text x="1080" y="206" class="title">Software Developer</text>
  <text x="1080" y="248" class="subtitle">Full Stack</text>
  <text x="1080" y="286" class="tagline">Web &amp; mobile development · AI integration</text>
  ${statsBox(stats)}
</svg>
`;

const main = async () => {
    const daysFile = process.argv.indexOf('--days');
    const days = daysFile > -1
        ? await readDaysFile(process.argv[daysFile + 1])
        : await fetchDays();
    const today = process.env.STATS_TODAY || isoDay(new Date());
    const stats = computeStats(days, today);
    const assets = {
        scene: (await readFile(SCENE)).toString('base64'),
        fontRegular: (await readFile(FONT_REGULAR)).toString('base64'),
        fontBold: (await readFile(FONT_BOLD)).toString('base64'),
        fontMono: (await readFile(FONT_MONO)).toString('base64'),
    };
    await writeFile(OUTPUT, renderBanner(stats, assets));
    console.log(JSON.stringify({ today, ...stats }));
};

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
