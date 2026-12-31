#!/usr/bin/env Rscript
# Called by server.py only with a validated, isolated upload directory and parameters.
# Seurat defaults follow the reference analysis in reproduce.R.
args <- commandArgs(trailingOnly=TRUE)
stopifnot(length(args)==7L)
prefix <- "data"
out <- "out"
minGenes <- as.integer(args[1]); maxGenes <- as.integer(args[2])
mtLimit <- as.numeric(args[3]); resolution <- as.numeric(args[4])
includeTags <- args[5]=="1"
expectedNNZ <- as.numeric(args[6]); nFeatures <- as.numeric(args[7])
status <- function(progress, message) {
  writeLines(paste(progress,message,sep="\t"),"progress.tmp")
  file.rename("progress.tmp","progress")
}
fail <- function(reason) {
  writeLines(reason,"error")
  quit(save="no",status=1)
}
dir.create(out,showWarnings=FALSE)
status(10,"Loading R and Seurat")
for (pkg in c("Seurat","Matrix","jsonlite","uwot")) {
  if (!requireNamespace(pkg,quietly=TRUE)) fail(paste("R package missing or unavailable:",pkg))
}
library(Seurat)
library(Matrix)
library(jsonlite)
status(13,"Reading the 10x matrix")
paths <- paste0(prefix,c(".barcodes.tsv.gz",".features.tsv.gz",".matrix.mtx.gz"))
counts <- ReadMtx(mtx=paths[3],cells=paths[1],features=paths[2])
raw_dims <- dim(counts)
if (nrow(counts)!=nFeatures || length(counts@x)!=expectedNNZ ||
    anyNA(counts@x) || min(counts@x)<1 || max(counts@x)>1e8)
  fail("Use a 10x matrix with positive integer counts and no duplicate entries.")
if (anyNA(colnames(counts)) || anyDuplicated(colnames(counts)) || !all(grepl("^[A-Za-z0-9][A-Za-z0-9._:-]*$",colnames(counts))))
  fail("Provide unique cell barcode IDs using letters, digits, underscores, periods, hyphens or colons.")
features <- read.delim(paths[2],header=FALSE,quote="",comment.char="",colClasses="character")
rna <- if(ncol(features)==2L) rep(TRUE,nrow(features)) else features[,3]=="Gene Expression"
if (anyNA(rna) || length(rna)!=nFeatures || sum(rna)<31L) fail("Select a dataset with human Gene Expression features.")
if (!any(grepl("^MT-",rownames(counts)[rna]))) fail("No human MT- gene symbols were found in features.tsv.")
if (!includeTags && any(!rna)) counts <- counts[rna,,drop=FALSE]
status(32,"Counting genes and checking cell quality")
genes <- Matrix::colSums(counts>0)
keep <- genes>=minGenes & genes<=maxGenes
if (sum(keep)<50) fail("Fewer than 50 cells pass the gene limits. Check the input and gene limits.")
if (sum(keep)>25000) fail("More than 25,000 cells pass the gene limits. Use one smaller sample or tighter limits.")
skin <- CreateSeuratObject(counts[,keep])
rm(counts,genes,keep)
invisible(gc())
mt <- PercentageFeatureSet(skin, pattern="^MT-")
meta <- data.frame(barcode=colnames(skin),nFeature_RNA=skin$nFeature_RNA,
                   nCount_RNA=skin$nCount_RNA,percent.mt=mt,
                   UMAP_1=NA_real_,UMAP_2=NA_real_,cluster=NA_character_,
                   stringsAsFactors=FALSE)
idx <- which(mt<=mtLimit)
if (length(idx)<50) fail("Fewer than 50 cells pass mitochondrial QC. Check your thresholds.")
if (nrow(skin)*as.double(length(idx))>1.2e9) fail("The retained matrix is too large. Use fewer cells or a smaller sample.")
s <- skin[,idx]
rm(skin)
invisible(gc())
status(39,"Normalizing RNA counts and finding variable genes")
s <- NormalizeData(s)
s <- FindVariableFeatures(s)
if (length(VariableFeatures(s))<31) fail("Too few variable genes to run PCA. Use a larger gene-expression dataset.")
status(47,"Scaling variable genes and computing 30 principal components")
s <- ScaleData(s)
s <- RunPCA(s,npcs=30)
status(60,"Building the neighbor graph and finding clusters")
s <- FindNeighbors(s,dims=1:20)
s <- FindClusters(s,resolution=resolution)
status(70,"Computing the UMAP embedding")
s <- RunUMAP(s,dims=1:20)
status(80,"Writing cell quality, coordinates and marker expression")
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
  if (i %% 4L == 0L) status(81L+floor(18*i/length(files)),"Indexing all detected genes")
}
write_json(list(genes=geneNames,cells=ncol(logMatrix),chunkSize=k,files=I(files),
  zeroGenes=I(zeroNames),features=nrow(logMatrix),rawBarcodes=raw_dims[2L],
  rawFeatures=raw_dims[1L],rnaFeatures=sum(rna),nonRnaFeatures=sum(!rna),includeTags=includeTags,
  qcRows=nrow(meta),minGenes=minGenes,maxGenes=maxGenes,maxMitoPercent=mtLimit,resolution=resolution,
  assay="RNA",layer="data",normalization="ln(1 + 10000 * feature UMI / total cell UMI)",
  layout="gzip float32 little-endian, gene-major. Row order is cells.csv excluding blank clusters.",
  input=basename(paths),R=R.version.string,Seurat=as.character(packageVersion("Seurat"))),
  file.path(dirE,"index.json"),auto_unbox=TRUE)
