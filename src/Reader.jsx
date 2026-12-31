import React, { useState } from 'react'
import {
  ArrowUpRight,
  ChevronRight,
  FileText,
  Search,
  Upload,
  ChartNoAxesColumn,
  Network,
  ArrowRight,
  Database,
} from 'lucide-react'
import { article, geo, disp, num, phoneApp } from './data'
import { searchRelated, pubmedURL } from './papers'
import related from './related.json'
import panels from './panels.json'
import StudyTables from './StudyTables'
import { Fold } from './Controls'
const branch = (name, evidence, children = [], target = null) => ({
  name,
  evidence,
  children,
  target,
})
const term = (name, evidence, target) => branch(name, evidence, [], target)
const map = [
  branch(
    'Skin',
    'The authors followed lesional skin over time and compared it with non-lesional skin at baseline.',
    [
      branch('Epidermis', 'The epidermis is the outer layer of skin.', [
        branch(
          'Keratinocytes',
          'The authors separated 68,695 keratinocytes into five groups. Figure 2C follows the proliferating population.',
          [
            branch(
              'Inflammatory cytokines',
              'Spinous and supraspinous keratinocytes showed lower IL36G expression by day 14.',
              [
                term(
                  'IL36G · IL-36γ',
                  'IL36G encodes the cytokine IL-36γ. Supplementary Figure 2C reports a decrease in its RNA in upper epidermal keratinocytes by day 14. The single baseline sample here can show which clusters express it.',
                  'IL36G',
                ),
                term(
                  'IL36RN · receptor antagonist',
                  'Related genetics. IL36RN encodes an antagonist of the IL-36 receptor. Capon and colleagues linked loss of function to generalized pustular psoriasis in a separate study. See the 2011 paper under Related papers.',
                  'IL36RN',
                ),
              ],
            ),
            term(
              'KRT16 · stress keratin',
              'KRT16 expression decreased in upper epidermal cells by day 14. See Supplementary Figure 2C.',
              'KRT16',
            ),
            term(
              'MKI67 · proliferation',
              'MKI67 marks cycling cells. The authors tracked the fraction of proliferating keratinocytes over treatment.',
              '2C',
            ),
          ],
          '2C',
        ),
      ]),
      branch('Dermis', 'Fibroblasts were the most abundant dermal population in this dataset.', [
        branch(
          'Fibroblasts',
          'The authors found 11 fibroblast groups among 31,765 cells. These are separate from the 17 clusters in the P4 reanalysis.',
          [
            term(
              'WNT5A+ / IL24+ state',
              'This population was enriched in lesional skin and decreased during IL-23 blockade. Select Figure 5C to follow each patient.',
              '5C',
            ),
            term(
              'IL24 · IL-24',
              'CellChat and NicheNet supported signaling from inflammatory fibroblasts to spinous keratinocytes. RNA expression alone cannot demonstrate signaling.',
              'IL24',
            ),
            term(
              'WNT5A',
              'The authors used WNT5A and IL24 together to characterize this inflammatory state.',
              'WNT5A',
            ),
            term(
              'COMP+ fibroblasts',
              'The proposed model links COMP+ cells to the inflammatory state. Pseudotime orders cells computationally and cannot establish lineage.',
              '5G',
            ),
          ],
          'S5B',
        ),
        term(
          'Vascular endothelium',
          'Five vascular endothelial populations were identified. Figure 4 examines changes in inflammatory and collagen genes.',
          'S4B',
        ),
        term(
          'Pericytes',
          'Figure 4 also examines the supporting cells around small blood vessels.',
          'S4D',
        ),
      ]),
    ],
    'S1B',
  ),
  branch(
    'Immune signaling',
    'Figure 6F summarizes the authors’ proposed inflammatory circuit. The arrows represent a model informed by several assays.',
    [
      branch(
        'Dendritic cells',
        'The authors identified two DC3 populations marked by IL1B and IL23A.',
        [
          term(
            'IL23A · IL-23 p19',
            'Risankizumab targets the p19 subunit of IL-23. RNA abundance of IL23A does not directly measure the assembled cytokine.',
            'IL23A',
          ),
        ],
        'S3G',
      ),
      term(
        'Macrophages',
        'Two macrophage groups expressed CD68 and CD163. Inspect the myeloid populations in Supplementary Figure 3G. The paper overview links to an exploratory IL-36 marker comparison.',
        'S3G',
      ),
      branch(
        'T cells',
        'The study distinguishes several T-cell populations, including cytotoxic T17 cells and regulatory T cells.',
        [
          term(
            'IL17A and TNF',
            'The authors tested how these signals influence fibroblasts. Figure 5D includes the resulting IL24 measurements.',
            '5D-IL24',
          ),
          term(
            'Regulatory T cells',
            'FOXP3 and CTLA4 help identify Tregs. The paper examines early treatment response. Whether these cells predict relapse after treatment withdrawal is a separate question.',
            'FOXP3',
          ),
        ],
        'S3E',
      ),
    ],
  ),
  branch(
    'IL-23 blockade',
    'Five patients received risankizumab. The longitudinal samples cover the first two weeks of treatment.',
    [
      term(
        'Clinical response',
        'PASI is the Psoriasis Area and Severity Index. Figure 1B scales each patient’s score to baseline.',
        '1B',
      ),
      term(
        'Fibroblast response',
        'The mean patient fraction of WNT5A+/IL24+ fibroblasts fell from 27.7% at baseline to 13.0% on day 14. Each line is one patient.',
        '5C',
      ),
      term(
        'Other treatments',
        'The authors estimated the abundance of this state in independent datasets using deconvolution.',
        '6A',
      ),
    ],
  ),
]
function TopicMap({ paper, plot, selectGene }) {
  const built = paper.id === 'study',
    nodes = built ? map : paper.topics
  const [active, A] = useState(
    built ? map[0].children[0].children[0].children[0].children[0] : nodes[0]?.children?.[0],
  )
  const [shut, S] = useState([]),
    [q, Q] = useState('')
  const names = (xs) =>
    xs.flatMap((n) => (n.children?.length ? [n.name, ...names(n.children)] : []))
  const show = (n) => !q || n.name.toLowerCase().includes(q.toLowerCase()) || n.children?.some(show)
  const draw = (xs, all = false) => (
    <ul>
      {xs
        .filter((n) => all || show(n))
        .map((n, i) => {
          const closed = !q && shut.includes(n.name),
            leaf = !n.children?.length
          return (
            <li key={n.name + i}>
              <button
                className={active === n ? 'picked' : ''}
                aria-expanded={leaf ? undefined : !closed}
                onClick={() => {
                  A(n)
                  if (!leaf) S(closed ? shut.filter((x) => x !== n.name) : [...shut, n.name])
                }}
              >
                {leaf ? <i /> : <ChevronRight className={closed ? '' : 'turned'} />} {n.name}
              </button>
              {!closed &&
                !leaf &&
                draw(n.children, all || n.name.toLowerCase().includes(q.toLowerCase()))}
            </li>
          )
        })}
    </ul>
  )
  const panel = panels.find((p) => p.id === active?.target)
  return (
    <>
      <p>
        {built
          ? 'Follow a branch from tissue to cell to signal. Select a term for the evidence and its linked data.'
          : 'Branches group words found in the supplied text. Use the excerpt to check each term before inferring a relationship.'}
      </p>
      <div className="mapgrid">
        <section className="panel tree">
          <div className="treeTools">
            <input
              type="search"
              aria-label="Search topics"
              placeholder="Search topics"
              value={q}
              onChange={(e) => Q(e.target.value)}
            />
            <button
              onClick={() => {
                Q('')
                S([])
              }}
            >
              Expand all
            </button>
            <button
              onClick={() => {
                Q('')
                S(names(nodes))
              }}
            >
              Collapse
            </button>
          </div>
          <h3>{built ? 'Psoriasis' : paper.title}</h3>
          {nodes.some(show) ? draw(nodes) : <p>No matching terms.</p>}
        </section>
        <section className="panel evidence">
          <Network />
          <h2>{active?.name || 'Topic details'}</h2>
          <p>{active?.evidence || 'Choose a term to read its context.'}</p>
          {active?.target && (
            <button
              className="btn primary"
              onClick={() => (panel ? plot(panel.id) : selectGene(active.target))}
            >
              {panel ? 'Open Figure ' + panel.figure : 'View ' + active.target + ' in P4'}
              <ArrowRight />
            </button>
          )}
          {built && (
            <p>
              <Link
                href={
                  active?.name.startsWith('IL36RN')
                    ? related[3].url
                    : active?.name === 'Regulatory T cells'
                      ? 'https://www.psoriasis.org/regulatory-t-cell-plasticity-remission-recurrence/'
                      : article
                }
              >
                Read the source
              </Link>
            </p>
          )}
        </section>
      </div>
    </>
  )
}
function Link({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
      <ArrowUpRight />
    </a>
  )
}
function Related({ paper }) {
  const [q, Q] = useState(paper.terms.join(' ')),
    [items, I] = useState(paper.id === 'study' ? related : []),
    [head, H] = useState(paper.id === 'study' ? 'Selected reading' : ''),
    [error, E] = useState(''),
    [busy, B] = useState(false)
  async function search(e) {
    e.preventDefault()
    E('')
    B(true)
    try {
      const list = await searchRelated(q, { excludeDoi: paper.doi })
      I(list)
      H(list.length ? 'Europe PMC results' : 'No results. Try fewer keywords.')
    } catch (ex) {
      E(ex.message)
    } finally {
      B(false)
    }
  }
  return (
    <>
      <form onSubmit={search} className="search">
        <input
          type="search"
          aria-label="Literature search"
          value={q}
          onChange={(e) => Q(e.target.value)}
        />
        <button className="btn primary" disabled={busy || !q.trim()}>
          <Search />
          {busy ? 'Searching…' : 'Search Europe PMC'}
        </button>
        <Link href={pubmedURL(q)}>PubMed</Link>
      </form>
      <p className="note">
        Only the search terms above are sent when you search. You can edit them first.
      </p>
      {error && <p className="error">{error}</p>}
      <h3>{head}</h3>
      {items.map((item, i) => (
        <article key={i}>
          <Link href={item.url}>{item.title}</Link>
          <small>
            {item.authors} · {item.journal} · {item.year}
          </small>
          {item.abstract &&
            (items === related ? (
              <p>{item.abstract}</p>
            ) : (
              <details>
                <summary>Abstract</summary>
                <p>{item.abstract}</p>
              </details>
            ))}
        </article>
      ))}
    </>
  )
}
function Paper({ paper, plot, go, importFiles, selectGene }) {
  const built = paper.id === 'study'
  const [q, Q] = useState('')
  return (
    <>
      <h2 className="paperTitle">{paper.title}</h2>
      {built ? (
        <>
          <p>
            Luc Francis et al. · Nature Communications 15, 913 (2024)
            <br />
            Dr Francesca Capon is a corresponding author.{' '}
            <Link href="data/Francis-2024.pdf">Read paper</Link> ·{' '}
            <Link href="data/Supplement.pdf">Supplement</Link>
          </p>
          <div className="summary">
            <h3>What changed after IL-23 blockade?</h3>
            <p>
              Five people who later achieved skin clearance with risankizumab provided skin
              biopsies. The researchers profiled 164,553 cells from lesional skin at baseline, day 3
              and day 14, and from non-lesional skin at baseline.
            </p>
            <p>
              Inflammatory fibroblasts expressing WNT5A and IL24 became less frequent during
              treatment. Their mean share of fibroblasts across the five patients fell from{' '}
              <strong>27.7% to 13.0%</strong> by day 14. The authors propose that signals from these
              cells help sustain epidermal inflammation.
            </p>
            <div className="actions">
              <button className="btn primary" onClick={() => plot('5C')}>
                Open Figure 5C <ArrowRight />
              </button>
              <button className="btn" onClick={() => go('Topic map')}>
                <Network />
                Explore topics
              </button>
            </div>
          </div>
          <Fold name="Dr Francesca Capon’s research questions" open={false}>
            <p>
              Compare the paper with{' '}
              <Link href="https://www.bcchr.ca/research/find-a-researcher/francesca-capon/">
                Dr Capon’s research
              </Link>{' '}
              on skin inflammation. Each button opens a marker plot for the one baseline biopsy.
              These plots show RNA measurements by cluster. They cannot establish cell identity,
              signaling or recurrence.
            </p>
            <h3>Which clusters show the fibroblast signature?</h3>
            <p>
              Compare WNT5A and IL24 with COMP and fibroblast markers. Figure 5C follows the state
              across five people. A dot plot summarizes each gene separately, so neighboring dots
              alone cannot show that a single cell expresses both.
            </p>
            <div>
              <button
                className="btn"
                onClick={() =>
                  selectGene(['WNT5A', 'IL24', 'COMP', 'DCN', 'COL1A1', 'SFRP2', 'CXCL8'])
                }
              >
                Compare fibroblast markers <ArrowRight />
              </button>
            </div>
            <h3>How does IL-36 relate to skin and myeloid cells?</h3>
            <p>
              Compare IL36G, the antagonist gene IL36RN and the receptor gene IL1RL2 with epidermal
              and macrophage markers. IL36G is discussed in the keratinocyte results. The receptor
              comparison is an exploratory question. <Link href={related[2].url}>IL-36 study</Link>
            </p>
            <div>
              <button
                className="btn"
                onClick={() =>
                  selectGene([
                    'IL36G',
                    'IL36RN',
                    'IL1RL2',
                    'KRT10',
                    'KRT14',
                    'CD68',
                    'CD163',
                    'LYZ',
                  ])
                }
              >
                Compare IL-36 markers <ArrowRight />
              </button>
            </div>
            <h3>Could regulatory T cells help explain recurrence?</h3>
            <p>
              The study describes Tregs in Figure 3. A separate{' '}
              <Link href="https://www.psoriasis.org/regulatory-t-cell-plasticity-remission-recurrence/">
                research project led by Dr Capon
              </Link>{' '}
              asks how their function changes during remission and recurrence. Testing that question
              requires follow-up after treatment stops.
            </p>
            <div>
              <button
                className="btn"
                onClick={() =>
                  selectGene(['FOXP3', 'CTLA4', 'CD3D', 'CD4', 'IL2RA', 'MKI67', 'IL17A'])
                }
              >
                Compare T-cell markers <ArrowRight />
              </button>
            </div>
          </Fold>
          <h2>Figure library</h2>
          <p>
            These 35 views use the article’s source workbook. Each links to its original figure. The
            cell maps, microscopy and model diagrams in the paper need additional inputs. The P4
            UMAP is a separate single-sample analysis.
          </p>
          <input
            type="search"
            aria-label="Find a figure"
            placeholder="Search figure number, gene or cell type"
            value={q}
            onChange={(e) => Q(e.target.value)}
          />
          <div className="library">
            {panels
              .filter((p) =>
                (p.id + ' ' + p.title + ' ' + p.note).toLowerCase().includes(q.toLowerCase()),
              )
              .map((p) => (
                <button key={p.id} onClick={() => plot(p.id)}>
                  <strong>{p.figure}</strong>
                  <span>{p.title}</span>
                  <small>
                    {p.kind === 'line'
                      ? 'Trajectories'
                      : p.kind === 'bar'
                        ? 'Mean and SD'
                        : p.kind === 'stack'
                          ? 'Composition'
                          : p.kind === 'box'
                            ? 'Box plot'
                            : 'Rank plot'}
                  </small>
                  <ChevronRight />
                </button>
              ))}
          </div>
          <h2>Study tables</h2>
          <StudyTables />
          <Credit />
        </>
      ) : (
        <>
          <p>
            {paper.source} {paper.pdf && <Link href={paper.pdf}>View PDF</Link>}{' '}
            {paper.doi && <Link href={'https://doi.org/' + paper.doi}>Read article</Link>}
          </p>
          <p>{paper.abstract || 'Add the full text for an abstract and caption search.'}</p>
          <div className="actions">
            <button className="btn" onClick={() => go('Topic map')}>
              Topic map
            </button>
            <button className="btn" onClick={() => go('Related papers')}>
              Related papers
            </button>
            <button className="btn primary" onClick={() => importFiles('Table')}>
              <Upload />
              Attach data
            </button>
          </div>
          <h2>Figure and table captions</h2>
          <p>
            Extracted text helps identify the required columns. Select a caption to use its label as
            a figure title, then choose the data and settings in Figure studio.
          </p>
          {!paper.captions.length && <p>No captions found in the supplied text.</p>}
          {paper.captions.map((x, i) => (
            <article key={i}>
              <h3>
                {x.label} · Page {x.page}
              </h3>
              <p>{x.text}</p>
              {paper.pdf && (
                <p>
                  <Link href={paper.pdf + '#page=' + x.page}>View original page</Link>
                </p>
              )}
              <button className="btn" onClick={() => plot(null, x.label)}>
                Build this figure <ArrowRight />
              </button>
            </article>
          ))}
        </>
      )}
    </>
  )
}
export function Credit() {
  return (
    <p className="note">
      Adapted from <Link href={article}>Francis et al., Nature Communications (2024)</Link> under{' '}
      <Link href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Link>. Group labels and
      visual encodings have been reformatted.{' '}
      <a download href="data/source.xlsx">
        Source workbook
      </a>
    </p>
  )
}
export function Reader(props) {
  const { page, paper, go, ds, datasets, choose, plot, importFiles } = props
  return (
    <div className="reader">
      <h1>{page}</h1>
      {page === 'Paper overview' ? (
        <Paper {...props} />
      ) : page === 'Topic map' ? (
        <TopicMap {...props} />
      ) : page === 'Related papers' ? (
        <Related paper={paper} />
      ) : page === 'Datasets' ? (
        <>
          <p>
            Choose the data you want to view with this paper. Imported files stay in this browser
            session. Export your results before refreshing.
          </p>
          <div className="actions">
            <button className="btn primary" onClick={() => importFiles('Table')}>
              <Upload />
              Import table
            </button>
            {!phoneApp && (
              <button className="btn" onClick={() => importFiles('10x')}>
                10x sample
              </button>
            )}
          </div>
          {datasets.map((d) => (
            <article key={d.id}>
              <h3>
                <Database /> {d.name} {ds === d && <small>Selected</small>}
              </h3>
              {d.meta ? (
                <>
                  <p>
                    {num(d.rows.length)} QC candidates · {num(d.meta.cells)} cells retained ·{' '}
                    {num(d.meta.features)} features · {num(d.meta.genes.length)} detected
                  </p>
                  <p>
                    {d.meta.minGenes}–{d.meta.maxGenes} features · MT ≤ {d.meta.maxMitoPercent}% ·
                    Resolution {d.meta.resolution}
                    {d.meta.includeTags
                      ? ' · Includes non-RNA features'
                      : ' · Gene expression only'}
                  </p>
                </>
              ) : (
                <>
                  <p>
                    {num(d.rows.length)} rows · {num(d.fields.length)} columns
                    {d.qc ? ' · QC columns detected (optional cutoff in Filters)' : ''}
                  </p>
                  {d.schema?.some((s) => s.ambiguous || s.overridden) && (
                    <p className="note">
                      Column types:{' '}
                      {d.schema
                        .filter((s) => s.ambiguous || s.overridden)
                        .map(
                          (s) =>
                            s.field +
                            ' (' +
                            (s.overridden ? 'set to ' + s.type : s.reason) +
                            ')',
                        )
                        .join('; ')}
                      .
                    </p>
                  )}
                </>
              )}
              {d.id === 'data' && (
                <p>
                  Patient 4, baseline lesional skin. The analysis follows the original R workflow
                  and includes 10 antibody tags alongside 36,601 RNA features.{' '}
                  <Link href={geo + 'GSM7120461'}>GSM7120461</Link>
                </p>
              )}
              <div className="actions">
                <button className="btn" onClick={() => choose(d)}>
                  Open in studio <ArrowRight />
                </button>
                {d.base && (
                  <a download href={d.base + '/cells.csv'}>
                    Download cell table
                  </a>
                )}
              </div>
            </article>
          ))}
          {paper.id === 'study' && (
            <article>
              <h3>
                <FileText />
                Article source data
              </h3>
              <p>
                35 selectable views from 23 worksheets. The cohort, independent validation studies
                and experimental measurements are separate from the P4 reanalysis.
              </p>
              <button className="btn" onClick={() => go('Paper overview')}>
                Browse figures
              </button>
              <Credit />
            </article>
          )}
        </>
      ) : (
        <>
          <h2>Working with figures</h2>
          <p>
            Choose the plot type at the top of the chart. Switch between Plot, Table and Statistics.
            Select groups using the colored checkboxes. Hover over points to inspect individual
            values. Drag a scatter plot to pan and use the zoom buttons to inspect a region.
          </p>
          <Fold name="Reproduce the two P4 plots">
            <p>
              Open the psoriasis study and select P4 in Datasets. For the original colors choose
              UMAP and the Seurat palette. For the first screenshot choose Cell quality. Blue
              denotes cells at or below 20% mitochondrial counts. Orange denotes excluded
              candidates. The dashed red line is the adjustable cutoff.
            </p>
            <p>
              The original run counted all 36,611 features, including 10 antibody tags. From
              2,002,322 barcodes, 11,516 fell between 300 and 4,000 detected features. After
              removing 414 above the cutoff, 11,102 remained. Cluster numbers identify computational
              groups. Marker expression can help evaluate their identities.
            </p>
          </Fold>
          <Fold name="Seurat and gene expression">
            <p>
              The P4 run uses Seurat 5.1.0. LogNormalize computes ln(1 + 10,000 × feature count /
              total counts per cell). We selected 2,000 variable features, scaled them, ran PCA with
              30 components and used PCs 1–20 to build neighbors, run Louvain at resolution 0.4 and
              fit UMAP with seed 42. Zero counts can reflect limited detection.
            </p>
            <p>
              View filters retain the fitted coordinates. The local edition, which runs on a computer,
              can refit from raw 10x data. The article also assessed doublets and integrated multiple samples. The
              single-sample run does neither.
            </p>
          </Fold>
          <Fold name="Statistics and interpretation">
            <p>
              Box plots show the median, quartiles and full range. Mean bars can include one sample
              SD and individual observations. Composition bars retain the source percentages when
              categories are hidden. Blank cells are missing. SD requires at least two measured
              values. Summary statistics use the displayed groups.
            </p>
            <p>
              Patient-labeled trajectories support paired t-tests and one-factor repeated-measures
              ANOVA. Select conditions in the sidebar. These are exploratory tests without
              multiplicity or sphericity corrections. A non-lesional baseline is a reference
              condition. The authors’ analyses are listed with each panel. Replotting does not
              recalculate their adjusted tests. This tool does not perform deconvolution or
              differential expression inference.
            </p>
          </Fold>
          <Fold name="Import and export">
            <p>
              Table uploads accept one header row, including a selected Excel sheet. Identifier
              columns keep exact text, and ambiguous column assumptions can be reviewed before
              import. Custom tables display all observations with valid plot coordinates until you
              enable QC or feature filters; when a QC cutoff is active, rows with missing QC values
              are excluded rather than treated as passing. Use numeric values for measures and up to
              100 distinct values for categories. The local edition, which runs on a computer,
              processes matching human 10x files with Seurat. Closing its server removes the temporary analysis directory. Export
              results early. Temporary files may expire after four hours of inactivity or when more
              samples are imported. Download the cell table to save the embedding and selected
              markers.
            </p>
            <p>
              Paper imports extract text, topics and caption previews locally. Scanned PDFs need
              OCR. Supply the underlying data and choose a compatible plot. The article alone cannot
              recover measurements or automatically duplicate arbitrary graphics. Export the plot as
              SVG or 3,200-pixel PNG. CSV exports reflect the studio filters and selected columns,
              independent of table pagination and quick search.
            </p>
          </Fold>
          <Credit />
          <p className="note">
            <Link href="https://github.com/noyara3/cellscope">Source and local edition</Link> ·{' '}
            <Link href="notices.txt">Software credits</Link>
          </p>
        </>
      )}
    </div>
  )
}
