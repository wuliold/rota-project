import { createFileRoute } from "@tanstack/react-router";
import { GroupApp } from "@/components/group-app";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <GroupApp />;
}
