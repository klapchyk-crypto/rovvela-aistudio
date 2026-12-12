import { ClientOnly } from "@tanstack/react-router";
import { lazy, Suspense, type ComponentProps } from "react";

const ExploreMapImpl = lazy(() => import("./ExploreMap"));
const LocationMapImpl = lazy(() => import("./LocationMap"));

const Skeleton = () => <div className="absolute inset-0 animate-pulse bg-secondary" />;
const Box = () => <div className="size-full animate-pulse bg-secondary" />;

export function ExploreMap(props: ComponentProps<typeof ExploreMapImpl>) {
  return (
    <ClientOnly fallback={<Skeleton />}>
      <Suspense fallback={<Skeleton />}>
        <ExploreMapImpl {...props} />
      </Suspense>
    </ClientOnly>
  );
}

export function LocationMap(props: ComponentProps<typeof LocationMapImpl>) {
  return (
    <ClientOnly fallback={<Box />}>
      <Suspense fallback={<Box />}>
        <LocationMapImpl {...props} />
      </Suspense>
    </ClientOnly>
  );
}
