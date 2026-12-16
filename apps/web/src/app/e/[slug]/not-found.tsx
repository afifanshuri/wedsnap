import { ErrorFallback } from '@/components/ErrorFallback';

export default function GalleryNotFoundPage() {
  return (
    <ErrorFallback
      variant="gallery-not-found"
      title="Wedding Gallery Not Found"
      description="We couldn’t find this wedding gallery. Please scan the table QR code again or ask the couple for their updated link."
      primaryHref="/"
      primaryLabel="Back to Home"
    />
  );
}
