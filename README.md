# CellScope

[Open the interactive study](https://noyara3.github.io/cellscope/)

CellScope lets you explore a single-cell psoriasis dataset alongside published cohort measurements from [Francis et al., Nature Communications 15, 913 (2024)](https://doi.org/10.1038/s41467-024-44994-w). Choose a plot, select clusters or patients, inspect exact measurements and export PNG, SVG or CSV files.

## Where to start

- **Figure studio** opens the reanalysis of [GSM7120461](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSM7120461), a single baseline lesional biopsy from [GSE228421](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE228421). Switch UMAP to **Cell quality** to see why 11,102 of 11,516 candidate barcodes were retained. The 17 cluster labels are computational groups. This sample alone cannot establish treatment effects.
- **Paper overview** includes 35 views derived from 23 source worksheets, two supplementary tables, and marker comparisons for fibroblasts, IL-36 and T cells. Try **Figure 5C** to follow five participants across visits. Exploratory statistics are separate from the authors’ reported tests.
- **Topic map** links tissues, cells and signaling molecules to the study. **Related papers** includes a reading list and optional Europe PMC or PubMed searches.
- **Import** accepts text-based PDF papers, pasted text, titles and processed CSV, TSV and Excel tables. Provide the numeric data to generate plots. Topic extraction uses text matches, which require human review.

## Privacy

The web edition parses your files in the browser. It retrieves the public reference dataset from GitHub Pages. Imported sessions are temporary, so export your results before refreshing. When you choose a literature search, the search terms go to the selected service. Use the local edition for raw 10x files.

## Local edition

[Download the ZIP](https://github.com/noyara3/cellscope/archive/refs/heads/main.zip) and extract it. The built app needs Python 3.9 or newer. Mac users can double-click **Open CellScope.command**. Alternatively, run the command below in the extracted folder and open [the local app](http://127.0.0.1:8765/).

```sh
python3 server.py 8765
```

To process raw human 10x samples, install R with Seurat 5, Matrix, uwot and jsonlite. Select **Import → 10x sample** and choose the matching matrix, barcodes and features files together. The local server only binds to the loopback address. The local importer defaults to RNA only. The built-in P4 reference uses 36,601 RNA features and 10 antibody tags to match the original analysis. See the [reproduction notes](analysis/METHODS.md) for the effects on QC and normalization.

## Data and attribution

See [the data notes](analysis/Sources.md) for the extraction procedure and differences between source worksheets and published captions. The [article](docs/data/Francis-2024.pdf), [supplement](docs/data/Supplement.pdf) and [source workbook](docs/data/source.xlsx) are credited to Francis et al. (2024) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The visualizations and tables have been reformatted. Original third-party credits apply. See the [software notices](docs/notices.txt).

## Building

The compiled site is in `docs/` and publishes from the main branch. Use Node 22.12+ or 24 with pnpm 11 to rebuild. Keep the scientific datasets in `docs/data/`.

```sh
pnpm install --frozen-lockfile
pnpm run build
```
