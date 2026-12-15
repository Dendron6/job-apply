import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  type ChartConfiguration,
  type ChartOptions,
  type ChartType,
} from "chart.js";
import type { SalaryChart, ScoreAverage, StatusCount, WeekCount } from "./stats";
import type { Status } from "./types";

Chart.register(
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  DoughnutController,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
);

export type StatsChartData = {
  statuses: StatusCount[];
  weeks: WeekCount[];
  responses: StatusCount[];
  tailor: { higher: number; same: number; lower: number } | null;
  scores: ScoreAverage[];
  salary: SalaryChart;
};

const charts = new Map<string, Chart>();
let last: StatsChartData | null = null;
let watching = false;

export function renderStatsCharts(data: StatsChartData): void {
  last = data;
  watchTheme();
  const ink = paint("--ink");
  const muted = paint("--muted");
  const line = paint("--line");
  const paper = paint("--paper");
  const toast = paint("--toast-bg");
  const toastInk = paint("--toast-ink");
  Chart.defaults.font.family = `-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif`;
  Chart.defaults.color = muted;
  const tooltip = {
    backgroundColor: toast,
    titleColor: toastInk,
    bodyColor: toastInk,
    padding: 10,
    cornerRadius: 8,
    displayColors: false,
  };
  const present = data.statuses.filter((item) => item.count > 0);
  mount("chart-status", {
    type: "doughnut",
    data: {
      labels: present.map((item) => item.label),
      datasets: [{
        data: present.map((item) => item.count),
        backgroundColor: present.map((item) => statusColor(item.id)),
        borderColor: paper,
        borderWidth: 2,
      }],
    },
    options: doughnutOptions(tooltip),
  });
  mount("chart-weeks", {
    type: "line",
    data: {
      labels: data.weeks.map((week) => week.label),
      datasets: [{
        label: "Applications",
        data: data.weeks.map((week) => week.count),
        borderColor: paint("--primary"),
        backgroundColor: fade(paint("--primary"), 0.18),
        pointBackgroundColor: paint("--primary"),
        pointRadius: 3,
        pointHoverRadius: 5,
        fill: true,
        tension: 0.35,
      }],
    },
    options: {
      ...frame(),
      plugins: { legend: { display: false }, tooltip },
      scales: {
        x: { grid: { display: false }, ticks: { color: muted, maxRotation: 0, autoSkip: true } },
        y: { beginAtZero: true, ticks: { color: muted, precision: 0 }, grid: { color: line } },
      },
    },
  });
  const replies = data.responses.filter((item) => item.count > 0);
  if (replies.length === 0) hide("chart-response");
  else {
    mount("chart-response", {
      type: "doughnut",
      data: {
        labels: replies.map((item) => item.label),
        datasets: [{
          data: replies.map((item) => item.count),
          backgroundColor: replies.map((item) => statusColor(item.id)),
          borderColor: paper,
          borderWidth: 2,
        }],
      },
      options: doughnutOptions(tooltip),
    });
  }
  if (!data.tailor) hide("chart-tailor");
  else {
    mount("chart-tailor", {
      type: "bar",
      data: {
        labels: ["Higher", "Same", "Lower"],
        datasets: [{
          data: [data.tailor.higher, data.tailor.same, data.tailor.lower],
          backgroundColor: [paint("--good"), paint("--muted"), paint("--clay")],
          borderRadius: 8,
          maxBarThickness: 36,
        }],
      },
      options: {
        ...frame(),
        plugins: { legend: { display: false }, tooltip },
        scales: {
          x: { grid: { display: false }, ticks: { color: ink } },
          y: { beginAtZero: true, ticks: { color: muted, precision: 0 }, grid: { color: line } },
        },
      },
    });
  }
  if (data.scores.length === 0) hide("chart-scores");
  else {
    mount("chart-scores", {
      type: "bar",
      data: {
        labels: data.scores.map((row) => row.label),
        datasets: [
          {
            label: "Original",
            data: data.scores.map((row) => row.original),
            backgroundColor: paint("--muted"),
            borderRadius: 6,
            maxBarThickness: 22,
          },
          {
            label: "Tailored",
            data: data.scores.map((row) => row.tailored),
            backgroundColor: paint("--link"),
            borderRadius: 6,
            maxBarThickness: 22,
          },
        ],
      },
      options: {
        ...frame(),
        plugins: {
          legend: { position: "bottom", labels: { color: muted, boxWidth: 10, boxHeight: 10 } },
          tooltip: { ...tooltip, displayColors: true, callbacks: { label: (item) => ` ${item.dataset.label}: ${item.raw}%` } },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: ink } },
          y: { beginAtZero: true, max: 100, ticks: { color: muted, callback: (value) => `${value}%` }, grid: { color: line } },
        },
      },
    });
  }
  const salaryBox = document.getElementById("chart-salary-box");
  if (data.salary.bars.length === 0) hide("chart-salary");
  else {
    if (salaryBox) salaryBox.style.height = `${Math.max(180, data.salary.bars.length * 36 + 36)}px`;
    const currency = data.salary.currency;
    mount("chart-salary", {
      type: "bar",
      data: {
        labels: data.salary.bars.map((bar) => bar.label),
        datasets: [{
          data: data.salary.bars.map((bar) => [bar.min, bar.max]),
          backgroundColor: fade(paint("--primary"), 0.85),
          borderRadius: 6,
          maxBarThickness: 18,
        }],
      },
      options: {
        indexAxis: "y",
        ...frame(),
        plugins: {
          legend: { display: false },
          tooltip: {
            ...tooltip,
            callbacks: {
              label: (item) => {
                const text = data.salary.bars[item.dataIndex]?.text ?? "";
                return ` ${text}`;
              },
            },
          },
        },
        scales: {
          x: {
            ticks: {
              color: muted,
              callback: (value) => {
                const amount = Number(value);
                const symbol = currency === "USD" ? "$" : currency === "GBP" ? "£" : currency === "EUR" ? "€" : `${currency} `;
                return Math.abs(amount) >= 1000 ? `${symbol}${Math.round(amount / 1000)}k` : `${symbol}${Math.round(amount)}`;
              },
            },
            grid: { color: line },
          },
          y: {
            grid: { display: false },
            ticks: {
              color: ink,
              callback(value) {
                const label = this.getLabelForValue(Number(value));
                return label.length > 28 ? `${label.slice(0, 27)}…` : label;
              },
            },
          },
        },
      },
    });
  }
}

export function clearStatsCharts(): void {
  last = null;
  for (const id of ["chart-status", "chart-weeks", "chart-response", "chart-tailor", "chart-scores", "chart-salary"]) hide(id);
}

export function resizeStatsCharts(): void {
  window.requestAnimationFrame(() => {
    for (const chart of charts.values()) chart.resize();
  });
}

function watchTheme(): void {
  if (watching) return;
  watching = true;
  new MutationObserver(() => {
    if (last) renderStatsCharts(last);
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-accent"] });
}

function mount<T extends ChartType>(id: string, config: ChartConfiguration<T>): void {
  const canvas = document.getElementById(id);
  if (!(canvas instanceof HTMLCanvasElement)) return;
  const box = canvas.closest(".chart-box");
  if (box instanceof HTMLElement) box.hidden = false;
  Chart.getChart(canvas)?.destroy();
  charts.set(id, new Chart(canvas, config) as Chart);
}

function hide(id: string): void {
  const canvas = document.getElementById(id);
  if (canvas instanceof HTMLCanvasElement) Chart.getChart(canvas)?.destroy();
  charts.delete(id);
  const box = canvas?.closest(".chart-box");
  if (box instanceof HTMLElement) box.hidden = true;
}

function frame() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 400 },
  };
}

function doughnutOptions(tooltip: {
  backgroundColor: string;
  titleColor: string;
  bodyColor: string;
  padding: number;
  cornerRadius: number;
  displayColors: boolean;
}): ChartOptions<"doughnut"> {
  const muted = paint("--muted");
  return {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "62%",
    animation: { duration: 400 },
    plugins: {
      legend: { position: "bottom", labels: { color: muted, boxWidth: 10, boxHeight: 10, padding: 12 } },
      tooltip,
    },
  };
}

function statusColor(status: Status): string {
  if (status === "draft") return paint("--muted");
  if (status === "applied") return paint("--link");
  if (status === "replied") return paint("--warn");
  if (status === "interview") return paint("--primary");
  if (status === "offer") return paint("--good");
  return paint("--clay");
}

function paint(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#5f6778";
}

function fade(color: string, alpha: number): string {
  const hex = color.replace("#", "");
  if (hex.length !== 6) return color;
  const red = Number.parseInt(hex.slice(0, 2), 16);
  const green = Number.parseInt(hex.slice(2, 4), 16);
  const blue = Number.parseInt(hex.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}
