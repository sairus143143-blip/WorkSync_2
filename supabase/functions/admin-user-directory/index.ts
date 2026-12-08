/* global Deno */
import { createClient, type User as SupabaseUser } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, requiredEnv } from '../_shared/cors.ts';

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return jsonResponse({ error: 'Administrator access required' }, 401);

  const supabaseUrl = requiredEnv('SUPABASE_URL');
  const anonKey = requiredEnv('SUPABASE_ANON_KEY');
  const serviceRoleKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
  const authClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
  });
  const { data: { user }, error: userError } = await authClient.auth.getUser();
  if (userError || user?.app_metadata.role !== 'admin') {
    return jsonResponse({ error: 'Administrator access required' }, 403);
  }

  let body: { action?: unknown; userId?: unknown; status?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body' }, 400);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey);
  if (body.action === 'set-status') {
    if (typeof body.userId !== 'string' || (body.status !== 'active' && body.status !== 'inactive')) {
      return jsonResponse({ error: 'A valid user and account status are required.' }, 400);
    }

    const { data: target, error: lookupError } = await admin.auth.admin.getUserById(body.userId);
    if (lookupError || !target.user) return jsonResponse({ error: 'User account not found.' }, 404);
    if (target.user.app_metadata.role === 'admin') {
      return jsonResponse({ error: 'The protected administrator account cannot be deactivated.' }, 403);
    }

    const { error: updateError } = await admin.auth.admin.updateUserById(body.userId, {
      ban_duration: body.status === 'inactive' ? '876000h' : 'none'
    });
    if (updateError) {
      console.error('Unable to update employee account status', updateError.message);
      return jsonResponse({ error: 'Unable to update the employee account status.' }, 400);
    }
    return jsonResponse({ updated: true });
  }

  if (body.action !== 'list') return jsonResponse({ error: 'Unsupported user directory action.' }, 400);

  let employeeRows: Array<{ auth_user_id: string | null; full_name: string }> = [];
  const userPages: SupabaseUser[] = [];
  try {
    for (let page = 1; ; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 100 });
      if (error) throw error;
      userPages.push(...data.users);
      if (data.users.length < 100) break;
    }
    const { data, error } = await admin.from('employees').select('auth_user_id, full_name');
    if (error) throw error;
    employeeRows = data ?? [];
  } catch (failure) {
    console.error('Unable to load the administrator user directory', failure);
    return jsonResponse({ error: 'Unable to load employee accounts.' }, 500);
  }
  const namesByUserId = new Map<string, string>();
  for (const employee of employeeRows ?? []) {
    if (employee.auth_user_id) namesByUserId.set(String(employee.auth_user_id), employee.full_name);
  }
  const users = userPages.map((account) => {
    const fullName = namesByUserId.get(account.id) ?? account.user_metadata?.full_name ?? account.email ?? 'WorkSync user';
    const [firstName = fullName, ...lastParts] = String(fullName).split(' ');
    const bannedUntil = account.banned_until ? Date.parse(account.banned_until) : 0;
    return {
      id: account.id,
      firstName,
      lastName: lastParts.join(' '),
      email: account.email ?? '',
      role: account.app_metadata.role === 'admin' ? 'admin' : 'employee',
      status: bannedUntil > Date.now() ? 'inactive' : 'active',
      createdAt: account.created_at.slice(0, 10),
      lastActivity: account.last_sign_in_at ?? null,
      avatarUrl: account.user_metadata?.avatar_url ?? undefined
    };
  });

  return jsonResponse({ users });
});
