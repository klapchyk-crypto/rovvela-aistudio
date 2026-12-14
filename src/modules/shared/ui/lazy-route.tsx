import { type ComponentType, lazy, type ReactElement, Suspense } from "react";

function RouteChunkFallback() {
  return (
    <div
      className="flex min-h-[40vh] w-full items-center justify-center p-6"
      role="status"
      aria-live="polite"
      aria-label="Завантаження сторінки"
    >
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#085C5E]/20 border-t-[#085C5E]" />
    </div>
  );
}

/**
 * Wraps a dynamically imported named React component in React.lazy + Suspense
 * so non-landing routes (Control, Host, About, Legal, Checkout) are split into
 * separate on-demand chunks without altering route URLs or metadata.
 */
export function lazyRoute<
  TModule extends Record<string, unknown>,
  TKey extends keyof TModule,
>(
  loader: () => Promise<TModule>,
  exportName: TKey,
  props?: Record<string, unknown>,
): () => ReactElement {
  const LazyComponent = lazy(async () => {
    const mod = await loader();
    return { default: mod[exportName] as ComponentType<Record<string, unknown>> };
  });

  function LazyRouteWrapper(): ReactElement {
    return (
      <Suspense fallback={<RouteChunkFallback />}>
        <LazyComponent {...(props ?? {})} />
      </Suspense>
    );
  }

  LazyRouteWrapper.displayName = `LazyRoute(${String(exportName)})`;
  return LazyRouteWrapper;
}
