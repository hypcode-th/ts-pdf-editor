// pdfjs-dist v4+ ships as ESM only. This library compiles to CommonJS, so pdfjs
// must be pulled in with a dynamic import() at runtime. A plain import() would be
// downleveled by TypeScript's CommonJS emit into require(), which throws
// ERR_REQUIRE_ESM against an ESM-only package, so we hide the import behind a
// Function constructor to keep it a real dynamic import in the emitted output.
const importESModule = new Function('specifier', 'return import(specifier)') as (specifier: string) => Promise<any>;

const PDFJS_MODULE = 'pdfjs-dist/legacy/build/pdf.mjs';
// In the browser the worker runs as a real Web Worker and needs a fetchable URL.
const BROWSER_WORKER_SRC = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69/legacy/build/pdf.worker.min.mjs';
// In Node the worker is imported on the main thread, so it must be a specifier
// Node's ESM loader can resolve (an https URL cannot be imported by Node).
const NODE_WORKER_SRC = 'pdfjs-dist/legacy/build/pdf.worker.min.mjs';

const isBrowser = (): boolean => typeof window !== 'undefined' && typeof document !== 'undefined';

const resolveWorkerSrc = (): string => {
  const envSrc = typeof process !== 'undefined' && process.env ? process.env.PDFJS_WORKER_SRC : undefined;
  if (envSrc) return envSrc;
  return isBrowser() ? BROWSER_WORKER_SRC : NODE_WORKER_SRC;
};

export class PDFRenderingContext {
  private pdfInstance: any;

  private static pdfJSPromise: Promise<any> | undefined;

  /**
   * Supply the pdfjs-dist module directly. Because pdfjs-dist v4 is ESM-only, a
   * bundler (e.g. webpack in a browser app) resolves `import('pdfjs-dist')` far
   * more reliably than this library's runtime dynamic import of a bare specifier.
   * Browser hosts should call this once at startup with their bundled module.
   */
  public static setPdfJS(pdfJS: any): void {
    if (pdfJS && pdfJS.GlobalWorkerOptions) {
      pdfJS.GlobalWorkerOptions.workerSrc = resolveWorkerSrc();
    }
    PDFRenderingContext.pdfJSPromise = Promise.resolve(pdfJS);
  }

  private static async loadPdfJS(): Promise<any> {
    if (!PDFRenderingContext.pdfJSPromise) {
      PDFRenderingContext.pdfJSPromise = importESModule(PDFJS_MODULE).then((pdfJS: any) => {
        pdfJS.GlobalWorkerOptions.workerSrc = resolveWorkerSrc();
        return pdfJS;
      });
    }
    return PDFRenderingContext.pdfJSPromise;
  }

  private constructor(pdfInstance: any) {
    this.pdfInstance = pdfInstance;
  }

  public static create = async (src: string | Uint8Array | ArrayBuffer): Promise<PDFRenderingContext> => {
    const pdfJS = await PDFRenderingContext.loadPdfJS();
    // isEvalSupported: false hardens against malicious-PDF code execution (CVE-2024-4367)
    // and is safe for standard rendering.
    const task = pdfJS.getDocument({ data: src, isEvalSupported: false });
    const promise = new Promise<PDFRenderingContext>((resolve, reject) => {
      task.promise.then(
        (pdf: any) => {
          resolve(new PDFRenderingContext(pdf));
        },
        (reason: any) => {
          // console.error(reason)
          reject(reason);
        },
      );
    });
    return await promise;
  };

  public getPDFInstance(): any {
    return this.pdfInstance;
  }

  public destroy() {
    this.pdfInstance.destroy();
    this.pdfInstance = undefined;
  }

  public async getPage(idx: number): Promise<any> {
    const promise = new Promise<PDFRenderingContext>((resolve, reject) => {
      this.pdfInstance!.getPage(idx + 1).then(
        (page: any) => {
          resolve(page);
        },
        (reason: any) => {
          // console.error(reason)
          reject(reason);
        },
      );
    });
    return await promise;
  }

  public async renderPage(idx: number, canvas: HTMLCanvasElement, scale?: number) {
    if (!canvas) return;
    const page = await this.getPage(idx);
    const viewport = page.getViewport({ scale });
    const context = canvas.getContext('2d');
    canvas.height = Math.floor(viewport.height);
    canvas.width = Math.floor(viewport.width);
    canvas.style.height = Math.floor(viewport.height) + 'px';
    canvas.style.width = Math.floor(viewport.width) + 'px';
    const promise = new Promise((resolve, reject) => {
      page
        .render({
          canvasContext: context,
          viewport,
        })
        .promise.then(() => {
          resolve(null);
        })
        .catch((err: any) => {
          reject(err);
        });
    });
    await promise;
  }
}
