import React, { useState, useRef } from 'react'
import { X, Upload, FileText, Table2, Dna, Download } from 'lucide-react'
import { parsePaper } from './papers'
import { CheckBox, Select } from './Controls'
import { parseTable, fromText, loadMatrix, study } from './data'
import { gunzipSync } from 'fflate'
const localServer =
  location.protocol === 'http:' &&
  ['localhost', '127.0.0.1'].includes(location.hostname) &&
  location.pathname === '/'
async function request(path, method = 'GET', body) {
  if (!localServer) throw Error('Raw 10x data requires the local edition of CellScope.')
  const r = await fetch(path, { method, body, redirect: 'error' })
  const j = await r.json()
  if (!r.ok) throw Error(j.error || 'The local server could not read these files.')
  return j
}
export function Import({ tab, close, onPaper, onData, active }) {
  const [kind, K] = useState(tab),
    [error, E] = useState(''),
    [busy, B] = useState(''),
    [progress, P] = useState(null)
  const [file, F] = useState(),
    [sheets, S] = useState([]),
    [sheet, change] = useState(''),
    [tags, T] = useState(false)
  const job = useRef(''),
    abort = useRef(false)
  async function pick(f) {
    F(f)
    S([])
    change('')
    E('')
    if (f && /\.xlsx$/i.test(f.name))
      try {
        const { readSheetNames } = await import('read-excel-file')
        const names = await readSheetNames(f)
        S(names)
        change(names[0])
      } catch {
        E('Could not read the workbook. Save a rectangular sheet as CSV.')
      }
  }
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
        if (/\.xlsx$/i.test(file.name)) {
          const read = (await import('read-excel-file')).default
          const rows = await read(file, { sheet: sheet || 1 })
          onData(parseTable(rows, file.name + ' · ' + sheet))
        } else {
          const text = /\.gz$/i.test(file.name)
            ? new TextDecoder().decode(gunzipSync(new Uint8Array(await file.arrayBuffer())))
            : await file.text()
          onData(fromText(text, file.name))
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
  return (
    <div
      className="shade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !disabled) close()
      }}
    >
      <section role="dialog" aria-modal="true" aria-label="Import files" className="dialog">
        <header>
          <h2>Import files</h2>
          <button aria-label="Close import" disabled={disabled} onClick={close}>
            <X />
          </button>
        </header>
        <div className="tabs">
          {[
            ['Table', Table2],
            ['10x', Dna],
            ['Paper', FileText],
          ].map(([t, Icon]) => (
            <button
              key={t}
              disabled={disabled}
              className={kind === t ? 'on' : ''}
              onClick={() => {
                K(t)
                E('')
                F(null)
                S([])
              }}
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
              <button className="btn" type="button" onClick={() => K('Table')}>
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
                    <Select label="Sheet" options={sheets} value={sheet} change={change} />
                  )}
                  <p className="note">
                    UMAP_1, UMAP_2 and cluster enable a cell map. Use nFeature_RNA and percent.mt
                    (0–100) for quality control. Other numeric columns can be plotted directly.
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
                <small>{localServer ? 'Local session only' : 'Files stay in your browser'}</small>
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
