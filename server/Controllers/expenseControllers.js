import Expense from "../models/Expense.js";
import User from "../models/user.js";


export const createExpense = async (req, res) => {
  try {
    const { title, amount, category, date } = req.body;
    const userId = req.user._id;

    // Check if user has sufficient balance
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (user.balance < amount) {
      return res.status(400).json({ 
        message: `Insufficient balance. You have $${user.balance.toFixed(2)} available, but trying to spend $${amount.toFixed(2)}.` 
      });
    }

    // Create the expense
    const expense = await Expense.create({
      user: userId,
      title,
      amount,
      category,
      date,
    });

    // Deduct the amount from user's balance
    user.balance -= amount;
    await user.save();

    res.status(201).json(expense);
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};


export const getExpenses = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    let query = { user: req.user._id };
    
    // Add date filtering if provided
    if (startDate || endDate) {
      query.date = {};
      if (startDate) {
        query.date.$gte = new Date(startDate);
      }
      if (endDate) {
        query.date.$lte = new Date(endDate);
      }
    }
    
    const expenses = await Expense.find(query).sort({
      date: -1,
    });
    res.json(expenses);
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};


export const updateExpense = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, amount, category, date } = req.body;
    const userId = req.user._id;

    // Find the original expense to get the old amount
    const originalExpense = await Expense.findOne({
      _id: id,
      user: userId,
    });

    if (!originalExpense) {
      return res.status(404).json({ message: "Expense not found" });
    }

    const amountDifference = amount - originalExpense.amount;
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Check if user has sufficient balance for the increase
    if (amountDifference > 0 && user.balance < amountDifference) {
      return res.status(400).json({ 
        message: `Insufficient balance. You have $${user.balance.toFixed(2)} available, but need $${amountDifference.toFixed(2)} more.` 
      });
    }

    // Update the expense
    const expense = await Expense.findOneAndUpdate(
      { _id: id, user: userId },
      { title, amount, category, date },
      { new: true }
    );

    // Adjust user's balance based on the amount difference
    user.balance -= amountDifference;
    await user.save();

    res.json(expense);
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};


export const deleteExpense = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user._id;

    // Find the expense first to get the amount
    const expense = await Expense.findOne({
      _id: id,
      user: userId,
    });

    if (!expense) {
      return res.status(404).json({ message: "Expense not found" });
    }

    // Delete the expense
    await Expense.findByIdAndDelete(id);

    // Add the amount back to user's balance
    const user = await User.findById(userId);
    if (user) {
      user.balance += expense.amount;
      await user.save();
    }

    res.json({ message: "Expense deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};


export const getSummary = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

    let filter = { user: req.user._id };

    if (startDate && endDate) {
      filter.date = {
        $gte: new Date(startDate),
        $lte: new Date(endDate),
      };
    }

    const summary = await Expense.aggregate([
      { $match: filter },
      {
        $group: {
          _id: "$category",
          totalAmount: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
      { $sort: { totalAmount: -1 } },
    ]);

    
    const formattedSummary = summary.map((item) => ({
      category: item._id,
      totalAmount: item.totalAmount,
      count: item.count,
    }));

    const totalSpent = formattedSummary.reduce(
      (acc, cat) => acc + cat.totalAmount,
      0
    );

    res.json({ totalSpent, summary: formattedSummary });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

// GET /expenses/monthly
export const getMonthlyExpenses = async (req, res) => {
  try {
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const monthlyData = await Expense.aggregate([
      {
        $match: {
          user: req.user._id,
          date: { $gte: sixMonthsAgo }
        }
      },
      {
        $group: {
          _id: {
            year: { $year: "$date" },
            month: { $month: "$date" }
          },
          amount: { $sum: "$amount" }
        }
      },
      {
        $sort: { "_id.year": 1, "_id.month": 1 }
      }
    ]);

    // Format the data for the frontend
    const formattedData = monthlyData.map(item => ({
      month: `${item._id.year}-${item._id.month.toString().padStart(2, '0')}`,
      amount: item.amount
    }));

    res.json(formattedData);
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};
