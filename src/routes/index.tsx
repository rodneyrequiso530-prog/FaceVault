import { createFileRoute } from "@tanstack/react-router";
import { NurseryGuardApp } from "@/components/nursery-guard-app";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Nursery-Guard — Student Face Check-In" },
      {
        name: "description",
        content:
          "Nursery-Guard recognizes students by face at the classroom door, logs attendance automatically, and keeps each child's information private to their family and teacher.",
      },
      { property: "og:title", content: "Nursery-Guard — Student Face Check-In" },
      {
        property: "og:description",
        content:
          "Friendly, contactless face check-in and attendance for nursery schools. Register students, scan at the door, and manage the class.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return <NurseryGuardApp />;
}
