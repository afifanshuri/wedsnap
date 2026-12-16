import { ErrorFallback } from '@/components/ErrorFallback';

export default function NotFoundPage() {
  return (
    <ErrorFallback
      variant="not-found"
      primaryHref="/"
      primaryLabel="Back to Home"
      secondaryHref="/dashboard"
      secondaryLabel="Couple Dashboard"
    />
  );
}
