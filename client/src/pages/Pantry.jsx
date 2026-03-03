import { useEffect, useMemo, useState } from 'react';

const initialForm = {
  name: '',
  tier: 'staple',
  location: 'pantry',
  quantity: 1,
  unit_ucum: '{count}',
  expiry_date: ''
};

export default function Pantry() {
  const [items, setItems] = useState([]);
  const [batches, setBatches] = useState([]);
  const [expiring, setExpiring] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState('');

  const groupedBatches = useMemo(() => {
    return batches.reduce((acc, row) => {
      const location = row.location || 'pantry';
      if (!acc[location]) acc[location] = [];
      acc[location].push(row);
      return acc;
    }, {});
  }, [batches]);

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const [itemsRes, batchesRes, expiringRes] = await Promise.all([
        fetch('/api/pantry/items'),
        fetch('/api/pantry/batches'),
        fetch('/api/pantry/expiring-soon?days=7')
      ]);

      if (!itemsRes.ok || !batchesRes.ok || !expiringRes.ok) {
        throw new Error('Failed to load pantry data');
      }

      const [itemsData, batchesData, expiringData] = await Promise.all([
        itemsRes.json(),
        batchesRes.json(),
        expiringRes.json()
      ]);

      setItems(itemsData);
      setBatches(batchesData);
      setExpiring(expiringData);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function onQuickAdd(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/pantry/quick-add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          expiry_date: form.expiry_date || null
        })
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Quick-add failed');
      }
      setForm(initialForm);
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p>Loading pantry...</p>;

  return (
    <div className="page-pantry">
      <h1>Pantry</h1>
      <p>Quick add ingredients and track batches by location.</p>

      <section className="card quick-add-card">
        <h2>Quick Add</h2>
        <form className="quick-add-form" onSubmit={onQuickAdd}>
          <input
            required
            placeholder="Ingredient name"
            value={form.name}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
          />
          <select
            value={form.tier}
            onChange={(e) => setForm((prev) => ({ ...prev, tier: e.target.value }))}
          >
            <option value="staple">Staple</option>
            <option value="fridge">Fridge</option>
            <option value="occasional">Occasional</option>
            <option value="rare">Rare</option>
          </select>
          <select
            value={form.location}
            onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))}
          >
            <option value="pantry">Pantry</option>
            <option value="fridge">Fridge</option>
            <option value="freezer">Freezer</option>
          </select>
          <input
            type="number"
            min="0"
            step="0.25"
            value={form.quantity}
            onChange={(e) => setForm((prev) => ({ ...prev, quantity: e.target.value }))}
          />
          <select
            value={form.unit_ucum}
            onChange={(e) => setForm((prev) => ({ ...prev, unit_ucum: e.target.value }))}
          >
            <option value="{count}">count</option>
            <option value="g">g</option>
            <option value="kg">kg</option>
            <option value="ml">ml</option>
            <option value="l">l</option>
          </select>
          <input
            type="date"
            value={form.expiry_date}
            onChange={(e) => setForm((prev) => ({ ...prev, expiry_date: e.target.value }))}
          />
          <button type="submit" disabled={saving}>{saving ? 'Adding...' : 'Add'}</button>
        </form>
      </section>

      {error ? <p className="error">{error}</p> : null}

      <section className="card">
        <h2>Expiring Soon</h2>
        {expiring.length === 0 ? (
          <p className="empty">Nothing urgent in the next 7 days.</p>
        ) : (
          <ul className="expiring-list">
            {expiring.map((row) => (
              <li key={row.id} className={`expiry-${row.expiry_urgency}`}>
                <span>{row.food_item_name}</span>
                <span>{row.expiry_days}d</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Inventory Items</h2>
        {items.length === 0 ? (
          <p className="empty">No items yet. Add your first ingredient.</p>
        ) : (
          <ul className="pantry-list">
            {items.map((item) => (
              <li key={item.id} className="pantry-item">
                <div>
                  <strong className="name">{item.name}</strong>
                  <div className="meta-row">
                    <span>{item.tier}</span>
                    <span>{item.quantity_level}</span>
                    {item.expiry_days != null ? <span>{item.expiry_days}d</span> : null}
                  </div>
                </div>
                <span className={`status status-${item.status}`}>{item.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Batches by Location</h2>
        {Object.keys(groupedBatches).length === 0 ? (
          <p className="empty">No active batches.</p>
        ) : (
          Object.entries(groupedBatches).map(([location, rows]) => (
            <div key={location} className="location-group">
              <h3>{location}</h3>
              <ul className="batch-list">
                {rows.map((row) => (
                  <li key={row.id}>
                    <span>{row.food_item_name}</span>
                    <span>{row.quantity} {row.unit_ucum}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
