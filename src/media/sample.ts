// A made-up IR spectrum, drawn the way a scanned chart looks: a slightly rotated sheet,
// %T on the vertical axis, and a wavenumber axis whose scale doubles below 2000 cm-1.
// It lets someone try the whole workflow (including the piecewise scale) without a scan.

const BANDS: readonly [centre: number, depth: number, halfWidth: number][] = [
  // centre (cm-1), depth (%T), half width (cm-1)
  [3340, 42, 140], [2955, 38, 22], [2870, 24, 18], [1715, 72, 16], [1460, 30, 14],
  [1375, 26, 10], [1235, 52, 22], [1050, 40, 24], [880, 18, 12], [720, 22, 10],
];

/** Horizontal position (0-1) of a wavenumber on a 4000-400 axis that doubles below 2000. */
function axisPosition(wavenumber: number) {
  const span = 2000 + 1600 * 2;
  return wavenumber >= 2000 ? (4000 - wavenumber) / span : (2000 + (2000 - wavenumber) * 2) / span;
}

function transmittance(wavenumber: number) {
  const absorbed = BANDS.reduce((sum, [centre, depth, width]) =>
    sum + depth * Math.exp(-(((wavenumber - centre) / width) ** 2)), 0);
  return 94 - absorbed - (4000 - wavenumber) * 0.0015;
}

export interface LoadedImage { dataUrl: string; name: string }

export function makeSampleSpectrum(): LoadedImage {
  const chart = document.createElement('canvas');
  chart.width = 1400;
  chart.height = 860;
  const c = chart.getContext('2d')!;
  const frame = { left: 130, top: 60, width: 1200, height: 680 };
  const toX = (wavenumber: number) => frame.left + axisPosition(wavenumber) * frame.width;
  const toY = (percent: number) => frame.top + (1 - percent / 100) * frame.height;

  c.fillStyle = '#fbfaf6';
  c.fillRect(0, 0, chart.width, chart.height);
  c.strokeStyle = '#222';
  c.fillStyle = '#222';
  c.lineWidth = 2;
  c.strokeRect(frame.left, frame.top, frame.width, frame.height);

  c.font = '22px Georgia, serif';
  c.textAlign = 'center';
  const xTicks = [4000, 3500, 3000, 2500, 2000, 1800, 1600, 1400, 1200, 1000, 800, 600, 400];
  for (const wavenumber of xTicks) {
    const x = toX(wavenumber);
    line(c, x, frame.top + frame.height, x, frame.top + frame.height + 12);
    c.fillText(String(wavenumber), x, frame.top + frame.height + 38);
  }
  c.fillText('Wavenumber (cm⁻¹)', frame.left + frame.width / 2, frame.top + frame.height + 78);

  c.textAlign = 'right';
  for (let percent = 0; percent <= 100; percent += 20) {
    const y = toY(percent);
    line(c, frame.left - 12, y, frame.left, y);
    c.fillText(String(percent), frame.left - 18, y + 8);
  }
  c.save();
  c.translate(48, frame.top + frame.height / 2);
  c.rotate(-Math.PI / 2);
  c.textAlign = 'center';
  c.fillText('Transmittance (%)', 0, 0);
  c.restore();

  c.lineWidth = 1.6;
  c.beginPath();
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.6;
  for (let wavenumber = 4000; wavenumber >= 400; wavenumber -= 2) {
    const x = toX(wavenumber);
    const y = toY(transmittance(wavenumber) + noise());
    if (wavenumber === 4000) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.stroke();

  // Place the chart on a slightly rotated "scanner bed".
  const scan = document.createElement('canvas');
  scan.width = 1500;
  scan.height = 1000;
  const s = scan.getContext('2d')!;
  s.fillStyle = '#d9d7d0';
  s.fillRect(0, 0, scan.width, scan.height);
  s.translate(scan.width / 2, scan.height / 2);
  s.rotate((1.8 * Math.PI) / 180);
  s.drawImage(chart, -chart.width / 2, -chart.height / 2);

  return { dataUrl: scan.toDataURL('image/jpeg', 0.9), name: 'Sample spectrum' };
}

function line(c: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) {
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
}
