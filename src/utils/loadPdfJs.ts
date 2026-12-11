let pdfJsLoadPromise: Promise<any> | null = null;

declare global {
  interface Window {
    pdfjsLib?: any;
  }
}

/**
 * Dynamically loads PDF.js only when needed (e.g. Certificates page),
 * keeping initial mobile page load free of blocking external scripts.
 */
export function loadPdfJs(): Promise<any> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window is not available'));
  }

  if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    return Promise.resolve(window.pdfjsLib);
  }

  if (pdfJsLoadPromise) {
    return pdfJsLoadPromise;
  }

  pdfJsLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-pdfjs-cdn="true"]');
    if (existing) {
      if (existing.dataset.failed === 'true' || (existing.dataset.loaded === 'true' && !window.pdfjsLib)) {
        existing.remove();
      } else {
        const onLoad = () => {
          cleanup();
          if (window.pdfjsLib) {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc =
              'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
            resolve(window.pdfjsLib);
          } else {
            pdfJsLoadPromise = null;
            reject(new Error('PDF.js loaded without global export'));
          }
        };
        const onError = () => {
          cleanup();
          existing.dataset.failed = 'true';
          existing.remove();
          pdfJsLoadPromise = null;
          reject(new Error('Failed to load PDF.js'));
        };
        const timeoutId = window.setTimeout(onError, 12000);
        const cleanup = () => {
          window.clearTimeout(timeoutId);
          existing.removeEventListener('load', onLoad);
          existing.removeEventListener('error', onError);
        };
        existing.addEventListener('load', onLoad);
        existing.addEventListener('error', onError);
        return;
      }
    }

    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    script.integrity = 'sha512-q+4liFwdPC/bNdhUpZx6aXDx/h77yEQtn4I1slHydcbZK34nLaR3cAeYSJshoxIOq3mjEf7xJE8YWIUHMn+oCQ==';
    script.crossOrigin = 'anonymous';
    script.async = true;
    script.dataset.pdfjsCdn = 'true';
    const timeoutId = window.setTimeout(() => {
      script.dataset.failed = 'true';
      script.remove();
      pdfJsLoadPromise = null;
      reject(new Error('Timed out loading PDF.js'));
    }, 12000);
    script.onload = () => {
      window.clearTimeout(timeoutId);
      script.dataset.loaded = 'true';
      if (window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        resolve(window.pdfjsLib);
      } else {
        script.remove();
        pdfJsLoadPromise = null;
        reject(new Error('PDF.js loaded without global export'));
      }
    };
    script.onerror = () => {
      window.clearTimeout(timeoutId);
      script.dataset.failed = 'true';
      script.remove();
      pdfJsLoadPromise = null;
      reject(new Error('Failed to load PDF.js'));
    };
    document.head.appendChild(script);
  });

  return pdfJsLoadPromise;
}
