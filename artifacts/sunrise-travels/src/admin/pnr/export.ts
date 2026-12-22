/**
 * PDF, image and print export for the itinerary document. Everything runs in
 * the browser: the document is drawn to a canvas and handed straight to the
 * download, so no itinerary data leaves the agent's computer.
 */
import { toCanvas } from "html-to-image";
import { jsPDF } from "jspdf";

const PAGE_WIDTH_MM = 210;
const PAGE_HEIGHT_MM = 297;
const PAGE_MARGIN_MM = 12;
const PIXEL_RATIO = 2;

let fontCss: Promise<string> | null = null;

async function toDataUrl(url: string) {
  const response = await fetch(url);
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * The site's Google Fonts, inlined so the export keeps its typography. Reading
 * the stylesheet ourselves avoids the browser's cross-origin stylesheet errors.
 */
function embeddedFonts() {
  if (fontCss) return fontCss;
  fontCss = (async () => {
    const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href*="fonts.googleapis.com"]'));
    const parts: string[] = [];
    for (const link of links) {
      const css = await (await fetch(link.href)).text();
      const blocks = css.split(/(?=\/\*\s*[a-z-]+\s*\*\/)/).filter(block => /\/\*\s*latin\s*\*\//.test(block));
      for (const block of blocks) {
        let output = block;
        const urls = Array.from(new Set(Array.from(block.matchAll(/url\((https:[^)]+)\)/g), match => match[1])));
        for (const url of urls) output = output.split(url).join(await toDataUrl(url));
        parts.push(output);
      }
    }
    return parts.join("\n");
  })().catch(() => {
    fontCss = null;
    return "";
  });
  return fontCss;
}

async function render(node: HTMLElement) {
  await document.fonts?.ready;
  return toCanvas(node, {
    pixelRatio: PIXEL_RATIO,
    backgroundColor: "#ffffff",
    fontEmbedCSS: await embeddedFonts(),
    width: node.offsetWidth,
    height: node.offsetHeight,
    style: { transform: "none", margin: "0" },
  });
}

function download(url: string, filename: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export async function downloadImage(node: HTMLElement, filename: string) {
  const canvas = await render(node);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not create the image.");
  const url = URL.createObjectURL(blob);
  download(url, filename);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Top offset of an element inside the document, ignoring any preview scaling. */
function offsetWithin(element: HTMLElement, root: HTMLElement) {
  let top = 0;
  let current: HTMLElement | null = element;
  while (current && current !== root) {
    top += current.offsetTop;
    const parent = current.offsetParent as HTMLElement | null;
    if (!parent || !root.contains(parent) && parent !== root) break;
    current = parent;
  }
  return top;
}

/**
 * Places for page breaks, in document pixels: the top and bottom of every
 * block, so a flight card is never cut in half.
 */
function breakPoints(root: HTMLElement) {
  const points = new Set<number>([0, root.offsetHeight]);
  root.querySelectorAll<HTMLElement>("[data-block]").forEach(block => {
    const top = offsetWithin(block, root);
    points.add(top);
    points.add(top + block.offsetHeight);
  });
  return [...points].sort((a, b) => a - b);
}

export async function downloadPdf(node: HTMLElement, filename: string) {
  const canvas = await render(node);
  const scale = canvas.width / node.offsetWidth;
  const points = breakPoints(node);
  const total = node.offsetHeight;
  const mmPerPx = PAGE_WIDTH_MM / node.offsetWidth;
  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });

  let start = 0;
  let page = 0;
  while (start < total - 1) {
    const topMargin = page === 0 ? 0 : PAGE_MARGIN_MM;
    const available = (PAGE_HEIGHT_MM - topMargin - PAGE_MARGIN_MM) / mmPerPx;
    const limit = start + available;
    let end = limit >= total ? total : Math.max(...points.filter(point => point > start + 40 && point <= limit), 0);
    if (end <= start) end = Math.min(limit, total);

    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = Math.ceil((end - start) * scale);
    const context = slice.getContext("2d");
    if (!context) throw new Error("Could not create the PDF.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, slice.width, slice.height);
    context.drawImage(canvas, 0, Math.floor(start * scale), canvas.width, slice.height, 0, 0, canvas.width, slice.height);

    if (page > 0) pdf.addPage();
    pdf.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", 0, topMargin, PAGE_WIDTH_MM, (end - start) * mmPerPx, undefined, "FAST");
    start = end;
    page += 1;
  }
  pdf.save(filename);
}

export function printDocument() {
  window.print();
}
