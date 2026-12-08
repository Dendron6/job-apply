import { createClient } from "@supabase/supabase-js";

const url = "https://jqgontgkhdoyrkfekraj.supabase.co";
const publishableKey = "sb_publishable_OvNnoRHZ8e-q4WuTtGl5Yg_SWWgMs87";

export const supabase = createClient(url, publishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
