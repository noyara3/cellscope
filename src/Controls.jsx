import React, { useState, useMemo, useRef, useEffect } from 'react'
import {
  Check,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  Search,
  ArrowUpRight,
} from 'lucide-react'
import { palettes, disp, tidy, num, paired, repeated, gradients, localFigure, csv } from './data'
import panels from './panels.json'
export function Select({ label, value, options, change, children, disabled = false }) {
  return (
    <label className="field">
      <span>{label}</span>
      <div className="select">
        <select
          aria-label={label}
          disabled={disabled}
          value={value ?? ''}
          onChange={(e) => change(e.target.value)}
        >
          {options?.map((x) => {
            const [v, t] = Array.isArray(x) ? x : [x, disp(x)]
            return (
              <option key={v} value={v}>
                {t}
              </option>
            )
          })}
          {children}
        </select>
        <ChevronDown size={16} />
      </div>
    </label>
  )
}
export function CheckBox({ label, checked, onChange, color }) {
  return (
    <label className="check">
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      <i style={{ '--ck': color }}>
        <Check strokeWidth={3} />
      </i>
      <span>{label}</span>
    </label>
  )
}
export function Fold({ name, children, open = true }) {
  return (
    <details open={open} className="fold">
      <summary>
        {name}
        <ChevronDown className="down" />
        <ChevronUp className="up" />
      </summary>
      <div>{children}</div>
    </details>
  )
}
const toggle = (xs, x) => (xs.includes(x) ? xs.filter((k) => k !== x) : [...xs, x])
export function Gene({ ds, select, current, prompt = 'Find a gene' }) {
  const [q, Q] = useState(''),
    [focused, F] = useState(false)
  const items = useMemo(() => {
    const words = ds.genes || ds.numbers,
      term = q.trim().toUpperCase()
    return term
      ? words.filter((x) => x.toUpperCase().startsWith(term)).slice(0, 12)
      : ds.numbers
          .filter(
            (x) =>
              !['nCount_RNA', 'nFeature_RNA', 'percent.mt', 'cluster', 'UMAP_1', 'UMAP_2'].includes(
                x,
              ),
          )
          .slice(0, 12)
  }, [q, ds])
  const choose = (g) => {
    Q('')
    F(false)
    select(g)
  }
  return (
    <div className="gene">
      <Search size={15} />
      <input
        aria-label={prompt}
        placeholder={current || prompt}
        value={q}
        onChange={(e) => {
          Q(e.target.value)
          F(true)
        }}
        onFocus={() => F(true)}
        onBlur={() => setTimeout(() => F(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && items.length) {
            choose(items.find((x) => x.toUpperCase() === q.trim().toUpperCase()) || items[0])
            e.target.blur()
          }
          if (e.key === 'Escape') F(false)
        }}
      />
      {focused && (
        <div className="menu">
          {items.map((g) => (
            <button key={g} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(g)}>
              {g}
            </button>
          ))}
          {!items.length && <p>No matching feature</p>}
        </div>
      )}
    </div>
  )
}
export function PanelSelect({ p, onPanel }) {
  return (
    <Select label="Figure" value={p.id} change={onPanel}>
      {panels.map((p) => (
        <option key={p.id} value={p.id}>
          {p.figure} · {p.title}
        </option>
      ))}
    </Select>
  )
}
export function Settings({
  c,
  update: u,
  v,
  mode,
  ds,
  p,
  reset,
  onPanel,
  gene,
  tableCols,
  setCols,
}) {
  const [pal, openPal] = useState(false)
  const paper = c.type === 'paper',
    qc = c.type === 'qc',
    umap = c.type === 'umap',
    scatter = c.type === 'scatter',
    dots = c.type === 'dots',
    pt = qc || umap || scatter,
    bar = c.type === 'bars',
    plot = mode === 'Plot',
    stats = mode === 'Statistics'
  const fields = ds?.numbers || [],
    palette = palettes[c.palette],
    style = c.style === 'original' ? p.kind : c.style
  const sel = (label, key, opts, extra = {}) => (
    <Select label={label} value={c[key]} options={opts} change={(k) => u({ [key]: k, ...extra })} />
  )
  const check = (key, label) => (
    <CheckBox label={label} checked={c[key]} onChange={(x) => u({ [key]: x })} />
  )
  const range = (key, label, min, max, step) => (
    <div className="slide">
      <span>{label}</span>
      <div>
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={c[key]}
          onChange={(e) => u({ [key]: +e.target.value })}
          style={{ '--p': ((c[key] - min) / (max - min)) * 100 + '%' }}
        />
        <output>{c[key]}</output>
      </div>
    </div>
  )
  const pair = (x, y) => (
    <div className="rangePair">
      {[x, y].map((k, i) => (
        <label key={k}>
          {i ? 'Max' : 'Min'}
          <input
            type="number"
            placeholder="Any"
            aria-label={k}
            value={c[k]}
            onChange={(e) => u({ [k]: e.target.value })}
          />
        </label>
      ))}
    </div>
  )
  const fieldsForMetric = ds?.meta && (
    <Gene
      ds={ds}
      current={c.measure}
      prompt="Search all features"
      select={(g) => gene(g, 'measure')}
    />
  )
  const colors =
    dots || ((umap || scatter) && c.color !== 'group') ? (
      sel('Palette', 'gradient', Object.keys(gradients))
    ) : (
      <div className="pal">
        <span>Palette</span>
        <button
          className="swatches"
          aria-expanded={pal}
          aria-label="Palette"
          onClick={() => openPal(!pal)}
        >
          {palette.slice(0, 14).map((col, i) => (
            <i key={i} style={{ background: col }} />
          ))}
          <ChevronDown size={16} />
        </button>
        {pal && (
          <div className="menu">
            {Object.entries(palettes).map(([name, cols]) => (
              <button
                key={name}
                onClick={() => {
                  u({ palette: name })
                  openPal(false)
                }}
              >
                {name}
                <span className="chips">
                  {cols.slice(0, 8).map((col, i) => (
                    <i key={i} style={{ background: col }} />
                  ))}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    )
  const fieldsBox = (keys, chosen, change, color = false, invert = false) => (
    <>
      <div className="all">
        <button onClick={() => change(invert ? [] : keys)}>All</button>
        <b />
        <button onClick={() => change(invert ? keys : [])}>None</button>
      </div>
      <div
        className={
          'checks ' +
          (keys.every((x) => x.length <= 4) && keys.length >= 5
            ? 'short'
            : keys.every((x) => x.length <= 8)
              ? 'half'
              : '')
        }
      >
        {keys.map((k, i) => (
          <CheckBox
            key={k}
            checked={chosen.includes(k) !== invert}
            label={k}
            color={color ? (qc ? ['#1E90FF', '#FFA500'] : palette)[i % palette.length] : undefined}
            onChange={() => change(toggle(chosen, k))}
          />
        ))}
      </div>
    </>
  )
  return (
    <aside className="settings panel">
      <div className="settingsTitle">
        <SlidersHorizontal size={20} />
        {mode} settings
        <button
          className="plain"
          title="Reset settings"
          aria-label="Reset settings"
          onClick={reset}
        >
          <RotateCcw />
        </button>
      </div>
      {paper && (
        <Fold name="Source data">
          <div className="vertical">
            <PanelSelect p={p} onPanel={onPanel} />
          </div>
          {plot &&
            ['line', 'bar'].includes(p.kind) &&
            sel('Display', 'style', [
              ['original', p.kind === 'line' ? 'Patient lines' : 'Mean bars'],
              [p.kind === 'line' ? 'bar' : 'box', p.kind === 'line' ? 'Mean bars' : 'Box plot'],
              ...(p.kind === 'line' ? [['box', 'Box plot']] : []),
            ])}
          {plot && style === 'bar' && (
            <>
              {p.logSuggested && check('log', 'Logarithmic Y axis')}
              {p.logSuggested && c.log && (
                <p className="note">Bars start at 0.1. SD below 0.1 is clipped.</p>
              )}
              {check('showSD', 'Show standard deviation')}
              {check('showPoints', 'Show observations')}
            </>
          )}
          {plot && style === 'line' && range('size', 'Point size', 0.25, 1.8, 0.05)}
          {plot && style === 'rank' && check('labels', 'Top labels')}
          {plot && colors}
          {plot && check('axis', 'Show axes')}
          {plot && ['line', 'stack'].includes(style) && check('legend', 'Show legend')}
          <a target="_blank" rel="noreferrer" href={localFigure(p)}>
            See original panel <ArrowUpRight />
          </a>
        </Fold>
      )}
      {!paper && (
        <Fold name={stats ? 'Summary' : qc ? 'Quality control' : 'Mapping'}>
          {qc && (
            <>
              {range('mt', 'Mitochondrial cutoff (%)', 0, 100, 0.5)}
              <p className="note">
                {num(v.groups.find((g) => g.name === 'Pass')?.rows.length || 0)} pass ·{' '}
                {num(v.groups.find((g) => g.name === 'Above cutoff')?.rows.length || 0)} above
                cutoff
              </p>
              {plot && check('threshold', 'Show cutoff line')}
            </>
          )}
          {!qc && (umap || scatter) && plot && (
            <>
              {sel('Color by', 'color', [
                ['group', disp(c.group)],
                ...(fields.length ? [['gene', ds.meta ? 'Gene expression' : 'Numeric value']] : []),
                ...fields.slice(0, 3).map((x) => [x, disp(x)]),
              ])}
              {c.color === 'gene' && (
                <>
                  <Gene ds={ds} current={c.gene} select={(g) => gene(g, 'gene')} />
                  <p className="note">
                    {c.gene} · {num(v.rows.filter((r) => r[c.gene] > 0).length)} positive
                    {ds.meta ? ' · log-normalized' : ''}
                  </p>
                </>
              )}
            </>
          )}
          {scatter && (
            <>
              {sel('X axis', 'x', fields)}
              {sel('Y axis', 'y', fields)}
            </>
          )}
          {!qc &&
            (!umap || !ds.meta || !plot) &&
            sel('Group by', 'group', ['@', ...ds.groupable], { hidden: [] })}
          {bar &&
            plot &&
            sel('Statistic', 'stat', [
              ['n', 'Count'],
              ['percent', 'Percentage'],
              ...(fields.length
                ? [
                    ['mean', 'Mean'],
                    ['median', 'Median'],
                  ]
                : []),
            ])}
          {!qc &&
            fields.length > 0 &&
            (stats ||
              (plot && (c.type === 'box' || (bar && !['percent', 'n'].includes(c.stat))))) && (
              <>
                {sel('Measure', 'measure', fields)}
                {fieldsForMetric}
              </>
            )}
          {dots && plot && (
            <>
              <Gene ds={ds} prompt="Add a marker" select={(g) => gene(g, 'markers')} />
              <div className="checks half">
                {[
                  ...new Set([
                    ...(c.markers || []),
                    ...fields
                      .filter((k) => !ds.meta || !ds.fields.slice(0, 7).includes(k))
                      .slice(0, 12),
                  ]),
                ].map((k) => (
                  <CheckBox
                    key={k}
                    label={k}
                    checked={c.markers.includes(k)}
                    onChange={() => u({ markers: toggle(c.markers, k) })}
                  />
                ))}
              </div>
              <p className="note">Area shows the share above zero. Color shows the group mean.</p>
            </>
          )}
          {plot && !qc && colors}
          {plot && pt && range('size', 'Point size', 0.2, 1.8, 0.1)}
          {plot && (umap || scatter || bar) && check('labels', 'Show labels')}
          {plot && check('axis', 'Show axes')}
          {plot && qc && (
            <p className="note">
              {ds.meta
                ? 'The cutoff filters a fixed embedding. Use the local edition to refit from 10x data.'
                : 'This cutoff filters the imported observations.'}{' '}
              {ds.meta?.includeTags && ds.meta.nonRnaFeatures > 0
                ? 'Counts include ' + ds.meta.nonRnaFeatures + ' non-RNA features.'
                : ''}
            </p>
          )}
          {stats && (
            <p className="note">
              {qc ? 'Mitochondrial RNA (%)' : disp(c.measure)} by{' '}
              {qc ? 'cutoff status' : disp(c.group)}. SD is the sample standard deviation. Missing
              values are excluded from numeric summaries.
            </p>
          )}
        </Fold>
      )}
      {mode === 'Table' && (
        <Fold name="Columns">
          {!paper && ds.meta && (
            <Gene ds={ds} prompt="Add a feature" select={(g) => gene(g, 'columns')} />
          )}
          {fieldsBox(v.fields, tableCols, setCols)}
        </Fold>
      )}
      {v.all.length > 0 && !(paper && p.kind === 'rank') && (
        <Fold
          name={
            paper
              ? p.kind === 'line' && p.series[0].name.startsWith('P')
                ? 'Patients'
                : 'Series'
              : qc
                ? 'QC status'
                : c.group === 'cluster'
                  ? 'Clusters'
                  : 'Groups'
          }
        >
          {fieldsBox(
            v.all,
            c.hidden,
            (hidden) => u({ hidden }),
            (!paper || ['stack', 'line'].includes(style)) &&
              (paper || c.color === 'group' || qc) &&
              !dots,
            true,
          )}
        </Fold>
      )}
      {paper && p.kind !== 'box' && (
        <Fold name={p.kind === 'rank' ? 'Regulons' : 'Conditions'} open={p.kind !== 'rank'}>
          {fieldsBox(p.groups, c.exclude, (exclude) => u({ exclude }), false, true)}
        </Fold>
      )}
      {!paper && (
        <Fold name="Filters" open={false}>
          {umap && ds.meta && sel('Group by', 'group', ['@', ...ds.groupable], { hidden: [] })}
          {ds.qc && (
            <>
              <span>Detected genes</span>
              {pair('lo', 'hi')}
              {!qc &&
                range('mt', 'Max mitochondrial RNA (%)', 0, ds.meta?.maxMitoPercent || 100, 0.5)}
            </>
          )}
          {fields.length > 0 &&
            sel('Feature', 'filter', [['', 'No filter'], ...fields], { min: '', max: '' })}
          {c.filter && pair('min', 'max')}
          {ds.meta && (
            <p className="note">
              The existing coordinates cover only the cells retained at {ds.meta.maxMitoPercent}%
              mitochondrial counts. Reimport to expand this range.
            </p>
          )}
        </Fold>
      )}
      {plot && (
        <Fold name="Appearance" open={false}>
          <label>
            Figure title
            <input
              maxLength={72}
              value={c.title}
              placeholder="Automatic"
              onChange={(e) => u({ title: e.target.value })}
            />
          </label>
          {check('grid', 'Show gridlines')}
          {!paper && !dots && c.color === 'group' && check('legend', 'Show legend')}
          {(pt || bar) && range('opacity', 'Opacity', 0.1, 1, 0.05)}
          {umap && !ds.meta && (
            <>
              {sel('UMAP 1', 'umapX', fields)}
              {sel('UMAP 2', 'umapY', fields)}
            </>
          )}
          {qc && !ds.meta && (
            <>
              {sel('Gene count', 'qcX', fields)}
              {sel('MT %', 'qcY', fields)}
            </>
          )}
        </Fold>
      )}
    </aside>
  )
}
export function Table({ rows, fields }) {
  const [page, P] = useState(0),
    [sort, S] = useState(['', 1]),
    [q, Q] = useState('')
  const all = useMemo(() => {
    const filtered = q
      ? rows.filter((r) =>
          fields.some((k) =>
            String(r[k] ?? '')
              .toLowerCase()
              .includes(q.toLowerCase()),
          ),
        )
      : rows
    const [k, d] = sort
    return k
      ? [...filtered].sort((a, b) =>
          a[k] == null
            ? b[k] == null
              ? 0
              : 1
            : b[k] == null
              ? -1
              : (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * d,
        )
      : filtered
  }, [rows, fields, q, sort])
  const n = Math.max(1, Math.ceil(all.length / 50)),
    i = Math.min(n - 1, page)
  return (
    <div className="tableArea">
      <div className="pager">
        <input
          type="search"
          placeholder="Find in table"
          aria-label="Find in table"
          value={q}
          onChange={(e) => {
            Q(e.target.value)
            P(0)
          }}
        />
        <small>{num(all.length)} rows</small>
        <button disabled={!i} onClick={() => P(i - 1)} aria-label="Previous page">
          <ChevronLeft />
        </button>
        {i + 1} / {n}
        <button disabled={i === n - 1} onClick={() => P(i + 1)} aria-label="Next page">
          <ChevronRight />
        </button>
      </div>
      <div className="overflow">
        {fields.length ? (
          <table>
            <thead>
              <tr>
                {fields.map((k) => (
                  <th key={k}>
                    <button
                      onClick={() => {
                        S([k, sort[0] === k ? -sort[1] : 1])
                        P(0)
                      }}
                    >
                      {k}
                      <ArrowUpDown size={12} />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {all.slice(i * 50, i * 50 + 50).map((r, j) => (
                <tr key={j}>
                  {fields.map((k) => (
                    <td key={k}>{tidy(r[k])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>Select columns in Table settings.</p>
        )}
      </div>
    </div>
  )
}
export function Stats({ v, c, p }) {
  const paper = c.type === 'paper',
    valid = paper && p.kind === 'line' && p.series.every((s) => /^P\d+$/.test(s.name))
  const [test, T] = useState('summary'),
    [a, A] = useState(0),
    [b, B] = useState(1)
  const opt = v.gr?.map((g) => [g.i, g.name]) || []
  const result =
    test === 'repeated'
      ? repeated(v.series, v.gr)
      : valid && a !== b && v.gr.some((g) => g.i === a) && v.gr.some((g) => g.i === b)
        ? paired(p, v.series, a, b)
        : null
  const fields = Object.keys(v.stats[0] || {})
  return (
    <div className="stats">
      {valid && (
        <Select
          label="Method"
          value={test}
          change={T}
          options={[
            ['summary', 'Descriptive statistics'],
            ['paired', 'Paired t-test'],
            ['repeated', 'Repeated-measures ANOVA'],
          ]}
        />
      )}
      {valid && test !== 'summary' ? (
        <>
          {test === 'paired' ? (
            <div className="compare">
              <Select
                label="From"
                options={[['', 'Select'], ...opt]}
                value={a}
                change={(x) => A(x === '' ? '' : +x)}
              />
              <Select
                label="To"
                value={b}
                options={[['', 'Select'], ...opt]}
                change={(x) => B(x === '' ? '' : +x)}
              />
            </div>
          ) : (
            <p className="note">
              Complete cases across {v.gr.map((g) => g.name).join(', ') || 'no conditions'}. Use the
              Conditions checkboxes to set the comparison.
            </p>
          )}
          {result ? (
            <>
              <dl>
                {Object.entries(result).map(([k, r]) => (
                  <React.Fragment key={k}>
                    <dt>{k}</dt>
                    <dd>{tidy(r)}</dd>
                  </React.Fragment>
                ))}
              </dl>
              <button
                className="btn"
                onClick={() =>
                  csv(
                    'Fig-' + p.id + '-' + test,
                    [
                      {
                        From: test === 'paired' ? p.groups[a] : 'All selected',
                        To: test === 'paired' ? p.groups[b] : v.gr.map((g) => g.name).join(', '),
                        ...result,
                      },
                    ],
                    ['From', 'To', ...Object.keys(result)],
                  )
                }
              >
                Download test results
              </button>
            </>
          ) : (
            <p>
              Select two distinct included conditions and at least two complete patient pairs with
              variable changes.
            </p>
          )}
          {test === 'repeated' ? (
            <p className="note">
              One-factor repeated-measures ANOVA with patients as blocks. Assumes independent
              patients, normal residuals and sphericity. The omnibus test is uncorrected and
              excludes post-hoc comparisons.
            </p>
          ) : (
            <p className="note">
              Exploratory, two-sided paired t-test on within-patient changes (to minus from).
              Assumes independent patients and approximately normal differences. No multiple-testing
              correction. The authors used the method listed below.
            </p>
          )}
        </>
      ) : (
        <>
          <p className="statlabel">
            {paper ? p.unit : disp(v.metric) || 'Row counts'} ·{' '}
            {paper && p.kind === 'stack'
              ? 'Summary across selected cell types'
              : paper
                ? 'By group'
                : 'By ' + (c.type === 'qc' ? 'cutoff status' : disp(c.group))}
          </p>
          {fields.length ? (
            <Table rows={v.stats} fields={fields} />
          ) : (
            <p>No observations selected.</p>
          )}
          <p className="note">
            {paper
              ? 'N counts numeric entries. Percent positive counts values above zero.'
              : 'Rows count all selected observations. N counts nonmissing measurements. Individual cells from a single sample are not independent patients.'}
          </p>
        </>
      )}
    </div>
  )
}
