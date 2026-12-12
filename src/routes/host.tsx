import { createFileRoute } from "@tanstack/react-router";
import { HostLayout } from "@/modules/host/HostLayout";
export const Route = createFileRoute("/host")({ component: HostLayout });
