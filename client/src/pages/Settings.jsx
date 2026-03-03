/**
 * Settings - API keys, preferences, data export/import
 */
export default function Settings() {
  return (
    <div className="page-settings">
      <h1>Settings</h1>
      <p>Configure API keys and preferences.</p>
      <section className="card">
        <h2>Claude API Key</h2>
        <p>Set ANTHROPIC_API_KEY in a .env file in the project root for AI recipe generation.</p>
      </section>
    </div>
  );
}
