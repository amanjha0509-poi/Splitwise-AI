import { useState, useEffect } from 'react';
import API from './api';
import GroupDetail from './GroupDetail';
import { Receipt, LogOut, Users, Sparkles, Plus, Upload, Loader2, ChevronRight, Check } from 'lucide-react';

export default function Dashboard({ user, onLogout }) {
  const [activeTab, setActiveTab] = useState('groups');
  const [selectedGroup, setSelectedGroup] = useState(null);

  // Groups state
  const [groups, setGroups] = useState([]);
  const [groupName, setGroupName] = useState('');
  const [groupError, setGroupError] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);

  // AI Bill Scanner state
  const [file, setFile] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [bill, setBill] = useState(null);

  // Per-item split state: { [itemIndex]: [memberId1, memberId2, ...] }
  const [targetGroupId, setTargetGroupId] = useState('');
  const [itemAssignees, setItemAssignees] = useState({});
  const [savingBill, setSavingBill] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState('');

  useEffect(() => {
    fetchGroups();
  }, []);

  const fetchGroups = async () => {
    try {
      const res = await API.get('/groups');
      const list = Array.isArray(res.data) ? res.data : res.data.groups || [];
      setGroups(list);
      if (list.length > 0 && !targetGroupId) {
        setTargetGroupId(list[0]._id);
      }
    } catch (err) {
      setGroupError(err.response?.data?.error || 'Could not load groups.');
    }
  };

  // Get the currently selected group's members normalized as { id, name }
  const activeScanGroup = groups.find((g) => g._id === targetGroupId);
  const scanMembers = (activeScanGroup?.members || []).map((m, idx) =>
    typeof m === 'string'
      ? { id: m, name: `Member ${idx + 1}` }
      : { id: m._id || m.id || String(idx), name: m.name || m.email || `Member ${idx + 1}` }
  );

  // Whenever the bill or target group changes, default every item to ALL members
  useEffect(() => {
    if (!bill || scanMembers.length === 0) return;
    const initial = {};
    const allIds = scanMembers.map((m) => m.id);
    (bill.items || []).forEach((_, idx) => {
      initial[idx] = [...allIds];
    });
    setItemAssignees(initial);
  }, [bill, targetGroupId]);

  const toggleMemberForItem = (itemIdx, memberId) => {
    setItemAssignees((prev) => {
      const current = prev[itemIdx] || [];
      const exists = current.includes(memberId);
      const updated = exists
        ? current.filter((id) => id !== memberId)
        : [...current, memberId];
      return { ...prev, [itemIdx]: updated };
    });
  };

  const setAllForItem = (itemIdx, selectAll) => {
    setItemAssignees((prev) => ({
      ...prev,
      [itemIdx]: selectAll ? scanMembers.map((m) => m.id) : [],
    }));
  };

  // Calculate exact per-person totals including proportional tax & tip
  const calculateSplit = () => {
    const subtotals = {};
    scanMembers.forEach((m) => { subtotals[m.id] = 0; });

    let itemsSum = 0;
    (bill?.items || []).forEach((item, idx) => {
      const price = Number(item.price || 0);
      const assigned = itemAssignees[idx] || [];
      if (assigned.length > 0) {
        const share = price / assigned.length;
        assigned.forEach((id) => {
          subtotals[id] = (subtotals[id] || 0) + share;
        });
        itemsSum += price;
      }
    });

    const taxAndTip = Number(bill?.taxAndTip || 0);
    const totals = {};
    scanMembers.forEach((m) => {
      const sub = subtotals[m.id] || 0;
      const taxShare = itemsSum > 0 ? (sub / itemsSum) * taxAndTip : 0;
      totals[m.id] = Number((sub + taxShare).toFixed(2));
    });

    return { subtotals, totals };
  };

  const { totals: personTotals } = calculateSplit();

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    setGroupError('');
    setCreatingGroup(true);
    try {
      await API.post('/groups', { name: groupName.trim() });
      setGroupName('');
      fetchGroups();
    } catch (err) {
      setGroupError(err.response?.data?.error || 'Failed to create group.');
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleScanBill = async (e) => {
    e.preventDefault();
    if (!file) return;
    setScanError('');
    setSaveSuccess('');
    setBill(null);
    setScanning(true);

    try {
      const formData = new FormData();
      formData.append('receipt', file);

      const res = await API.post('/ai/scan-bill', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setBill(res.data.bill);
    } catch (err) {
      setScanError(err.response?.data?.error || 'Failed to scan receipt.');
    } finally {
      setScanning(false);
    }
  };

  const handleSaveBillToGroup = async () => {
    if (!bill || !targetGroupId) return;
    setScanError('');
    setSaveSuccess('');

    const unassignedIdx = (bill.items || []).findIndex(
      (_, idx) => (itemAssignees[idx] || []).length === 0
    );
    if (scanMembers.length > 0 && unassignedIdx !== -1) {
      setScanError(`Please assign at least one person to "${bill.items[unassignedIdx].name}".`);
      return;
    }

    setSavingBill(true);
    try {
      const splits = scanMembers
        .filter((m) => (personTotals[m.id] || 0) > 0)
        .map((m) => ({
          user: m.id,
          amountOwed: Number(personTotals[m.id].toFixed(2)),
        }));

      const totalAmount = Number(bill.totalAmount || 0);
      const paidById = user.id || user._id || scanMembers[0]?.id;

      await API.post('/expenses', {
        groupId: targetGroupId,
        description: bill.description || 'Scanned Bill',
        totalAmount,
        paidBy: paidById,
        splitType: 'itemized',
        splits,
        items: (bill.items || []).map((item, idx) => ({
          name: item.name,
          price: Number(item.price || 0),
          qty: Number(item.qty || 1),
          dietary: item.dietary || 'other',
          sharedBy: itemAssignees[idx] || [],
        })),
        taxAndTip: Number(bill.taxAndTip || 0),
      });

      setSaveSuccess('Custom split saved to group! Switch to Groups to view it.');
    } catch (err) {
      setScanError(err.response?.data?.error || 'Failed to save bill to group.');
    } finally {
      setSavingBill(false);
    }
  };

  const tabStyle = (isActive) => ({
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '10px 16px',
    borderRadius: 8,
    border: isActive ? '1px solid #10b981' : '1px solid #334155',
    background: isActive ? '#064e3b' : '#1e293b',
    color: isActive ? '#6ee7b7' : '#cbd5e1',
    fontWeight: 600,
    cursor: 'pointer',
  });

  return (
    <div style={{ minHeight: '100vh', background: '#0f172a', color: '#f8fafc', padding: '32px 20px' }}>
      <div style={{ maxWidth: 960, margin: '0 auto' }}>
        {/* Header */}
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #334155', paddingBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Receipt size={28} color="#10b981" />
            <h1 style={{ margin: 0, fontSize: 22 }}>Splitwise-AI</h1>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <span style={{ color: '#cbd5e1' }}>
              Hi, <strong style={{ color: '#f8fafc' }}>{user.name}</strong>
            </span>
            <button
              onClick={onLogout}
              style={{
                display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px',
                borderRadius: 8, border: '1px solid #475569', background: '#1e293b',
                color: '#f8fafc', cursor: 'pointer',
              }}
            >
              <LogOut size={16} /> Logout
            </button>
          </div>
        </header>

        {/* Navigation Tabs */}
        <div style={{ display: 'flex', gap: 12, marginTop: 24 }}>
          <button
            style={tabStyle(activeTab === 'groups')}
            onClick={() => { setActiveTab('groups'); setSelectedGroup(null); }}
          >
            <Users size={18} /> Groups
          </button>
          <button
            style={tabStyle(activeTab === 'scanner')}
            onClick={() => { setActiveTab('scanner'); setSelectedGroup(null); }}
          >
            <Sparkles size={18} /> AI Bill Scanner
          </button>
        </div>

        {/* GROUPS TAB */}
        {activeTab === 'groups' && (
          selectedGroup ? (
            <GroupDetail group={selectedGroup} onBack={() => { setSelectedGroup(null); fetchGroups(); }} />
          ) : (
            <div style={{ marginTop: 24 }}>
              <form
                onSubmit={handleCreateGroup}
                style={{ display: 'flex', gap: 10, background: '#1e293b', padding: 16, borderRadius: 12, border: '1px solid #334155' }}
              >
                <input
                  type="text"
                  placeholder="New group name (e.g., Goa Trip, Flatmates)"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  required
                  style={{
                    flex: 1, padding: 11, borderRadius: 8, border: '1px solid #475569',
                    background: '#0f172a', color: '#f8fafc', fontSize: 15, outline: 'none',
                  }}
                />
                <button
                  type="submit"
                  disabled={creatingGroup}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6, padding: '10px 18px',
                    borderRadius: 8, border: 'none', background: '#10b981', color: '#022c22',
                    fontWeight: 700, cursor: 'pointer',
                  }}
                >
                  <Plus size={18} /> {creatingGroup ? 'Adding...' : 'Create Group'}
                </button>
              </form>

              {groupError && (
                <div style={{ marginTop: 14, background: '#450a0a', border: '1px solid #991b1b', color: '#fca5a5', padding: '10px 12px', borderRadius: 8, fontSize: 14 }}>
                  {groupError}
                </div>
              )}

              <div style={{ marginTop: 20, display: 'grid', gap: 12 }}>
                {groups.length === 0 ? (
                  <div style={{ padding: 28, textAlign: 'center', background: '#1e293b', borderRadius: 12, border: '1px dashed #475569', color: '#94a3b8' }}>
                    No groups yet. Create your first group above!
                  </div>
                ) : (
                  groups.map((g) => (
                    <div
                      key={g._id}
                      onClick={() => setSelectedGroup(g)}
                      style={{
                        padding: 18, background: '#1e293b', borderRadius: 12,
                        border: '1px solid #334155', display: 'flex', justifyContent: 'space-between',
                        alignItems: 'center', cursor: 'pointer',
                      }}
                    >
                      <div>
                        <h3 style={{ margin: 0, fontSize: 17, color: '#f8fafc' }}>{g.name}</h3>
                        <p style={{ margin: '4px 0 0', fontSize: 13, color: '#94a3b8' }}>
                          {g.members ? `${g.members.length} member(s)` : 'Active group'} — click to view expenses
                        </p>
                      </div>
                      <ChevronRight size={20} color="#64748b" />
                    </div>
                  ))
                )}
              </div>
            </div>
          )
        )}

        {/* AI BILL SCANNER TAB */}
        {activeTab === 'scanner' && (
          <div style={{ marginTop: 24, background: '#1e293b', padding: 24, borderRadius: 12, border: '1px solid #334155' }}>
            <h2 style={{ marginTop: 0, fontSize: 19 }}>Scan &amp; Split by Item</h2>
            <p style={{ color: '#94a3b8', fontSize: 14, marginTop: 4 }}>
              Upload a receipt, then tap who shared each item. Tax &amp; tip are split proportionally based on what each person ordered.
            </p>

            <form onSubmit={handleScanBill} style={{ marginTop: 18, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
              <label
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '10px 16px',
                  borderRadius: 8, border: '1px dashed #475569', background: '#0f172a',
                  color: '#cbd5e1', cursor: 'pointer', fontSize: 14,
                }}
              >
                <Upload size={16} />
                {file ? file.name : 'Choose receipt image...'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  style={{ display: 'none' }}
                />
              </label>

              <button
                type="submit"
                disabled={!file || scanning}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '11px 20px',
                  borderRadius: 8, border: 'none', background: file && !scanning ? '#8b5cf6' : '#475569',
                  color: '#fff', fontWeight: 700, cursor: file && !scanning ? 'pointer' : 'not-allowed',
                }}
              >
                {scanning ? <Loader2 size={16} /> : <Sparkles size={16} />}
                {scanning ? 'Scanning...' : 'Scan with AI'}
              </button>
            </form>

            {scanError && (
              <div style={{ marginTop: 16, background: '#450a0a', border: '1px solid #991b1b', color: '#fca5a5', padding: '10px 12px', borderRadius: 8, fontSize: 14 }}>
                {scanError}
              </div>
            )}

            {saveSuccess && (
              <div style={{ marginTop: 16, background: '#064e3b', border: '1px solid #10b981', color: '#6ee7b7', padding: '10px 12px', borderRadius: 8, fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Check size={16} /> {saveSuccess}
              </div>
            )}

            {bill && (
              <div style={{ marginTop: 24, background: '#0f172a', padding: 20, borderRadius: 10, border: '1px solid #334155' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                  <h3 style={{ margin: 0, color: '#6ee7b7' }}>{bill.description || 'Scanned Bill'}</h3>
                  {groups.length > 0 && (
                    <select
                      value={targetGroupId}
                      onChange={(e) => setTargetGroupId(e.target.value)}
                      style={{
                        padding: '8px 12px', borderRadius: 8, border: '1px solid #475569',
                        background: '#1e293b', color: '#f8fafc', fontSize: 14,
                      }}
                    >
                      {groups.map((g) => (
                        <option key={g._id} value={g._id}>Group: {g.name}</option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Items with Member Toggles */}
                <div style={{ display: 'grid', gap: 12 }}>
                  {(bill.items || []).map((item, idx) => {
                    const assigned = itemAssignees[idx] || [];
                    const perPerson = assigned.length > 0 ? Number(item.price) / assigned.length : 0;

                    return (
                      <div key={idx} style={{ padding: 14, background: '#1e293b', borderRadius: 8, border: '1px solid #334155' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                          <div>
                            <strong style={{ fontSize: 15 }}>{item.name}</strong>
                            <span style={{ marginLeft: 8, fontSize: 12, color: '#94a3b8' }}>x{item.qty}</span>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <strong style={{ color: '#f8fafc' }}>₹{Number(item.price).toFixed(2)}</strong>
                            {assigned.length > 0 && (
                              <div style={{ fontSize: 11, color: '#94a3b8' }}>
                                ₹{perPerson.toFixed(2)} each
                              </div>
                            )}
                          </div>
                        </div>

                        {scanMembers.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                            {scanMembers.map((m) => {
                              const selected = assigned.includes(m.id);
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => toggleMemberForItem(idx, m.id)}
                                  style={{
                                    padding: '5px 10px',
                                    borderRadius: 999,
                                    fontSize: 12,
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    border: selected ? '1px solid #10b981' : '1px solid #475569',
                                    background: selected ? '#064e3b' : '#0f172a',
                                    color: selected ? '#6ee7b7' : '#64748b',
                                  }}
                                >
                                  {selected ? '✓ ' : ''}{m.name}
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() => setAllForItem(idx, assigned.length !== scanMembers.length)}
                              style={{
                                background: 'none', border: 'none', color: '#94a3b8',
                                fontSize: 11, cursor: 'pointer', marginLeft: 6, textDecoration: 'underline',
                              }}
                            >
                              {assigned.length === scanMembers.length ? 'Clear' : 'All'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Live Per-Person Summary */}
                <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid #334155' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1', fontSize: 14, marginBottom: 6 }}>
                    <span>Tax &amp; Tip (split proportionally)</span>
                    <span>₹{Number(bill.taxAndTip || 0).toFixed(2)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 16, marginBottom: 14 }}>
                    <span>Total Bill</span>
                    <span style={{ color: '#34d399' }}>₹{Number(bill.totalAmount || 0).toFixed(2)}</span>
                  </div>

                  {scanMembers.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
                      {scanMembers.map((m) => (
                        <div key={m.id} style={{ padding: '8px 12px', background: '#1e293b', borderRadius: 8, border: '1px solid #334155', fontSize: 13 }}>
                          <span style={{ color: '#94a3b8' }}>{m.name}: </span>
                          <strong style={{ color: '#6ee7b7' }}>₹{(personTotals[m.id] || 0).toFixed(2)}</strong>
                        </div>
                      ))}
                    </div>
                  )}

                  {groups.length > 0 && (
                    <button
                      type="button"
                      onClick={handleSaveBillToGroup}
                      disabled={savingBill}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 6, padding: '11px 20px',
                        borderRadius: 8, border: 'none', background: '#10b981', color: '#022c22',
                        fontWeight: 700, cursor: 'pointer',
                      }}
                    >
                      <Plus size={16} /> {savingBill ? 'Saving...' : 'Save Custom Split to Group'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}



