'use client';

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100dvh',
          backgroundColor: '#faf8f5',
          color: '#1f1c1a',
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '40px 16px',
          boxSizing: 'border-box',
          WebkitFontSmoothing: 'antialiased',
        }}
      >
        <div style={{ marginBottom: '24px', textAlign: 'center' }}>
          <a
            href="/"
            style={{
              display: 'inline-flex',
              minHeight: '44px',
              alignItems: 'center',
              gap: '8px',
              padding: '0 12px',
              color: '#1f1c1a',
              textDecoration: 'none',
              fontFamily: 'Georgia, "Times New Roman", serif',
              fontSize: '22px',
              fontWeight: 600,
              letterSpacing: '-0.01em',
            }}
          >
            WedSnap
          </a>
        </div>

        <main
          style={{
            width: '100%',
            maxWidth: '448px',
            borderRadius: '24px',
            border: '1px solid #e5dacb',
            backgroundColor: '#fffdf9',
            padding: '36px 28px',
            textAlign: 'center',
            boxShadow: '0 1px 3px rgba(31, 28, 26, 0.06)',
            boxSizing: 'border-box',
          }}
        >
          <div
            aria-hidden="true"
            style={{
              margin: '0 auto 20px',
              width: '56px',
              height: '56px',
              borderRadius: '16px',
              backgroundColor: 'rgba(184, 107, 82, 0.1)',
              color: '#b86b52',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <svg
              width="28"
              height="28"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>

          <h1
            style={{
              margin: 0,
              fontFamily: 'Georgia, "Times New Roman", serif',
              fontSize: '26px',
              fontWeight: 600,
              lineHeight: 1.25,
              color: '#1f1c1a',
            }}
          >
            Something Went Wrong
          </h1>

          <p
            style={{
              margin: '12px 0 0',
              fontSize: '15px',
              lineHeight: 1.6,
              color: '#665e57',
            }}
          >
            We hit an unexpected hiccup loading WedSnap. Your memories are safe—please try
            again or return home.
          </p>

          <div
            style={{
              marginTop: '28px',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '12px',
              justifyContent: 'center',
            }}
          >
            <button
              type="button"
              onClick={reset}
              style={{
                display: 'inline-flex',
                minHeight: '44px',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '9999px',
                border: 'none',
                backgroundColor: '#b86b52',
                color: '#ffffff',
                padding: '10px 24px',
                fontSize: '14px',
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Try Again
            </button>

            <a
              href="/"
              style={{
                display: 'inline-flex',
                minHeight: '44px',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '9999px',
                border: '1px solid #e5dacb',
                backgroundColor: '#ffffff',
                color: '#1f1c1a',
                padding: '10px 24px',
                fontSize: '14px',
                fontWeight: 500,
                textDecoration: 'none',
                boxSizing: 'border-box',
              }}
            >
              Back to Home
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
