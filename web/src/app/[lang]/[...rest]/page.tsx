import { notFound } from "next/navigation";

/** Unknown paths inside a locale render that locale's branded 404 (`[lang]/not-found.tsx`). */
export default function CatchAll() {
  notFound();
}
