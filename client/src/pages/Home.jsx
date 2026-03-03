/**
 * Home Dashboard - pantry health summary, cook tonight suggestion
 */
export default function Home() {
  return (
    <div className="page-home">
      <h1>PantryChef</h1>
      <p className="tagline">Your personal kitchen intelligence</p>
      <section className="card">
        <h2>Cook Tonight</h2>
        <p>Use "Generate" for deterministic cookable-now matches or AI draft ideas.</p>
      </section>
      <section className="card">
        <h2>Pantry Summary</h2>
        <p>Track tiered inventory batches across pantry, fridge, and freezer with expiry urgency.</p>
      </section>
      <section className="card">
        <h2>Library</h2>
        <p>Import recipes from URL or paste, then search with cookability scoring.</p>
      </section>
    </div>
  );
}
