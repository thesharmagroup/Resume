// Entry for the browser PDF reader: npm run build:pdf (needs esbuild) writes public/vendor/pdftext.mjs
export { extractText, getDocumentProxy } from 'unpdf';
