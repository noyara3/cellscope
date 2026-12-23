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
    lastGene = useRef(0),
    hold = useRef(''),
    toastTimer = useRef()
  active.current = ds
  const notify = (t) => {
    N(t)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => N(''), 5000)
  }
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
    else Page(to)
  }
  const choose = (d, changes = {}) => {
    D(d)
    C({ ...defaults(d), ...changes })
    M('Plot')
    go('Figure studio')
  }
  const onPanel = (id) => {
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
            mt: Math.min(c.mt, ds?.meta?.maxMitoPercent ?? 100),
            measure: c.measure,
            markers: c.markers,
            gene: c.gene,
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
  const reset = () => {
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
    if (!papers.some((x) => x.id === item.id)) Papers((a) => [...a, item])
    Paper(item)
    choose(allData.find((d) => d.paper === item.id))
    go('Paper overview')
    I('')
  }
  async function gene(g, k) {
    const id = ++lastGene.current
    try {
      if (!ds.numbers.includes(g)) N('Loading ' + g + '…')
      const next = await addGene(ds, g)
      if (active.current !== ds || id !== lastGene.current) return
      N('')
      D(next)
      All((a) => a.map((d) => (d === ds ? next : d)))
      update({
        ...(['gene', 'measure', 'markers'].includes(k)
          ? { columns: [...new Set([...c.columns, g])] }
          : {}),
        ...(k === 'gene' ? { measure: g } : {}),
        [k]: ['markers', 'columns'].includes(k) ? [...new Set([...c[k], g])] : g,
      })
    } catch (e) {
      notify(e.message)
    }
  }
  async function selectGene(g) {
    const orig = allData.find((d) => d.id === 'data')
    if (Array.isArray(g)) {
      try {
        const markerIDs = g.filter((x) => orig.genes.includes(x))
        let next = orig
        for (const name of markerIDs) next = await addGene(next, name)
        All((a) => a.map((d) => (d === orig ? next : d)))
        choose(next, {
          type: 'dots',
          markers: markerIDs,
          columns: [...next.fields.slice(0, 7), ...markerIDs],
          measure: markerIDs[0],
          gradient: 'Reds',
        })
      } catch (e) {
        notify(e.message)
      }
      return
    }
    try {
      const next = await addGene(orig, g)
      All((a) => a.map((d) => (d === orig ? next : d)))
      choose(next, {
        gene: g,
        color: 'gene',
        measure: g,
        labels: false,
        columns: [...orig.fields.slice(0, 7), g],
      })
    } catch (e) {
      notify(e.message)
    }
  }
  useEffect(() => {
    loadMatrix()
      .then((d) => {
        d.paper = 'study'
        All((a) => [d, ...a])
        if (!active.current && document.querySelector('.loading-study')) {
          D(d)
          C(defaults(d))
        }
        L('')
      })
      .catch((e) => L(e.message))
    const key = (e) => {
      if (e.key === 'Escape') {
        MenuState('')
        Full(false)
        Mobile(false)
      }
    }
    const click = (e) => {
      if (!e.target.closest('[data-pop]')) MenuState('')
    }
    window.addEventListener('keydown', key)
    document.addEventListener('pointerdown', click)
    return () => {
      window.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', click)
    }
  }, [])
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
    if (kind === 'json')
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
            settings: c,
            observations: v.rows.length,
          },
          null,
          2,
        ),
        'application/json',
      )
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
    <button key={n} onClick={() => go(n)} className={page === n ? 'active' : ''}>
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
          : k === 'bars' || ds?.numbers.length,
  )
  const scatter = ['umap', 'qc', 'scatter'].includes(c.type)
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
          <button aria-label="Close menu" className="hamb" onClick={() => Mobile(false)}>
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
          <button aria-label="Open navigation" className="hamb" onClick={() => Mobile(true)}>
            <Menu />
          </button>
          <div className="paperSelect" data-pop>
            <button title={paper.title} onClick={() => toggle('paper')}>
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
                  className="btn primary"
                  aria-label="Export"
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
                    <button key={t} className={t === mode ? 'on' : ''} onClick={() => M(t)}>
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
                    <Table key={p.id + c.type} rows={v.rows} fields={c.columns} />
                  ) : (
                    <Stats key={p.id + c.type} v={v} c={c} p={p} />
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
                  <footer className="foot">
                    <span>
                      <i />
                      {num(pub ? v.rows.filter((r) => r.Value != null).length : v.rows.length)}{' '}
                      {pub ? 'values' : ds.meta || ds.umap ? 'cells' : 'rows'}
                    </span>
                    <span>
                      {num(v.groups.length)}{' '}
                      {pub || c.group !== 'cluster' || c.type === 'qc' ? 'groups' : 'clusters'}
                    </span>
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
                  key={c.type + mode}
                  {...{
                    c,
                    update,
                    v,
                    mode,
                    ds,
                    p,
                    reset,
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
