#!/usr/bin/env Rscript
# Recreate the GSM7120461 quality and UMAP views from the local R analysis.
# Run with Rscript --vanilla reproduce.R /path/to/GSM7120461_P4_V1_L /output/directory
# Expected input suffixes are .matrix.mtx.gz, .barcodes.tsv.gz and .features.tsv.gz.
# All input features, including the 10 Antibody Capture tags, count towards QC and normalization.
# This matches the original sample analysis. For RNA-only imports use the app with tags disabled.
args <- commandArgs(trailingOnly = TRUE)
if (length(args) != 2L) stop("Supply a 10x file prefix and an output directory.")
prefix <- path.expand(args[1L])
out <- path.expand(args[2L])
dir.create(out, recursive=TRUE, showWarnings=FALSE)
library(Seurat)
library(Matrix)
library(jsonlite)
paths <- paste0(prefix,c(".barcodes.tsv.gz",".features.tsv.gz",".matrix.mtx.gz"))
stopifnot(all(file.exists(paths)))
message("Reading 10x triplet")
counts <- ReadMtx(mtx = paths[3L], cells = paths[1L], features = paths[2L])
raw_dims <- dim(counts)
featureTable <- read.delim(paths[2],header=FALSE,quote="",comment.char="",colClasses="character")
rna <- if(ncol(featureTable)==2L) rep(TRUE,nrow(featureTable)) else featureTable[,3]=="Gene Expression"
message("Input dimensions ", paste(raw_dims,collapse=" x "))
genes <- Matrix::colSums(counts > 0)
keep <- genes >= 300 & genes <= 4000
skin <- CreateSeuratObject(counts[,keep])
rm(counts, genes, keep)
invisible(gc())
mt <- PercentageFeatureSet(skin, pattern = "^MT-")
meta <- data.frame(barcode=colnames(skin), nFeature_RNA=skin$nFeature_RNA,
                   nCount_RNA=skin$nCount_RNA, percent.mt=mt,
                   UMAP_1=NA_real_, UMAP_2=NA_real_, cluster=NA_character_,
                   stringsAsFactors=FALSE)
message("Cells in gene window ",nrow(meta),", cells passing mt filter ",sum(mt<=20))
s <- skin[,which(mt <= 20)]
rm(skin)
invisible(gc())
s <- NormalizeData(s)
s <- FindVariableFeatures(s)
s <- ScaleData(s)
s <- RunPCA(s,npcs=30)
s <- FindNeighbors(s,dims=1:20)
s <- FindClusters(s,resolution=0.4)
s <- RunUMAP(s,dims=1:20)
idx <- which(mt <= 20)
stopifnot(identical(colnames(s),meta$barcode[idx]),identical(rownames(Embeddings(s,"umap")),colnames(s)))
meta$UMAP_1[idx] <- Embeddings(s,"umap")[,1L]
meta$UMAP_2[idx] <- Embeddings(s,"umap")[,2L]
meta$cluster[idx] <- as.character(Idents(s))
logMatrix <- LayerData(s,assay="RNA",layer="data")
stopifnot(identical(colnames(logMatrix),meta$barcode[idx]))
genesOfInterest <- c(
 "WNT5A","IL24","IL36G","IL36A","IL36B","IL36RN","CXCL8","IL17A","IL23A","TNF","IL17F","COL1A1",
 "IL17RA","IL17RC","IL17C","IL1B","IL1RL2","IL23R","IL19","IL22","IL6","IFNG","IL20RA","IL20RB",
 "CCL2","CCL19","CCL20","CXCL1","CXCL2","CXCL3","CXCL12","CXCL13","S100A7","S100A8","S100A9","DEFB4A",
 "COL1A2","COL3A1","DCN","LUM","FAP","VIM","SFRP2","COMP","PDGFRA","DPP4","KRT5","KRT10",
 "KRT14","KRT16","KRT17","MKI67","PTPRC","CD3D","CD4","CD8A","CD68","PECAM1","TPSAB1","PMEL",
 "HLA-DRA","CD1C","LYZ","TAGLN","ACTA2","RGS5","VWF","DCT","KRT1","KRT15","IL13","IL31")
message("Genes absent from input: ",paste(setdiff(genesOfInterest,rownames(logMatrix)),collapse=", "))
for (g in intersect(genesOfInterest,rownames(logMatrix))) {
  vals <- rep(NA_real_,nrow(meta))
  vals[idx] <- as.numeric(logMatrix[g,])
  meta[[g]] <- vals
}
write.csv(meta,file.path(out,"cells.csv"),row.names=FALSE,na="",quote=FALSE)
print(table(meta$cluster))
print(aggregate(meta[idx,c("UMAP_1","UMAP_2")],list(meta$cluster[idx]),median))
capture.output(sessionInfo(),file=file.path(out,"sessionInfo.txt"))

# Each file stores consecutive genes. For each gene, store the vector of log-normalized
# RNA expression in the order of the rows in cells.csv with nonblank cluster.
dirE <- file.path(out,"expression")
dir.create(dirE,recursive=TRUE,showWarnings=FALSE)
keepGene <- Matrix::rowSums(logMatrix) > 0
geneNames <- sort(rownames(logMatrix)[keepGene],method="radix")
zeroNames <- sort(rownames(logMatrix)[!keepGene],method="radix")
k <- 200L
files <- sprintf("%03d.f32.gz",seq_len(ceiling(length(geneNames)/k))-1L)
for (i in seq_along(files)) {
  positions <- seq.int(1L+(i-1L)*k,min(length(geneNames),i*k))
  m <- t(as.matrix(logMatrix[geneNames[positions],,drop=FALSE]))
  f <- gzfile(file.path(dirE,files[i]),"wb",compression=3L)
  writeBin(as.numeric(m),f,size=4L,endian="little")
  close(f)
  if (i %% 10L == 0L) message(i," / ",length(files)," chunks written")
}
write_json(list(genes=geneNames,cells=ncol(logMatrix),chunkSize=k,files=I(files),
  zeroGenes=I(zeroNames),features=raw_dims[1L],rawBarcodes=raw_dims[2L],
  rawFeatures=raw_dims[1L],rnaFeatures=sum(rna),nonRnaFeatures=sum(!rna),includeTags=TRUE,
  qcRows=nrow(meta),minGenes=300L,maxGenes=4000L,maxMitoPercent=20L,resolution=0.4,
  assay="RNA",layer="data",normalization="ln(1 + 10000 * feature UMI / total cell UMI)",
  layout="gzip float32 little-endian, gene-major. Row order is cells.csv excluding blank clusters.",
  input=basename(paths),R=R.version.string,Seurat=as.character(packageVersion("Seurat"))),
  file.path(dirE,"index.json"),auto_unbox=TRUE)
