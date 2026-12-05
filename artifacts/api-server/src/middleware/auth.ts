import {
  createClient,
  type SupabaseClient,
  type User,
} from "@supabase/supabase-js";
import type { Request, RequestHandler } from "express";

export interface AuthenticatedRequestContext {
  user: User;
  caller: SupabaseClient;
  admin?: SupabaseClient;
}

export interface AdminAuthenticatedRequestContext
  extends AuthenticatedRequestContext {
  admin: SupabaseClient;
}

export interface AuthMiddlewareDependencies {
  createCallerClient: (authorization: string) => SupabaseClient;
  createAdminClient: () => SupabaseClient;
}

export type AdminAuthorizationResult =
  | { ok: true; user: User; userId: string }
  | { ok: false; status: 401 | 403; error: string };

export interface AdminAuthorizationMessages {
  unauthorized?: string;
  invalidSession?: string;
  forbidden?: string;
}

declare global {
  namespace Express {
    interface Request {
      authContext?: AuthenticatedRequestContext;
    }
  }
}

const AUTH_REQUIRED_MESSAGE = "יש להתחבר כדי להמשיך.";
const SESSION_INVALID_MESSAGE = "החיבור אינו תקף. יש להתחבר מחדש.";
const ADMIN_REQUIRED_MESSAGE = "הפעולה מותרת למנהלים בלבד.";

function createCallerClient(authorization: string): SupabaseClient {
  const url = process.env.VITE_SUPABASE_URL?.trim();
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) {
    throw new Error("חסרה תצורה נדרשת לאימות משתמש.");
  }

  return createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function createAdminClient(): SupabaseClient {
  const url = process.env.VITE_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) {
    throw new Error("חסרה תצורה נדרשת לאימות מנהל.");
  }

  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const defaultDependencies: AuthMiddlewareDependencies = {
  createCallerClient,
  createAdminClient,
};

async function authenticateRequest(
  req: Request,
  dependencies: AuthMiddlewareDependencies,
): Promise<AuthenticatedRequestContext | null> {
  const authorization = req.get("authorization")?.trim();
  if (!authorization) return null;

  const caller = dependencies.createCallerClient(authorization);
  const {
    data: { user },
  } = await caller.auth.getUser();
  return user ? { user, caller } : null;
}

export async function isAdminProfile(
  admin: SupabaseClient,
  userId: string,
): Promise<boolean> {
  const { data: profile, error } = await admin
    .from("profiles")
    .select("is_admin")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return profile?.is_admin === true;
}

export async function authorizeAdminCaller(
  admin: SupabaseClient,
  caller: SupabaseClient | null,
  messages: AdminAuthorizationMessages = {},
): Promise<AdminAuthorizationResult> {
  const unauthorizedMessage = messages.unauthorized ?? "Unauthorized";
  if (!caller) {
    return { ok: false, status: 401, error: unauthorizedMessage };
  }

  const {
    data: { user },
  } = await caller.auth.getUser();
  if (!user) {
    return {
      ok: false,
      status: 401,
      error: messages.invalidSession ?? unauthorizedMessage,
    };
  }
  if (!(await isAdminProfile(admin, user.id))) {
    return {
      ok: false,
      status: 403,
      error: messages.forbidden ?? "הפעולה מותרת למנהלים בלבד",
    };
  }

  return { ok: true, user, userId: user.id };
}

export function getAuthenticatedContext(
  req: Request,
): AuthenticatedRequestContext {
  if (!req.authContext) {
    throw new Error("נתיב מוגן הופעל ללא שכבת אימות.");
  }
  return req.authContext;
}

export function getAdminAuthenticatedContext(
  req: Request,
): AdminAuthenticatedRequestContext {
  const context = getAuthenticatedContext(req);
  if (!context.admin) {
    throw new Error("נתיב מנהל הופעל ללא אימות מנהל.");
  }
  return { ...context, admin: context.admin };
}

export function createRequireAuth(
  dependencies: AuthMiddlewareDependencies = defaultDependencies,
): RequestHandler {
  return async (req, res, next): Promise<void> => {
    try {
      const hasAuthorization = Boolean(req.get("authorization")?.trim());
      const context = await authenticateRequest(req, dependencies);
      if (!context) {
        res.status(401).json({
          error: hasAuthorization ? SESSION_INVALID_MESSAGE : AUTH_REQUIRED_MESSAGE,
        });
        return;
      }

      req.authContext = context;
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function createRequireAdmin(
  dependencies: AuthMiddlewareDependencies = defaultDependencies,
): RequestHandler {
  return async (req, res, next): Promise<void> => {
    try {
      const hasAuthorization = Boolean(req.get("authorization")?.trim());
      const context = await authenticateRequest(req, dependencies);
      if (!context) {
        res.status(401).json({
          error: hasAuthorization ? SESSION_INVALID_MESSAGE : AUTH_REQUIRED_MESSAGE,
        });
        return;
      }

      const admin = dependencies.createAdminClient();
      if (!(await isAdminProfile(admin, context.user.id))) {
        res.status(403).json({ error: ADMIN_REQUIRED_MESSAGE });
        return;
      }

      req.authContext = { ...context, admin };
      next();
    } catch (error) {
      next(error);
    }
  };
}

export const requireAuth = createRequireAuth();
export const requireAdmin = createRequireAdmin();
