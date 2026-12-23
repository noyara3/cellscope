import Papa from 'papaparse'
import * as d3 from 'd3'
import { gunzipSync } from 'fflate'
import jstat from 'jstat'
export const article = 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10828502/'
export const geo = 'https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc='
export const study = {
  id: 'study',
  title:
    'Single-cell analysis of psoriasis resolution demonstrates an inflammatory fibroblast state targeted by IL-23 blockade',
  doi: '10.1038/s41467-024-44994-w',
  terms: ['psoriasis', 'fibroblasts', 'single-cell'],
}
export const palettes = {
  Spectrum: [
    '#00b3a0',
    '#f64b51',
    '#f38917',
    '#bed300',
    '#55c638',
    '#ffb42d',
    '#396ff6',
    '#00bfcf',
    '#00ce93',
    '#ff7377',
    '#3197f6',
    '#61bbff',
    '#98de22',
    '#915fe9',
    '#f148a3',
    '#ff86be',
    '#a057ef',
  ],
  Seurat:
    '#F8766D #E7851E #D09400 #B2A100 #89AC00 #45B500 #00BC51 #00C087 #00C0B2 #00BCD6 #00B3F2 #29A3FF #9C8DFF #D277FF #F166E8 #FF61C7 #FF689E'.split(
      ' ',
    ),
  Tableau: d3.schemeTableau10,
  Viridis: d3.quantize(d3.interpolateViridis, 17),
  Plasma: d3.quantize(d3.interpolatePlasma, 17),
  Grayscale: d3.quantize(d3.interpolateGreys, 0.9 * 10).slice(2),
}
export const num = (n) =>
  n == null || !Number.isFinite(n) ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: 4 })
export const tidy = (x) =>
  x == null
    ? '—'
    : typeof x === 'number'
      ? x !== 0 && Math.abs(x) < 0.0001
        ? x.toPrecision(3)
        : num(x)
      : x
export const disp = (k) =>
  ({
    nCount_RNA: 'UMI count',
    nFeature_RNA: 'Detected genes',
    'percent.mt': 'Mitochondrial RNA (%)',
    cluster: 'Cluster',
    barcode: 'Barcode',
    UMAP_1: 'UMAP 1',
    UMAP_2: 'UMAP 2',
    '@': 'All rows',
  })[k] || k
export const by = (r, g) => String(g === '@' ? 'All' : (r[g] ?? 'Missing'))
export const list = (rows, g) =>
  Array.from(new Set(rows.map((r) => by(r, g)))).sort((a, b) =>
    a.localeCompare(b, 'en', { numeric: true }),
  )
export const types = {
  umap: 'UMAP',
  qc: 'Cell quality',
  bars: 'Bar chart',
  dots: 'Marker dot plot',
  box: 'Box plot',
  scatter: 'Scatter plot',
  paper: 'Paper figures',
}
export const defaults = (ds = {}) => ({
  reference: ds.id === 'data',
  type: ds.umap ? 'umap' : ds.qc ? 'qc' : ds.numbers?.length > 1 ? 'scatter' : 'bars',
  group: ds.group || '@',
  color: 'group',
  gene: ds.numbers?.includes('WNT5A') ? 'WNT5A' : ds.numbers?.[0],
  x: ds.numbers?.[0],
  y: ds.numbers?.[1] || ds.numbers?.[0],
  measure: ds.numbers?.includes('IL24') ? 'IL24' : ds.numbers?.[0],
  markers: ds.meta
    ? ['WNT5A', 'IL24', 'COMP', 'IL36G', 'KRT14', 'CD3D'].filter((k) => ds.numbers.includes(k))
    : ds.numbers?.slice(0, 5) || [],
  stat: 'n',
  mt: ds.meta?.maxMitoPercent ?? 20,
  lo: ds.meta?.minGenes ?? '',
  hi: ds.meta?.maxGenes ?? '',
  quality: 'both',
  size: 0.8,
  labels: true,
  axis: true,
  threshold: true,
  palette: 'Spectrum',
  hidden: [],
  title: '',
  legend: false,
  grid: false,
  log: false,
  gradient: 'Teal',
  opacity: 0.9,
  panel: '5C',
  style: 'original',
  showSD: true,
  showPoints: true,
  exclude: [],
  filter: '',
  min: '',
  max: '',
  columns: ds.fields?.slice(0, 9) || [],
  qcX: ds.qc?.[0],
  qcY: ds.qc?.[1],
  umapX: ds.umap?.[0],
  umapY: ds.umap?.[1],
})
function column(fields, variants) {
  return fields.find((k) => variants.includes(k.replace(/[^a-z0-9]/gi, '').toLowerCase()))
}
export function parseTable(arr, name, extra = {}) {
  if (arr.length < 2) throw Error('Add a header row and at least one data row.')
  const fields = arr[0].map((x) => String(x ?? '').trim())
  if (fields.length > 2000 || arr.length > 300001)
    throw Error('Choose a table with up to 300,000 rows and 2,000 columns.')
  if (
    fields.some(
      (k) => !k || ['@', '__proto__', 'constructor', 'prototype', 'toString'].includes(k),
    ) ||
    new Set(fields).size !== fields.length
  )
    throw Error('Provide unique, nonempty column names in the first row.')
  const nums = fields.map(() => true),
    valid = fields.map(() => false)
  const rows = []
  for (let i = 1; i < arr.length; i++) {
    const vals = arr[i]
    if (!vals.some((v) => v != null && String(v).trim() !== '')) continue
    if (vals.length > fields.length)
      throw Error('Too many fields on row ' + (i + 1) + '. Check the delimiter and headers.')
    const r = {}
    fields.forEach((k, j) => {
      let v = vals[j]
      if (v instanceof Date) v = v.toISOString().slice(0, 10)
      if (typeof v === 'string') v = v.trim()
      if (v == null || v === '' || /^(NA|NaN|NULL|N\/A)$/i.test(v)) r[k] = null
      else {
        valid[j] = true
        if (
          typeof v === 'number' ||
          (typeof v === 'string' &&
            /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/.test(v) &&
            Number.isFinite(+v))
        )
          r[k] = +v
        else {
          nums[j] = false
          r[k] = String(v)
        }
      }
    })
    rows.push(r)
  }
  if (!rows.length) throw Error('No data rows found.')
  const numbers = fields.filter((f, i) => nums[i] && valid[i])
  const groupable = fields.filter((f) => {
    const seen = new Set()
    for (const r of rows) {
      if (r[f] != null) seen.add(r[f])
      if (seen.size > 100) return false
    }
    return seen.size > 0
  })
  const x = column(numbers, ['umap1', 'umapx', 'xumap1']),
    y = column(numbers, ['umap2', 'umapy', 'xumap2'])
  const feat = column(numbers, [
      'nfeaturerna',
      'genes',
      'ngenes',
      'ngenesbycounts',
      'nfeature',
      'detectedgenes',
    ]),
    mt = column(numbers, [
      'percentmt',
      'pctcountsmt',
      'percentmito',
      'pctmt',
      'mito',
      'mt',
      'mitochondrialrna',
    ])
  const group =
    column(groupable, [
      'cluster',
      'clusters',
      'leiden',
      'louvain',
      'seuratclusters',
      'celltype',
      'ident',
      'group',
      'condition',
    ]) ||
    groupable.find((k) => !numbers.includes(k) && !/^id$|barcode/i.test(k)) ||
    '@'
  return {
    id: crypto.randomUUID(),
    name,
    rows,
    fields,
    numbers,
    groupable,
    group,
    umap: x && y ? [x, y] : null,
    qc: feat && mt ? [feat, mt] : null,
    ...extra,
  }
}
export function fromText(str, name, extra) {
  const res = Papa.parse(str.trim(), {
    skipEmptyLines: 'greedy',
    delimitersToGuess: [',', '\t', ';', '|'],
  })
  if (res.errors.some((e) => e.type === 'Quotes'))
    throw Error('Check quoted fields and line breaks in the table.')
  return parseTable(res.data, name, extra)
}
async function ok(url) {
  const r = await fetch(url)
  if (!r.ok) throw Error('Cannot read ' + url + '. Check your connection and reload the page.')
  return r
}
export async function loadMatrix(base = 'data', name = 'P4 · Baseline lesional skin') {
  const [txt, meta] = await Promise.all([
    ok(base + '/cells.csv').then((r) => r.text()),
    ok(base + '/expression/index.json').then((r) => r.json()),
  ])
  const ds = fromText(txt, name, { base, meta, id: base })
  ds.genes = [...meta.genes, ...meta.zeroGenes].sort()
  return ds
}
export async function addGene(ds, g) {
  if (ds.numbers.includes(g)) return ds
  const m = ds.meta,
    i = m.genes.indexOf(g)
  if (i < 0 && !m.zeroGenes.includes(g)) throw Error('Gene not present in this matrix.')
  let data
  if (i >= 0) {
    const r = await ok(ds.base + '/expression/' + m.files[Math.floor(i / m.chunkSize)])
    const payload = new Uint8Array(await r.arrayBuffer())
    const bytes = payload[0] === 31 && payload[1] === 139 ? gunzipSync(payload) : payload
    const start = Math.floor(i / m.chunkSize) * m.chunkSize
    if (bytes.byteLength !== 4 * m.cells * Math.min(m.chunkSize, m.genes.length - start))
      throw Error('Incomplete expression data. Reload the page and try again.')
    data = new Float32Array(
      bytes.buffer,
      bytes.byteOffset + (i % m.chunkSize) * m.cells * 4,
      m.cells,
    )
  }
  let j = 0
  for (const row of ds.rows)
    if (row.cluster != null) {
      row[g] = data ? data[j] : 0
      j++
    } else row[g] = null
  if (j !== m.cells) throw Error('Unaligned expression and cell data.')
  return { ...ds, fields: [...ds.fields, g], numbers: [...ds.numbers, g] }
}
export function saveFile(file, body, type = 'text/plain') {
  const a = document.createElement('a'),
    url = URL.createObjectURL(new Blob([body], { type }))
  a.href = url
  a.download = file
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export function csv(file, rows, fields) {
  const safe = (value) =>
    typeof value === 'string' && /^[=+@\t\r-]/.test(value) ? "'" + value : value
  saveFile(
    file + '.csv',
    '\uFEFF' +
      Papa.unparse({
        fields: fields.map(safe),
        data: rows.map((r) => fields.map((k) => safe(r[k]))),
      }),
    'text/csv;charset=utf-8',
  )
}
export const summary = (group, values) => {
  const a = values.filter(Number.isFinite).sort(d3.ascending)
  return {
    Group: group,
    N: a.length,
    Mean: d3.mean(a),
    SD: d3.deviation(a),
    Min: a[0],
    Q1: d3.quantileSorted(a, 0.25),
    Median: d3.quantileSorted(a, 0.5),
    Q3: d3.quantileSorted(a, 0.75),
    Max: a.at(-1),
    'Positive (%)': a.length ? (100 * a.filter((v) => v > 0).length) / a.length : null,
  }
}
export const paired = (p, series, i, j) => {
  const delta = series
    .filter((s) => Number.isFinite(s.values[i]) && Number.isFinite(s.values[j]))
    .map((s) => s.values[j] - s.values[i])
  const df = delta.length - 1,
    mu = d3.mean(delta),
    se = d3.deviation(delta) / Math.sqrt(delta.length)
  if (!(df > 0 && se > 0)) return null
  const t = mu / se,
    margin = jstat.studentt.inv(0.975, df) * se
  return {
    Pairs: delta.length,
    'Mean change': mu,
    '95% CI lower': mu - margin,
    '95% CI upper': mu + margin,
    t,
    df,
    'Two-sided p': 2 * jstat.studentt.cdf(-Math.abs(t), df),
  }
}
export function subset(ds, c, p) {
  if (c.type === 'paper') {
    const series = p.series.filter((s) => !c.hidden.includes(s.name))
    const gr = p.groups
      .map((name, i) => ({ name, i }))
      .filter(
        (x) => !c.exclude.includes(x.name) && (p.kind !== 'box' || !c.hidden.includes(x.name)),
      )
    const rows = [],
      groups = []
    if (p.kind === 'box') {
      for (const s of series) {
        groups.push({ name: s.name, vals: s.values })
        s.values.forEach((v, j) => rows.push({ Group: s.name, Observation: j + 1, Value: v }))
      }
    } else
      for (const { name, i } of gr) {
        const vals = []
        for (const s of series) {
          const v = s.values[i]
          rows.push({ Group: name, Series: s.name, Value: v })
          if (Number.isFinite(v)) vals.push(v)
        }
        groups.push({ name, vals, i })
      }
    return {
      series,
      gr,
      groups,
      rows,
      all: p.series.map((s) => s.name),
      fields: p.kind === 'box' ? ['Group', 'Observation', 'Value'] : ['Group', 'Series', 'Value'],
      stats: groups.map((g) => summary(g.name, g.vals)),
    }
  }
  if (!ds) return { rows: [], groups: [], all: [], fields: [], stats: [] }
  const qc = c.type === 'qc',
    u = c.type === 'umap',
    x = qc ? c.qcX : u ? c.umapX : c.x,
    y = qc ? c.qcY : u ? c.umapY : c.y
  const all = qc
    ? ['Pass', 'Above cutoff']
    : list(
        ds.rows.filter((r) => !ds.meta || r.cluster != null),
        c.group,
      )
  const getGroup = qc ? (r) => (r[y] <= c.mt ? 'Pass' : 'Above cutoff') : (r) => by(r, c.group)
  const hidden = new Set(c.hidden)
  const rows = ds.rows.filter((r) => {
    if (ds.meta && !qc && r.cluster == null) return false
    if ((qc || u || c.type === 'scatter') && (!Number.isFinite(r[x]) || !Number.isFinite(r[y])))
      return false
    if ((qc || ds.qc) && ((c.lo !== '' && r[c.qcX] < +c.lo) || (c.hi !== '' && r[c.qcX] > +c.hi)))
      return false
    if (!qc && ds.qc && r[c.qcY] != null && r[c.qcY] > c.mt) return false
    if (
      c.filter &&
      (!Number.isFinite(r[c.filter]) ||
        (c.min !== '' && r[c.filter] < +c.min) ||
        (c.max !== '' && r[c.filter] > +c.max))
    )
      return false
    return !hidden.has(getGroup(r))
  })
  const grouped = d3.group(rows, getGroup)
  const metric = qc ? y : c.measure
  const groups = all
    .filter((g) => grouped.has(g))
    .map((name) => {
      const a = grouped.get(name)
      return { name, rows: a, vals: a.map((r) => r[metric]).filter(Number.isFinite) }
    })
  const stats = groups.map((g) => ({
    Group: g.name,
    Rows: g.rows.length,
    'Share (%)': (100 * g.rows.length) / rows.length,
    ...(metric ? summary(g.name, g.vals) : {}),
  }))
  return { rows, groups, all, getGroup, fields: ds.fields, x, y, metric, stats }
}

// Balanced one-factor repeated-measures test. Patients are the independent units.
export function repeated(series, groups) {
  const matrix = series
    .map((s) => groups.map((g) => s.values[g.i]))
    .filter((row) => row.every(Number.isFinite))
  const n = matrix.length,
    k = groups.length
  if (n < 2 || k < 2) return null
  const overall = d3.mean(matrix.flat()),
    rowMeans = matrix.map((row) => d3.mean(row))
  const means = groups.map((_, j) => d3.mean(matrix, (row) => row[j]))
  const effect = n * d3.sum(means, (m) => (m - overall) ** 2)
  const error = d3.sum(matrix, (row, i) =>
    d3.sum(row, (x, j) => (x - rowMeans[i] - means[j] + overall) ** 2),
  )
  if (!(error > 0)) return null
  const df1 = k - 1,
    df2 = df1 * (n - 1),
    F = effect / df1 / (error / df2)
  return {
    Patients: n,
    Conditions: k,
    'Condition df': df1,
    'Residual df': df2,
    F,
    'Omnibus p': jstat.centralF.cdf(1 / F, df2, df1),
  }
}
export const localFigure = (p) =>
  p.figure.startsWith('S')
    ? 'data/Supplement.pdf#page=' + p.url.split('#page=')[1]
    : 'data/Francis-2024.pdf#page=' + [0, 3, 4, 5, 6, 8, 10][+p.figure[0]]
export const gradients = {
  Teal: d3.interpolateRgbBasis(['#d5dce4', '#41b5ab', '#00877e', '#003b4f']),
  Viridis: d3.interpolateViridis,
  Plasma: d3.interpolatePlasma,
  Blues: d3.interpolateBlues,
  Reds: d3.interpolateReds,
}
