import Papa from 'papaparse'
import * as d3 from 'd3'
import { gunzipSync } from 'fflate'
import jstat from 'jstat'
/** The iPhone app sets this flag before the page loads. It has no R, so it cannot process raw 10x files. */
export const phoneApp =
  typeof window !== 'undefined' && window.__psoriasisIOSBridgeInstalled === true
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
const DISP = {
  nCount_RNA: 'UMI count',
  nFeature_RNA: 'Detected genes',
  'percent.mt': 'Mitochondrial RNA (%)',
  cluster: 'Cluster',
  barcode: 'Barcode',
  UMAP_1: 'UMAP 1',
  UMAP_2: 'UMAP 2',
  '@': 'All rows',
}
export const disp = (k) => (Object.hasOwn(DISP, k) ? DISP[k] : k)
export const by = (r, g) => String(g === '@' ? 'All' : (r[g] ?? 'Missing'))
export const list = (rows, g) =>
  Array.from(new Set(rows.map((r) => by(r, g)))).sort(
    (a, b) => a.localeCompare(b, 'en', { numeric: true }) || (a < b ? -1 : a > b ? 1 : 0),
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
  qcFilter: Boolean(ds.meta),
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
const normKey = (k) => k.replace(/[^a-z0-9]/gi, '').toLowerCase()
const keyTokens = (k) =>
  k
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
const ID_EXACT = new Set([
  'id',
  'barcode',
  'barcodes',
  'cell',
  'cellid',
  'cellbarcode',
  'cellname',
  'obs',
  'obsid',
  'obsname',
  'rowid',
  'rowname',
  'rownames',
  'index',
  'sample',
  'sampleid',
  'samplename',
  'patient',
  'patientid',
  'subject',
  'subjectid',
  'donor',
  'donorid',
  'specimen',
  'specimenid',
  'accession',
  'accessionid',
  'origident',
  'ident',
  'well',
  'wellid',
  'plate',
  'plateid',
  'batch',
  'batchid',
  'lane',
  'run',
  'runid',
  'library',
  'libraryid',
  'biosample',
  'geoaccession',
  'gsm',
  'gse',
  'ensembl',
  'ensemblid',
  'geneid',
  'featureid',
  'probeid',
  'transcriptid',
])
const CLUSTER_EXACT = new Set(['cluster', 'clusters', 'seuratclusters', 'leiden', 'louvain'])
const KNOWN_NUMERIC = new Set([
  'umap1',
  'umapx',
  'xumap1',
  'umap2',
  'umapy',
  'xumap2',
  'nfeaturerna',
  'genes',
  'ngenes',
  'ngenesbycounts',
  'nfeature',
  'detectedgenes',
  'ncountrna',
  'ncounts',
  'umicount',
  'totalcounts',
  'percentmt',
  'pctcountsmt',
  'percentmito',
  'pctmt',
  'mito',
  'mt',
  'mitochondrialrna',
])
const NUMERIC_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/
const LEADING_ZERO_RE = /^[+-]?0\d+$/
const INT_RE = /^[+-]?\d+$/
const MISSING_RE = /^(NA|NaN|NULL|N\/A)$/i
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER)
const MIN_SAFE = BigInt(Number.MIN_SAFE_INTEGER)

function isIdName(k) {
  const n = normKey(k)
  if (ID_EXACT.has(n)) return true
  const toks = keyTokens(k)
  const last = toks.at(-1)
  if (toks.length > 1 && ['id', 'ids', 'barcode', 'barcodes', 'accession', 'uuid'].includes(last))
    return true
  return toks[0] === 'barcode' || toks[0] === 'barcodes'
}
function isClusterName(k) {
  return CLUSTER_EXACT.has(normKey(k))
}
function column(fields, variants) {
  return fields.find((k) => variants.includes(normKey(k)))
}
function cleanCell(raw) {
  if (raw == null) return null
  if (raw instanceof Date)
    return Number.isNaN(raw.getTime()) ? null : { kind: 'date', value: raw.toISOString().slice(0, 10) }
  if (typeof raw === 'number')
    return Number.isFinite(raw) ? { kind: 'number', value: Object.is(raw, -0) ? 0 : raw } : null
  if (typeof raw === 'boolean') return { kind: 'other', value: String(raw) }
  const s = String(raw).trim()
  if (!s || MISSING_RE.test(s)) return null
  return { kind: 'string', value: s }
}
function analyzeColumns(arr, fields, extra = {}) {
  const n = fields.length
  const nonMissing = new Uint8Array(n),
    sawNumber = new Uint8Array(n),
    sawString = new Uint8Array(n),
    sawNumericToken = new Uint8Array(n),
    hasNonNumeric = new Uint8Array(n),
    hasLeadingZero = new Uint8Array(n),
    hasUnsafeInt = new Uint8Array(n)
  let rowCount = 0
  for (let i = 1; i < arr.length; i++) {
    const vals = arr[i]
    if (!vals.some((v) => v != null && String(v).trim() !== '')) continue
    if (vals.length > n)
      throw Error('Too many fields on row ' + (i + 1) + '. Check the delimiter and headers.')
    rowCount++
    for (let j = 0; j < n; j++) {
      const cell = cleanCell(vals[j])
      if (!cell) continue
      nonMissing[j] = 1
      if (cell.kind === 'number') {
        sawNumber[j] = 1
      } else if (cell.kind === 'string') {
        sawString[j] = 1
        const s = cell.value
        if (NUMERIC_RE.test(s) && Number.isFinite(+s)) {
          sawNumericToken[j] = 1
          if (LEADING_ZERO_RE.test(s)) hasLeadingZero[j] = 1
          if (INT_RE.test(s)) {
            const bi = BigInt(s)
            if (bi > MAX_SAFE || bi < MIN_SAFE) hasUnsafeInt[j] = 1
          }
        } else {
          hasNonNumeric[j] = 1
        }
      } else {
        hasNonNumeric[j] = 1
      }
    }
  }
  if (!rowCount) throw Error('No data rows found.')
  const typed = extra.typed ?? sawNumber.some(Boolean)
  const overrides = extra.overrides || {}
  const schema = fields.map((field, j) => {
    const idCol = isIdName(field),
      clusterCol = isClusterName(field),
      knownNum = KNOWN_NUMERIC.has(normKey(field))
    const canBeNumber = Boolean(nonMissing[j] && !hasNonNumeric[j] && !hasUnsafeInt[j])
    let inferredType = 'number',
      role = 'measure',
      ambiguous = false,
      reason = 'Numeric'
    if (!nonMissing[j]) {
      inferredType = 'text'
      role = 'empty'
      reason = 'All values missing'
    } else if (hasUnsafeInt[j]) {
      inferredType = 'text'
      role = idCol ? 'id' : 'text'
      ambiguous = true
      reason = 'Long integer values kept as text to avoid precision loss'
    } else if (idCol) {
      inferredType = 'text'
      role = 'id'
      if (typed && sawNumber[j] && !sawString[j]) {
        ambiguous = true
        reason = 'ID column stored as numbers in workbook; leading zeros cannot be recovered'
      } else if (hasLeadingZero[j]) {
        ambiguous = true
        reason = 'ID column with leading zeros kept as text'
      } else if (!hasNonNumeric[j]) {
        ambiguous = true
        reason = 'Numeric-looking ID column kept as text'
      } else {
        reason = 'Identifier column'
      }
    } else if (clusterCol) {
      inferredType = 'text'
      role = 'category'
      if (!hasNonNumeric[j]) {
        ambiguous = !extra.meta
        reason = 'Cluster labels kept as categories'
      } else {
        reason = 'Cluster labels'
      }
    } else if (hasNonNumeric[j]) {
      inferredType = 'text'
      role = 'text'
      if (sawNumericToken[j] || sawNumber[j]) {
        ambiguous = true
        reason = 'Mixed numeric and text values kept as text'
      } else {
        reason = 'Text values'
      }
    } else if (hasLeadingZero[j]) {
      inferredType = 'text'
      role = 'id'
      ambiguous = true
      reason = 'Leading zeros preserved as text'
    } else if (typed && sawString[j] && !sawNumber[j]) {
      if (knownNum) {
        inferredType = 'number'
        role = 'measure'
        ambiguous = true
        reason = 'Known numeric column parsed from workbook text cells'
      } else {
        inferredType = 'text'
        role = 'text'
        ambiguous = true
        reason = 'Workbook text cells kept as text'
      }
    } else if (typed && sawString[j] && sawNumber[j]) {
      if (knownNum) {
        inferredType = 'number'
        role = 'measure'
        ambiguous = true
        reason = 'Mixed workbook text and number cells parsed as numbers'
      } else {
        inferredType = 'text'
        role = 'text'
        ambiguous = true
        reason = 'Mixed workbook text and number cells kept as text'
      }
    }
    const requested = overrides[field]
    const type =
      requested === 'text'
        ? 'text'
        : requested === 'number' && canBeNumber
          ? 'number'
          : inferredType
    return {
      field,
      type,
      inferredType,
      role: type === 'number' ? 'measure' : role === 'measure' ? 'text' : role,
      canBeNumber,
      ambiguous,
      reason,
      overridden: type !== inferredType,
    }
  })
  return { schema, rowCount }
}
export function inspectTable(arr, extra = {}) {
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
  return { fields, ...analyzeColumns(arr, fields, extra) }
}
export function parseTable(arr, name, extra = {}) {
  const { fields, schema } = inspectTable(arr, extra)
  const isNum = schema.map((s) => s.type === 'number')
  const rows = []
  for (let i = 1; i < arr.length; i++) {
    const vals = arr[i]
    if (!vals.some((v) => v != null && String(v).trim() !== '')) continue
    const r = {}
    for (let j = 0; j < fields.length; j++) {
      const k = fields[j],
        cell = cleanCell(vals[j])
      if (!cell) r[k] = null
      else if (isNum[j]) {
        const val = cell.kind === 'number' ? cell.value : +cell.value
        r[k] = Object.is(val, -0) ? 0 : val
      } else {
        r[k] = typeof cell.value === 'string' ? cell.value : String(cell.value)
      }
    }
    rows.push(r)
  }
  const numbers = schema.filter((s) => s.type === 'number').map((s) => s.field)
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
    groupable.find((k) => !numbers.includes(k) && !isIdName(k)) ||
    '@'
  const idField = schema.find((s) => s.role === 'id')?.field || null
  const { typed: _typed, overrides: _overrides, ...rest } = extra
  return {
    id: crypto.randomUUID(),
    name,
    rows,
    fields,
    numbers,
    groupable,
    group,
    schema,
    idField,
    umap: x && y ? [x, y] : null,
    qc: feat && mt ? [feat, mt] : null,
    ...rest,
  }
}
export function parseCSVRows(str) {
  const cleaned = String(str ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/^(?:\r?\n)+|(?:\r?\n)+$/g, '')
  const res = Papa.parse(cleaned, {
    skipEmptyLines: 'greedy',
    delimitersToGuess: [',', '\t', ';', '|'],
  })
  if (res.errors.some((e) => e.type === 'Quotes'))
    throw Error('Check quoted fields and line breaks in the table.')
  return res.data
}
export function fromText(str, name, extra) {
  return parseTable(parseCSVRows(str), name, { typed: false, ...extra })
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
export async function addGene(ds, g, { signal } = {}) {
  if (!ds) throw Error('No dataset is selected.')
  if (ds.numbers.includes(g)) return ds
  const m = ds.meta
  if (!m) throw Error('Feature not present in this table.')
  const i = m.genes.indexOf(g)
  if (i < 0 && !m.zeroGenes.includes(g)) throw Error('Gene not present in this matrix.')
  let data
  if (i >= 0) {
    const r = await fetch(ds.base + '/expression/' + m.files[Math.floor(i / m.chunkSize)], {
      signal,
    })
    if (!r.ok)
      throw Error(
        'Cannot read ' +
          ds.base +
          '/expression/' +
          m.files[Math.floor(i / m.chunkSize)] +
          '. Check your connection and reload the page.',
      )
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
  return {
    ...ds,
    fields: ds.fields.includes(g) ? ds.fields : [...ds.fields, g],
    numbers: ds.numbers.includes(g) ? ds.numbers : [...ds.numbers, g],
  }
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
export function pairedDetail(p, series, i, j) {
  if (i === '' || j === '' || i == null || j == null || i === j)
    return {
      ok: false,
      reason: 'insufficient_conditions',
      pairs: 0,
      result: null,
      message: 'Select two distinct included conditions to run a paired t-test.',
    }
  const pairs = series.filter(
    (s) => Number.isFinite(s.values[i]) && Number.isFinite(s.values[j]),
  )
  const delta = pairs.map((s) => s.values[j] - s.values[i])
  const df = delta.length - 1
  if (df < 1)
    return {
      ok: false,
      reason: 'insufficient_pairs',
      pairs: delta.length,
      result: null,
      message:
        'At least two complete patient pairs are required across the selected conditions (' +
        delta.length +
        ' complete).',
    }
  const mu = d3.mean(delta)
  const sd = d3.deviation(delta)
  const scale = d3.max(pairs, (s) => Math.max(Math.abs(s.values[i]), Math.abs(s.values[j]))) || 0
  const se = sd / Math.sqrt(delta.length)
  if (!(se > scale * 1e-14))
    return {
      ok: false,
      reason: 'zero_variance',
      pairs: delta.length,
      result: null,
      message:
        'Within-patient differences have zero variance across the ' +
        delta.length +
        ' complete pairs, so the paired t statistic is undefined.',
    }
  const t = Math.abs(mu) <= scale * 1e-14 ? 0 : mu / se
  const margin = jstat.studentt.inv(0.975, df) * se
  const absT = Math.abs(t)
  const rawP =
    absT === 0
      ? 1
      : absT >= 1
        ? jstat.centralF.cdf(1 / (t * t), df, 1)
        : 2 * jstat.studentt.cdf(-absT, df)
  const twoSidedP = Math.min(1, Math.max(0, rawP))
  return {
    ok: true,
    reason: 'ok',
    pairs: delta.length,
    result: {
      Pairs: delta.length,
      'Mean change': Math.abs(mu) <= scale * 1e-14 ? 0 : mu,
      '95% CI lower': mu - margin,
      '95% CI upper': mu + margin,
      t,
      df,
      'Two-sided p': twoSidedP,
    },
  }
}
export const paired = (p, series, i, j) => pairedDetail(p, series, i, j).result
const parseBound = (v) => {
  if (v == null || typeof v === 'boolean') return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  const s = String(v).trim()
  if (s === '') return null
  const n = +s
  return Number.isFinite(n) ? n : null
}
const rangeLabel = (field, lo, hi) =>
  lo != null && hi != null
    ? disp(field) + ' ' + num(lo) + '–' + num(hi)
    : lo != null
      ? disp(field) + ' ≥ ' + num(lo)
      : disp(field) + ' ≤ ' + num(hi)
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
    const totalValues = p.series.reduce(
      (acc, s) => acc + s.values.filter(Number.isFinite).length,
      0,
    )
    const shownValues = rows.filter((r) => Number.isFinite(r.Value)).length
    const missingValues = rows.length - shownValues
    const userFilters = []
    const hiddenCount = p.series.filter((s) => c.hidden.includes(s.name)).length
    const excludedConds = p.kind === 'box' ? 0 : p.groups.filter((g) => c.exclude.includes(g)).length
    if (hiddenCount)
      userFilters.push(
        hiddenCount +
          ' ' +
          (p.kind === 'line' && p.series[0]?.name.startsWith('P') ? 'patient' : 'series') +
          (hiddenCount > 1 && !(p.kind !== 'line' || !p.series[0]?.name.startsWith('P')) ? 's' : '') +
          ' hidden',
      )
    if (excludedConds)
      userFilters.push(excludedConds + ' condition' + (excludedConds > 1 ? 's' : '') + ' excluded')
    return {
      series,
      gr,
      groups,
      rows,
      all: p.series.map((s) => s.name),
      fields: p.kind === 'box' ? ['Group', 'Observation', 'Value'] : ['Group', 'Series', 'Value'],
      stats: groups.map((g) => summary(g.name, g.vals)),
      scope: {
        mode: 'paper',
        total: totalValues,
        shown: shownValues,
        missingValues,
        excludedTotal: totalValues - shownValues,
        analysisExcluded: 0,
        userExcluded: totalValues - shownValues,
        userFilters,
      },
    }
  }
  if (!ds) return { rows: [], groups: [], all: [], fields: [], stats: [], scope: null }
  const qc = c.type === 'qc',
    u = c.type === 'umap',
    sc = c.type === 'scatter',
    x = qc ? c.qcX : u ? c.umapX : c.x,
    y = qc ? c.qcY : u ? c.umapY : c.y
  const hasQc = Boolean(ds.qc && c.qcX && c.qcY)
  const isSeurat = Boolean(ds.meta)
  const mtVal = parseBound(c.mt)
  const loVal = parseBound(c.lo)
  const hiVal = parseBound(c.hi)
  const minVal = parseBound(c.min)
  const maxVal = parseBound(c.max)
  const geneWindowActive = hasQc && (loVal != null || hiVal != null)
  const qcFilterEnabled = isSeurat ? true : Boolean(c.qcFilter)
  const mtFilterActive = !qc && hasQc && qcFilterEnabled && mtVal != null
  const featureActive = Boolean(c.filter) && (minVal != null || maxVal != null)

  const all = qc
    ? ['Pass', 'Above cutoff']
    : list(
        ds.rows.filter((r) => !isSeurat || r.cluster != null),
        c.group,
      )
  const getGroup = qc
    ? (r) => (!Number.isFinite(r[y]) ? 'Missing QC' : r[y] <= (mtVal ?? 20) ? 'Pass' : 'Above cutoff')
    : (r) => by(r, c.group)
  const hidden = new Set(c.hidden)

  const qcSummary = hasQc
    ? { pass: 0, above: 0, missingMt: 0, missingFeat: 0, missingEither: 0 }
    : null
  if (qcSummary) {
    const cut = mtVal ?? 20
    for (const r of ds.rows) {
      const okX = Number.isFinite(r[c.qcX]),
        okY = Number.isFinite(r[c.qcY])
      if (!okX) qcSummary.missingFeat++
      if (!okY) qcSummary.missingMt++
      if (!okX || !okY) qcSummary.missingEither++
      if (okY) {
        if (r[c.qcY] <= cut) qcSummary.pass++
        else qcSummary.above++
      }
    }
  }

  let analysisExcluded = 0,
    missingCoords = 0,
    missingGeneCount = 0,
    excludedGeneWindow = 0,
    missingQcMt = 0,
    excludedMt = 0,
    missingFeature = 0,
    excludedFeature = 0,
    excludedGroups = 0
  const missingCoordFieldSet = new Set()
  const rows = []

  for (const r of ds.rows) {
    if (isSeurat && !qc && r.cluster == null) {
      analysisExcluded++
      continue
    }
    if (qc || u || sc) {
      const badX = !Number.isFinite(r[x]),
        badY = !Number.isFinite(r[y])
      if (badX || badY) {
        missingCoords++
        if (badX && x) missingCoordFieldSet.add(x)
        if (badY && y) missingCoordFieldSet.add(y)
        continue
      }
    }
    if (geneWindowActive) {
      const vX = r[c.qcX]
      if (!Number.isFinite(vX)) {
        missingGeneCount++
        continue
      }
      if ((loVal != null && vX < loVal) || (hiVal != null && vX > hiVal)) {
        excludedGeneWindow++
        continue
      }
    }
    if (mtFilterActive) {
      const vY = r[c.qcY]
      if (!Number.isFinite(vY)) {
        missingQcMt++
        continue
      }
      if (vY > mtVal) {
        excludedMt++
        continue
      }
    }
    if (featureActive) {
      const vF = r[c.filter]
      if (!Number.isFinite(vF)) {
        missingFeature++
        continue
      }
      if ((minVal != null && vF < minVal) || (maxVal != null && vF > maxVal)) {
        excludedFeature++
        continue
      }
    }
    if (hidden.has(getGroup(r))) {
      excludedGroups++
      continue
    }
    rows.push(r)
  }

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

  const userFilters = []
  const userGeneWindow =
    geneWindowActive &&
    (!isSeurat ||
      (loVal != null && loVal !== ds.meta.minGenes) ||
      (hiVal != null && hiVal !== ds.meta.maxGenes))
  if (userGeneWindow) userFilters.push(rangeLabel(c.qcX, loVal, hiVal))
  const userMtFilter =
    mtFilterActive && (!isSeurat || (mtVal != null && mtVal < ds.meta.maxMitoPercent))
  if (userMtFilter) userFilters.push(disp(c.qcY) + ' ≤ ' + num(mtVal) + '%')
  if (featureActive) userFilters.push(rangeLabel(c.filter, minVal, maxVal))
  const hiddenMatching = all.filter((g) => hidden.has(g))
  if (hiddenMatching.length) {
    userFilters.push(
      qc
        ? 'QC status: ' + hiddenMatching.join(', ') + ' hidden'
        : hiddenMatching.length +
            ' ' +
            (c.group === 'cluster' ? 'cluster' : 'group') +
            (hiddenMatching.length > 1 ? 's' : '') +
            ' hidden',
    )
  }

  const missingMetric = metric ? rows.filter((r) => !Number.isFinite(r[metric])).length : 0
  const colorField = !qc && (u || sc) && c.color !== 'group' ? (c.color === 'gene' ? c.gene : c.color) : null
  const missingColor = colorField ? rows.filter((r) => !Number.isFinite(r[colorField])).length : 0
  const total = ds.rows.length
  const userExcluded =
    missingGeneCount +
    excludedGeneWindow +
    missingQcMt +
    excludedMt +
    missingFeature +
    excludedFeature +
    excludedGroups
  const scope = {
    mode: isSeurat ? 'seurat' : 'custom',
    total,
    retained: total - analysisExcluded,
    shown: rows.length,
    excludedTotal: total - rows.length,
    analysisExcluded,
    missingCoords,
    missingCoordFields: Array.from(missingCoordFieldSet),
    missingGeneCount,
    excludedGeneWindow,
    missingQcMt,
    excludedMt,
    missingFeature,
    excludedFeature,
    excludedGroups,
    userExcluded,
    userFilters,
    qcFilterActive: mtFilterActive,
    qcSummary,
    missingMetric,
    missingColor,
    colorField,
  }
  return {
    rows,
    groups,
    all,
    getGroup,
    fields: ds.fields,
    idField: ds.idField,
    x,
    y,
    metric,
    stats,
    scope,
  }
}

// Balanced one-factor repeated-measures test. Patients are the independent units.
export function repeatedDetail(series, groups) {
  const k = groups.length
  if (k < 2)
    return {
      ok: false,
      reason: 'insufficient_conditions',
      patients: 0,
      conditions: k,
      result: null,
      message: 'Select at least two conditions for repeated-measures ANOVA.',
    }
  const matrix = series
    .map((s) => groups.map((g) => s.values[g.i]))
    .filter((row) => row.every(Number.isFinite))
  const n = matrix.length
  if (n < 2)
    return {
      ok: false,
      reason: 'insufficient_patients',
      patients: n,
      conditions: k,
      result: null,
      message:
        'At least two patients with complete measurements across all selected conditions are required (' +
        n +
        ' complete).',
    }
  const overall = d3.mean(matrix.flat()),
    rowMeans = matrix.map((row) => d3.mean(row))
  const means = groups.map((_, j) => d3.mean(matrix, (row) => row[j]))
  const effect = n * d3.sum(means, (m) => (m - overall) ** 2)
  const error = d3.sum(matrix, (row, i) =>
    d3.sum(row, (x, j) => (x - rowMeans[i] - means[j] + overall) ** 2),
  )
  const maxSq = d3.max(matrix.flat(), (x) => x * x) || 0
  const noiseFloor = n * k * maxSq * 1e-28
  if (!(error > noiseFloor))
    return {
      ok: false,
      reason: 'zero_residual',
      patients: n,
      conditions: k,
      result: null,
      message:
        'Residual variance is zero across the ' +
        n +
        ' complete patients, so the F statistic is undefined.',
    }
  const df1 = k - 1,
    df2 = df1 * (n - 1),
    F = effect <= noiseFloor ? 0 : effect / df1 / (error / df2)
  // Preserve right-tail precision for large F via reciprocal F, and avoid 1/0 at F = 0 or subnormal F.
  const rawP =
    F === 0
      ? 1
      : F < 1
        ? 1 - jstat.centralF.cdf(F, df1, df2)
        : jstat.centralF.cdf(1 / F, df2, df1)
  const p = Math.min(1, Math.max(0, rawP))
  return {
    ok: true,
    reason: 'ok',
    patients: n,
    conditions: k,
    result: {
      Patients: n,
      Conditions: k,
      'Condition df': df1,
      'Residual df': df2,
      F,
      'Omnibus p': p,
    },
  }
}
export function repeated(series, groups) {
  return repeatedDetail(series, groups).result
}
export const localFigure = (p) =>
  p.figure.startsWith('S')
    ? 'data/Supplement.pdf#page=' + p.url.split('#page=')[1]
    : 'data/Francis-2024.pdf#page=' + [0, 3, 4, 5, 6, 7, 9][+p.figure[0]]
export const gradients = {
  Teal: d3.interpolateRgbBasis(['#d5dce4', '#41b5ab', '#00877e', '#003b4f']),
  Viridis: d3.interpolateViridis,
  Plasma: d3.interpolatePlasma,
  Blues: d3.interpolateBlues,
  Reds: d3.interpolateReds,
}
export const ellipsize = (t, max) => {
  const s = String(t ?? '')
  return max > 1 && s.length > max ? s.slice(0, max - 1) + '…' : s
}
function glyphFactor(ch) {
  if ('WM@%…—'.includes(ch) || ch.codePointAt(0) >= 0x2e80) return 1.02
  if ('GQOmw'.includes(ch)) return 0.87
  if ("ilIj.,:;!|'()[]/ ".includes(ch)) return 0.36
  if ('ftr-'.includes(ch)) return 0.42
  if ((ch >= 'A' && ch <= 'Z') || '#$&'.includes(ch)) return 0.74
  return 0.64
}
function estimateTextW(text, fs) {
  let w = 0
  for (const ch of text) w += glyphFactor(ch) * fs
  return w
}
function fitLegendText(name, maxW, fs) {
  const s = String(name ?? '')
  if (estimateTextW(s, fs) <= maxW) return s
  const ellW = glyphFactor('…') * fs
  let w = 0,
    out = ''
  for (const ch of s) {
    const cw = glyphFactor(ch) * fs
    if (w + cw + ellW > maxW) break
    out += ch
    w += cw
  }
  return out ? out + '…' : Array.from(s)[0] || ''
}
export function layoutLegend(names, W, compact) {
  if (!names.length) return { items: [], rows: 0, rowH: compact ? 18 : 20, fs: compact ? 10 : 11.5 }
  const fs = compact ? 10 : 11.5,
    rowH = compact ? 18 : 20,
    padX = 15,
    dotW = 16,
    gapX = 14
  const availW = Math.max(80, W - padX * 2)
  const maxTextW = Math.max(40, availW - dotW)
  const items = []
  let row = 0,
    curX = 0
  for (const name of names) {
    const text = fitLegendText(name, maxTextW, fs)
    const textW = estimateTextW(text, fs)
    const itemW = Math.min(availW, dotW + textW)
    if (curX > 0 && curX + itemW > availW) {
      row++
      curX = 0
    }
    items.push({ name, text, x: padX + curX, row })
    curX += itemW + gapX
  }
  return { items, rows: row + 1, rowH, fs }
}
export function wrapTitle(title, maxW, baseSize) {
  const clean = String(title ?? '')
    .trim()
    .replace(/\s+/g, ' ')
  if (!clean) return { lines: [], size: baseSize }
  const charFactor = 0.6
  const size = Math.min(baseSize, Math.max(11, maxW / (charFactor * clean.length)))
  const maxChars = Math.max(12, Math.floor(maxW / (size * charFactor)))
  if (clean.length <= maxChars) return { lines: [clean], size }
  const words = clean.split(' ')
  if (words[0].length > maxChars) {
    const line1 = ellipsize(words[0], maxChars)
    if (words.length === 1) return { lines: [line1], size }
    return {
      lines: [line1, ellipsize(words.slice(1).join(' '), maxChars)],
      size: Math.min(size, 15),
    }
  }
  let split = 1
  let line1 = words[0]
  while (split < words.length && line1.length + 1 + words[split].length <= maxChars) {
    line1 += ' ' + words[split]
    split++
  }
  if (split >= words.length) return { lines: [line1], size }
  const line2 = ellipsize(words.slice(split).join(' '), maxChars)
  return { lines: [line1, line2], size: Math.min(size, 15) }
}
