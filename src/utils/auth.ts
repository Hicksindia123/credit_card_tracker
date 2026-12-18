import { ALLOWED_EMAILS } from '../config/env';
import type { AuthUser } from '../types';

const SESSION_KEY = 'hicks_cc_portal_session_v1';

interface GoogleCredentialResponse {
  credential: string;
  select_by?: string;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: GoogleCredentialResponse) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
              shape?: 'rectangular' | 'pill' | 'circle' | 'square';
              width?: number | string;
              logo_alignment?: 'left' | 'center';
            }
          ) => void;
          disableAutoSelect: () => void;
          revoke?: (hint: string, callback: () => void) => void;
        };
      };
    };
  }
}

interface JwtClaims {
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  exp?: number;
}

export function decodeJwtPayload(token: string): JwtClaims {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid Google ID token.');
  }
  const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const json = new TextDecoder().decode(bytes);
  return JSON.parse(json) as JwtClaims;
}

export function parseAuthUserFromToken(idToken: string): AuthUser {
  const claims = decodeJwtPayload(idToken);
  const email = (claims.email || '').trim().toLowerCase();
  if (!email) {
    throw new Error('Google account email is missing from token.');
  }
  return {
    email,
    name: claims.name || email,
    picture: claims.picture || '',
    exp: Number(claims.exp || 0),
    idToken,
  };
}

export function isTokenExpired(exp: number, bufferSeconds = 60): boolean {
  if (!exp) return true;
  return exp * 1000 <= Date.now() + bufferSeconds * 1000;
}

export function isEmailAllowlisted(email: string): boolean {
  return (ALLOWED_EMAILS as readonly string[]).includes(email.trim().toLowerCase());
}

export function saveSession(user: AuthUser): void {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSession(): AuthUser | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthUser;
    if (!parsed?.idToken || !parsed?.email || isTokenExpired(parsed.exp)) {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore
  }
  try {
    window.google?.accounts.id.disableAutoSelect();
  } catch {
    // Ignore if GIS script not ready
  }
}
