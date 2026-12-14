import { createFileRoute } from "@tanstack/react-router";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const HostLayout = lazyRoute(() => import("@/modules/host/HostLayout"), "HostLayout");

export const Route = createFileRoute("/host")({ component: HostLayout });
