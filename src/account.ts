import {
  applicationFromRow,
  applicationToRow,
  cloudErrorMessage,
  profileFromRow,
  profileToRow,
  resumePath,
} from "./account-data";
import { supabase } from "./supabase";
import { emptyProfile, type Application, type Profile } from "./types";

export { cloudErrorMessage };

export type AccountData = {
  profile: Profile;
  applications: Application[];
};

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signUp(
  email: string,
  password: string,
  redirectTo: string,
  name: { firstName: string; lastName: string },
): Promise<"confirm" | "ready"> {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: redirectTo,
      data: { first_name: name.firstName, last_name: name.lastName },
    },
  });
  if (error) throw error;
  return data.session ? "ready" : "confirm";
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function sendPasswordReset(email: string, redirectTo: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw error;
}

export async function sendMagicLink(email: string, redirectTo: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: redirectTo, shouldCreateUser: false },
  });
  if (error) throw error;
}

export async function updatePassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

export async function fetchAccount(userId: string): Promise<AccountData> {
  const profileResult = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (profileResult.error) throw profileResult.error;
  const applicationsResult = await supabase
    .from("applications")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (applicationsResult.error) throw applicationsResult.error;
  return {
    profile: profileResult.data ? profileFromRow(profileResult.data) : { ...emptyProfile },
    applications: (applicationsResult.data ?? []).flatMap((row) => {
      const application = applicationFromRow(row);
      return application ? [application] : [];
    }),
  };
}

export async function saveCloudProfile(userId: string, profile: Profile): Promise<void> {
  const { error } = await supabase.from("profiles").upsert(profileToRow(userId, profile));
  if (error) throw error;
}

export async function saveCloudApplications(userId: string, applications: Application[]): Promise<void> {
  const rows = applications.filter((application) => application.id).map((application) => applicationToRow(userId, application));
  if (rows.length > 0) {
    const { error } = await supabase.from("applications").upsert(rows);
    if (error) throw error;
  }
  const existing = await supabase.from("applications").select("id").eq("user_id", userId);
  if (existing.error) throw existing.error;
  const keep = new Set(rows.map((row) => String(row.id)));
  const stale = (existing.data ?? []).map((row) => String(row.id)).filter((id) => !keep.has(id));
  if (stale.length === 0) return;
  const { error } = await supabase.from("applications").delete().in("id", stale);
  if (error) throw error;
}

export async function saveCloudResume(userId: string, applicationId: string, bytes: Uint8Array): Promise<void> {
  const { error } = await supabase.storage.from("resumes").upload(resumePath(userId, applicationId), bytes, {
    upsert: true,
    contentType: "application/pdf",
  });
  if (error) throw error;
}

export async function fetchCloudResume(userId: string, applicationId: string): Promise<Blob | null> {
  const { data, error } = await supabase.storage.from("resumes").download(resumePath(userId, applicationId));
  if (error) {
    if (/not found|Object not found/i.test(error.message)) return null;
    throw error;
  }
  return data;
}

export async function deleteCloudResume(userId: string, applicationId: string): Promise<void> {
  const { error } = await supabase.storage.from("resumes").remove([resumePath(userId, applicationId)]);
  if (error) throw error;
}
