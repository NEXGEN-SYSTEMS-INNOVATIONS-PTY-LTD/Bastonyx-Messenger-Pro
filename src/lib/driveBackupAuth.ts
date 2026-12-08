// Least-privilege scope: access ONLY encrypted .bstx backup files created by Bastonyx Messenger
export const SCOPES = ['https://www.googleapis.com/auth/drive.file'];

export interface DriveAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

// Strictly in-memory OAuth access token cache — never stored in localStorage or sessionStorage
let cachedAccessToken: string | null = null;
let cachedUser: DriveAuthUser | null = null;

/**
 * Returns whether a Google Drive OAuth client ID is configured in the environment.
 * Local .bstx encrypted backups work fully offline without Google Drive configuration.
 */
export function isDriveSyncConfigured(): boolean {
  return Boolean(import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID);
}

export function initDriveAuth(
  onAuthSuccess?: (user: DriveAuthUser, token: string) => void,
  onAuthFailure?: () => void
): () => void {
  if (cachedUser && cachedAccessToken) {
    onAuthSuccess?.(cachedUser, cachedAccessToken);
  } else {
    onAuthFailure?.();
  }
  return () => {
    // No persistent listener when running in memory-only local mode
  };
}

export async function signInForDriveBackup(): Promise<{ user: DriveAuthUser; accessToken: string }> {
  if (!isDriveSyncConfigured()) {
    throw new Error(
      'Google Drive OAuth is not connected in this workspace yet. You can still create, download, and restore encrypted .bstx backups locally.'
    );
  }
  throw new Error(
    'Google Drive OAuth requires interactive Workspace OAuth configuration before requesting tokens.'
  );
}

export function getDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export async function signOutDriveBackup(): Promise<void> {
  cachedAccessToken = null;
  cachedUser = null;
}
