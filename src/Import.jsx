import React, { useState, useRef, useEffect, useMemo } from 'react'
import { X, Upload, FileText, Table2, Dna, Download } from 'lucide-react'
import { parsePaper } from './papers'
import { CheckBox, Select } from './Controls'
import { parseTable, inspectTable, parseCSVRows, fromText, loadMatrix, study, phoneApp } from './data'
import { gunzipSync } from 'fflate'
const localServer =
  location.protocol === 'http:' &&
  ['localhost', '127.0.0.1'].includes(location.hostname) &&
  location.pathname === '/'
const PREVIEW_MAX_BYTES = 8 * 1024 * 1024
async function request(path, method = 'GET', body) {
  if (!localServer) throw Error('Raw 10x data requires the local edition of CellScope.')
  const r = await fetch(path, { method, body, redirect: 'error' })
  const j = await r.json()
  if (!r.ok) throw Error(j.error || 'The local server could not read these files.')
  return j
}
async function readTableFile(file, sheet) {
  if (/\.xlsx$/i.test(file.name)) {
    const read = (await import('read-excel-file')).default
    const rows = await read(file, { sheet: sheet || 1 })
    return { rows, typed: true }
  }
  const text = /\.gz$/i.test(file.name)
    ? new TextDecoder().decode(gunzipSync(new Uint8Array(await file.arrayBuffer())))
    : await file.text()
  return { rows: parseCSVRows(text), typed: false }
}
export function Import({ tab, close, onPaper, onData, active }) {
  const [kind, K] = useState(tab),
    [error, E] = useState(''),
    [busy, B] = useState(''),
    [progress, P] = useState(null)
  const [file, F] = useState(),
    [sheets, S] = useState([]),
    [sheet, change] = useState(''),
    [tags, T] = useState(false),
    [preview, setPreview] = useState(null),
    [overrides, setOverrides] = useState({})
  const job = useRef(''),
    abort = useRef(false),
    pickSeq = useRef(0),
    dialogRef = useRef(null),
    busyRef = useRef(false),
    closeRef = useRef(close)
  busyRef.current = !!busy
  closeRef.current = close

  useEffect(() => {
    const prev = document.activeElement
    dialogRef.current?.focus()
    const onKey = (e) => {
      if (e.key === 'Escape' && !busyRef.current) {
        e.preventDefault()
        e.stopPropagation()
        closeRef.current()
        return
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll(
            'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.offsetParent !== null)
        if (!focusable.length) return
        const first = focusable[0],
          last = focusable[focusable.length - 1]
        if (e.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      if (prev && typeof prev.focus === 'function') prev.focus()
    }
  }, [])

  useEffect(
    () => () => {
      pickSeq.current++
    },
    [],
  )

  function switchTab(t) {
    pickSeq.current++
    K(t)
    E('')
    F(null)
    S([])
    change('')
    setPreview(null)
    setOverrides({})
  }

  async function inspectSelection(f, selectedSheet) {
    const seq = ++pickSeq.current
    setPreview(null)
    setOverrides({})
    if (!f || f.size > PREVIEW_MAX_BYTES) return
    try {
      const parsed = await readTableFile(f, selectedSheet)
      if (seq !== pickSeq.current) return
      const info = inspectTable(parsed.rows, { typed: parsed.typed })
      if (seq !== pickSeq.current) return
      setPreview({
        file: f,
        sheet: selectedSheet,
        rows: parsed.rows,
        typed: parsed.typed,
        rowCount: info.rowCount,
        schema: info.schema,
      })
    } catch {
      // Quietly skip preview on empty sheets or unreadable selections; submit() reports errors.
    }
  }

  async function pick(f) {
    F(f)
    S([])
    change('')
    E('')
    setPreview(null)
    setOverrides({})
    if (!f) {
      pickSeq.current++
      return
    }
    if (/\.xlsx$/i.test(f.name)) {
      const seq = ++pickSeq.current
      try {
        const { readSheetNames } = await import('read-excel-file')
        const names = await readSheetNames(f)
        if (seq !== pickSeq.current) return
        S(names)
        change(names[0])
        inspectSelection(f, names[0])
      } catch {
        if (seq === pickSeq.current)
          E('Could not read the workbook. Save a rectangular sheet as CSV.')
      }
    } else {
      inspectSelection(f, '')
    }
  }

  function changeSheet(nextSheet) {
    change(nextSheet)
    E('')
    if (file) inspectSelection(file, nextSheet)
  }

  const reviewedSchema = useMemo(() => {
    if (!preview) return []
    return preview.schema.map((col) => {
      const req = overrides[col.field]
      const type =
        req === 'text' ? 'text' : req === 'number' && col.canBeNumber ? 'number' : col.inferredType
      return { ...col, type, overridden: type !== col.inferredType }
    })
  }, [preview, overrides])

  const ambiguousCols = useMemo(
    () => reviewedSchema.filter((c) => c.ambiguous || c.overridden),
    [reviewedSchema],
  )

  async function submit(e) {
    e.preventDefault()
    if (!localServer && kind === '10x') return
    E('')
    B('Reading file…')
    abort.current = false
    const data = new FormData(e.currentTarget)
    try {
      if (kind === 'Paper') {
        const item = await parsePaper({
          file: data.get('paper').size ? data.get('paper') : null,
          title: data.get('title'),
          text: data.get('text'),
          onProgress: (a, b) => B('Reading page ' + a + ' of ' + b + '…'),
        })
        const matches =
          item.doi === study.doi ||
          item.title.toLowerCase().replace(/\W+/g, '') ===
            study.title.toLowerCase().replace(/\W+/g, '')
        onPaper(
          matches
            ? study
            : {
                ...item,
                pdf: /\.pdf$/i.test(data.get('paper').name)
                  ? URL.createObjectURL(data.get('paper'))
                  : null,
                id: crypto.randomUUID(),
              },
        )
      } else if (kind === 'Table') {
        if (!file) throw Error('Select a data file.')
        if (file.size > 100 * 1024 * 1024) throw Error('Use a processed table below 100 MB.')
        const label = /\.xlsx$/i.test(file.name) ? file.name + ' · ' + sheet : file.name
        if (preview && preview.file === file && (!/\.xlsx$/i.test(file.name) || preview.sheet === sheet)) {
          onData(parseTable(preview.rows, label, { typed: preview.typed, overrides }))
        } else if (/\.xlsx$/i.test(file.name)) {
          const parsed = await readTableFile(file, sheet)
          onData(parseTable(parsed.rows, label, { typed: true, overrides }))
        } else {
          const text = /\.gz$/i.test(file.name)
            ? new TextDecoder().decode(gunzipSync(new Uint8Array(await file.arrayBuffer())))
            : await file.text()
          onData(fromText(text, label, { overrides }))
        }
      } else {
        const fields = new FormData()
        for (const f of data.getAll('files')) {
          const part = /matrix\.mtx(\.gz)?$/i.test(f.name)
            ? 'matrix'
            : /(features|genes)\.tsv(\.gz)?$/i.test(f.name)
              ? 'features'
              : /barcodes\.tsv(\.gz)?$/i.test(f.name)
                ? 'barcodes'
                : ''
          if (!part || fields.has(part))
            throw Error(
              'Select one matrix.mtx, features.tsv and barcodes.tsv, optionally compressed with gzip.',
            )
          fields.set(part, f)
        }
        if (!['features', 'matrix', 'barcodes'].every((k) => fields.has(k)))
          throw Error('Select all three 10x files together.')
        for (const k of ['minGenes', 'maxGenes', 'mt', 'resolution']) fields.set(k, data.get(k))
        fields.set('includeTags', tags ? '1' : '0')
        B('Copying to the local R session…')
        let r = await request('/api/tenx', 'POST', fields)
        const path = '/api/jobs/' + r.id
        job.current = path
        while (r.state === 'running') {
          if (abort.current) return
          B(r.message)
          P(r.progress)
          await new Promise((resolve) => setTimeout(resolve, 1200))
          if (abort.current) return
          r = await request(path + '/status')
        }
        if (r.state !== 'ready') throw Error(r.error || r.message)
        B('Loading the completed analysis…')
        const ds = await loadMatrix(
          path,
          fields.get('matrix').name.replace(/[._-]?matrix\.mtx.*/i, '') || '10x sample',
        )
        if (!abort.current) onData(ds)
      }
    } catch (ex) {
      E(ex.message || 'Import failed. Check the file format.')
    } finally {
      B('')
      P(null)
      job.current = ''
    }
  }
  const disabled = !!busy
  const numCount = reviewedSchema.filter((c) => c.type === 'number').length
  const textCount = reviewedSchema.length - numCount
  return (
    <div
      className="shade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !disabled) close()
      }}
    >
      <section
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Import files"
        className="dialog"
      >
        <header>
          <h2>Import files</h2>
          <button type="button" aria-label="Close import" disabled={disabled} onClick={close}>
            <X />
          </button>
        </header>
        <div className="tabs">
          {[
            ['Table', Table2],
            ...(phoneApp ? [] : [['10x', Dna]]),
            ['Paper', FileText],
          ].map(([t, Icon]) => (
            <button
              type="button"
              key={t}
              disabled={disabled}
              aria-pressed={kind === t}
              className={kind === t ? 'on' : ''}
              onClick={() => switchTab(t)}
            >
              <Icon />
              {t === '10x' ? '10x sample' : t}
            </button>
          ))}
        </div>
        {kind === '10x' && !localServer ? (
          <div className="tenx-help">
            <h3>Process raw 10x data locally</h3>
            <p>
              Seurat runs on your computer. The web edition can read a processed cell table,
              including cluster labels and UMAP coordinates.
            </p>
            <ol>
              <li>
                Download and unzip CellScope. You’ll need Python 3.9 or newer, R and Seurat 5.
              </li>
              <li>
                On a Mac, double-click <strong>Open CellScope.command</strong>. On other systems,
                run <code>python3 server.py</code> in the extracted folder and open the address it
                prints.
              </li>
              <li>
                Choose <strong>Import → 10x sample</strong> in the local app. Select your matrix,
                features and barcodes together.
              </li>
            </ol>
            <div className="actions">
              <a
                className="btn primary"
                href="https://github.com/noyara3/cellscope/archive/refs/heads/main.zip"
                target="_blank"
                rel="noreferrer"
              >
                <Download />
                Download local edition
              </a>
              <button className="btn" type="button" onClick={() => switchTab('Table')}>
                Import a table
              </button>
            </div>
          </div>
        ) : (
          <form key={kind} onSubmit={submit}>
            <fieldset disabled={disabled}>
              {kind === 'Table' ? (
                <>
                  <p>
                    Attach a data table to <strong>{active}</strong>. Use one observation per row
                    with a single header row.
                  </p>
                  <label className="file">
                    CSV, TSV, TXT, XLSX or gzipped text
                    <input
                      type="file"
                      required
                      accept=".csv,.tsv,.txt,.xlsx,.gz"
                      onChange={(e) => pick(e.target.files[0])}
                    />
                  </label>
                  {!!sheets.length && (
                    <Select label="Sheet" options={sheets} value={sheet} change={changeSheet} />
                  )}
                  {preview && (
                    <details className="col-review">
                      <summary>
                        Review column types · {numCount} numeric, {textCount} text
                        {ambiguousCols.length > 0 && (
                          <span className="col-badge">
                            {ambiguousCols.length} to review
                          </span>
                        )}
                      </summary>
                      <div className="col-list">
                        {reviewedSchema.map((col) => (
                          <div key={col.field} className={'col-row' + (col.ambiguous ? ' ambig' : '')}>
                            <div className="col-meta">
                              <strong>{col.field}</strong>
                              <small>{col.reason}</small>
                            </div>
                            {col.canBeNumber ? (
                              <select
                                aria-label={'Column type for ' + col.field}
                                value={col.type}
                                onChange={(e) => {
                                  const next = e.target.value
                                  setOverrides((prev) => {
                                    const copy = { ...prev }
                                    if (next === col.inferredType) delete copy[col.field]
                                    else copy[col.field] = next
                                    return copy
                                  })
                                }}
                              >
                                <option value="text">Text / ID</option>
                                <option value="number">Numeric</option>
                              </select>
                            ) : (
                              <span className="col-fixed">Text</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                  <p className="note">
                    UMAP_1, UMAP_2 and cluster enable a cell map. Use nFeature_RNA and percent.mt
                    (0–100) for quality control. Identifier columns keep exact text, and custom
                    tables show all rows until you enable QC filters.
                  </p>
                  <a href="data/cells.csv" download>
                    Download the example table
                  </a>
                </>
              ) : kind === 'Paper' ? (
                <>
                  <p>
                    Add a title, a text-based PDF or the paper text. CellScope extracts topic
                    mentions and figure captions locally.
                  </p>
                  <label>
                    Paper title
                    <input name="title" placeholder="Enter a title" />
                  </label>
                  <label className="file">
                    PDF, TXT or Markdown
                    <input type="file" name="paper" accept=".pdf,.txt,.md" />
                  </label>
                  <label>
                    Abstract or paper text
                    <textarea
                      rows={4}
                      name="text"
                      placeholder="Paste the abstract or methods here"
                    />
                  </label>
                  <p className="note">
                    Scanned pages need OCR first. Add the measurements separately to plot them. The
                    Francis et al. paper opens its existing workspace.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    Process one human 10x sample with R and Seurat on this computer. Select the
                    matrix, features and barcodes together.
                  </p>
                  <label className="file">
                    MTX and two TSV files · plain or .gz
                    <input name="files" type="file" multiple required accept=".gz,.tsv,.mtx" />
                  </label>
                  <div className="formgrid">
                    {[
                      ['minGenes', 'Minimum features', 300, 1, 100000, 1],
                      ['maxGenes', 'Maximum features', 4000, 1, 100000, 1],
                      ['mt', 'Maximum MT (%)', 20, 0, 100, 0.1],
                      ['resolution', 'Cluster resolution', 0.4, 0.05, 3, 0.05],
                    ].map(([name, text, d, min, max, step]) => (
                      <label key={name}>
                        {text}
                        <input
                          type="number"
                          name={name}
                          min={min}
                          max={max}
                          defaultValue={d}
                          step={step}
                          required
                        />
                      </label>
                    ))}
                  </div>
                  <CheckBox
                    label="Include non-RNA features as in the original P4 run"
                    checked={tags}
                    onChange={T}
                  />
                  <p className="note">
                    Up to 512 MiB total and 50–25,000 cells after feature filtering. Uses the MT-
                    prefix, 30 PCs and dimensions 1–20. Keep this window open during processing.
                  </p>
                </>
              )}
            </fieldset>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {busy && (
              <div aria-live="polite">
                {busy}
                {progress != null && <progress max="100" value={progress} />}
              </div>
            )}
            <footer>
              {job.current && busy ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    abort.current = true
                    fetch(job.current, { method: 'DELETE' }).catch(() => {})
                    close()
                  }}
                >
                  Cancel run
                </button>
              ) : (
                <small>{localServer ? 'Local session only' : phoneApp ? 'Files stay on your iPhone' : 'Files stay in your browser'}</small>
              )}
              <button className="btn primary" disabled={disabled}>
                <Upload />
                {kind === 'Paper' ? 'Open paper' : kind === '10x' ? 'Run Seurat' : 'Import table'}
              </button>
            </footer>
          </form>
        )}
      </section>
    </div>
  )
}
