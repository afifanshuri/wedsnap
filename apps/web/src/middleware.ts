import { NextResponse, type NextRequest } from 'next/server';
import { AUTH_COOKIE_NAME, sanitizeRedirectPath } from '@/lib/auth';

const PROTECTED_PREFIXES = ['/dashboard', '/admin'] as const;
const AUTH_ROUTES = ['/login', '/register'] as const;

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function isAuthRoute(pathname: string): boolean {
  return AUTH_ROUTES.some((route) => pathname === route);
}

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const rawToken = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const hasToken = Boolean(rawToken && rawToken.trim().length > 0);

  if (isProtectedPath(pathname) && !hasToken) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  if (isAuthRoute(pathname) && hasToken) {
    const target = sanitizeRedirectPath(request.nextUrl.searchParams.get('next'), '/dashboard');
    return NextResponse.redirect(new URL(target, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/admin/:path*', '/login', '/register'],
};
