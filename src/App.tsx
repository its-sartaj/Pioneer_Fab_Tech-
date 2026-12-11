import { Component, type ErrorInfo, type ReactNode, useState, useEffect, useRef, useCallback, Suspense, lazy } from 'react';
import { Navbar, PageId } from './components/Navbar';
import { Footer } from './components/Footer';
import { HomePage } from './pages/HomePage';
import { FloatingActions } from './components/FloatingActions';
import { PageSkeleton } from './components/PageSkeleton';
import { useGlobalScrollReveal } from './components/ScrollReveal';
import { smoothScrollTo } from './utils/smoothScroll';
import { pageLoaders, prefetchIdlePages } from './utils/prefetchPages';
import { updatePageSeo } from './utils/seo';

const RELOAD_GUARD_KEY = 'pft_chunk_reload_ts';

const tryAutoRecoverChunkError = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    const lastReload = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) || '0');
    const now = Date.now();
    if (!lastReload || now - lastReload > 15000) {
      window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
      window.location.reload();
      return true;
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
  return false;
};

const lazyWithRetry = <T extends Record<string, any>>(
  loader: () => Promise<T>,
  exportName: keyof T
) =>
  lazy(async () => {
    try {
      const mod = await loader();
      return { default: mod[exportName] };
    } catch (firstErr) {
      try {
        await new Promise((r) => setTimeout(r, 350));
        const mod = await loader();
        return { default: mod[exportName] };
      } catch {
        tryAutoRecoverChunkError();
        throw firstErr;
      }
    }
  });

class RouteErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    tryAutoRecoverChunkError();
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[55vh] flex flex-col items-center justify-center px-4 text-center gap-4">
          <p className="text-slate-700 font-semibold text-base">
            Updated version is loading. Please tap below to refresh this page.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 rounded-lg bg-[#d95800] hover:bg-[#ea6800] text-white font-bold text-sm cursor-pointer transition-colors"
          >
            Reload Page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// Code-split secondary pages for fast mobile initial load with stale-chunk retry
const AboutPage = lazyWithRetry(pageLoaders.about, 'AboutPage');
const ServicesPage = lazyWithRetry(pageLoaders.services, 'ServicesPage');
const ProjectsPage = lazyWithRetry(pageLoaders.projects, 'ProjectsPage');
const GalleryPage = lazyWithRetry(pageLoaders.gallery, 'GalleryPage');
const MaterialSupplyPage = lazyWithRetry(pageLoaders.materials, 'MaterialSupplyPage');
const InfrastructurePage = lazyWithRetry(pageLoaders.infrastructure, 'InfrastructurePage');
const CertificatesPage = lazyWithRetry(pageLoaders.certificates, 'CertificatesPage');
const ContactPage = lazyWithRetry(pageLoaders.contact, 'ContactPage');
const EnquiryPage = lazyWithRetry(pageLoaders.enquiry, 'EnquiryPage');

const VALID_PAGES: PageId[] = [
  'home', 'about', 'services', 'projects', 'gallery', 
  'materials', 'infrastructure', 'certificates', 'contact', 'enquiry'
];

const parseUrlRoute = (): { page: PageId; itemId: string | null } => {
  // Check hash: #projects/proj-mall-01 or #projects
  const rawHash = typeof window !== 'undefined' ? window.location.hash.replace(/^#\/?/, '').trim() : '';
  if (rawHash) {
    const parts = rawHash.split('/');
    const pageCandidate = parts[0].toLowerCase() as PageId;
    const itemCandidate = parts.slice(1).join('/') || null;
    if (VALID_PAGES.includes(pageCandidate)) {
      return { page: pageCandidate, itemId: itemCandidate };
    }
  }

  // Check pathname: /about or /Pioneer_Fab_Tech-/about or /projects/proj-mall-01
  if (typeof window !== 'undefined') {
    const basePath = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
    let pathname = window.location.pathname;
    if (basePath && basePath !== '/' && pathname.startsWith(basePath)) {
      pathname = pathname.slice(basePath.length);
    }
    const rawPath = pathname.replace(/^\/?/, '').trim();
    if (rawPath) {
      const parts = rawPath.split('/');
      const pageCandidate = parts[0].toLowerCase() as PageId;
      const itemCandidate = parts.slice(1).join('/') || null;
      if (VALID_PAGES.includes(pageCandidate)) {
        return { page: pageCandidate, itemId: itemCandidate };
      }
    }
  }

  // Check search params: ?project=proj-mall-01 or ?material=ss-coil
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const qProj = params.get('project');
    if (qProj) return { page: 'projects', itemId: qProj };
    const qMat = params.get('material');
    if (qMat) return { page: 'materials', itemId: qMat };
    const qPage = params.get('page') as PageId;
    const qItem = params.get('item') || params.get('id');
    if (qPage && VALID_PAGES.includes(qPage)) {
      return { page: qPage, itemId: qItem };
    }
  }

  return { page: 'home', itemId: null };
};

export default function App() {
  const initialRoute = parseUrlRoute();
  const [currentPage, setCurrentPage] = useState<PageId>(initialRoute.page);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const [selectedItemTarget, setSelectedItemTarget] = useState<string | null>(initialRoute.itemId);

  // Initialize smooth scroll reveal animations across all pages
  useGlobalScrollReveal(`${currentPage}:${selectedItemTarget || ''}`);

  // Dynamic SEO metadata updates (document.title, description, og, canonical) on route change
  useEffect(() => {
    updatePageSeo(currentPage, selectedItemTarget);
  }, [currentPage, selectedItemTarget]);

  // Idle chunk prefetching
  useEffect(() => {
    return prefetchIdlePages();
  }, []);

  // Sync URL on browser back/forward or direct link entry
  useEffect(() => {
    const onHashOrPop = () => {
      const route = parseUrlRoute();
      setCurrentPage(route.page);
      setSelectedItemTarget(route.itemId);
    };

    window.addEventListener('hashchange', onHashOrPop);
    window.addEventListener('popstate', onHashOrPop);
    return () => {
      window.removeEventListener('hashchange', onHashOrPop);
      window.removeEventListener('popstate', onHashOrPop);
    };
  }, []);

  // Instant page switching with distinct URL routing for every page and project
  const handleNavigate = useCallback((page: PageId, itemId?: string) => {
    setSelectedItemTarget(itemId || null);
    setCurrentPage(page);

    const basePath = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
    const routeSuffix = itemId ? `/${page}/${itemId}` : (page === 'home' ? '/' : `/${page}`);
    const targetPath = basePath && basePath !== '/' ? `${basePath}${routeSuffix}` : routeSuffix;

    const currentFull = window.location.pathname.replace(/\/+$/, '') || '/';
    const normalizedTarget = targetPath.replace(/\/+$/, '') || '/';

    if (currentFull !== normalizedTarget || window.location.hash) {
      window.history.pushState(null, '', targetPath);
    }

    if (!itemId) {
      smoothScrollTo(0, { immediate: true });
    }
  }, []);

  const [isAtBottom, setIsAtBottom] = useState(false);
  const footerSentinelRef = useRef<HTMLDivElement | null>(null);

  // Off-main-thread IntersectionObserver for footer proximity + rAF-throttled scroll top check
  useEffect(() => {
    let rafId: number | null = null;
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const shouldShow = window.scrollY > 400;
        setShowScrollTop((prev) => (prev === shouldShow ? prev : shouldShow));
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    let footerObserver: IntersectionObserver | null = null;
    const sentinel = footerSentinelRef.current;
    if (sentinel && 'IntersectionObserver' in window) {
      footerObserver = new IntersectionObserver(
        (entries) => {
          const nearBottom = entries[0]?.isIntersecting ?? false;
          setIsAtBottom((prev) => (prev === nearBottom ? prev : nearBottom));
        },
        { rootMargin: '0px 0px 220px 0px', threshold: 0 }
      );
      footerObserver.observe(sentinel);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      footerObserver?.disconnect();
    };
  }, [currentPage]);

  const scrollToTop = useCallback(() => {
    smoothScrollTo(0);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-800 relative">
      
      {/* Top Navigation Bar with White background for logo */}
      <Navbar 
        currentPage={currentPage} 
        onNavigate={handleNavigate} 
        onMobileMenuToggle={setIsMobileMenuOpen}
      />

      {/* Main Page Content - Fast, smooth transition with instant loading */}
      <main className="flex-1">
        <div key={currentPage} className="animate-in fade-in">
          <RouteErrorBoundary resetKey={currentPage}>
          <Suspense fallback={<PageSkeleton />}>
            {currentPage === 'home' && <HomePage onNavigate={handleNavigate} />}
            {currentPage === 'about' && <AboutPage onNavigate={handleNavigate} />}
            {currentPage === 'services' && (
              <ServicesPage onNavigate={handleNavigate} selectedItemId={selectedItemTarget} />
            )}
            {currentPage === 'projects' && (
              <ProjectsPage onNavigate={handleNavigate} selectedItemId={selectedItemTarget} />
            )}
            {currentPage === 'gallery' && <GalleryPage onNavigate={handleNavigate} />}
            {currentPage === 'materials' && (
              <MaterialSupplyPage onNavigate={handleNavigate} selectedItemId={selectedItemTarget} />
            )}
            {currentPage === 'infrastructure' && <InfrastructurePage onNavigate={handleNavigate} />}
            {currentPage === 'certificates' && <CertificatesPage onNavigate={handleNavigate} />}
            {currentPage === 'contact' && <ContactPage onNavigate={handleNavigate} />}
            {currentPage === 'enquiry' && <EnquiryPage />}
          </Suspense>
          </RouteErrorBoundary>
        </div>
      </main>

      {/* Lightweight sentinel to detect footer approach without scrollHeight reflow */}
      <div ref={footerSentinelRef} className="h-px w-full pointer-events-none" aria-hidden="true" />

      {/* Footer with exact copyright attribution */}
      <Footer onNavigate={handleNavigate} />

      {/* Professional Floating Action Buttons: Direct WhatsApp & Phone */}
      <FloatingActions 
        showScrollTop={showScrollTop}
        isAtBottom={isAtBottom}
        isMobileMenuOpen={isMobileMenuOpen}
        onScrollToTop={scrollToTop}
      />

    </div>
  );
}
