import { combinationName } from '../core/colours.js';
import { summarise, trackProgress } from '../core/statistics.js';
import { byId, element, svgElement } from './dom.js';
import { longDate, plural, record, shortDate } from './words.js';

const FEWEST_FOR_FIGURES = 2;
const FEWEST_FOR_CHART = 3;

const HEIGHT = 170;
const MARGIN = { left: 44, right: 46, top: 14, bottom: 26 };
const BOTTOM = HEIGHT - MARGIN.bottom;

let points = [];
/** Which point is being read, or null. */
let marked = null;

export function setUpProgress() {
  const plot = byId('plot');
  plot.onpointerdown = markNearest;
  plot.onpointermove = (event) => {
    if (event.pointerType === 'mouse' || event.buttons) markNearest(event);
  };
  plot.onkeydown = (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    mark(marked === null ? points.length - 1 : marked + step);
  };
  new ResizeObserver(drawChart).observe(plot);
}

export function drawProgress(drafts) {
  const progress = trackProgress(drafts);
  points = progress.points;
  marked = null;
  byId('tip').textContent = '';
  byId('prog').hidden = points.length < FEWEST_FOR_FIGURES;
  byId('trend').hidden = points.length < FEWEST_FOR_CHART;
  if (points.length >= FEWEST_FOR_FIGURES) drawFigures(progress);
  if (points.length >= FEWEST_FOR_CHART) {
    byId('trendCap').textContent =
      `Win rate over five drafts at a time. The dotted line is your overall ${summarise(drafts).rate}%.`;
    drawChart();
  }
}

function drawFigures({ runs, trophies, averageWins }) {
  const latest = points.at(-1);
  const figures = [[`Last ${latest.drafts} drafts`, `${Math.round(latest.rate)}%`]];
  if (runs) {
    figures.push(['7-win runs', `${trophies} of ${runs}`]);
    figures.push(['Average wins', averageWins.toFixed(1)]);
  }
  byId('tiles').replaceChildren(
    ...figures.map(([name, value]) =>
      element(
        'div',
        {},
        element('dt', { textContent: name }),
        element('dd', { textContent: value }),
      ),
    ),
  );
}

function drawChart() {
  const width = byId('plot').clientWidth;
  if (!width || points.length < FEWEST_FOR_CHART) return;

  const overall = summarise(points.map((point) => point.draft));
  const latest = points.at(-1);
  const latestRate = `${Math.round(latest.rate)}%`;
  const right = width - MARGIN.right;
  const x = (i) => MARGIN.left + ((right - MARGIN.left) * i) / (points.length - 1);
  const y = (rate) => MARGIN.top + (BOTTOM - MARGIN.top) * (1 - rate / 100);

  const across = (className, rate) =>
    svgElement('line', { class: className, x1: MARGIN.left, x2: right, y1: y(rate), y2: y(rate) });
  const dot = (i, r) => svgElement('circle', { class: 'dot', r, cx: x(i), cy: y(points[i].rate) });
  const axisDate = (point, at, anchor) =>
    svgElement(
      'text',
      { x: at, y: HEIGHT - 5, 'text-anchor': anchor },
      shortDate(point.draft.date),
    );
  const path = points.map((point, i) => `${x(i).toFixed(1)} ${y(point.rate).toFixed(1)}`);

  const chart = svgElement('svg', {
    viewBox: `0 0 ${width} ${HEIGHT}`,
    role: 'img',
    'aria-label': `Win rate across ${points.length} drafts, now ${latestRate}, overall ${overall.rate}%`,
  });
  for (const rate of [0, 50, 100]) {
    const label = { x: MARGIN.left - 7, y: y(rate) + 4, 'text-anchor': 'end' };
    chart.append(across('grid', rate), svgElement('text', label, `${rate}%`));
  }
  chart.append(
    across('mean', (100 * overall.wins) / (overall.wins + overall.losses)),
    svgElement('path', { class: 'line', d: `M${path.join('L')}` }),
  );
  if (marked !== null) {
    const at = x(marked);
    chart.append(
      svgElement('line', { class: 'cross', x1: at, x2: at, y1: MARGIN.top, y2: BOTTOM }),
      dot(marked, 6),
    );
  }
  chart.append(
    dot(points.length - 1, 5),
    svgElement('text', { class: 'end', x: right + 9, y: y(latest.rate) + 5 }, latestRate),
    axisDate(points[0], MARGIN.left, 'start'),
    axisDate(latest, right, 'end'),
  );
  byId('plot').replaceChildren(chart);
}

function markNearest(event) {
  const { left, width } = byId('plot').getBoundingClientRect();
  const share = (event.clientX - left - MARGIN.left) / (width - MARGIN.left - MARGIN.right);
  mark(Math.round(share * (points.length - 1)));
}

function mark(i) {
  marked = Math.max(0, Math.min(points.length - 1, i));
  const { draft, rate, drafts } = points[marked];
  byId('tip').textContent =
    `${longDate(draft.date)}: ${combinationName(draft.colours)} went ${record(draft)}. ` +
    `${Math.round(rate)}% over ${plural(drafts, 'draft')}.`;
  drawChart();
}
