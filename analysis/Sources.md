# Figure data and reading list

The numeric views adapt the [Source Data workbook](https://pmc-oa-opendata.s3.amazonaws.com/PMC10828502.1/41467_2024_44994_MOESM4_ESM.xlsx) from Francis L et al., [Single-cell analysis of psoriasis resolution demonstrates an inflammatory fibroblast state targeted by IL-23 blockade](https://doi.org/10.1038/s41467-024-44994-w), *Nature Communications* 15, 913 (2024). © The Authors 2024. Reused under [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). The [supplementary figures and tables](https://pmc-oa-opendata.s3.amazonaws.com/PMC10828502.1/41467_2024_44994_MOESM1_ESM.pdf) provide additional context for the units and methods.

The [GEO study](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE228421) is a separate deposit. Its [file list](https://ftp.ncbi.nlm.nih.gov/geo/series/GSE228nnn/GSE228421/suppl/filelist.txt) contains count matrices, barcodes and feature names for 20 samples. The journal workbook does not contain cell-by-cell UMAP coordinates, images of tissue or differential expression matrices for every panel. Independently calculated embeddings can differ from the original study.

## Data preparation

The 23 worksheets were reorganized into 35 selectable views in `panels.json`. Groups appear in lesion time order, followed by the non-lesional reference where relevant. Headers were standardized for display. The original percentages, scores and other measurements are unchanged. The two views for Figure 1B represent raw PASI and percent of baseline PASI. The latter measures the percentage remaining.

- A series in a patient line plot corresponds to a workbook patient ID or, for 6D, the same row across conditions. L denotes lesional skin and NL denotes non-lesional skin. NL is a reference sample taken at baseline.
- A bar view retains the rows of the original worksheet. A shared row number alone does not establish pairing or indicate an individual patient. Missing entries remain null and zeroes are real measurements.
- Composition panels show pooled percentages. These can differ from a simple average of patient percentages. Each full group in the eight composition panels sums to 100% within numerical precision.
- The ranked regulon view retains 142 specificity scores in the original rank order. Pseudotimes for 8,137 fibroblasts are grouped by cell label and ordered by median. The units of pseudotime do not correspond to days of treatment.
- Method names identify analyses reported by the original authors. Replotting a subset does not repeat those analyses.

### Differences between the workbook and captions

| Panel | Workbook values | Caption |
|---|---|---|
| 6A | 19 non-lesional baseline values | 20 patients in this group. GEO GSE51440 also lists 20, so the workbook has one fewer |
| 6B | 7 placebo pairs and 6 ixekizumab pairs | 6 placebo and 7 ixekizumab patients. The printed plot and GEO GSE31652 agree with the workbook, so the caption appears to have the counts swapped |
| S6C | 7 healthy, 14 lesional and 9 non-lesional measurements | 3, 7 and 7 subjects, respectively. The printed plot shows one point per subject |

The extraction preserves the source workbook and flags these differences. The measurements in S6C cannot be assigned to subjects from the workbook alone. They may be replicate sections averaged for the printed plot. That explanation is an inference.

### Difference between the workbook and the printed Figure 6D

The points in the article PDF were measured at 600 dpi against the printed axis. The other point plots measured the same way (5C lesional time points, 6A, 6B and 6C) match the workbook within about 0.4 units. Figure 6D does not.

| Condition | Workbook (%) | Printed plot, measured (%) |
|---|---|---|
| L Day 0 | 89.0, 75.7, 58.6 | 85.6, 76.4, 58.6 |
| L Day 14 | 73.8, 53.6, 50.4 | 73.8, 60.7, 50.4 |
| NL Day 0 | 26.9, 14.6, 4.9 | 25.0, 15.7, 4.8 |

The workbook means are 74.5, 59.3 and 15.5. The printed points average about 73.5, 61.6 and 15.2. The direction of change is the same. CellScope shows the workbook values. Only the authors can explain the difference.

## Reproducibility

The bundled `docs/data/source.xlsx` is the original `41467_2024_44994_MOESM4_ESM.xlsx`. Run `python3 extract.py` with Python 3 and openpyxl installed. The script checks that all 9,124 numeric workbook entries are accounted for once, including the 142 rank values. Each view includes its original sheet and range. The SHA-256 digest of the workbook used was `3800da392ba6a3e3c5507fce982174cea266613fe368f8b9324d6c93d8886475`.

The seven related papers were selected for their links to inflammatory skin biology, IL-36 genetics, spatial analysis and longitudinal IL-23 research. Their titles and publication data were checked against Crossref. Each accompanying note explains the connection to the study in original wording.
