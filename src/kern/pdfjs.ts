import * as pdfjs from "pdfjs-dist";
import arbeiter from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// Eigene Datei, damit der große PDF-Leser erst beim ersten PDF geladen wird
pdfjs.GlobalWorkerOptions.workerSrc = arbeiter;
export { pdfjs };
