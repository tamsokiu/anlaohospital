import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import type { PrescriptionPaperSize } from '../components/PrescriptionPrintView';

export interface ExportPrescriptionPdfOptions {
  paperSize?: PrescriptionPaperSize;
}

/**
 * Exports an official Ministry of Health prescription DOM container (A4 or A5 portrait)
 * to a razor-sharp PDF file.
 * Strips all external/inline Tailwind v4 stylesheets in the html2canvas clone and injects
 * self-contained pure-hex CSS so oklch()/oklab()/color-mix() never break PDF export in dev or production.
 */
export async function exportPrescriptionElementToPdf(
  element: HTMLElement,
  prescriptionCode: string,
  options?: ExportPrescriptionPdfOptions
): Promise<void> {
  const detectedSize: PrescriptionPaperSize =
    options?.paperSize || (element.dataset.paperSize === 'a5' ? 'a5' : 'a4');
  const isA5 = detectedSize === 'a5';

  const targetWidthPx = isA5 ? 559 : 794;
  const targetMinHeightPx = isA5 ? 794 : 1123;

  const safeFileCode = (prescriptionCode || 'don-thuoc')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');

  const canvas = await html2canvas(element, {
    scale: 2.5,
    useCORS: true,
    backgroundColor: '#ffffff',
    logging: false,
    scrollX: 0,
    scrollY: 0,
    width: targetWidthPx,
    windowWidth: targetWidthPx,
    onclone: (clonedDoc) => {
      // Remove ALL stylesheets (both inline <style> in dev and bundled <link> in prod)
      // so html2canvas never encounters Tailwind v4 oklch()/oklab()/color-mix() rules.
      const styleNodes = clonedDoc.querySelectorAll('style, link[rel="stylesheet"]');
      styleNodes.forEach((node) => node.remove());

      const pdfStyle = clonedDoc.createElement('style');
      pdfStyle.textContent = `
        * {
          box-sizing: border-box;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        html, body {
          margin: 0 !important;
          padding: 0 !important;
          background: #ffffff !important;
          color: #000000 !important;
          font-family: 'Times New Roman', Times, Georgia, serif !important;
        }
        .no-print {
          display: none !important;
        }
        .a4-rx-viewport {
          overflow: visible !important;
          padding: 0 !important;
          margin: 0 !important;
          background: #ffffff !important;
        }
        .a4-rx-sheet {
          width: ${targetWidthPx}px !important;
          min-height: ${targetMinHeightPx}px !important;
          margin: 0 !important;
          padding: ${isA5 ? '28px 30px 32px 30px' : '42px 46px 46px 46px'} !important;
          border: none !important;
          box-shadow: none !important;
          background: #ffffff !important;
          color: #000000 !important;
          font-family: 'Times New Roman', Times, Georgia, serif !important;
          font-size: ${isA5 ? '11.5px' : '13px'} !important;
          line-height: ${isA5 ? '1.45' : '1.52'} !important;
        }
        .a4-rx-header {
          display: flex !important;
          justify-content: space-between !important;
          align-items: flex-start !important;
          gap: ${isA5 ? '10px' : '16px'} !important;
          padding-bottom: ${isA5 ? '8px' : '10px'} !important;
          border-bottom: 1.5px solid #000000 !important;
        }
        .a4-rx-title {
          text-align: center !important;
          font-size: ${isA5 ? '18px' : '22px'} !important;
          font-weight: 700 !important;
          letter-spacing: 1.4px !important;
          margin: 0 !important;
          color: #000000 !important;
          font-family: 'Times New Roman', Times, Georgia, serif !important;
        }
        .a4-rx-grid-2 {
          display: flex !important;
          justify-content: space-between !important;
          gap: ${isA5 ? '8px' : '14px'} !important;
          flex-wrap: wrap !important;
        }
        .a4-rx-section-title {
          font-weight: 700 !important;
          color: #000000 !important;
        }
        .a4-rx-table {
          width: 100% !important;
          border-collapse: collapse !important;
          table-layout: fixed !important;
          margin-top: 6px !important;
        }
        .a4-rx-table th,
        .a4-rx-table td {
          border: 1px solid #000000 !important;
          padding: ${isA5 ? '4px 5px' : '6px 7px'} !important;
          vertical-align: top !important;
          word-break: break-word !important;
          overflow-wrap: anywhere !important;
          font-size: ${isA5 ? '10.5px' : '12px'} !important;
          line-height: 1.4 !important;
          color: #000000 !important;
        }
        .a4-rx-table th {
          background-color: #f3f4f6 !important;
          font-weight: 700 !important;
          text-align: center !important;
          vertical-align: middle !important;
        }
        .a4-rx-footer {
          display: flex !important;
          justify-content: space-between !important;
          align-items: flex-start !important;
          gap: ${isA5 ? '14px' : '24px'} !important;
        }
      `;
      clonedDoc.head.appendChild(pdfStyle);
    },
  });

  const imgData = canvas.toDataURL('image/png', 1.0);
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: detectedSize,
    compress: true,
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const imgWidth = pageWidth;
  const imgHeight = (canvas.height * imgWidth) / canvas.width;

  let heightLeft = imgHeight;
  let position = 0;

  pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight, undefined, 'FAST');
  heightLeft -= pageHeight;

  while (heightLeft > 2) {
    position = heightLeft - imgHeight;
    pdf.addPage();
    pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight, undefined, 'FAST');
    heightLeft -= pageHeight;
  }

  const suffix = isA5 ? '_A5' : '';
  pdf.save(`Don_Thuoc_${safeFileCode}${suffix}.pdf`);
}
