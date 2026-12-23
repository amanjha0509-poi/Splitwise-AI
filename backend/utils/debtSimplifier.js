/**
 * Calculates the minimum number of transactions needed to settle a group.
 *
 * @param {Array} expenses - List of Expense documents from MongoDB
 * @param {Array} settlements - List of CONFIRMED Settlement documents from MongoDB
 * @returns {Object} { netBalances: { userId: amount }, transactions: [{ from, to, amount }] }
 */
function simplifyDebts(expenses, settlements = []) {
  const balances = {};

  const addBalance = (userId, amount) => {
    const id = userId.toString();
    balances[id] = (balances[id] || 0) + amount;
  };

  // 1. Process all expenses
  for (const expense of expenses) {
    // The person who paid gets credited the total amount
    addBalance(expense.paidBy, expense.totalAmount);

    // Everyone in splits owes their share
    for (const split of expense.splits) {
      addBalance(split.user, -split.amountOwed);
    }
  }

  // 2. Process all confirmed settlements
  for (const settlement of settlements) {
    if (settlement.status !== 'confirmed') continue;
    // The payer reduces what they owe (or increases their credit)
    addBalance(settlement.fromUser, settlement.amount);
    // The receiver reduces what they are owed
    addBalance(settlement.toUser, -settlement.amount);
  }

  // 3. Separate into creditors (owed money) and debtors (owe money)
  const creditors = [];
  const debtors = [];

  for (const [userId, rawBalance] of Object.entries(balances)) {
    const amount = Math.round(rawBalance * 100) / 100; // avoid floating-point dust
    balances[userId] = amount;

    if (amount > 0.01) {
      creditors.push({ userId, amount });
    } else if (amount < -0.01) {
      debtors.push({ userId, amount: Math.abs(amount) });
    }
  }

  // Sort largest first (greedy approach minimizes total transactions)
  creditors.sort((a, b) => b.amount - a.amount);
  debtors.sort((a, b) => b.amount - a.amount);

  // 4. Match debtors to creditors
  const transactions = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const settleAmount = Math.round(Math.min(debtor.amount, creditor.amount) * 100) / 100;

    if (settleAmount > 0) {
      transactions.push({
        from: debtor.userId,
        to: creditor.userId,
        amount: settleAmount,
      });
    }

    debtor.amount = Math.round((debtor.amount - settleAmount) * 100) / 100;
    creditor.amount = Math.round((creditor.amount - settleAmount) * 100) / 100;

    if (debtor.amount <= 0.01) i++;
    if (creditor.amount <= 0.01) j++;
  }

  return {
    netBalances: balances,
    transactions,
  };
}

module.exports = { simplifyDebts };
