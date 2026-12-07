/*
 * OutdoorMarketplace settings.
 *
 * Leave both empty to run the demo (sample data, saved only in your browser).
 * Fill both in to go live. Find them in Supabase: Project Settings -> API
 * ("Project URL" and the "anon" / "publishable" key).
 *
 * Both values are safe to publish: the anon key can only do what the
 * database's row-level security rules in supabase/schema.sql allow.
 * Never put the "service_role" / "secret" key here.
 */
window.OM_CONFIG = {
  supabaseUrl: "",
  supabaseAnonKey: "",
  // Optional: shown to suspended accounts so they can appeal. Leave empty to hide.
  contactEmail: ""
};
