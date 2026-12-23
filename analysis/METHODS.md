# Reproducing the P4 V1 L views

These files cover GEO sample [GSM7120461](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSM7120461). They follow the R analysis used for the two supplied plots. One sample cannot establish change over treatment. The numeric cluster IDs describe this reanalysis and carry no assigned cell type.

## Feature types matter

The original workflow loaded all 36,611 rows together. They comprise 36,601 gene expression features and 10 antibody capture tags (AHH1–AHH10, TotalSeqB). To reproduce the supplied plots, the bundled analysis includes those tags in detected-feature counts, the denominator for mitochondrial percentage and normalization. The reference labels follow the original R plot. Among 27,104 features detected in retained cells, 27,095 are gene expression features and nine are antibody tags. The tags are not RNA markers.

For an RNA-only reanalysis, import the triplet with tag inclusion turned off. With a three-column features file the importer then selects only rows whose third field is ‘Gene Expression’. Two-column files are treated as RNA only. Filtered cell counts, cluster assignments and coordinates can change.

## Run locally

Use R 4.2.2 with Seurat 5.1.0, SeuratObject 5.0.2, uwot 0.2.2, Matrix and jsonlite. The dimensions and versions here refer to the reference run on an Apple silicon Mac. Results, especially UMAP orientation and absolute coordinates, can vary across platforms and package versions.

With the three compressed GEO files in a common directory, pass the common prefix and an empty destination directory.

```sh
Rscript --vanilla reproduce.R "/path/to/GSM7120461_P4_V1_L" ./P4-rebuilt
```

The matrix, barcode and feature files must respectively end in `.matrix.mtx.gz`, `.barcodes.tsv.gz` and `.features.tsv.gz`. The script reads these files without changing them and writes derived output to the destination. Running it again there overwrites the derived files.

## Analysis

1. Read the raw 10x matrix with Seurat ReadMtx. Of 2,002,322 barcode columns and 36,611 features, keep 11,516 columns with 300 to 4,000 detected features inclusive. A detected feature has at least one UMI. The raw barcode count includes empty droplets.
2. For the QC plot use the number of detected features on x and the percentage of UMIs mapped to genes beginning with `MT-` on y. Draw the reference line at 20%. Keep equality. The resulting embedding uses 11,102 cells, excluding 414 above the cutoff.
3. Normalize counts per cell with Seurat LogNormalize. Each value is the natural log of one plus 10,000 times the feature’s UMI count divided by the cell's total UMI count. Identify 2,000 variable genes by VST and center and scale them.
4. Run PCA with 30 components, seed 42. Use components 1 through 20 for the shared nearest-neighbor graph and UMAP. FindNeighbors uses Annoy with 50 trees, k of 20 and SNN pruning at 1/15. FindClusters uses Louvain at resolution 0.4 with random seed 0, 10 starts and 10 iterations. The original analysis reported 17 communities and maximum modularity of 0.9418.
5. Compute the two-dimensional UMAP with uwot, cosine distance, 30 neighbors, minimum distance 0.3, spread 1 and seed 42. The embedding is fixed. Changing filters on the displayed data does not recompute cluster assignments or coordinates.

## Interpreting output

- `cells.csv` contains one row per barcode in the gene window. `nFeature_RNA` counts detected features. `nCount_RNA` is total UMI count. `percent.mt` is on a 0–100 scale. `UMAP_1`, `UMAP_2`, `cluster` and selected expression fields are blank for the 414 excluded observations. Blank is different from measured zero.
- `expression/index.json` lists features with nonzero values in at least one retained cell, chunk filenames and genes with no observed counts in any retained cell (`zeroGenes`). A gene in neither list is absent from the assay. No observed counts do not prove biological absence.
- `expression/*.f32.gz` stores gzip-compressed, little-endian 32-bit floats. For a zero-based index `i` into `genes`, load `files[Math.floor(i / chunkSize)]`. Starting at float offset `(i % chunkSize) * cells`, read `cells` values in CSV order, skipping rows with a blank cluster. Use the index's actual gene count to handle the shorter final chunk.
- `sessionInfo.txt` reports the R environment.

## Source checksums

| Input suffix | SHA-256 |
| --- | --- |
| .barcodes.tsv.gz | 0e8b740ceed656ea04e93a82009875351d92c0a8bb94507a23b374a528c049db |
| .features.tsv.gz | b002e49db205e104d7514b173de2136052f717f2682f90c7d938bba6f2cce34f |
| .matrix.mtx.gz | 064118249fe4a12ee3d5f81d7c3630cda9053b0ce0c1ef7f56dec34c35997f2a |
