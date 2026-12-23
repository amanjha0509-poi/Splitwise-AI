import { useState, useEffect } from 'react';
import API from './api';
import { ArrowLeft, UserPlus, Plus, Scale, CheckCircle2, Handshake, Pencil, Trash2, X } from 'lucide-react';

export default function GroupDetail({ group, onBack }) {
  const [members, setMembers] = useState(group.members || []);
  const [expenses, setExpenses] = useState([]);
  const [balances, setBalances] = useState([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Add Member state
  const [memberEmail, setMemberEmail] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  const currentUser = JSON.parse(localStorage.getItem('user') || '{}');

  // Normalize members as { id, name, email }
  const normalizedMembers = members.map((m, idx) =>
    typeof m === 'string'
      ? { id: m, name: `Member ${idx + 1}`, email: '' }
      : { id: m._id || m.id, name: m.name || m.email || `Member ${idx + 1}`, email: m.email || '' }
  );

  // Add / Edit Expense state
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paidById, setPaidById] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);
  const [addingExpense, setAddingExpense] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState(null);

  // Settle Up state
  const [settlingIndex, setSettlingIndex] = useState(null);

  useEffect(() => {
    fetchGroupData();
  }, [group._id]);

  // Keep Paid By and Split Between in sync when members load or change
  useEffect(() => {
    const ids = normalizedMembers.map((m) => m.id);
    if (ids.length > 0 && !editingExpenseId) {
      if (!paidById || !ids.includes(paidById)) {
        const myId = currentUser.id || currentUser._id;
        setPaidById(ids.includes(myId) ? myId : ids[0]);
      }
      setSelectedMemberIds(ids);
    }
  }, [members.length]);

  const fetchGroupData = async () => {
    setError('');
    try {
      const expRes = await API.get(`/expenses/group/${group._id}`);
      setExpenses(expRes.data.expenses || []);

      const balRes = await API.get(`/groups/${group._id}/balances`);
      setBalances(balRes.data.transactions || []);
    } catch (err) {
      console.error('Error loading group details:', err);
    }
  };

  const resetForm = () => {
    setEditingExpenseId(null);
    setDescription('');
    setAmount('');
    const ids = normalizedMembers.map((m) => m.id);
    const myId = currentUser.id || currentUser._id;
    setPaidById(ids.includes(myId) ? myId : ids[0] || '');
    setSelectedMemberIds(ids);
  };

  const toggleSplitMember = (id) => {
    setSelectedMemberIds((prev) =>
      prev.includes(id) ? prev.filter((mId) => mId !== id) : [...prev, id]
    );
  };

  const handleAddMember = async (e) => {
    e.preventDefault();
    if (!memberEmail.trim()) return;
    setError('');
    setSuccess('');
    setAddingMember(true);
    try {
      const res = await API.post(`/groups/${group._id}/members`, { email: memberEmail.trim() });
      const updated = res.data.group?.members || res.data.members;
      if (updated) setMembers(updated);
      setMemberEmail('');
      setSuccess('Member added to the group.');
    } catch (err) {
      setError(err.response?.data?.error || 'Could not add member. Make sure they have an account.');
    } finally {
      setAddingMember(false);
    }
  };

  const handleStartEdit = (exp) => {
    setError('');
    setSuccess('');
    setEditingExpenseId(exp._id);
    setDescription(exp.description || '');
    setAmount(String(exp.totalAmount ?? exp.amount ?? ''));
    const payer = typeof exp.paidBy === 'string' ? exp.paidBy : exp.paidBy?._id || exp.paidBy?.id || '';
    if (payer) setPaidById(payer);
    const splitIds = (exp.splits || [])
      .map((s) => (typeof s.user === 'string' ? s.user : s.user?._id || s.user?.id))
      .filter(Boolean);
    setSelectedMemberIds(splitIds.length > 0 ? splitIds : normalizedMembers.map((m) => m.id));
  };

  const handleDeleteExpense = async (expId) => {
    if (!window.confirm('Delete this expense? Balances will update automatically.')) return;
    setError('');
    setSuccess('');
    try {
      await API.delete(`/expenses/${expId}`);
      if (editingExpenseId === expId) resetForm();
      setSuccess('Expense deleted.');
      fetchGroupData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete expense.');
    }
  };

  const handleSubmitExpense = async (e) => {
    e.preventDefault();
    if (!description.trim() || !amount) return;
    if (selectedMemberIds.length === 0) {
      setError('Select at least one person to split this expense with.');
      return;
    }

    setError('');
    setSuccess('');
    setAddingExpense(true);

    try {
      const total = Number(amount);
      const count = selectedMemberIds.length;
      const share = Number((total / count).toFixed(2));

      const splits = selectedMemberIds.map((id, idx) => {
        if (idx === count - 1) {
          const prevSum = share * (count - 1);
          return { user: id, amountOwed: Number((total - prevSum).toFixed(2)) };
        }
        return { user: id, amountOwed: share };
      });

      const isEqualAll = count === normalizedMembers.length;
      const payload = {
        description: description.trim(),
        totalAmount: total,
        paidBy: paidById || currentUser.id || currentUser._id || selectedMemberIds[0],
        splitType: isEqualAll ? 'equal' : 'exact',
        splits,
      };

      if (editingExpenseId) {
        await API.put(`/expenses/${editingExpenseId}`, payload);
        setSuccess('Expense updated and balances recalculated!');
      } else {
        await API.post('/expenses', { groupId: group._id, ...payload });
        setSuccess('Expense added and balances updated!');
      }

      resetForm();
      fetchGroupData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save expense.');
    } finally {
      setAddingExpense(false);
    }
  };

  const handleSettle = async (balance, idx) => {
    setError('');
    setSuccess('');
    setSettlingIndex(idx);
    try {
      await API.post('/settlements', {
        groupId: group._id,
        from: balance.from?.id || balance.from?._id || balance.from,
        to: balance.to?.id || balance.to?._id || balance.to,
        amount: Number(balance.amount),
      });
      setSuccess('Settlement recorded!');
      fetchGroupData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to record settlement.');
    } finally {
      setSettlingIndex(null);
    }
  };

  const perPersonPreview =
    amount && selectedMemberIds.length > 0
      ? (Number(amount) / selectedMemberIds.length).toFixed(2)
      : '0.00';

  return (
    <div style={{ marginTop: 24 }}>
      <button
        onClick={onBack}
        style={{
          display: 'flex', alignItems: 'center', gap: 6, background: 'none',
          border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0, marginBottom: 16, fontSize: 14,
        }}
      >
        <ArrowLeft size={16} /> Back to Groups
      </button>

      <div style={{ background: '#1e293b', padding: 20, borderRadius: 12, border: '1px solid #334155' }}>
        <h2 style={{ margin: 0, fontSize: 22, color: '#f8fafc' }}>{group.name}</h2>
        <p style={{ margin: '6px 0 0', fontSize: 14, color: '#94a3b8' }}>
          {normalizedMembers.length} member(s): {normalizedMembers.map((m) => m.name).join(', ')}
        </p>

        {/* Add Member Form */}
        <form onSubmit={handleAddMember} style={{ display: 'flex', gap: 10, marginTop: 16 }}>
          <input
            type="email"
            placeholder="Add friend by email..."
            value={memberEmail}
            onChange={(e) => setMemberEmail(e.target.value)}
            required
            style={{
              flex: 1, padding: 10, borderRadius: 8, border: '1px solid #475569',
              background: '#0f172a', color: '#f8fafc', fontSize: 14, outline: 'none',
            }}
          />
          <button
            type="submit"
            disabled={addingMember}
            style={{
              display: 'flex', alignItems: 'center', gap: 6, padding: '10px 16px',
              borderRadius: 8, border: '1px solid #334155', background: '#0f172a',
              color: '#34d399', fontWeight: 600, cursor: 'pointer',
            }}
          >
            <UserPlus size={16} /> {addingMember ? 'Adding...' : 'Add Member'}
          </button>
        </form>
      </div>

      {error && (
        <div style={{ marginTop: 14, background: '#450a0a', border: '1px solid #991b1b', color: '#fca5a5', padding: '10px 12px', borderRadius: 8, fontSize: 14 }}>
          {error}
        </div>
      )}

      {success && (
        <div style={{ marginTop: 14, background: '#064e3b', border: '1px solid #10b981', color: '#6ee7b7', padding: '10px 12px', borderRadius: 8, fontSize: 14 }}>
          {success}
        </div>
      )}

      {/* Add / Edit Expense Form */}
      <form
        onSubmit={handleSubmitExpense}
        style={{
          marginTop: 20, background: '#1e293b', padding: 20, borderRadius: 12,
          border: editingExpenseId ? '1px solid #3b82f6' : '1px solid #334155',
          display: 'grid', gap: 14,
        }}
      >
        {editingExpenseId && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, color: '#60a5fa' }}>
            <span>Editing expense</span>
            <button
              type="button"
              onClick={resetForm}
              style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: 12 }}
            >
              <X size={14} /> Cancel
            </button>
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <input
            type="text"
            placeholder="Description (e.g., Uber, Hotel, Lunch)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
            style={{
              flex: 2, minWidth: 200, padding: 10, borderRadius: 8, border: '1px solid #475569',
              background: '#0f172a', color: '#f8fafc', fontSize: 14, outline: 'none',
            }}
          />
          <input
            type="number"
            step="0.01"
            min="1"
            placeholder="Amount (₹)"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
            style={{
              flex: 1, minWidth: 120, padding: 10, borderRadius: 8, border: '1px solid #475569',
              background: '#0f172a', color: '#f8fafc', fontSize: 14, outline: 'none',
            }}
          />
        </div>

        {/* Paid By & Split Between */}
        {normalizedMembers.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center', fontSize: 13 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ color: '#94a3b8' }}>Paid by:</span>
              <select
                value={paidById}
                onChange={(e) => setPaidById(e.target.value)}
                style={{
                  padding: '6px 10px', borderRadius: 8, border: '1px solid #475569',
                  background: '#0f172a', color: '#f8fafc', fontSize: 13,
                }}
              >
                {normalizedMembers.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              <span style={{ color: '#94a3b8', marginRight: 2 }}>Split between:</span>
              {normalizedMembers.map((m) => {
                const isSelected = selectedMemberIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleSplitMember(m.id)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 999,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: isSelected ? '1px solid #10b981' : '1px solid #475569',
                      background: isSelected ? '#064e3b' : '#0f172a',
                      color: isSelected ? '#6ee7b7' : '#64748b',
                    }}
                  >
                    {isSelected ? '✓ ' : ''}{m.name}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() =>
                  setSelectedMemberIds(
                    selectedMemberIds.length === normalizedMembers.length
                      ? []
                      : normalizedMembers.map((m) => m.id)
                  )
                }
                style={{
                  background: 'none', border: 'none', color: '#94a3b8',
                  fontSize: 11, cursor: 'pointer', marginLeft: 4, textDecoration: 'underline',
                }}
              >
                {selectedMemberIds.length === normalizedMembers.length ? 'Clear' : 'All'}
              </button>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <span style={{ fontSize: 13, color: '#94a3b8' }}>
            {selectedMemberIds.length > 0 && amount
              ? `₹${perPersonPreview} per selected person (${selectedMemberIds.length})`
              : 'Select who should share this expense'}
          </span>
          <button
            type="submit"
            disabled={addingExpense}
            style={{
              display: 'flex', alignItems: 'center', gap: 6, padding: '10px 18px',
              borderRadius: 8, border: 'none',
              background: editingExpenseId ? '#3b82f6' : '#10b981',
              color: editingExpenseId ? '#f8fafc' : '#022c22',
              fontWeight: 700, cursor: 'pointer',
            }}
          >
            {editingExpenseId ? <Pencil size={15} /> : <Plus size={16} />}
            {addingExpense ? 'Saving...' : editingExpenseId ? 'Update Expense' : 'Add Expense'}
          </button>
        </div>
      </form>

      {/* Two-Column Grid: Expenses & Simplified Debts */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16, marginTop: 20 }}>
        {/* Expenses List */}
        <div style={{ background: '#1e293b', padding: 20, borderRadius: 12, border: '1px solid #334155' }}>
          <h3 style={{ margin: '0 0 14px', fontSize: 16, color: '#e2e8f0' }}>Recent Expenses</h3>
          {expenses.length === 0 ? (
            <p style={{ color: '#94a3b8', fontSize: 14, margin: 0 }}>No expenses yet. Add one above!</p>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {expenses.map((exp, i) => (
                <div key={exp._id || i} style={{ padding: '10px 12px', background: '#0f172a', borderRadius: 8, border: '1px solid #334155' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>{exp.description}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong style={{ color: '#34d399', fontSize: 14 }}>
                        ₹{Number(exp.totalAmount ?? exp.amount ?? 0).toFixed(2)}
                      </strong>
                      <button
                        type="button"
                        title="Edit expense"
                        onClick={() => handleStartEdit(exp)}
                        style={{ background: 'none', border: 'none', color: '#60a5fa', cursor: 'pointer', padding: 2 }}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        title="Delete expense"
                        onClick={() => handleDeleteExpense(exp._id)}
                        style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', padding: 2 }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
                    Paid by <span style={{ color: '#cbd5e1' }}>{exp.paidBy?.name || 'Member'}</span>
                    {' · '}
                    Split: {(exp.splits || []).map((s) => s.user?.name || 'Member').join(', ')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Simplified Debts with Settle Up */}
        <div style={{ background: '#1e293b', padding: 20, borderRadius: 12, border: '1px solid #334155' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Scale size={18} color="#3b82f6" />
            <h3 style={{ margin: 0, fontSize: 16, color: '#e2e8f0' }}>Who Owes Whom</h3>
          </div>
          {balances.length === 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#4ade80', fontSize: 14 }}>
              <CheckCircle2 size={16} /> All settled up!
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {balances.map((b, i) => (
                <div
                  key={i}
                  style={{
                    padding: '10px 12px', background: '#0f172a', borderRadius: 8,
                    border: '1px solid #334155', fontSize: 14,
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10,
                  }}
                >
                  <div>
                    <span style={{ color: '#f87171' }}>{b.from?.name || b.from || 'Someone'}</span>
                    {' pays '}
                    <span style={{ color: '#4ade80' }}>{b.to?.name || b.to || 'someone'}</span>
                    {': '}
                    <strong>₹{Number(b.amount || 0).toFixed(2)}</strong>
                  </div>
                  <button
                    type="button"
                    disabled={settlingIndex === i}
                    onClick={() => handleSettle(b, i)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 5,
                      padding: '6px 10px', borderRadius: 6, border: '1px solid #10b981',
                      background: '#064e3b', color: '#6ee7b7', fontSize: 12,
                      fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
                    }}
                  >
                    <Handshake size={14} /> {settlingIndex === i ? 'Saving...' : 'Settle'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}




