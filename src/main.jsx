import React, { useState, useMemo, useRef, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  ChevronDown,
  Upload,
  Download,
  ArrowUpRight,
  ChartNoAxesColumn,
  FileText,
  Network,
  Layers,
  Database,
  CircleHelp,
  ChartScatter,
  Table2,
  ZoomIn,
  ZoomOut,
  Maximize,
  Minimize,
  Menu,
  X,
  FileSpreadsheet,
  Image,
  FileJson,
  Plus,
  ChartColumn,
  ChartSpline,
  Check,
  ChartCandlestick,
} from 'lucide-react'
import './style.css'
import {
  loadMatrix,
  study,
  geo,
  num,
  disp,
  subset,
  types,
  defaults,
  addGene,
  saveFile,
  csv,
} from './data'
import { Chart, saveChart } from './Chart'
import { Settings, Table, Stats } from './Controls'
import { Reader, Credit } from './Reader'
import { Import } from './Import'
import panels from './panels.json'
const nav = [
  ['Figure studio', ChartNoAxesColumn],
  ['Paper overview', FileText],
  ['Topic map', Network],
  ['Related papers', Layers],
  ['Datasets', Database],
  ['Import files', Upload],
  ['Help & methods', CircleHelp],
]
const icon = {
  umap: ChartScatter,
  scatter: ChartScatter,
  qc: ChartScatter,
  bars: ChartColumn,
  box: ChartCandlestick,
  paper: ChartSpline,
  dots: ChartScatter,
}
const captions = {
  umap: 'Cell clusters',
  scatter: 'Measurements',
  qc: 'Quality control',
  bars: 'Composition',
  box: 'Distribution',
  dots: 'Marker expression',
}
const tabIcons = [
  ['Plot', ChartScatter],
  ['Table', Table2],
  ['Statistics', ChartNoAxesColumn],
]
const panelFields = (p) =>
  p.kind === 'box' ? ['Group', 'Observation', 'Value'] : ['Group', 'Series', 'Value']
function App() {
  const [paper, Paper] = useState(study),
    [papers, Papers] = useState([study]),
    [ds, D] = useState(),
    [allData, All] = useState([])
  const [page, Page] = useState('Figure studio'),
    [mode, M] = useState('Plot'),
    [menu, MenuState] = useState(''),
    [importTab, I] = useState(''),
    [mobile, Mobile] = useState(false),
    [full, Full] = useState(false),
    [notice, N] = useState(''),
    [c, C] = useState(defaults()),
    [load, L] = useState('Loading P4 cell data…')
  const controls = useRef(null),
    active = useRef(),
    activePaper = useRef(study.id),
    activeType = useRef(defaults().type),
    lastGene = useRef(0),
    geneAbort = useRef(null),
    hold = useRef(''),
    toastTimer = useRef(),
    paperBtn = useRef(null),
    exportBtn = useRef(null),
    closeNavBtn = useRef(null),
    openNavBtn = useRef(null)
  active.current = ds
  activePaper.current = paper.id
  activeType.current = c.type
  const notify = (t) => {
    N(t)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => N(''), 5000)
  }
  const cancelGene = () => {
    lastGene.current++
    if (geneAbort.current) {
      geneAbort.current.abort()
      geneAbort.current = null
    }
    N((cur) => (cur.startsWith('Loading ') ? '' : cur))
  }
  const mergeGene = (d, g) => ({
    ...d,
    fields: d.fields.includes(g) ? d.fields : [...d.fields, g],
    numbers: d.numbers.includes(g) ? d.numbers : [...d.numbers, g],
  })
  const built = paper.id === 'study',
    studio = page === 'Figure studio',
    pub = c.type === 'paper',
    p = panels.find((p) => p.id === c.panel)
  const v = useMemo(() => subset(ds, c, p), [ds, c, p])
  const datasets = allData.filter((d) => d.paper === paper.id)
  const update = (patch) =>
    C((s) => {
      const add = patch.gene || patch.measure || patch.filter
      const cols = patch.markers || (add ? [add] : [])
      return {
        ...s,
        ...patch,
        ...(cols.length ? { columns: [...new Set([...s.columns, ...cols])] } : {}),
      }
    })
  const go = (to) => {
    Mobile(false)
    MenuState('')
    Full(false)
    if (to === 'Import files') I('Table')
    else {
      cancelGene()
      Page(to)
    }
  }
  const choose = (d, changes = {}) => {
    cancelGene()
    D(d)
    C({ ...defaults(d), ...changes })
    M('Plot')
    go('Figure studio')
  }
  const onPanel = (id) => {
    cancelGene()
    const next = panels.find((f) => f.id === id)
    update({
      panel: id,
      type: 'paper',
      log: !!next.logSuggested,
      color: 'group',
      style: 'original',
      hidden: [],
      exclude: [],
      title: '',
      axis: true,
      legend: ['line', 'stack'].includes(next.kind),
      columns: panelFields(next),
    })
  }
  const plot = (id, title) => {
    if (id) onPanel(id)
    else if (!ds) {
      hold.current = title
      I('Table')
      return
    } else update({ title })
    go('Figure studio')
    M('Plot')
  }
  const changeType = (type) => {
    cancelGene()
    if (type === 'paper') return onPanel(c.panel)
    const base = defaults(ds)
    C({
      ...base,
      ...(!pub
        ? {
            palette: c.palette,
            gradient: c.gradient,
            title: c.title,
            group: c.group,
            lo: c.lo,
            hi: c.hi,
            qcFilter: ds?.meta ? true : c.qcFilter,
            mt: ds?.meta && type !== 'qc' ? Math.min(c.mt, ds.meta.maxMitoPercent) : c.mt,
            measure: c.measure,
            markers: c.markers,
            gene: c.gene,
            x: c.x,
            y: c.y,
            umapX: c.umapX,
            umapY: c.umapY,
            qcX: c.qcX,
            qcY: c.qcY,
            labels: c.labels,
            axis: c.axis,
            legend: c.legend,
            grid: c.grid,
            opacity: c.opacity,
            size: c.size,
            columns: c.columns,
            filter: c.filter,
            min: c.min,
            max: c.max,
            ...((c.type === 'qc') === (type === 'qc') ? { hidden: c.hidden } : {}),
          }
        : {}),
      type,
    })
  }
  const clearFilters = () => {
    if (pub) return update({ hidden: [], exclude: [] })
    const base = defaults(ds)
    update({
      hidden: [],
      filter: '',
      min: '',
      max: '',
      qcFilter: base.qcFilter,
      mt: ds?.meta ? base.mt : c.mt,
      lo: base.lo,
      hi: base.hi,
    })
  }
  const reset = () => {
    cancelGene()
    C({
      ...defaults(ds),
      type: c.type,
      ...(pub
        ? {
            panel: p.id,
            log: !!p.logSuggested,
            legend: ['line', 'stack'].includes(p.kind),
            columns: panelFields(p),
          }
        : {}),
    })
    controls.current?.(0)
  }
  const onPaper = (item) => {
    cancelGene()
    if (!papers.some((x) => x.id === item.id)) Papers((a) => [...a, item])
    Paper(item)
    choose(allData.find((d) => d.paper === item.id))
    go('Paper overview')
    I('')
  }
  async function gene(g, k) {
    if (!ds) return
    cancelGene()
    const id = ++lastGene.current
    const ac = new AbortController()
    geneAbort.current = ac
    const target = ds
    try {
      if (!target.numbers.includes(g)) {
        clearTimeout(toastTimer.current)
        N('Loading ' + g + '…')
      }
      const next = await addGene(target, g, { signal: ac.signal })
      if (active.current?.id !== target.id || id !== lastGene.current) return
      geneAbort.current = null
      N((cur) => (cur.startsWith('Loading ') ? '' : cur))
      D((cur) => (cur?.id === target.id ? mergeGene(cur, g) : cur))
      All((a) => a.map((d) => (d.id === target.id ? mergeGene(d, g) : d)))
      C((s) => ({
        ...s,
        ...(['gene', 'measure', 'markers'].includes(k)
          ? { columns: [...new Set([...s.columns, g])] }
          : {}),
        ...(k === 'gene' ? { measure: g } : {}),
        [k]: ['markers', 'columns'].includes(k) ? [...new Set([...s[k], g])] : g,
      }))
    } catch (e) {
      if (e?.name === 'AbortError' || id !== lastGene.current || active.current?.id !== target.id)
        return
      geneAbort.current = null
      notify(e.message)
    }
  }
  async function selectGene(g) {
    const orig = allData.find((d) => d.id === 'data')
    if (!orig) {
      notify('P4 cell data is still loading. Try again in a moment.')
      return
    }
    cancelGene()
    const id = ++lastGene.current
    const ac = new AbortController()
    geneAbort.current = ac
    const listNames = Array.isArray(g) ? g.filter((x) => orig.genes.includes(x)) : [g]
    const needsLoad = listNames.some((x) => !orig.numbers.includes(x))
    try {
      if (needsLoad) {
        clearTimeout(toastTimer.current)
        N('Loading ' + (Array.isArray(g) ? 'markers' : g) + '…')
      }
      let next = orig
      for (const name of listNames) {
        next = await addGene(next, name, { signal: ac.signal })
        if (id !== lastGene.current || activePaper.current !== 'study') return
      }
      geneAbort.current = null
      N((cur) => (cur.startsWith('Loading ') ? '' : cur))
      All((a) =>
        a.map((d) =>
          d.id === orig.id ? listNames.reduce((acc, name) => mergeGene(acc, name), d) : d,
        ),
      )
      if (Array.isArray(g)) {
        choose(next, {
          type: 'dots',
          markers: listNames,
          columns: [...next.fields.slice(0, 7), ...listNames],
          measure: listNames[0],
          gradient: 'Reds',
        })
      } else {
        choose(next, {
          gene: g,
          color: 'gene',
          measure: g,
          labels: false,
          columns: [...next.fields.slice(0, 7), g],
        })
      }
    } catch (e) {
      if (e?.name === 'AbortError' || id !== lastGene.current || activePaper.current !== 'study')
        return
      geneAbort.current = null
      notify(e.message)
    }
  }
  useEffect(() => {
    loadMatrix()
      .then((d) => {
        d.paper = 'study'
        All((a) => [d, ...a])
        if (activePaper.current === 'study' && !active.current) {
          D(d)
          if (activeType.current !== 'paper') C(defaults(d))
        }
        L('')
      })
      .catch((e) => L(e.message))
    const key = (e) => {
      if (e.key === 'Escape') {
        MenuState((cur) => {
          if (cur === 'paper') paperBtn.current?.focus()
          if (cur === 'export') exportBtn.current?.focus()
          return ''
        })
        Full(false)
        Mobile((cur) => {
          if (cur) openNavBtn.current?.focus()
          return false
        })
      }
    }
    const click = (e) => {
      if (!e.target.closest('[data-pop]')) MenuState('')
    }
    window.addEventListener('keydown', key)
    document.addEventListener('pointerdown', click)
    return () => {
      clearTimeout(toastTimer.current)
      window.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', click)
    }
  }, [])
  useEffect(() => {
    if (mobile) closeNavBtn.current?.focus()
  }, [mobile])
  useEffect(() => {
    document.title = 'CellScope · ' + page
    window.scrollTo(0, 0)
  }, [page, paper])
  function output(kind) {
    MenuState('')
    const file = 'CellScope-' + (pub ? 'Fig-' + p.id : c.type)
    if (['png', 'svg'].includes(kind)) saveChart(kind, file)
    if (kind === 'table') csv(file, v.rows, c.columns)
    if (kind === 'stats') csv(file + '-summary', v.stats, Object.keys(v.stats[0] || {}))
    if (kind === 'json') {
      const shownCount = pub ? v.rows.filter((r) => Number.isFinite(r.Value)).length : v.rows.length
      saveFile(
        file + '.json',
        JSON.stringify(
          {
            paper: paper.title,
            source: pub ? { sheet: p.sheet, range: p.range, url: p.url } : ds.name,
            parameters:
              ds?.meta && !pub
                ? {
                    minFeatures: ds.meta.minGenes,
                    maxFeatures: ds.meta.maxGenes,
                    mt: ds.meta.maxMitoPercent,
                    resolution: ds.meta.resolution,
                    includeTags: ds.meta.includeTags,
                  }
                : undefined,
            columnTypes:
              !pub && ds?.schema
                ? ds.schema.map((s) => ({
                    field: s.field,
                    type: s.type,
                    role: s.role,
                    ...(s.overridden ? { overridden: true } : {}),
                    ...(s.ambiguous ? { note: s.reason } : {}),
                  }))
                : undefined,
            settings: c,
            observations: shownCount,
            totalObservations: v.scope?.total ?? shownCount,
            shownGroups: v.groups.length,
            scope: v.scope || undefined,
          },
          null,
          2,
        ),
        'application/json',
      )
    }
  }
  const current = built ? 'Psoriasis resolution' : paper.title
  const caption = pub
    ? p.title
    : ds?.id === 'data'
      ? c.color === 'gene' && c.type === 'umap'
        ? c.gene
        : captions[c.type]
      : ds?.name
  const toggle = (k) => MenuState(menu === k ? '' : k)
  const navbutton = ([n, Icon]) => (
    <button
      key={n}
      onClick={() => go(n)}
      aria-current={page === n ? 'page' : undefined}
      className={page === n ? 'active' : ''}
    >
      <Icon />
      {n}
    </button>
  )
  const Icon = icon[c.type]
  const possible = Object.keys(types).filter((k) =>
    k === 'paper'
      ? built
      : k === 'umap'
        ? ds?.umap
        : k === 'qc'
          ? ds?.qc
          : k === 'bars'
            ? Boolean(ds)
            : Boolean(ds?.numbers.length),
  )
  const scatter = ['umap', 'qc', 'scatter'].includes(c.type)
  const scope = v.scope
  const shownCount = pub ? v.rows.filter((r) => r.Value != null).length : v.rows.length
  const unitWord = pub
    ? shownCount === 1
      ? 'value'
      : 'values'
    : ds?.meta || ds?.umap
      ? shownCount === 1
        ? 'cell'
        : 'cells'
      : shownCount === 1
        ? 'row'
        : 'rows'
  const unitPlural = pub ? 'values' : ds?.meta || ds?.umap ? 'cells' : 'rows'
  const groupWord =
    pub || c.group !== 'cluster' || c.type === 'qc'
      ? v.groups.length === 1
        ? 'group'
        : 'groups'
      : v.groups.length === 1
        ? 'cluster'
        : 'clusters'
  const exclusionReasons = []
  if (scope && !pub) {
    if (scope.excludedMt > 0) exclusionReasons.push(num(scope.excludedMt) + ' above MT cutoff')
    if (scope.missingQcMt > 0)
      exclusionReasons.push(num(scope.missingQcMt) + ' missing ' + disp(c.qcY))
    if (scope.excludedGeneWindow > 0)
      exclusionReasons.push(num(scope.excludedGeneWindow) + ' outside gene window')
    if (scope.missingGeneCount > 0)
      exclusionReasons.push(num(scope.missingGeneCount) + ' missing ' + disp(c.qcX))
    if (scope.excludedFeature > 0)
      exclusionReasons.push(num(scope.excludedFeature) + ' outside ' + disp(c.filter))
    if (scope.missingFeature > 0)
      exclusionReasons.push(num(scope.missingFeature) + ' missing ' + disp(c.filter))
    if (scope.missingCoords > 0)
      exclusionReasons.push(
        num(scope.missingCoords) +
          ' missing ' +
          (scope.missingCoordFields.map(disp).join(' / ') || 'coordinates') +
          (c.type === 'qc' ? ' — unknown QC not plotted' : ' — not plotted'),
      )
    if (scope.excludedGroups > 0)
      exclusionReasons.push(
        num(scope.excludedGroups) +
          ' hidden by ' +
          (c.type === 'qc' ? 'QC status' : c.group === 'cluster' ? 'cluster' : 'group') +
          ' selection',
      )
  }
  const showFilterBar = Boolean(
    scope && (scope.userFilters.length > 0 || scope.missingCoords > 0),
  )
  const canRemoveQc = !pub && !ds?.meta && c.qcFilter && c.type !== 'qc'
  return (
    <div className={'app ' + (full ? 'full ' : '') + (built && !ds ? 'loading-study' : '')}>
      {mobile && <div className="cover" onClick={() => Mobile(false)} />}
      <nav className={mobile ? 'open' : ''}>
        <div className="brand">
          <div className="mark">
            {Array.from({ length: 8 }, (_, i) => (
              <i key={i} />
            ))}
          </div>
          CellScope
          <button
            ref={closeNavBtn}
            aria-label="Close menu"
            className="hamb"
            onClick={() => {
              Mobile(false)
              openNavBtn.current?.focus()
            }}
          >
            <X />
          </button>
        </div>
        <h4>Workspace</h4>
        {nav.slice(0, 4).map(navbutton)}
        <h4>Data</h4>
        {nav.slice(4, 6).map(navbutton)}
        <div className="help">{navbutton(nav[6])}</div>
      </nav>
      <main>
        <header className="top">
          <button
            ref={openNavBtn}
            aria-label="Open navigation"
            className="hamb"
            onClick={() => Mobile(true)}
          >
            <Menu />
          </button>
          <div className="paperSelect" data-pop>
            <button
              ref={paperBtn}
              title={paper.title}
              aria-expanded={menu === 'paper'}
              aria-haspopup="menu"
              onClick={() => toggle('paper')}
            >
              <BookOpen />
              <span>{current}</span>
              <ChevronDown />
            </button>
            {menu === 'paper' && (
              <div className="menu">
                {papers.map((t) => (
                  <button key={t.id} onClick={() => onPaper(t)}>
                    {paper === t && <Check />}
                    {t.id === 'study' ? 'Psoriasis resolution' : t.title}
                  </button>
                ))}
                <button
                  onClick={() => {
                    MenuState('')
                    I('Paper')
                  }}
                >
                  <Plus />
                  Add a paper
                </button>
              </div>
            )}
          </div>
          {built && (
            <a className="geo" href={geo + 'GSE228421'} target="_blank" rel="noreferrer">
              GSE228421 <ArrowUpRight />
            </a>
          )}
          <div className="right">
            <button className="btn" onClick={() => I('Table')} aria-label="Import">
              <Upload />
              <span>Import</span>
            </button>
            {studio && (ds || pub) && (
              <div data-pop className="export">
                <button
                  ref={exportBtn}
                  className="btn primary"
                  aria-label="Export"
                  aria-expanded={menu === 'export'}
                  aria-haspopup="menu"
                  onClick={() => toggle('export')}
                >
                  <Download />
                  <span>Export</span>
                  <ChevronDown />
                </button>
                {menu === 'export' && (
                  <div className="menu">
                    {mode === 'Plot' && (
                      <>
                        <button onClick={() => output('png')}>
                          <Image />
                          PNG · 3,200 px
                        </button>
                        <button onClick={() => output('svg')}>
                          <Image />
                          SVG · vector
                        </button>
                      </>
                    )}
                    <button disabled={!c.columns.length} onClick={() => output('table')}>
                      <FileSpreadsheet />
                      Filtered table · CSV
                    </button>
                    <button disabled={!v.stats.length} onClick={() => output('stats')}>
                      <FileSpreadsheet />
                      Summary · CSV
                    </button>
                    <button onClick={() => output('json')}>
                      <FileJson />
                      Plot settings · JSON
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>
        {studio ? (
          <div className="studio">
            <div className="heading">
              <h1>Figure studio</h1>
              {(ds || pub) && (
                <div className="tabs">
                  {tabIcons.map(([t, I]) => (
                    <button
                      key={t}
                      aria-pressed={t === mode}
                      className={t === mode ? 'on' : ''}
                      onClick={() => M(t)}
                    >
                      <I />
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {ds || pub ? (
              <div className="work">
                <section className="panel result">
                  <div className="tools">
                    <label className="type">
                      <Icon />
                      <span>{pub ? 'Fig. ' + p.figure : types[c.type]}</span>
                      <ChevronDown />
                      <select
                        aria-label="Plot type"
                        value={c.type}
                        onChange={(e) => changeType(e.target.value)}
                      >
                        {possible.map((k) => (
                          <option value={k} key={k}>
                            {types[k]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <span className="caption" title={caption}>
                      {caption}
                    </span>
                    <div className="right">
                      {mode === 'Plot' && scatter && (
                        <>
                          <button
                            title="Zoom out"
                            aria-label="Zoom out"
                            onClick={() => controls.current?.(0.8)}
                          >
                            <ZoomOut />
                          </button>
                          <button
                            title="Zoom in"
                            aria-label="Zoom in"
                            onClick={() => controls.current?.(1.25)}
                          >
                            <ZoomIn />
                          </button>
                        </>
                      )}
                      <button
                        aria-label={full ? 'Exit full screen' : 'Full screen'}
                        title={full ? 'Exit full screen' : 'Full screen'}
                        onClick={() => Full(!full)}
                      >
                        {full ? <Minimize /> : <Maximize />}
                      </button>
                    </div>
                  </div>
                  {mode === 'Plot' ? (
                    <Chart view={v} c={c} p={p} controls={controls} />
                  ) : mode === 'Table' ? (
                    <Table key={(ds?.id || '') + p.id + c.type} rows={v.rows} fields={c.columns} />
                  ) : (
                    <Stats key={(ds?.id || '') + p.id + c.type} v={v} c={c} p={p} />
                  )}
                  {pub && (
                    <details className="method" open>
                      <summary>
                        {p.sheet} · {p.range} · Source and methods
                      </summary>
                      <p>
                        {p.note} <strong>Reported method</strong> — {p.method}.
                      </p>
                      <Credit />
                    </details>
                  )}
                  {showFilterBar && (
                    <div className="filterBar" role="status">
                      <span>
                        Showing {num(scope.shown)} of {num(scope.total)} {unitPlural}
                        {scope.userFilters.length ? ' · ' + scope.userFilters.join(' · ') : ''}
                        {exclusionReasons.length ? ' · ' + exclusionReasons.join(', ') : ''}
                      </span>
                      <div className="filterActions">
                        {canRemoveQc && (
                          <button type="button" onClick={() => update({ qcFilter: false })}>
                            Remove QC filter
                          </button>
                        )}
                        {scope.userFilters.length > (canRemoveQc ? 1 : 0) && (
                          <button type="button" onClick={clearFilters}>
                            Clear filters
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  <footer className="foot">
                    <span>
                      <i />
                      {num(shownCount)} {unitWord}
                    </span>
                    <span>
                      {num(v.groups.length)} {groupWord}
                    </span>
                    {scope && scope.excludedTotal > 0 && (
                      <span className="denom">
                        {!pub && scope.analysisExcluded > 0
                          ? 'of ' +
                            num(scope.total) +
                            ' candidates · ' +
                            num(scope.analysisExcluded) +
                            (ds?.id === 'data' ? ' P4 QC excluded' : ' Seurat QC excluded')
                          : 'of ' + num(scope.total)}
                      </span>
                    )}
                    <button
                      onClick={() => {
                        if (mode === 'Plot' && scatter) controls.current?.(0)
                        else reset()
                      }}
                    >
                      Reset view
                    </button>
                  </footer>
                </section>
                <Settings
                  key={(ds?.id || '') + c.type + mode}
                  {...{
                    c,
                    update,
                    v,
                    mode,
                    ds,
                    p,
                    reset,
                    clearFilters,
                    onPanel,
                    gene,
                    tableCols: c.columns,
                    setCols: (columns) => update({ columns }),
                  }}
                />
              </div>
            ) : (
              <div className="empty panel">
                {built && load ? (
                  <p>{load}</p>
                ) : (
                  <>
                    <Database />
                    <h2>Attach data to this paper</h2>
                    <p>Import a processed cell table to start plotting.</p>
                    <button className="btn primary" onClick={() => I('Table')}>
                      <Upload />
                      Import files
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        ) : (
          <Reader
            key={paper.id + page}
            {...{ page, paper, go, ds, datasets, choose, plot, selectGene, importFiles: I }}
          />
        )}
      </main>
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
      {importTab && (
        <Import
          tab={importTab}
          active={current}
          close={() => {
            hold.current = ''
            I('')
          }}
          onPaper={onPaper}
          onData={(d) => {
            d.paper = paper.id
            All((a) => [...a, d])
            choose(d, { title: hold.current })
            hold.current = ''
            I('')
          }}
        />
      )}
    </div>
  )
}
createRoot(document.getElementById('root')).render(<App />)
